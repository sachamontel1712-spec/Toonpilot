/**
 * Le studio des 5 agents.
 * Trois agents écrivent (angle, accroche, scénario), deux agents contrôlent
 * (algo/rétention et garde-fou marques). Les contrôles sont déterministes :
 * ils mesurent le script au lieu de le juger au feeling.
 *
 * Une vidéo doit dépasser 1 minute pour être monétisable : c'est la première
 * contrainte que l'agent Algo vérifie.
 */

export type AgentId = "angle" | "hook" | "plume" | "algo" | "garde";
export type AgentStatus = "ok" | "warn" | "fix";

export type AgentMeta = {
  id: AgentId;
  name: string;
  emoji: string;
  role: string;
  mission: string;
  kind: "ia" | "controle";
};

export type AgentRun = AgentMeta & {
  status: AgentStatus;
  score?: number;
  /** Ce que l'agent a produit ou constaté. */
  note: string;
  fixes: string[];
};

export const AGENTS: AgentMeta[] = [
  {
    id: "angle",
    name: "Agent Angle",
    emoji: "🎯",
    role: "trouve l'angle",
    mission: "Transforme un sujet vague en une promesse précise : un personnage, un lieu, un enjeu.",
    kind: "ia",
  },
  {
    id: "hook",
    name: "Agent Accroche",
    emoji: "🪝",
    role: "garde les 3 premières secondes",
    mission: "Écrit une accroche de 10 mots maximum : une règle du monde ou une question folle, jamais « salut ».",
    kind: "ia",
  },
  {
    id: "plume",
    name: "Agent Scénariste",
    emoji: "✍️",
    role: "écrit l'histoire",
    mission: "Déroule le script sur plus d'une minute : montée, chiffre qui revient, retournement à 60 %, fin en question.",
    kind: "ia",
  },
  {
    id: "algo",
    name: "Agent Algo",
    emoji: "📈",
    role: "rétention + SEO",
    mission: "Mesure la durée monétisable, le rythme, les relances, la boucle, le titre, la description et les hashtags.",
    kind: "controle",
  },
  {
    id: "garde",
    name: "Agent Garde-fou",
    emoji: "🛡️",
    role: "marques et cohérence",
    mission: "Supprime les marques, jeux et plateformes, et vérifie que les chiffres cités reviennent bien.",
    kind: "controle",
  },
];

export const WORDS_PER_SEC = 2.6;
export const MIN_MONETISABLE_SEC = 61;

/**
 * Débit réel de la voix Edge fr-homme, mesuré sur un MP4 rendu : 410 mots en
 * 97,4 s, soit 4,21 mots par seconde. C'est ce chiffre qui convertit un script
 * en secondes affichées, jamais une règle théorique.
 */
export const MOTS_PAR_SECONDE = 4.21;

/** Débit mesuré de la voix ElevenLabs George (nPcz) : 2,65 mots/s. */
export const MOTS_PAR_SECONDE_ELEVEN = 2.65;

/** La fenêtre de mots d'un film de 86 à 94 s pour Edge : 362 à 396 mots. */
export const MIN_MOTS = 362;
export const MAX_MOTS = 396;

/** Fenêtres de durée (secondes) : Edge 86-94 s ; ElevenLabs 85-94 s (225-250 mots). */
export const FENETRE_EDGE_SEC = { min: 86, max: 94 };
export const FENETRE_ELEVEN_SEC = { min: 85, max: 94 };
export const MIN_MOTS_ELEVEN = 225;
export const MAX_MOTS_ELEVEN = 250;

export type RythmeVoix = {
  voiceId: string;
  provider: "edge" | "eleven";
  motsParSeconde: number;
  minSecondes: number;
  maxSecondes: number;
  minMots: number;
  maxMots: number;
  cibleMots: number;
  minSceneMots: number;
  maxSceneMots: number;
};

