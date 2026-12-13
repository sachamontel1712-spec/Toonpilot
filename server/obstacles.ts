/**
 * Banque d'obstacles et de réactions, piochée par le plan du script.
 *
 * Pourquoi un fichier à part : le plan avait tendance à inventer le même genre
 * d'obstacle (une porte fermée) à chaque histoire. Une liste de formulations
 * concrètes, modifiable sans toucher au code, donne des obstacles variés et
 * jouables à l'image.
 *
 * Le fichier livré est `server/obstacles.json` (versionné : `data/` est ignoré
 * par git). Si le fichier manque ou ne se lit pas, une banque interne prend le
 * relais : le serveur ne doit jamais tomber à cause de cette liste.
 *
 * Interdits tenus par la banque : handicap, maladie, objet absurde sans lien
 * avec l'histoire, violence graphique.
 */
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

export type Obstacle = { type: string; formulation: string };

/** Types d'obstacle utilisés par le plan. L'ordre sert au tourniquet. */
export const OBSTACLE_TYPES = [
  "regle",
  "malentendu",
  "peur",
  "retard",
  "objet_manquant",
  "foule",
  "interdit",
  "meteo",
  "autorisation",
  "temps",
] as const;

/**
 * Banque de secours, courte mais complète : trois formulations par type. Elle
 * n'est utilisée que si `server/obstacles.json` est absent ou illisible.
 */
const BASE: Record<string, string[]> = {
  regle: [
    "Le gardien récite l'article 12 et bloque la porte avec sa chaise.",
    "Le guichet réclame un cachet que seule la mairie peut donner.",
    "La salle ferme à dix-neuf heures et l'horloge du hall le rappelle.",
  ],
  malentendu: [
    "La voisine croit qu'il vient chercher un colis et ferme sa porte.",
    "Un passant prend son échelle pour un objet volé et appelle le gardien.",
    "Le client croit que le vélo est à vendre et pose des billets sur la selle.",
  ],
  peur: [
    "La vendeuse recule d'un pas et garde la main sur le comptoir.",
    "Le livreur s'excuse et s'en va en poussant son chariot.",
    "L'enfant se cache derrière la jupe de sa mère, sans un bruit.",
  ],
  retard: [
    "Le bus de dix-sept heures passe sans s'arrêter, plein à craquer.",
    "Le réparateur arrive après la fermeture, le cadenas est déjà posé.",
    "La livraison de la pièce est repoussée au lendemain matin.",
  ],
  objet_manquant: [
    "La clé de l'atelier est restée dans la poche du manteau.",
    "Il ne reste qu'une pédale sur l'établi, la seconde est chez le peintre.",
    "Le ruban bleu du guidon est rangé dans la boîte à couture.",
  ],
  foule: [
    "La brocante remplit la rue et la foule avance dos à dos.",
    "Une file de clients sort du magasin et bloque le passage.",
    "Les enfants du quartier entourent l'établi pour voir les outils.",
  ],
  interdit: [
    "Le panneau « sens interdit » cloue la rue : il faut faire le tour.",
    "Le gardien refuse l'atelier à qui n'a pas signé la feuille.",
    "Le propriétaire ne prête pas la clef à qui n'est pas sur le bail.",
  ],
  meteo: [
    "Une averse noie l'établi dehors et rouille la chaîne neuve.",
    "Le vent soulève la bâche et la pose sur le vélo.",
    "La neige recouvre le trottoir et cache l'emplacement du vélo.",
  ],
  autorisation: [
    "Le responsable exige une signature du propriétaire avant de sortir le vélo.",
    "La mairie réclame un papier pour occuper le trottoir.",
    "Le père de l'enfant veut vérifier que le vélo freine bien.",
  ],
  temps: [
    "Il ne reste que vingt minutes avant la fin de la journée d'emprunt.",
    "Minuit approche et la règle dit qu'il doit repartir avant le dernier coup.",
    "Le magasin ferme dans une heure, et la réparation en demande deux.",
  ],
};

/** Chemin du JSON livré (à côté du code : `data/` est ignoré par git). */
export function bankPath(): string {
  return fileURLToPath(new URL("./obstacles.json", import.meta.url));
}

