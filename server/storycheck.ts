/**
 * Contrôle d'histoire avant la voix.
 *
 * `server/lexique_fr.txt` : les 50 000 mots les plus fréquents du français
 * parlé (sous-titres), un par ligne. Il sert de dictionnaire du français
 * courant : un mot absent de cette liste est un mot rare ou inventé, et le
 * spectateur bute dessus. Un nom propre (majuscule) et un mot du sujet sont
 * acceptés d'office.
 *
 * Une vidéo peut tenir la durée et rester hors sujet : le modèle gratuit écrit
 * volontiers quinze variantes du même gag. Ce module mesure trois choses sur le
 * script fini, sans appeler l'IA :
 *   1. le sujet est-il encore là (mot-clé du titre ou du personnage) ;
 *   2. une formule de 3 mots ou plus revient-elle trop souvent ;
 *   3. un lieu revient-il sans rien apporter de neuf ;
 *   4. les étiquettes de temps (MOIS 3, JOUR 12) suivent-elles la narration.
 * Les problèmes trouvés servent de consignes à une régénération ciblée.
 */

import { readFileSync } from "node:fs";

/** Les six temps imposés, dans cet ordre. */
export const BEATS: { id: string; label: string; mission: string }[] = [
  { id: "a", label: "RETOUR", mission: "le revenant apparaît dans le quartier" },
  { id: "b", label: "SES 24 H", mission: "ce qu'il fait pendant son jour" },
  { id: "c", label: "PROBLÈME CAUSÉ", mission: "une conséquence concrète pour le héros ou le quartier" },
  { id: "d", label: "TENTATIVE", mission: "le héros essaie de résoudre le problème" },
  { id: "e", label: "DÉPART", mission: "le revenant repart quand les 24 h finissent" },
  { id: "f", label: "CHUTE", mission: "une dernière image qui répond à l'accroche" },
];

/** Les trois tons autorisés. */
export const TONES = ["drôle", "sérieux", "tendre"];

export type StoryPlan = {
  accroche?: string;
  escalades?: string[];
  retournement?: string;
  chute?: string;
  personnage?: string;
  element?: string;
  motsCles?: string[];
  /** Le revenant : même personnage visible du début à la fin. */
  revenant?: string;
  /** Les six temps résumés par l'agent Plan : a → f. */
  temps?: string[];
  /**
   * Ce que le revenant veut finir pendant ses 24 h. C'est le fil de
   * l'histoire : l'objectif ne change pas jusqu'à la chute.
   */
  objectif?: string;
  /**
   * L'objet de l'histoire, un seul pour tout le film (velo, lettre, cle).
   * Le rendu le montre dans les scènes qui le nomment.
   */
  objetCle?: string;
  /** Le découpage scène par scène posé par l'agent Plan (temps, ton, fait, cause, obstacle). */
  outline?: {
    temps: string;
    ton: string;
    fait: string;
    cause: string;
    obstacle?: string;
    /** Décor du moteur 3D (street, workshop, bakery…). */
    lieu?: string;
    /** aube, jour, soir ou nuit. */
    heure?: string;
    /** Objet nommé dans la scène. */
    objet?: string;
    /** Qui agit : revenant, heros ou tous. */
    qui?: string;
    /**
     * Le geste visible de la scène (reparer, pousser, frapper, rouler…).
     * Le moteur 3D le joue : sans lui, les personnages restent debout.
     */
    action?: string;
    /** La dernière scène porte ce drapeau : c'est l'image de fin. */
    fin?: boolean;
  }[];
};

type Scene = {
  narration?: string;
  text?: string;
  /** Temps de la structure : a, b, c, d, e ou f. */
  temps?: string;
  /** Ton de la scène : drôle, sérieux ou tendre. */
  ton?: string;
  /** Le fait neuf que la scène apporte. */
  fait?: string;
  /** Ce qui, dans la scène précédente, amène ce fait. */
  cause?: string;
  /** Le verbe visible de la scène (voir ACTION_IDS dans llm.ts). */
  action?: string;
};

