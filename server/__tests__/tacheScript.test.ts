import { describe, expect, it } from "bun:test";
import { mkdtempSync, readFileSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Taches, TacheEnCours } from "../tacheScript";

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