/**
 * Série 22 : le rythme dépend de la voix choisie.
 * Edge fr-homme : 4,21 mots/s, fenêtre 362-396 mots (86-94 s).
 * ElevenLabs George : 2,65 mots/s, fenêtre 225-250 mots (85-94 s).
 */
export function rythmeDepuisVoix(voiceId = "fr-homme", targetSeconds = 90): RythmeVoix {
  const id = String(voiceId || "").trim() || "fr-homme";
  const eleven = /^eleven/i.test(id);
  const mps = eleven ? MOTS_PAR_SECONDE_ELEVEN : MOTS_PAR_SECONDE;
  const f = eleven ? FENETRE_ELEVEN_SEC : FENETRE_EDGE_SEC;
  const minMots = eleven ? MIN_MOTS_ELEVEN : MIN_MOTS;
  const maxMots = eleven ? MAX_MOTS_ELEVEN : MAX_MOTS;
  const cibleMots = Math.max(minMots, Math.min(maxMots, Math.round(Number(targetSeconds || 90) * mps)));
  return {
    voiceId: id,
    provider: eleven ? "eleven" : "edge",
    motsParSeconde: mps,
    minSecondes: f.min,
    maxSecondes: f.max,
    minMots,
    maxMots,
    cibleMots,
    minSceneMots: eleven ? 9 : 15,
    maxSceneMots: eleven ? 18 : 28,
  };
}

const debit = (rythme?: RythmeVoix | number): number => {
  if (typeof rythme === "number" && Number.isFinite(rythme) && rythme > 0) return rythme;
  if (rythme && typeof rythme === "object" && Number.isFinite(rythme.motsParSeconde) && rythme.motsParSeconde > 0) {
    return rythme.motsParSeconde;
  }
  return MOTS_PAR_SECONDE;
};

/** Les secondes que dure un texte de `mots` mots, arrondies. */
export function secondesDeMots(mots: number, rythme?: RythmeVoix | number): number {
  return Math.round(Number(mots || 0) / debit(rythme));
}

/** Les mots qu'il faut pour tenir `secondes` secondes. */
export function motsPourSecondes(secondes: number, rythme?: RythmeVoix | number): number {
  return Math.round(Number(secondes || 0) * debit(rythme));
}

/** Le nombre de mots d'une narration. */
export function compterMots(texte: string): number {
  return String(texte || "").split(/\s+/).filter(Boolean).length;
}

const INTRO_SEC = 1.4;
const GAP_SEC = 0.3;

const BANNED_TAGS = ["#fyp", "#foryou", "#foryoupage", "#viral", "#pourtoi"];

export function words(text: string): string[] {
  return String(text || "")
    .trim()
    .split(/\s+/)
    .filter(Boolean);
}

export function wordCount(text: string): number {
  return words(text).length;
}