export type StoryCheck = {
  ok: boolean;
  issues: string[];
  stats: {
    keywordScenes: number;
    total: number;
    keywordRatio: number;
    repeatedPhrases: string[];
    repeatedPlaces: string[];
    timeLabels: string[];
    beats: string[];
    tones: string[];
    revenantScenes: number;
    structure: string;
  };
};

/** Texte comparable : minuscules, sans accent, sans ponctuation. */
function norm(text: string): string {
  return String(text || "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9' ]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

const STOP = new Set(
  (
    "le la les un une des du de d au aux a et ou puis mais donc car que qui quoi dont ou " +
    "je tu il elle on nous vous ils elles me te se lui leur mon ma mes ton ta tes son sa ses " +
    "ce cet cette ces dans sur sous avec sans pour par vers chez est sont etait etre avoir ai as " +
    "plus moins tres trop encore deja tout tous toute toutes meme aussi comme si ne pas " +
    "sept huit six cinq quatre trois deux dix vingt cent moi toi chaque cette vers tous pendant quelqu quelque"
  ).split(/\s+/),
);

const words = (text: string): string[] =>
  norm(text)
    .split(" ")
    .filter(Boolean);

/** Le dictionnaire du français courant, chargé une seule fois. */
const LEXICON_PATH = new URL("./lexique_fr.txt", import.meta.url);
let LEXICON: Set<string> | null = null;
function lexicon(): Set<string> {
  if (LEXICON) return LEXICON;
  const set = new Set<string>();
  try {
    const raw = readFileSync(LEXICON_PATH, "utf8");
    for (const line of raw.split("\n")) {
      const w = line.trim().toLowerCase();
      if (!w) continue;
      set.add(w);
      // « négocie » et « negocie » sont le même mot pour le contrôle : le
      // texte est comparé sans accent.
      set.add(w.normalize("NFD").replace(/[\u0300-\u036f]/g, ""));
    }
  } catch {
    // sans dictionnaire, la règle se tait plutôt que d'inventer un défaut
  }
  LEXICON = set;
  return set;
}

/** Mots d'une phrase, sans apostrophes : « l'immeuble » donne « l » et « immeuble ». */
function plainWords(text: string): { w: string; cap: boolean }[] {
  const out: { w: string; cap: boolean }[] = [];
  for (const raw of String(text || "").split(/[^A-Za-zÀ-ÿ]+/)) {
    if (!raw || raw.length < 3) continue;
    const w = raw
      .toLowerCase()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "");
    if (!w) continue;
    out.push({ w, cap: raw.charAt(0) === raw.charAt(0).toUpperCase() });
  }
  return out;
}

/**
 * Le mot est-il courant ? La liste est faite de formes fléchies de sous-titres :
 * « chatouille » y est, « chatouillent » parfois non. On essaie donc les
 * terminaisons du français avant de condamner un mot.
 */
function knownWord(w: string, lex: Set<string>): boolean {
  if (lex.has(w)) return true;
  const SUFFIXES: [string, string[]][] = [
    ["ent", ["er", "re", ""]],
    ["es", ["er", "e", ""]],
    ["e", ["er", ""]],
    ["s", [""]],
    ["x", [""]],
    ["aient", ["er"]],
    ["ais", ["er"]],
    ["ait", ["er"]],
    ["ons", ["er"]],
    ["ez", ["er"]],
    ["ee", ["er", "e"]],
    ["ees", ["er", "e"]],
  ];
  for (const [suf, adds] of SUFFIXES) {
    if (!w.endsWith(suf)) continue;
    const base = w.slice(0, -suf.length);
    if (base.length < 3) continue;
    for (const add of adds) if (lex.has(base + add)) return true;
  }
  return false;
}

/** Les mots qui ne sont pas du français courant (hors noms propres et sujet). */
export function rareWords(text: string, allowed: Set<string> = new Set()): string[] {
  const lex = lexicon();
  if (!lex.size) return [];
  const out: string[] = [];
  for (const { w, cap } of plainWords(text)) {
    if (cap || allowed.has(w) || knownWord(w, lex)) continue;
    if (!out.includes(w)) out.push(w);
  }
  return out;
}

/**
 * Une fin de phrase de remplissage : la dernière proposition n'apporte ni un
 * mot du fait de la scène, ni un mot de la phrase elle-même. « … et la file lui
 * tend une biscotte avec un ruban » ajoute un ruban qui ne sert à rien.
 */
export function fillerEnding(scene: Scene): string {
  const text = String(scene.narration || "").trim();
  if (!text) return "";
  const parts = text
    .split(/[,;:—–]/)
    .map((s) => s.trim())
    .filter(Boolean);
  if (parts.length < 2) return "";
  const last = content(parts[parts.length - 1]);
  if (last.length < 2) return "";
  const fact = new Set(content(String(scene.fait || "")));
  const before = new Set(parts.slice(0, -1).flatMap((p) => content(p)));
  const linked = last.some((w) => fact.has(w) || before.has(w));
  return linked ? "" : parts[parts.length - 1];
}

const content = (text: string): string[] => words(text).filter((w) => w.length > 3 && !STOP.has(w));

/**
 * Radical d'un mot : « morts », « morte » et « mort » doivent compter ensemble,
 * sinon un texte qui parle du mort est vu comme hors sujet du mot « morts ».
 */
function stem(word: string): string {
  // quatre lettres suffisent : « mort », « morts », « morte » partagent « mort » ;
  // « quartier » et « quartiers » partagent « quar ».
  return word.length > 4 ? word.slice(0, 4) : word;
}

/** Une phrase contient-elle un des mots-clés, à la flexion près ? */
function hasKey(hay: string, keys: string[]): boolean {
  const words = hay.split(" ");
  return keys.some((k) => {
    const s = stem(k);
    return words.some((w) => w.startsWith(s));
  });
}

/** Mots-clés du sujet et du plan : ce qui doit rester présent d'une scène à l'autre. */
export function storyKeywords(topic: string, plan?: StoryPlan | null): string[] {
  const out = new Set<string>();
  for (const w of words(topic)) {
    if (w.length >= 4 && !STOP.has(w)) out.add(w);
  }
  const extra = [plan?.personnage, plan?.element, ...(plan?.motsCles || [])].filter(Boolean) as string[];
  for (const e of extra) {
    for (const w of words(e)) if (w.length >= 4 && !STOP.has(w)) out.add(w);
  }
  return [...out];
}

/** Lieux qu'un décor peut montrer : on s'en sert pour repérer les retours. */
const PLACES = [
  "marche", "parc", "bus", "ecole", "boulangerie", "lavoir", "laverie", "couloir", "mairie",
  "cuisine", "sous-sol", "escalier", "gare", "rue", "magasin", "pharmacie", "poste", "toit",
  "cave", "atelier", "chambre", "salon", "jardin", "plage", "foret", "cinema", "restaurant",
  "hopital", "bibliotheque", "piscine", "parking", "ascenseur", "balcon", "grenier", "cour",
];

const TIME_LABEL = /\b(mois|jour|jours|an|ans|annee|annees|semaine|semaines)\s+(\d{1,3})\b/i;

/**
 * Lit le temps d'une scène : « a », « A. RETOUR », « retour », « 24 h »…
 * Une scène sans temps lisible ne compte pas dans l'ordre.
 */
function beatOf(value: string): string {
  const s = norm(value);
  if (!s) return "";
  const first = s.charAt(0);
  if (first >= "a" && first <= "f" && (s.length === 1 || !/[a-z0-9]/.test(s.charAt(1)) || s.startsWith("a ") || s.startsWith("b ") || s.startsWith("c ") || s.startsWith("d ") || s.startsWith("e ") || s.startsWith("f "))) {
    return first;
  }
  if (/retour|appar|arriv/.test(s)) return "a";
  if (/24|journee|journee|fait|vie/.test(s)) return "b";
  if (/probleme|cause|consequence/.test(s)) return "c";
  if (/tentative|essaie|essaie|essai|resolution/.test(s)) return "d";
  if (/depart|repart|adieu/.test(s)) return "e";
  if (/chute|fin|derniere/.test(s)) return "f";
  return "";
}

/** Lit le ton d'une scène, au plus près des trois tons autorisés. */
function toneOf(value: string): string {
  const s = norm(value);
  if (/drole|drôle|comique|leger|absurde|gag|rire|humour/.test(s)) return "drôle";
  if (/serieux|grave|drame|tension|enjeu|sombre|dramatique/.test(s)) return "sérieux";
  if (/tendre|touch|emouv|emotion|doux|triste|melancol/.test(s)) return "tendre";
  return "";
}

/** Mots pleins d'un champ libre (fait, cause). */
function fieldWords(text: string): string[] {
  return content(text);
}

/** Repères de temps à l'écran, dans l'ordre des scènes. */
export function timeLabels(scenes: Scene[]): { scene: number; label: string; unit: string; n: number }[] {
  const out: { scene: number; label: string; unit: string; n: number }[] = [];
  scenes.forEach((s, i) => {
    const m = TIME_LABEL.exec(norm(`${s.text || ""} ${s.narration || ""}`));
    if (m) out.push({ scene: i, label: `${m[1].toUpperCase()} ${m[2]}`, unit: m[1].toLowerCase(), n: Number(m[2]) });
  });
  return out;
}

/**
 * Retire les étiquettes de temps qui ne suivent pas la narration (la dernière
 * ressource : une histoire qui saute du MOIS 7 au MOIS 3 perd ses étiquettes
 * plutôt que de mentir à l'écran).
 */
export function repairTimeLabels<T extends Scene>(scenes: T[]): { scenes: T[]; removed: number } {
  const labels = timeLabels(scenes);
  let broken = false;
  for (let i = 1; i < labels.length; i++) if (labels[i].n <= labels[i - 1].n) broken = true;
  if (!broken || labels.length < 2) return { scenes, removed: 0 };
  let removed = 0;
  const out = scenes.map((s) => {
    const text = String(s.text || "");
    if (!TIME_LABEL.test(norm(text))) return s;
    removed++;
    const cleaned = text
      .replace(/\b(mois|jour|jours|an|ans|année|années|semaine|semaines)\s*\d{1,3}\b/gi, "")
      .replace(/^[\s:.,–—-]+|[\s:.,–—-]+$/g, "")
      .trim();
    return { ...s, text: cleaned };
  });
  return { scenes: out, removed };
}

/**
 * Applique les quatre règles. `issues` est vide quand tout va bien ; sinon ce
 * sont des consignes lisibles que `buildFixPrompt` sait envoyer au modèle.
 */
export function checkStory(script: { title?: string; scenes: Scene[] }, topic: string, plan?: StoryPlan | null): StoryCheck {
  const scenes = script.scenes || [];
  const total = scenes.length;
  const issues: string[] = [];

  // 1. Le sujet reste présent.
  const keys = storyKeywords(topic, plan);
  const hay = scenes.map((s) => norm(s.narration || ""));
  const withKey = hay.filter((h) => hasKey(h, keys)).length;
  const ratio = total ? withKey / total : 0;
  if (total >= 6 && ratio < 0.6) {
    issues.push(
      `Le sujet a disparu : seulement ${withKey} scènes sur ${total} parlent encore du titre. ` +
        `Garde un mot du sujet (${keys.slice(0, 6).join(", ")}) et le personnage récurrent dans au moins 60 % des scènes.`,
    );
  }

  // 1 ter. LE SUJET IMPOSÉ, mot pour mot. Le plan peut proposer des mots-clés,
  // mais il ne doit pas remplacer le sujet : on mesure aussi la part de scènes
  // qui reprennent un mot du sujet lui-même. Sans cette règle, le modèle
  // glissait d'un sujet (« chacun revient des morts 24 h ») vers un autre
  // (« il me vole mes affaires ») et le contrôle validait son propre détour.
  const topicKeys = storyKeywords(topic, null);
  if (total >= 6 && topicKeys.length >= 2) {
    const topicScenes = hay.filter((h) => hasKey(h, topicKeys)).length;
    if (topicScenes / total < 0.6) {
      issues.push(
        `Le sujet imposé n'est plus dans le texte : ${topicScenes} scènes sur ${total} reprennent un mot du sujet ` +
          `(${topicKeys.slice(0, 6).join(", ")}). Reprends ces mots dans au moins 60 % des scènes.`,
      );
    }
  }

  // 1 quater. Une durée écrite dans le sujet (« 24 h ») est la fenêtre de
  // l'histoire : elle doit revenir, sinon le spectateur oublie la règle.
  if (/\b(24|vingt[- ]quatre)\s*(h\b|heures)/i.test(String(topic || ""))) {
    // « 24 h » et « 24 heures » comptent pareil : le sujet écrit « 24 h ».
    const durScenes = hay.filter(
      (h) => /(\b24\b|vingt[- ]quatre)/.test(h) && /(heure|\bh\b)/.test(h),
    ).length;
    if (durScenes < 3) {
      issues.push(
        `Le sujet donne une durée (24 h) et seulement ${durScenes} scènes la rappellent. ` +
          `Montre au moins trois scènes dans cette fenêtre de vingt-quatre heures.`,
      );
    }
  }

  // 1 bis. Le personnage-clé du titre reste à l'écran : la moitié des scènes
  // au moins doit le nommer, sinon l'histoire parle d'autre chose.
  // « Moi, voisin du quartier » n'est pas un nom : le héros-narrateur n'a pas
  // à être nommé dans la moitié des scènes, c'est le revenant qui compte.
  const genericHero = /^(moi|je|le heros|le narrateur|un habitant|quelqu)/.test(norm(plan?.personnage || ""));
  if (plan?.personnage && !genericHero) {
    const who = words(plan.personnage).filter((w) => w.length > 3 && !STOP.has(w));
    if (who.length) {
      const seen = hay.filter((h) => hasKey(h, who)).length;
      if (total >= 6 && seen / total < 0.5) {
        issues.push(
          `Le personnage-clé « ${plan.personnage} » n'apparaît que dans ${seen} scènes sur ${total}. ` +
            `Il doit être nommé dans au moins la moitié des scènes, et chaque gag tourne autour de lui.`,
        );
      }
    }
  }

  // 0. LA STRUCTURE IMPOSÉE : six temps, dans l'ordre, un fait neuf et une
  // cause par scène, un revenant visible, un ton qui alterne. C'est le contrat
  // de la demande : sans ces champs, le plan n'est pas suivi et l'histoire
  // part dans une saynète.
  const beats = scenes.map((s) => beatOf(String(s.temps || "")));
  const order = BEATS.map((b) => b.id);
  const missingBeats = order.filter((id) => !beats.includes(id));
  const seq = beats.filter((b) => b);
  let beatBack = false;
  let lastBeat = -1;
  for (const b of seq) {
    const k = order.indexOf(b);
    if (k < lastBeat) beatBack = true;
    lastBeat = Math.max(lastBeat, k);
  }
  const untagged = beats.filter((b) => !b).length;
  const structure: string[] = [];
  if (untagged) {
    issues.push(
      `${untagged} scène(s) sur ${total} n'ont pas de temps de structure. Donne à chaque scène son temps : ` +
        `a RETOUR, b SES 24 H, c PROBLÈME CAUSÉ, d TENTATIVE, e DÉPART, f CHUTE (champ « temps »).`,
    );
  }
  if (missingBeats.length) {
    issues.push(
      `Il manque ${missingBeats.length} temps de la structure (${missingBeats.join(", ")}). ` +
        `Les six temps doivent être joués : retour, ses 24 h, problème causé, tentative, départ, chute.`,
    );
  }
  if (beatBack) {
    issues.push(
      `Les temps ne sont pas dans l'ordre (${seq.join(" → ")}). L'ordre imposé est a → b → c → d → e → f : ` +
        `le retour d'abord, la chute à la fin.`,
    );
  }
  // Chaque scène a un fait neuf et une cause lisible.
  const noFact = scenes.filter((s) => fieldWords(String(s.fait || "")).length < 2).length;
  const noCause = scenes.filter((s) => fieldWords(String(s.cause || "")).length < 2).length;
  if (noFact) {
    issues.push(
      `${noFact} scène(s) n'ont pas de « fait » (le fait neuf de la scène). ` +
        `Donne à chaque scène le fait qu'elle apporte, différent de celui de la scène d'avant.`,
    );
  }
  if (noCause) {
    issues.push(
      `${noCause} scène(s) n'ont pas de « cause » (ce qui, dans la scène d'avant, l'amène). ` +
        `Écris pour chaque scène le lien concret avec la précédente.`,
    );
  }
  // La cause reprend un mot de la scène précédente : la chaîne se lit.
  let looseCause = 0;
  for (let i = 1; i < scenes.length; i++) {
    const before = new Set([
      ...content(String(scenes[i - 1].narration || "")),
      ...content(String(scenes[i - 1].fait || "")),
      ...content(String(scenes[i - 1].cause || "")),
    ]);
    const cause = content(String(scenes[i].cause || ""));
    if (cause.length && !cause.some((w) => before.has(w))) looseCause++;
  }
  if (looseCause > Math.floor(total * 0.3)) {
    issues.push(
      `${looseCause} causes ne reprennent rien de la scène précédente : l'histoire saute d'une saynète à l'autre. ` +
        `Chaque cause doit citer un objet, un geste ou un mot de la scène d'avant.`,
    );
  }
  // Le revenant : nommé ou montré dans au moins 60 % des scènes.
  const rev = String(plan?.revenant || "").trim();
  const revKeys = rev ? words(rev).filter((w) => w.length > 3 && !STOP.has(w)) : [];
  const ghostWord = /\b(morts?|mortes?|fantomes?|fantome|esprits?|revenants?|spectres?|apparitions?)\b/;
  const revenantScenes = hay.filter((h) => (revKeys.length && hasKey(h, revKeys)) || ghostWord.test(h)).length;
  if (total >= 6 && revenantScenes / total < 0.6) {
    issues.push(
      `Le revenant n'apparaît que dans ${revenantScenes} scènes sur ${total}. ` +
        `Nomme-le ou montre-le dans au moins 60 % des scènes${rev ? ` (« ${rev} »)` : ""} : c'est le sujet.`,
    );
  }
  // Le ton alterne : pas plus de trois scènes de suite au même ton.
  const tones = scenes.map((s) => toneOf(String(s.ton || "")));
  const noTone = tones.filter((t) => !t).length;
  if (noTone) {
    issues.push(
      `${noTone} scène(s) n'ont pas de ton. Donne à chaque scène « drôle », « sérieux » ou « tendre » : ` +
        `un gag dans les 24 h et la tentative, un ton grave ou touchant au problème, au départ et à la chute.`,
    );
  }
  let run = 1;
  let longest = 1;
  for (let i = 1; i < tones.length; i++) {
    if (tones[i] && tones[i] === tones[i - 1]) run++;
    else run = 1;
    longest = Math.max(longest, run);
  }
  const usedTones = new Set(tones.filter(Boolean));
  if (longest > 3) {
    issues.push(
      `${longest} scènes de suite gardent le même ton. Alterne : pas plus de trois scènes au même ton, ` +
        `et place les gags dans les 24 h et la tentative, le sérieux ou le tendre au problème et au départ.`,
    );
  }
  if (total >= 6 && usedTones.size < 2) {
    issues.push("Le film garde un seul ton du début à la fin. Varie : drôle quand c'est drôle, sérieux ou tendre quand il le faut.");
  }

  // 1 quinquies. Le français courant, et une fin de phrase qui sert.
  // Le modèle gratuit glisse des mots rares (« caquette », « pupitre ») et
  // ferme ses phrases par une clause décorative qui n'ajoute aucun fait.
  const lexiconAllowed = new Set<string>([...topicKeys, ...keys].map((w) => norm(w)));
  const rare: string[] = [];
  scenes.forEach((s, i) => {
    for (const w of rareWords(String(s.narration || ""), lexiconAllowed)) {
      rare.push(`${w} (scène ${i + 1})`);
    }
  });
  if (rare.length) {
    issues.push(
      `Mots hors du français courant : ${rare.slice(0, 6).join(", ")}. ` +
        `Le spectateur doit comprendre chaque mot du premier coup : remplace-les par des mots simples.`,
    );
  }
  const filler = scenes
    .map((s, i) => ({ i, end: fillerEnding(s) }))
    .filter((f) => f.end);
  if (filler.length) {
    issues.push(
      `Fin de phrase de remplissage : ${filler.slice(0, 4).map((f) => `« ${f.end} » (scène ${f.i + 1})`).join(", ")}. ` +
        `La fin d'une phrase ajoute un fait utile (un objet, un geste, un chiffre lié au fait de la scène), jamais une clause décorative.`,
    );
  }

  // 2. Aucune formule de 3 mots ou plus dans plus de 3 scènes.
  const counts = new Map<string, Set<number>>();
  hay.forEach((h, i) => {
    const ws = words(h);
    for (let n = 3; n <= 5; n++) {
      for (let j = 0; j + n <= ws.length; j++) {
        const gram = ws.slice(j, j + n).join(" ");
        // une formule 100 % mots vides n'est pas une formule
        if (gram.split(" ").every((w) => STOP.has(w))) continue;
        if (!counts.has(gram)) counts.set(gram, new Set());
        counts.get(gram)!.add(i);
      }
    }
  });
  // La phrase du sujet elle-même (« le voisin mort ») n'est pas du remplissage :
  // le héros doit pouvoir la répéter. Seules les formules qui ne sont pas faites
  // uniquement de mots du titre comptent comme répétition à corriger.
  const keySet = new Set(keys.map(stem));
  // La durée écrite dans le sujet (« vingt-quatre heures ») est la fenêtre de
  // l'histoire : elle DOIT revenir (règle 1 quater), donc elle n'est pas une
  // formule de remplissage.
  const isDurationPhrase = (gram: string) => /^(24|vingt) (quatre )?heures?$/.test(gram);
  const isSubjectPhrase = (gram: string) => {
    // Une formule qui nomme le personnage du titre (« le mort pâle ») n'est pas
    // du remplissage : c'est le sujet. On l'accepte dès qu'elle contient un mot
    // du sujet ; une formule vide (« sept pièces ») reste signalée.
    const full = gram.split(" ").filter((w) => !STOP.has(w) && w.length > 3);
    return full.length > 0 && full.some((w) => keySet.has(stem(w)));
  };
  const repeated = [...counts.entries()]
    .filter(([gram, set]) => set.size > 3 && !isSubjectPhrase(gram) && !isDurationPhrase(gram))
    .sort((a, b) => b[1].size - a[1].size)
    .map(([gram, set]) => `${gram} (${set.size} scènes)`);
  if (repeated.length) {
    issues.push(
      `Formule répétée : « ${repeated[0].replace(/ \(\d+ scènes\)$/, "")} » revient dans ` +
        `${repeated[0].match(/\((\d+) scènes\)/)?.[1]} scènes. Réécris ces scènes avec un fait neuf, pas la même phrase.`,
    );
  }

  // 2 bis. Une scène qui rejoue la même saynète avec un autre objet ne fait pas
  // avancer l'histoire. On compare les mots pleins de chaque scène, sans les
  // mots du sujet (ils doivent revenir) : au-delà de 70 % de recouvrement,
  // c'est un doublon.
  const isTopicWord = (w: string) => keySet.has(stem(w));
  const seen = hay.map((h) => new Set(content(h).filter((w) => !isTopicWord(w))));
  const dupes: string[] = [];
  for (let j = 1; j < seen.length; j++) {
    for (let i = 0; i < j; i++) {
      const a = seen[i];
      const b = seen[j];
      const small = Math.min(a.size, b.size);
      if (small < 2) continue;
      let common = 0;
      for (const w of b) if (a.has(w)) common++;
      if (common / small >= 0.7) {
        dupes.push(`scènes ${i + 1} et ${j + 1}`);
        break;
      }
    }
  }
  if (dupes.length) {
    issues.push(
      `Scènes qui rejouent la même saynète : ${dupes.slice(0, 3).join(", ")}. ` +
        `Chaque scène doit apporter un fait nouveau qui découle de la précédente, pas la même action avec un autre objet.`,
    );
  }

  // 2 ter. Le décor suit le texte : la moitié au moins des scènes doit dire où
  // elle se passe. Sinon le moteur choisit un lieu que le spectateur n'a jamais
  // entendu, et l'image ne répond plus à la phrase.
  if (total >= 6) {
    const namedPlaces = hay.filter((h) => PLACES.some((p) => new RegExp(`\\b${p}\\b`).test(h))).length;
    if (namedPlaces / total < 0.6) {
      issues.push(
        `Seulement ${namedPlaces} scènes sur ${total} nomment leur lieu. Nomme le lieu dans la phrase ` +
          `(mairie, boulangerie, bus, parc) : le décor affiché doit être celui que le texte dit.`,
      );
    }
  }

  // 3. Un lieu ne revient pas sans progression.
  const placeScenes = new Map<string, number[]>();
  hay.forEach((h, i) => {
    for (const p of PLACES) {
      if (new RegExp(`\\b${p}\\b`).test(h)) {
        if (!placeScenes.has(p)) placeScenes.set(p, []);
        placeScenes.get(p)!.push(i);
      }
    }
  });
  const flatPlaces: string[] = [];
  // La rue tient cinq scènes au plus (c'est le décor par défaut), chaque autre
  // lieu trois au plus. Une histoire de 18 scènes tourne sinon en rond.
  const placeCap = (place: string) => (place === "rue" ? 5 : 3);
  for (const [place, list] of placeScenes) {
    if (list.length < 2) continue;
    if (list.length > placeCap(place)) {
      flatPlaces.push(`${place} (${list.length} scènes)`);
      issues.push(
        `Le lieu « ${place} » revient ${list.length} fois : ${placeCap(place)} scènes de ce lieu au maximum, ` +
          `et chaque retour doit apporter un fait neuf. Place les autres scènes dans un autre lieu nommé.`,
      );
      continue;
    }
    for (let k = 1; k < list.length; k++) {
      const before = new Set(list.slice(0, k).flatMap((i) => content(scenes[i].narration || "")));
      const now = content(scenes[list[k]].narration || "");
      const fresh = now.filter((w) => !before.has(w)).length;
      if (now.length && fresh / now.length < 0.4) {
        flatPlaces.push(`${place} (retour sans rien de neuf)`);
        issues.push(
          `Le lieu « ${place} » revient à la scène ${list[k] + 1} sans progression : il ne dit presque rien de neuf. ` +
            `Change de lieu ou ajoute un fait, un objet, un chiffre nouveau.`,
        );
        break;
      }
    }
  }

  // 4. Les étiquettes de temps suivent la narration.
  const labels = timeLabels(scenes);
  const labelSeq: string[] = [];
  if (labels.length >= 2) {
    let broken = false;
    for (let i = 1; i < labels.length; i++) if (labels[i].n <= labels[i - 1].n) broken = true;
    labelSeq.push(...labels.map((l) => `${l.label} (scène ${l.scene + 1})`));
    if (broken) {
      issues.push(
        `Les étiquettes de temps reculent (${labelSeq.join(", ")}). Elles doivent avancer avec l'histoire, ` +
          `dans l'ordre des scènes, ou disparaître.`,
      );
    }
  }

  return {
    ok: issues.length === 0,
    issues,
    stats: {
      keywordScenes: withKey,
      total,
      keywordRatio: total ? withKey / total : 0,
      repeatedPhrases: repeated,
      repeatedPlaces: flatPlaces,
      timeLabels: labelSeq,
      beats: seq,
      tones: tones.filter(Boolean),
      revenantScenes,
      structure: seq.join(" → "),
    },
  };
}
