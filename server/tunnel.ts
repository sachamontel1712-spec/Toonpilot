/**
 * Le lien public, commandé depuis l'app.
 *
 * Un seul tunnel à la fois : un second appel réutilise celui qui tourne, ou
 * attend celui qui s'ouvre. Le code d'accès n'entre jamais ici : ce module ne
 * connaît que l'adresse, l'état et les phrases d'erreur.
 *
 * Le lanceur (lancer-lien.cmd) s'en sert aussi, puis donne son adresse à
 * l'app pour que la carte des réglages dise la vérité.
 */
import { existsSync, mkdirSync, statSync, unlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const ROOT = join(import.meta.dir, "..");
const OUTILS = join(ROOT, "outils", "cloudflared");
export const EXE = join(OUTILS, "cloudflared.exe");
export const URL_OFFICIELLE =
  "https://github.com/cloudflare/cloudflared/releases/latest/download/cloudflared-windows-amd64.exe";
const TAILLE_MIN = 20 * 1024 * 1024;

export type EtatLien = "ferme" | "ouverture" | "ouvert" | "erreur";
export type Motif = "reseau" | "outil" | "tunnel";

/** Ce que la carte des réglages affiche : jamais le code d'accès. */
export type VueLien = {
  etat: EtatLien;
  adresse?: string;
  dureeMs?: number;
  message?: string;
  depuisMs?: number;
};

/** L'adresse du tunnel dans une ligne de cloudflared. */
export function parseAdresse(ligne: string): string | null {
  const m = String(ligne || "").match(/https:\/\/[a-z0-9-]+\.trycloudflare\.com/);
  return m ? m[0] : null;
}

/** Les pannes, dites simplement. Aucun message technique brut. */
export function phraseErreur(motif: Motif): string {
  if (motif === "reseau") {
    return "Pas de réseau : le lien n'a pas pu s'ouvrir. Vérifie la connexion, puis réessaie.";
  }
  if (motif === "outil") {
    return "Le fichier du tunnel est incomplet. Il a été retiré : réessaie, il sera téléchargé de nouveau.";
  }
  return "Le lien n'a pas répondu à temps. Rien n'est ouvert. Réessaie dans un moment.";
}

/** Télécharge cloudflared sur son adresse officielle, avec contrôle de taille. */
export async function telechargerCloudflared(): Promise<void> {
  if (existsSync(EXE)) {
    if (statSync(EXE).size >= TAILLE_MIN) return;
    unlinkSync(EXE);
  }
  mkdirSync(OUTILS, { recursive: true });
  let reponse: Response;
  try {
    reponse = await fetch(URL_OFFICIELLE, { redirect: "follow" });
  } catch {
    throw new Error("reseau");
  }
  if (!reponse.ok) throw new Error("reseau");
  const octets = new Uint8Array(await reponse.arrayBuffer());
  if (octets.length < TAILLE_MIN) throw new Error("outil");
  await Bun.write(EXE, octets);
}

/** Lit un flux ligne par ligne. */
async function lire(flux: ReadableStream<Uint8Array> | null, aChaqueLigne: (l: string) => void) {
  if (!flux) return;
  const lecteur = flux.getReader();
  const decodeur = new TextDecoder();
  let reste = "";
  while (true) {
    const { value, done } = await lecteur.read();
    if (done) break;
    reste += decodeur.decode(value, { stream: true });
    const lignes = reste.split(/\r?\n/);
    reste = lignes.pop() || "";
    for (const l of lignes) aChaqueLigne(l);
  }
  if (reste) aChaqueLigne(reste);
}

/** Tue un processus et ses enfants. */
export function tuerPid(pid: number): void {
  if (!pid) return;
  try {
    Bun.spawnSync({ cmd: ["taskkill", "/PID", String(pid), "/T", "/F"], stdout: "ignore", stderr: "ignore" });
  } catch {}
}

export type TunnelLance = { adresse: string; arreter: () => void };

/** Démarre cloudflared et rend l'adresse dès qu'elle sort. */
export async function lancerCloudflared(port: number, delaiMs = 45000): Promise<TunnelLance> {
  const proc = Bun.spawn({
    cmd: [EXE, "tunnel", "--url", `http://127.0.0.1:${port}`, "--no-autoupdate"],
    cwd: ROOT,
    stdout: "pipe",
    stderr: "pipe",
  });
  try {
    writeFileSync(join(OUTILS, "tunnel.pid"), String(proc.pid), "utf8");
  } catch {}
  const arreter = () => tuerPid(proc.pid);
  const adresse = await new Promise<string>((resolve) => {
    const delai = setTimeout(() => resolve(""), delaiMs);
    const guetter = (l: string) => {
      const a = parseAdresse(l);
      if (a) {
        clearTimeout(delai);
        resolve(a);
      }
    };
    lire(proc.stdout, guetter);
    lire(proc.stderr, guetter);
    proc.exited.then(() => {
      clearTimeout(delai);
      resolve("");
    });
  });
  if (!adresse) {
    arreter();
    throw new Error("tunnel");
  }
  return { adresse, arreter };
}

export type OptionsTunnel = {
  port: number;
  telecharger?: () => Promise<void>;
  lancer?: (port: number) => Promise<TunnelLance>;
  maintenant?: () => number;
};

export class Tunnel {
  private etatCourant: EtatLien = "ferme";
  private adresseCourante = "";
  private messageCourant = "";
  private debut = 0;
  private duree = 0;
  private promesse: Promise<VueLien> | null = null;
  private stopper: (() => void) | null = null;
  private depuis: number | null = null;

  constructor(private options: OptionsTunnel) {}

  private get maintenant(): number {
    return this.options.maintenant ? this.options.maintenant() : Date.now();
  }

  /** L'état à montrer. Aucun code, aucune donnée de session. */
  vue(): VueLien {
    const v: VueLien = { etat: this.etatCourant };
    if (this.etatCourant === "ouvert") {
      v.adresse = this.adresseCourante;
      v.dureeMs = this.duree;
      if (this.depuis !== null) v.depuisMs = this.maintenant - this.depuis;
    }
    if (this.etatCourant === "erreur") v.message = this.messageCourant;
    if (this.etatCourant === "ouverture") v.depuisMs = this.maintenant - this.debut;
    return v;
  }

  /** Ouvre le lien, ou rend celui qui tourne déjà. Un seul tunnel à la fois. */
  ouvrir(): Promise<VueLien> {
    if (this.etatCourant === "ouvert") return Promise.resolve(this.vue());
    if (this.promesse) return this.promesse;
    this.etatCourant = "ouverture";
    this.messageCourant = "";
    this.debut = this.maintenant;
    const telecharger = this.options.telecharger ?? telechargerCloudflared;
    const lancer = this.options.lancer ?? ((port: number) => lancerCloudflared(port));
    this.promesse = (async () => {
      try {
        await telecharger();
        const lance = await lancer(this.options.port);
        this.adresseCourante = lance.adresse;
        this.stopper = lance.arreter;
        this.depuis = this.maintenant;
        this.duree = this.maintenant - this.debut;
        this.etatCourant = "ouvert";
      } catch (e: any) {
        const motif: Motif = e?.message === "reseau" || e?.message === "outil" ? e.message : "tunnel";
        this.etatCourant = "erreur";
        this.messageCourant = phraseErreur(motif);
        this.adresseCourante = "";
      } finally {
        this.promesse = null;
      }
      return this.vue();
    })();
    return this.promesse;
  }

  /** Coupe le tunnel. Montaj continue de tourner sur le PC. */
  couper(): VueLien {
    try {
      this.stopper?.();
    } catch {}
    this.stopper = null;
    this.etatCourant = "ferme";
    this.adresseCourante = "";
    this.messageCourant = "";
    this.depuis = null;
    this.duree = 0;
    return this.vue();
  }

  /** Un tunnel ouvert par le lanceur : l'app le reconnaît et peut le couper. */
  adopter(adresse: string, pid: number): void {
    const propre = parseAdresse(adresse);
    if (!propre) return;
    this.stopper?.();
    this.adresseCourante = propre;
    this.stopper = () => tuerPid(pid);
    this.etatCourant = "ouvert";
    this.messageCourant = "";
    this.depuis = this.maintenant;
    this.duree = 0;
  }
}
