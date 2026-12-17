/**
 * Création de script en tâche de fond, reprenable.
 *
 * Pourquoi : 34 appels à 4,5 s d'écart ne tiennent pas dans une requête HTTP
 * de 150 s. La tâche vit donc au-delà de la requête, écrit chaque scène dès
 * qu'elle est valide, et reprend à la scène manquante après une erreur.
 *
 * Ce fichier ne contient aucun appel au fournisseur : `ecrire` est injecté.
 * Les tests s'en servent avec un écrivain factice, la route avec le vrai.
 */
import { existsSync, readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { dirname } from "node:path";

export type SceneEcrite = any;

export type Tache = {
  id: string;
  topic: string;
  styleId: string;
  /** Voix choisie : règle la fenêtre de mots de la génération. */
  voiceId?: string;
  sceneCount: number;
  scenes: SceneEcrite[];
  /** Scène que l'écrivain doit reprendre (0 = la première). */
  manquante: number;
  statut: "encours" | "attente" | "termine" | "arrete";
  erreur?: string;
  debut: number;
  /** Budget de la tâche entière, en millisecondes (6 min par défaut). */
  budgetMs: number;
  /** Nombre d'appels faits par cette tâche (compteur, remis à 0 au départ). */
  appels: number;
  /** Relances : nombre de reprises après un échec. */
  relances: number;
  /** Instant à partir duquel une reprise AUTOMATIQUE est permise (0 = jamais). */
  repriseA?: number;
  /** Pourquoi la tâche attend, en une phrase. */
  motif?: string;
  /** Verdict du relecteur de sens (règle, but, chute, noms) + stats de la passe. */
  relecture?: any;
  stats?: any;
};

/**
 * Le prochain minuit à Los Angeles : c'est l'heure de renouvellement du quota
 * gratuit. Calcul par Intl (jamais d'heure en dur) puis recalage sur la
 * seconde, pour rester juste au changement d'heure.
 */
export function minuitPacifiqueSuivant(now = Date.now()): number {
  const parts = (ms: number) => {
    const f = new Intl.DateTimeFormat("en-CA", {
      timeZone: "America/Los_Angeles",
      hour12: false,
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    }).formatToParts(new Date(ms));
    const g = (t: string) => Number(f.find((p) => p.type === t)?.value || 0);
    // « 24 » sort à minuit selon les moteurs : on ramène à 0
    return (g("hour") % 24) * 3600 + g("minute") * 60 + g("second");
  };
  let candidat = now + (24 * 3600 - parts(now)) * 1000;
  for (let k = 0; k < 3; k++) {
    const reste = parts(candidat);
    if (reste === 0) break;
    candidat -= reste * 1000;
  }
  return candidat;
}

/** L'heure de Paris, en clair, pour le message de la tâche. */
export function heureDeParis(ms: number): string {
  return new Intl.DateTimeFormat("fr-FR", {
    timeZone: "Europe/Paris",
    hour: "2-digit",
    minute: "2-digit",
    day: "2-digit",
    month: "2-digit",
  }).format(new Date(ms));
}

export type GenreErreur = "quota_journalier" | "debit" | "autre";

/**
 * Classe une erreur du fournisseur. Le code et le texte sont regardés :
 * un 429 avec un délai court est un débit, sans délai c'est le quota du jour.
 */
export function classerErreurFournisseur(e: any): { genre: GenreErreur; delaiMs?: number } {
  const msg = String(e?.message || e || "");
  const code = Number(e?.status || e?.statusCode || 0);
  const quota = code === 429 || /\b429\b|quota|rate limit|trop de requêtes/i.test(msg);
  if (!quota) return { genre: "autre" };
  const delai = Number(e?.retryAfterMs ?? (Number(e?.retryAfter) || 0) * 1000);
  if (Number.isFinite(delai) && delai > 0) return { genre: "debit", delaiMs: delai };
  // Un « quota journalier » explicite, ou un 429 sans délai : quota du jour.
  return { genre: "quota_journalier" };
}

/** Une reprise automatique n'est permise qu'après l'heure calculée. */
export function peutRelancerAuto(t: Tache, now = Date.now()): boolean {
  return t.statut === "attente" && !!t.repriseA && now >= t.repriseA;
}

export type Ecrire = (t: {
  tache: Tache;
  /** Les scènes déjà écrites, dans l'ordre. */
  deja: SceneEcrite[];
  /** Appelé après chaque scène valide : la tâche est enregistrée tout de suite. */
  surScene: (scene: SceneEcrite, index: number) => void;
}) => Promise<{ scenes: SceneEcrite[]; relecture?: any; stats?: any }>;

export class TacheEnCours extends Error {
  constructor(public id: string) {
    super(`Une autre création est en cours (${id}). Attends la fin ou arrête-la.`);
    this.name = "TacheEnCours";
  }
}

export class TacheInconnue extends Error {
  constructor(public id: string) {
    super("Aucune création ne porte ce numéro.");
    this.name = "TacheInconnue";
  }
}

/**
 * Le magasin : des tâches, un fichier. Aucune clé n'y entre : on n'écrit que
 * le sujet, le style, les scènes et l'état.
 */
export class Taches {
  private liste: Tache[] = [];
  private enCours: string | null = null;

  constructor(
    private fichier: string,
    private ecrire: Ecrire,
    private maintenant: () => number = () => Date.now(),
    private budgetParDefaut = 6 * 60 * 1000,
  ) {
    this.lire();
  }

  private lire() {
    try {
      if (!existsSync(this.fichier)) return;
      const brut = JSON.parse(readFileSync(this.fichier, "utf8"));
      if (Array.isArray(brut?.taches)) this.liste = brut.taches;
    } catch {
      this.liste = [];
    }
  }

  private sauver() {
    try {
      mkdirSync(dirname(this.fichier), { recursive: true });
      writeFileSync(this.fichier, JSON.stringify({ taches: this.liste }, null, 2), "utf8");
    } catch (e) {
      console.error("écriture des tâches impossible", e);
    }
  }

  toutes(): Tache[] {
    return this.liste.map((t) => ({ ...t, scenes: [...t.scenes] }));
  }

  une(id: string): Tache {
    const t = this.liste.find((x) => x.id === id);
    if (!t) throw new TacheInconnue(id);
    return t;
  }

  /** Une seule tâche active : la deuxième est refusée, jamais mise en parallèle. */
  demarrer(args: { topic: string; styleId: string; sceneCount?: number; voiceId?: string }): Tache {
    if (this.enCours) throw new TacheEnCours(this.enCours);
    const t: Tache = {
      id: `t${this.maintenant().toString(36)}${Math.floor(Math.random() * 1e4).toString(36)}`,
      topic: String(args.topic || "").trim(),
      styleId: String(args.styleId || "roblox"),
      voiceId: args.voiceId ? String(args.voiceId) : undefined,
      sceneCount: Math.max(6, Math.min(18, Number(args.sceneCount) || 18)),
      scenes: [],
      manquante: 0,
      statut: "attente",
      debut: this.maintenant(),
      budgetMs: this.budgetParDefaut,
      appels: 0,
      relances: 0,
    };
    this.liste.push(t);
    this.sauver();
    void this.avancer(t.id);
    return t;
  }

  /**
   * Reprise : on repart de la scène manquante, jamais de la première.
   * Le clic de Sacha passe toujours, même avant l'heure du renouvellement.
   */
  async reprendre(id: string): Promise<Tache> {
    const t = this.une(id);
    if (this.enCours === id) return t;
    if (t.statut === "termine" || t.statut === "arrete") return t;
    t.relances += 1;
    this.sauver();
    void this.avancer(id);
    return t;
  }

  arreter(id: string): Tache {
    const t = this.une(id);
    if (t.statut === "termine") return t;
    t.statut = "arrete";
    this.sauver();
    return t;
  }

  /** Le cœur : une passe d'écriture, avec enregistrement après chaque scène. */
  private async avancer(id: string) {
    const t = this.une(id);
    if (t.statut === "termine" || t.statut === "arrete") return;
    this.enCours = id;
    t.statut = "encours";
    t.erreur = undefined;
    this.sauver();
    try {
      const debut = this.maintenant();
      const fini = await this.ecrire({
        tache: t,
        deja: t.scenes,
        surScene: (scene, index) => {
          t.scenes[index] = scene;
          t.manquante = Math.max(t.manquante, index + 1);
          t.appels += 1;
          this.sauver();
        },
      });
      // Le verdict du relecteur et les compteurs sont ENREGISTRÉS dans la tâche :
      // avant, ils restaient dans la réponse de la passe et se perdaient.
      if (fini?.relecture) t.relecture = fini.relecture;
      if (fini?.stats) t.stats = fini.stats;
      if (this.maintenant() - debut > t.budgetMs) {
        throw Object.assign(new Error(`budget de ${Math.round(t.budgetMs / 60000)} min dépassé`), { code: "BUDGET_EXCEEDED" });
      }
      if (t.scenes.length >= t.sceneCount) {
        t.statut = "termine";
        t.manquante = t.scenes.length;
      } else {
        // L'écrivain s'est arrêté avant la fin sans lever d'erreur.
        t.statut = "attente";
        t.erreur = `scène ${t.scenes.length + 1} non écrite : la tâche reprendra là.`;
      }
    } catch (e: any) {
      const budget = e?.code === "BUDGET_EXCEEDED";
      const classe = classerErreurFournisseur(e);
      const sc = t.manquante + 1;
      t.statut = "attente";
      t.manquante = t.scenes.length;
      t.repriseA = 0;
      if (budget) {
        // Le budget n'est pas la faute du fournisseur : rien à attendre.
        t.motif = "budget";
        t.erreur = `budget de ${Math.round(t.budgetMs / 60000)} min dépassé : la tâche reprendra à la scène ${sc}.`;
      } else if (classe.genre === "quota_journalier") {
        const quand = minuitPacifiqueSuivant(this.maintenant());
        t.repriseA = quand;
        t.motif = "quota_journalier";
        t.erreur = `quota journalier du fournisseur épuisé : la tâche attend et ne reprendra pas seule avant le renouvellement (${heureDeParis(quand)}, heure de Paris). Elle reprendra à la scène ${sc}, ou tout de suite si tu cliques « Reprendre ».`;
      } else if (classe.genre === "debit") {
        const quand = this.maintenant() + Number(classe.delaiMs || 60000);
        t.repriseA = quand;
        t.motif = "debit";
        t.erreur = `trop de requêtes en peu de temps : la tâche attend ${Math.round(((classe.delaiMs || 60000) / 1000))} s puis reprendra à la scène ${sc}.`;
      } else {
        t.motif = "erreur";
        t.erreur = `échec à la scène ${sc} : ${String(e?.message || e).slice(0, 200)}. La tâche reprendra là, sur « Reprendre ».`;
      }
    } finally {
      if (this.enCours === id) this.enCours = null;
      this.sauver();
    }
  }
}
