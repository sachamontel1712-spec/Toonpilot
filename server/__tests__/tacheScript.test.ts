import { describe, expect, it } from "bun:test";
import { mkdtempSync, readFileSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Taches, TacheEnCours, minuitPacifiqueSuivant, heureDeParis, peutRelancerAuto, classerErreurFournisseur } from "../tacheScript";

const dossier = () => mkdtempSync(join(tmpdir(), "taches-"));
const attente = (ms = 60) => Bun.sleep(ms);

describe("création de script en tâche de fond", () => {
  it("échoue à la scène 11, garde les 10 premières, reprend à la 11e", async () => {
    const appels: number[] = [];
    let premierEchec = true;
    const ecrire = async ({ deja, surScene }: any) => {
      for (let i = deja.length; i < 18; i++) {
        appels.push(i + 1);
        if (i === 10 && premierEchec) { premierEchec = false; throw new Error("503 fournisseur"); }
        surScene({ text: `scène ${i + 1}` }, i);
        await Bun.sleep(2);
      }
      return { scenes: [] };
    };
    const fichier = join(dossier(), "taches.json");
    const t = new Taches(fichier, ecrire);
    const job = t.demarrer({ topic: "l ascenseur", styleId: "roblox" });
    await attente();
    const apres = t.une(job.id);
    expect(apres.statut).toBe("attente");
    expect(apres.scenes.length).toBe(10);
    expect(appels).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]);

    await t.reprendre(job.id);
    await attente(120);
    const fin = t.une(job.id);
    expect(fin.statut).toBe("termine");
    expect(fin.scenes.length).toBe(18);
    // aucune scène 1 à 10 réécrite : la reprise commence à la 11e
    expect(appels.slice(11)[0]).toBe(11);
    expect(appels.filter((n) => n === 1).length).toBe(1);
    expect(fin.relances).toBe(1);
  });

  it("budget de la tâche entière : état en attente et message clair", async () => {
    const ecrire = async ({ surScene }: any) => {
      for (let i = 0; i < 18; i++) {
        surScene({ text: `scène ${i + 1}` }, i);
      }
      await Bun.sleep(80);
      return { scenes: [] };
    };
    const t = new Taches(join(dossier(), "taches.json"), ecrire, () => Date.now(), 20);
    const job = t.demarrer({ topic: "budget", styleId: "roblox" });
    await attente(160);
    const apres = t.une(job.id);
    expect(apres.statut).toBe("attente");
    expect(String(apres.erreur)).toContain("budget");
    expect(String(apres.erreur)).toContain("reprendra");
  });

  it("deux créations en même temps : la seconde est refusée", async () => {
    const ecrire = async ({ surScene }: any) => {
      surScene({ text: "scène 1" }, 0);
      await Bun.sleep(120);
      return { scenes: [] };
    };
    const t = new Taches(join(dossier(), "taches.json"), ecrire);
    const a = t.demarrer({ topic: "un", styleId: "roblox" });
    await Bun.sleep(10);
    let err: any = null;
    try {
      t.demarrer({ topic: "deux", styleId: "roblox" });
    } catch (e) {
      err = e;
    }
    expect(err).toBeInstanceOf(TacheEnCours);
    expect(String(err?.message)).toContain(a.id);
    await attente(160);
  });

  it("redémarrage du serveur : la tâche en attente est retrouvée dans data/", async () => {
    const ecrire = async ({ surScene }: any) => {
      surScene({ text: "scène 1" }, 0);
      throw new Error("réseau coupé");
    };
    const fichier = join(dossier(), "taches.json");
    const t = new Taches(fichier, ecrire);
    const job = t.demarrer({ topic: "redémarrage", styleId: "roblox" });
    await attente();
    expect(existsSync(fichier)).toBe(true);

    // nouveau processus : même fichier, aucune mémoire gardée
    const t2 = new Taches(fichier, ecrire);
    const retrouvee = t2.toutes().find((x) => x.id === job.id);
    expect(retrouvee).toBeTruthy();
    expect(retrouvee?.statut).toBe("attente");
    expect(retrouvee?.manquante).toBe(1);
  });

  it("le fichier des tâches ne contient aucune clé", async () => {
    const ecrire = async ({ surScene }: any) => {
      surScene({ text: "scène 1" }, 0);
      return { scenes: [] };
    };
    const fichier = join(dossier(), "taches.json");
    const t = new Taches(fichier, ecrire);
    t.demarrer({ topic: "clé", styleId: "roblox" });
    await attente();
    const brut = readFileSync(fichier, "utf8").toLowerCase();
    for (const mot of ["apikey", "sk-", "api_key", "secret"]) expect(brut.includes(mot)).toBe(false);
  });
});