/** Mots pleins, sans accents : sert à vérifier que la fin renvoie bien à l'accroche. */
function contentWords(text: string): string[] {
  return String(text || "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .split(/[^a-z0-9']+/)
    .filter((w) => w.length > 3);
}

/** Durée estimée d'une vidéo (mêmes règles que le moteur de rendu). */
export function estimateSeconds(scenes: { narration: string }[]): number {
  if (!scenes?.length) return 0;
  const speech = scenes.reduce((n, s) => n + Math.max(1.8, wordCount(s.narration) / WORDS_PER_SEC + 0.5), 0);
  return Math.round(speech + scenes.length * GAP_SEC + INTRO_SEC);
}

/**
 * Combien de scènes et de mots pour tenir une durée cible. Des scènes courtes
 * (une idée, 14 à 20 mots) tiennent mieux l'attention que 13 scènes de 28 mots.
 * Chaque scène coûte en plus le silence rogné à ses deux bouts : à 18 scènes il
 * faut donc viser le haut de la fourchette (20 mots) pour tenir 90 s.
 */
export function sceneBudget(targetSeconds: number) {
  const target = Math.max(60, Math.min(95, Math.round(targetSeconds || 90)));
  // Mesures : quand on demande 22 mots par scène, le modèle en écrit 15 à 16.
  // Il écrit environ 77 % de la demande. 23 demandés × 18 scènes donnent donc
  // ~325 mots, soit 90 s de voix : une première passe dans la cible, sans
  // rallonge (les rallonges de l'IA dépassent souvent de 10 s).
  const sceneCount = Math.max(12, Math.min(20, Math.round(target / 5)));
  const wordsPerScene = 23;
  return { target, sceneCount, wordsPerScene, totalWords: sceneCount * wordsPerScene };
}

/* ---------------- Agent Algo : rétention + SEO ---------------- */

export type AlgoAudit = {
  score: number;
  note: string;
  fixes: string[];
  seconds: number;
  scenes: number;
};

const CLICHE_START = /^(salut|hey|coucou|bonjour|aujourd'hui|dans cette video|dans cette vidéo|bienvenue)/i;

/** Tournures qui tuent une accroche : elles annoncent qu'il ne se passe rien. */
const HOOK_DEAD =
  /\b(rien ne (bouge|change|se passe|s'?est pass\u00e9)|ne se passe rien|comme d'habitude|regarde ailleurs|tout va bien|rien d'?anormal|personne ne (remarque|s'?en aper\u00e7oit))/i;

export function auditAlgo(input: {
  title: string;
  hook: string;
  caption: string;
  hashtags: string[];
  scenes: { narration: string; text?: string; mood?: string }[];
  targetSeconds?: number;
  estimatedSeconds?: number;
}): AlgoAudit {
  const fixes: string[] = [];
  const scenes = input.scenes || [];
  const n = scenes.length || 1;
  const seconds = input.estimatedSeconds || estimateSeconds(scenes);
  const texts = scenes.map((s) => String(s.text || "").trim());
  let score = 0;

  // 1. Durée monétisable (30 pts) — le critère n°1.
  if (seconds >= MIN_MONETISABLE_SEC) score += 30;
  else {
    score += Math.max(0, Math.round((30 * seconds) / MIN_MONETISABLE_SEC));
    const missingWords = Math.ceil((MIN_MONETISABLE_SEC - seconds) * WORDS_PER_SEC);
    fixes.push(
      `Trop court pour être monétisable (${seconds} s). Ajoute ~${missingWords} mots, soit ${Math.max(
        1,
        Math.ceil(missingWords / 14)
      )} scène(s) de plus.`
    );
  }

  // 1 bis. Format fixe : toutes les vidéos visent 1 min 30. En dessous de 80 s,
  // le script est rallongé avant publication (une seule réécriture, pas de boucle).
  if (seconds >= MIN_MONETISABLE_SEC && seconds < 80) {
    score -= 8;
    fixes.push(
      `Format 1 min 30 : la vidéo ferait ${seconds} s. Ajoute ~${Math.ceil(
        (90 - seconds) * WORDS_PER_SEC
      )} mots pour tenir 1 min 30.`
    );
  }

  // 2. Accroche (20 pts) : 10 mots max, aucun cliché de début.
  const hookWords = wordCount(input.hook || scenes[0]?.narration || "");
  const hookText = wordCount(texts[0] || "");
  let hookPts = hookWords > 0 && hookWords <= 10 ? 12 : hookWords <= 13 ? 7 : 2;
  if (CLICHE_START.test(String(input.hook || scenes[0]?.narration || "").trim())) {
    hookPts = Math.max(0, hookPts - 6);
    fixes.push("L'accroche commence par un mot creux (salut / aujourd'hui) : attaque directement sur le fait étrange.");
  }
  if (hookText >= 1 && hookText <= 4) hookPts += 8;
  else if (hookText === 0) fixes.push("La scène 1 n'a pas de texte à l'écran : mets 1 à 4 mots.");
  else fixes.push(`Le texte de la scène 1 fait ${hookText} mots : réduis à 4 maximum.`);
  score += Math.min(20, hookPts);

  // 2 bis. Les deux premières scènes doivent accrocher : annoncer qu'il ne se
  // passe rien est le meilleur moyen de faire partir le spectateur.
  const flat = scenes.slice(0, 2).find((s) => s && HOOK_DEAD.test(String(s.narration || "")));
  if (flat) {
    score -= 12;
    fixes.push(
      `« ${flat.narration} » désamorce l'accroche : dis ce qui arrive au personnage, pas ce qui n'arrive pas.`
    );
  }

  // 3. Rythme (15 pts) : aucune scène trop courte ni trop longue (la scène 1 est jugée avec l'accroche).
  const body = scenes.slice(1);
  const inRange = body.filter((s) => {
    const w = wordCount(s.narration);
    return w >= 8 && w <= 22;
  }).length;
  score += Math.round((15 * inRange) / Math.max(1, body.length));
  const bad = body
    .map((s, i) => ({ i: i + 1, w: wordCount(s.narration) }))
    .filter((x) => x.w < 8 || x.w > 22)
    .slice(0, 3);
  if (bad.length)
    fixes.push(
      `Rythme irrégulier : ${bad.map((b) => `scène ${b.i + 1} (${b.w} mots)`).join(", ")} — vise 12 à 16 mots par scène.`
    );

  // 3 bis. Répétition (0 pt, malus) : deux scènes qui racontent la même chose
  // arrêtent la vidéo. On compare les mots pleins des quatre scènes voisines.
  const twins: string[] = [];
  for (let i = 1; i < scenes.length; i++) {
    for (let j = 0; j < i; j++) {
      const norm = (t: string) => String(t || "").toLowerCase().replace(/\s+/g, " ").trim();
      const same = norm(scenes[j].narration) === norm(scenes[i].narration);
      const a = new Set(contentWords(scenes[j].narration));
      const b = new Set(contentWords(scenes[i].narration));
      let common = 0;
      for (const w of a) if (b.has(w)) common++;
      const ratio = a.size && b.size ? common / Math.min(a.size, b.size) : 0;
      if (same || (a.size >= 2 && b.size >= 2 && ratio >= 0.7)) {
        twins.push(`scènes ${j + 1} et ${i + 1}`);
        break;
      }
    }
  }
  if (twins.length) {
    score -= Math.min(12, twins.length * 6);
    fixes.push(
      `Scènes qui se répètent (${twins.slice(0, 3).join(", ")}) : chacune doit apporter un fait nouveau, pas reformuler la précédente.`
    );
  }

  // 4. Relances (10 pts) : le décor ou l'émotion doit changer régulièrement.
  const changes = scenes.filter((s, i) => (i > 0 ? s.mood !== scenes[i - 1].mood : true)).length;
  score += Math.round((10 * Math.min(1, changes / Math.max(3, n / 2.5))) * 1);
  if (changes < Math.max(3, n / 2.5))
    fixes.push("Trop d'images qui se ressemblent : change d'émotion ou de texte toutes les 2 scènes pour relancer l'attention.");

  // 5. Boucle de rewatch (10 pts) : la fin renvoie au début ou pose une question.
  const last = scenes[scenes.length - 1]?.narration || "";
  const hookSet = new Set(contentWords(input.hook || scenes[0]?.narration || ""));
  const loops = contentWords(last).some((w) => hookSet.has(w));
  const endsQuestion = /\?\s*$/.test(last.trim());
  if (loops) score += 5;
  else fixes.push("La fin ne renvoie pas à l'accroche : reprends un mot de la scène 1 pour créer une boucle.");
  if (endsQuestion) score += 5;
  else fixes.push("La dernière phrase ne pose pas de question : termine par une question au spectateur.");

  // 6. Commentaires (5 pts) : la description doit appeler une réponse.
  if (/\?/.test(input.caption || "")) score += 5;
  else fixes.push("La description ne pose aucune question : ajoute une question simple pour déclencher les commentaires.");

  // 7. Hashtags (5 pts) : 3 à 5, jamais les tags poubelle.
  const tags = (input.hashtags || []).filter(Boolean);
  const dirty = tags.filter((t) => BANNED_TAGS.includes(t.toLowerCase()));
  if (tags.length >= 3 && tags.length <= 5 && !dirty.length) score += 5;
  else if (dirty.length) fixes.push(`Retire les hashtags inutiles : ${dirty.join(" ")}.`);
  else fixes.push(`Il faut 3 à 5 hashtags (3 de niche + 2 de sujet), tu en as ${tags.length}.`);

  // 8. Titre (5 pts) : court, mais assez précis pour être cherché.
  const titleLen = (input.title || "").trim().length;
  if (titleLen >= 20 && titleLen <= 60) score += 5;
  else if (titleLen < 20) fixes.push("Titre trop vague : ajoute le détail concret que les gens taperont dans la recherche.");
  else fixes.push(`Titre trop long (${titleLen} caractères) : 60 maximum.`);

  score = Math.max(0, Math.min(100, Math.round(score)));
  return {
    score,
    seconds,
    scenes: n,
    fixes,
    note: `${seconds} s · ${n} scènes · ${score}/100`,
  };
}

/* ---------------- Agent Garde-fou ---------------- */

const BRANDS = [
  "roblox",
  "minecraft",
  "fortnite",
  "among us",
  "gta",
  "pubg",
  "free fire",
  "call of duty",
  "fifa",
  "pokemon",
  "mario",
  "zelda",
  "sonic",
  "tiktok",
  "youtube",
  "instagram",
  "snapchat",
  "discord",
  "twitch",
  "facebook",
  "whatsapp",
  "twitter",
  "netflix",
  "disney",
  "pixar",
  "marvel",
  "google",
  "apple",
  "iphone",
  "samsung",
  "coca",
  "mcdonald",
  "nike",
  "adidas",
  "chatgpt",
  "openai",
];

export type GardeAudit = {
  status: AgentStatus;
  note: string;
  fixes: string[];
};

export function auditGarde(input: {
  title: string;
  hook: string;
  caption: string;
  hashtags: string[];
  scenes: { narration: string; text?: string }[];
}): GardeAudit {
  const fixes: string[] = [];
  const blob = [
    input.title,
    input.hook,
    input.caption,
    ...(input.hashtags || []),
    ...(input.scenes || []).map((s) => `${s.narration} ${s.text || ""}`),
  ]
    .join(" ")
    .toLowerCase();

  const found = BRANDS.filter((b) => new RegExp(`(^|[^a-z])${b}([^a-z]|$)`).test(blob));
  for (const b of found) fixes.push(`Marque ou jeu cité (« ${b} ») : réécris la scène sans le nommer.`);

  const empty = (input.scenes || []).filter((s) => wordCount(s.narration) === 0).length;
  if (empty) fixes.push(`${empty} scène(s) sans narration : la voix n'aurait rien à lire.`);

  const dirty = (input.hashtags || []).filter((t) => BANNED_TAGS.includes(t.toLowerCase()));
  if (dirty.length) fixes.push(`Hashtags interdits : ${dirty.join(" ")}.`);

  // Le chiffre annoncé au début doit revenir : c'est la promesse de « La Recette ».
  const numbers: string[] = [];
  for (const s of input.scenes || []) {
    const m = String(s.narration).match(/\b\d{1,4}\b/g);
    if (m) numbers.push(...m);
  }
  const repeated = numbers.find((v) => numbers.filter((x) => x === v).length > 1);
  let status: AgentStatus = "ok";
  let note = "Aucune marque, aucune scène vide, chiffres cohérents.";

  if (numbers.length && !repeated) {
    status = "warn";
    note = `Le chiffre ${numbers[0]} n'apparaît qu'une fois : fais-le revenir au retournement.`;
    fixes.push(note);
  }
  if (found.length || empty || dirty.length) {
    status = "fix";
    note = `${fixes.length} correction(s) obligatoire(s) avant publication.`;
  }
  return { status, note, fixes };
}
