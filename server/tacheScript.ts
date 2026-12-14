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
};

export type Ecrire = (t: {
  tache: Tache;
  /** Les scènes déjà écrites, dans l'ordre. */
  deja: SceneEcrite[];
  /** Appelé après chaque scène valide : la tâche est enregistrée tout de suite. */
  surScene: (scene: SceneEcrite, index: number) => void;
}) => Promise<{ scenes: SceneEcrite[] }>;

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
  demarrer(args: { topic: string; styleId: string; sceneCount?: number }): Tache {
    if (this.enCours) throw new TacheEnCours(this.enCours);
    const t: Tache = {
      id: `t${this.maintenant().toString(36)}${Math.floor(Math.random() * 1e4).toString(36)}`,
      topic: String(args.topic || "").trim(),
      styleId: String(args.styleId || "roblox"),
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

  /** Reprise : on repart de la scène manquante, jamais de la première. */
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
      await this.ecrire({
        tache: t,
        deja: t.scenes,
        surScene: (scene, index) => {
          t.scenes[index] = scene;
          t.manquante = Math.max(t.manquante, index + 1);
          t.appels += 1;
          this.sauver();
        },
      });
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
      const quota = e?.code === "QUOTA" || /429|quota/i.test(String(e?.message || ""));
      const budget = e?.code === "BUDGET_EXCEEDED";
      t.statut = "attente";
      t.erreur = budget
        ? `budget de ${Math.round(t.budgetMs / 60000)} min dépassé : la tâche reprendra à la scène ${t.manquante + 1}.`
        : quota
          ? `quota du fournisseur atteint : la tâche attend, elle reprendra à la scène ${t.manquante + 1}.`
          : `échec à la scène ${t.manquante + 1} : ${String(e?.message || e).slice(0, 200)}. La tâche reprendra là.`;
      t.manquante = t.scenes.length;
    } finally {
      if (this.enCours === id) this.enCours = null;
      this.sauver();
    }
  }
}