function asBank(raw: any): Obstacle[] | null {
  const types = raw?.types ?? raw;
  if (!types || typeof types !== "object") return null;
  const out: Obstacle[] = [];
  for (const [type, list] of Object.entries(types)) {
    if (!Array.isArray(list)) continue;
    for (const f of list) {
      const formulation = String(f || "").trim();
      if (formulation) out.push({ type, formulation });
    }
  }
  return out.length ? out : null;
}

/**
 * Lit la banque du JSON. Fichier absent, JSON cassé, structure inattendue :
 * on revient à la banque interne, sans exception (le serveur doit démarrer).
 */
export function loadBank(): Obstacle[] {
  try {
    const raw = JSON.parse(readFileSync(bankPath(), "utf8"));
    return asBank(raw) ?? bankFromBase();
  } catch {
    return bankFromBase();
  }
}

function bankFromBase(): Obstacle[] {
  const out: Obstacle[] = [];
  for (const type of OBSTACLE_TYPES) {
    for (const formulation of BASE[type] || []) out.push({ type, formulation });
  }
  return out;
}

/** Générateur déterministe (mulberry32) : même graine, même tirage. */
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function shuffle<T>(list: T[], rnd: () => number): T[] {
  const out = list.slice();
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/**
 * Tire `n` obstacles : types variés si possible, jamais deux fois la même
 * formulation, et aucune formulation déjà utilisée (`avoid`).
 */
export function pickObstacles(
  n: number,
  opts: { types?: string[]; avoid?: string[]; seed?: number } = {},
): Obstacle[] {
  const wanted = Math.max(0, Math.floor(n));
  if (!wanted) return [];
  const bank = loadBank();
  const avoid = new Set((opts.avoid || []).map((a) => String(a).trim().toLowerCase()));
  const types = (opts.types && opts.types.length ? opts.types : [...OBSTACLE_TYPES]).slice();
  const rnd = mulberry32(opts.seed ?? (Date.now() % 2147483647));

  // Le tourniquet de types passe avant le remplissage : deux obstacles de suite
  // du même type se ressemblent trop à l'image.
  const typeOrder = shuffle(types, rnd);
  const byType = new Map<string, string[]>();
  for (const type of typeOrder) {
    byType.set(
      type,
      shuffle(
        bank.filter((o) => o.type === type && !avoid.has(o.formulation.toLowerCase())).map((o) => o.formulation),
        rnd,
      ),
    );
  }

  const chosen: Obstacle[] = [];
  const used = new Set<string>();
  // 1) un obstacle par type, dans l'ordre tiré
  for (const type of typeOrder) {
    if (chosen.length >= wanted) break;
    const list = byType.get(type) || [];
    const f = list.shift();
    if (f && !used.has(f)) {
      chosen.push({ type, formulation: f });
      used.add(f);
    }
  }
  // 2) puis on complète dans les types qui ont encore des formulations
  while (chosen.length < wanted) {
    let progressed = false;
    for (const type of typeOrder) {
      if (chosen.length >= wanted) break;
      const list = byType.get(type) || [];
      const f = list.shift();
      if (f && !used.has(f)) {
        chosen.push({ type, formulation: f });
        used.add(f);
        progressed = true;
      }
    }
    if (!progressed) break; // plus rien de disponible : on n'invente pas
  }
  return chosen;
}

/**
 * Texte court pour le prompt du plan : les types et une seule formulation
 * chacun. La banque entière rendrait le prompt long et le modèle se noierait.
 */
export function obstaclesPrompt(): string {
  const bank = loadBank();
  const lines: string[] = [];
  for (const type of OBSTACLE_TYPES) {
    const first = bank.find((o) => o.type === type);
    lines.push(`- ${type} : ${first ? first.formulation : "à inventer, concrète et jouable"}`);
  }
  return [
    "Obstacles possibles (un seul par scène, concret, jouable à l'image). Choisis le type et écris ta phrase, sans recopier l'exemple :",
    ...lines,
  ].join("\n");
}