describe("politique 429 : quota du jour, débit, autre", () => {
  const localLA = (ms: number) =>
    new Intl.DateTimeFormat("en-CA", { timeZone: "America/Los_Angeles", hour12: false, hour: "2-digit", minute: "2-digit" })
      .format(new Date(ms))
      .replace("24:", "00:");

  it("le renouvellement est le prochain minuit à Los Angeles", () => {
    const now = Date.UTC(2026, 11, 15, 22, 30, 0); // 14 h 30 à Los Angeles
    const quand = minuitPacifiqueSuivant(now);
    expect(quand).toBeGreaterThan(now);
    expect(quand - now).toBeLessThanOrEqual(24 * 3600 * 1000);
    expect(localLA(quand)).toBe("00:00");
  });

  it("429 sans délai : quota journalier, aucune reprise automatique avant l'heure", async () => {
    let appels = 0;
    const ecrire = async () => {
      appels += 1;
      throw Object.assign(new Error("429 Too Many Requests: quota exceeded"), { status: 429 });
    };
    const t = new Taches(join(dossier(), "taches.json"), ecrire);
    const job = t.demarrer({ topic: "quota", styleId: "roblox" });
    await attente(80);
    const apres = t.une(job.id);
    expect(apres.statut).toBe("attente");
    expect(apres.motif).toBe("quota_journalier");
    expect(apres.repriseA).toBeGreaterThan(Date.now());
    expect(localLA(apres.repriseA!)).toBe("00:00");
    expect(String(apres.erreur)).toContain("quota journalier");
    expect(String(apres.erreur)).toContain(heureDeParis(apres.repriseA!));
    // aucune relance automatique : un seul appel, et pas avant l'heure
    expect(appels).toBe(1);
    expect(peutRelancerAuto(apres)).toBe(false);
    expect(peutRelancerAuto(apres, apres.repriseA! + 1000)).toBe(true);
    await attente(80);
    expect(appels).toBe(1);
  });

  it("429 avec délai : débit, la tâche attend le délai demandé", async () => {
    const ecrire = async () => {
      throw Object.assign(new Error("429 rate limit"), { status: 429, retryAfterMs: 30_000 });
    };
    const t = new Taches(join(dossier(), "taches.json"), ecrire);
    const job = t.demarrer({ topic: "debit", styleId: "roblox" });
    await attente(80);
    const apres = t.une(job.id);
    expect(apres.motif).toBe("debit");
    expect(apres.repriseA! - Date.now()).toBeLessThanOrEqual(30_500);
    expect(String(apres.erreur)).toContain("trop de requêtes");
    expect(peutRelancerAuto(apres)).toBe(false);
  });

  it("503 fournisseur : en attente sans heure, reprise sur le clic seulement", async () => {
    const ecrire = async () => {
      throw Object.assign(new Error("503 Fournisseur injoignable"), { code: "PROVIDER_DOWN" });
    };
    const t = new Taches(join(dossier(), "taches.json"), ecrire);
    const job = t.demarrer({ topic: "panne", styleId: "roblox" });
    await attente(80);
    const apres = t.une(job.id);
    expect(apres.statut).toBe("attente");
    expect(apres.motif).toBe("erreur");
    expect(apres.repriseA || 0).toBe(0);
    expect(peutRelancerAuto(apres)).toBe(false);
    expect(String(apres.erreur)).toContain("Reprendre");
  });

  it("classe les trois familles d'erreur", () => {
    expect(classerErreurFournisseur({ status: 429 }).genre).toBe("quota_journalier");
    expect(classerErreurFournisseur({ status: 429, retryAfterMs: 5000 }).genre).toBe("debit");
    expect(classerErreurFournisseur(new Error("503 injoignable")).genre).toBe("autre");
  });
});
