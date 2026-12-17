/**
 * Validation d'UNE scène, en code, sans IA.
 *
 * Pourquoi : avec un petit modèle, on demande une scène à la fois. Une seule
 * phrase peut rater (mot inventé, lieu qui n'existe pas dans le moteur, aucun
 * lien avec la scène d'avant). Cette fonction dit si la scène est bonne, et
 * pourquoi elle ne l'est pas : l'appelant ne régénère alors que la scène
 * fautive, au lieu de tout refaire. Elle est pure : pas de réseau, pas
 * d'horloge, pas de fichier.
 */

import { IDS_ANGLAIS } from "./decors";

export type SceneLike = {
  narration: string;
  temps?: string;
  fait?: string;
  cause?: string;
  lieu?: string;
  heure?: string;
  action?: string;
  objet?: string;
};

export type SceneContext = {
  /** Les décors qui existent vraiment dans le moteur 3D (SET_IDS). */
  lieux: string[];
  /** Les verbes que le moteur 3D sait jouer (ACTION_IDS). */
  actions: string[];
  /** Les objets du catalogue fermé (OBJET_IDS_SERVER). */
  objets?: string[];
  /** Mots acceptés d'office : noms propres, objets du sujet, mots du plan. */
  vocabulaire?: string[];
  /** Mots refusés, en plus de la liste par défaut (handicap, maladie…). */
  motsInterdits?: string[];
};

/** Longueur d'une phrase de scène, en mots. */
export const MIN_WORDS = 8;
export const MAX_WORDS = 45;

/** Plancher de mots par scène (hors chute, plafonnée à 12) : une scène plus
 *  courte n'a pas de fait, et le film tombe sous la cible de durée. */
export const MIN_SCENE_MOTS = 20;

/**
 * Une scène se découpe en 2 ou 3 phrases courtes, une image par phrase. Une
 * phrase de plus de 14 mots se perd à l'oral.
 */
export const MIN_PHRASES = 2;
export const MAX_PHRASES = 3;
export const MIN_PHRASE_WORDS = 5;
export const MAX_PHRASE_WORDS = 14;

/** Adjectifs de remplissage : ils sonnent bien et ne montrent rien. */
export const REMPLISSAGE = [
  "cruel",
  "cruelle",
  "cruels",
  "cruelles",
  "funeste",
  "funestes",
  "fatidique",
  "fatidiques",
  "sombre",
  "sombres",
  "glacial",
  "glaciale",
  "glaciaux",
  "terrifiant",
  "terrifiante",
  "interminable",
  "interminables",
  "glacé",
  "glacés",
  "glacée",
  "glacées",
  "amer",
  "amers",
  "amère",
  "amères",
  "cruellement",
  "intensément",
  "obstinément",
  "inexorable",
  "inexorables",
  "nerveusement",
  "fatal",
  "fatals",
  "fatale",
  "fatales",
];

/** Formules de remplissage : elles sonnent comme une histoire et ne montrent
 *  ni action ni conséquence. Refusées avec les adjectifs de remplissage. */
export const PHRASES_INTERDITES = [
  "sans succes",
  "sans aucun espoir",
  "la tension monte",
  "devient insupportable",
  "le silence",
];

/** Les phrases d'une scène, séparées sur la ponctuation forte. */
export function phrasesDe(narration: string): string[] {
  return String(narration || "")
    .split(/(?<=[.!?…])\s+/)
    .map((p) => p.trim())
    .filter(Boolean);
}

/**
 * Ce qu'un film ne montre pas, même quand le sujet parle de morts : le
 * handicap, la maladie et la violence graphique sont hors jeu. La liste est
 * courte et explicite, pour qu'une phrase refusée soit facile à corriger.
 */
const INTERDITS = [
  "handicap",
  "handicape",
  "handicapee",
  "infirme",
  "malade",
  "maladie",
  "cancer",
  "tumeur",
  "leucemie",
  "alzheimer",
  "suicide",
  "torture",
  "cadavre",
  "demenbre",
  "egorge",
  "decapite",
];

/** Les fins de phrase qui ne disent rien : elles ferment la scène sans fait. */
const FORMULES_CREUSES = [
  "et c'est ainsi que",
  "pour toujours",
  "sans un mot",
  "sans un bruit",
  "de plus",
  "n'en revient pas",
  "sous ses yeux",
  "comme par magie",
  "c'est la vie",
  "a jamais",
  "tout est bien qui finit bien",
  "et voila",
  "en un clin d'oeil",
];

const STOP = new Set(
  (
    "le la les un une des du de d au aux a et ou puis mais donc car que qui quoi dont " +
    "je tu il elle on nous vous ils elles me te se lui leur mon ma mes ton ta tes son sa ses " +
    "ce cet cette ces dans sur sous avec sans pour par vers chez est sont etait etre avoir ai as " +
    "plus moins tres trop encore deja tout tous toute toutes meme aussi comme si ne pas " +
    "moi toi chaque pendant quelqu quelque cela ceci celui celle y en"
  ).split(/\s+/),
);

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

/** Les mots d'un texte, ponctuation retirée. */
function tokens(text: string): string[] {
  return String(text || "")
    .split(/[^A-Za-zÀ-ÿ'’-]+/)
    .map((w) => w.replace(/^['’-]+|['’-]+$/g, ""))
    .filter(Boolean);
}

/** Mots pleins : ils portent le sens, et servent à mesurer le lien. */
function content(text: string): string[] {
  return norm(text)
    .split(" ")
    .map((w) => w.replace(/'/g, ""))
    .filter((w) => w.length > 3 && !STOP.has(w));
}

/** Radical court : « velo » et « velos » comptent ensemble. */
function stem(word: string): string {
  return word.length > 4 ? word.slice(0, 4) : word;
}

/**
 * Un mot qui ne ressemble pas à du français : aucune voyelle, quatre
 * consonnes de suite, majuscule au milieu d'un mot. C'est le signal d'un mot
 * inventé par le modèle (« blorfement », « xkrtt »), sans dictionnaire lourd.
 */
export function looksInvented(raw: string): boolean {
  const w = raw.normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  if (w.length < 4) return false;
  if (!/[aeiouy]/.test(w.toLowerCase())) return true;
  if (/[bcdfghjklmnpqrstvwxz]{4,}/i.test(w)) return true;
  if (/[a-zà-ÿ][A-ZÀ-Ý]/.test(raw)) return true;
  return false;
}

/** La phrase finit-elle par une formule qui ne dit rien ? */
function formuleCreuse(text: string): string {
  const n = ` ${norm(text)} `;
  // Recherche par préfixe, sans exiger l'espace final : « sans un mot de plus »
  // contient « sans un mot », qui passait avant ce correctif (vu sur un vrai
  // script : « traverse le quai sans un mot de plus »).
  for (const f of FORMULES_CREUSES) if (n.includes(` ${f}`)) return f;
  return "";
}

/**
 * Valide une scène. Rend `ok: false` et une liste de phrases en français dès
 * qu'une règle casse : l'appelant redonne ces phrases au modèle pour la seule
 * scène fautive.
 */
export function validateScene(
  scene: SceneLike,
  prev: SceneLike | null,
  ctx: SceneContext,
): { ok: boolean; problems: string[] } {
  const problems: string[] = [];
  const narration = String(scene?.narration || "").trim();
  const mots = tokens(narration);

  // 1. Longueur : une scène trop courte n'a pas de fait, une scène trop longue
  // dépasse le temps d'écran d'une voix rapide (4,7 mots par seconde).
  if (!narration) {
    problems.push("La scène est vide : il faut une phrase.");
  } else if (mots.length < MIN_WORDS) {
    problems.push(`La scène est trop courte (${mots.length} mots) : il en faut au moins ${MIN_WORDS}.`);
  } else if (mots.length > MAX_WORDS) {
    problems.push(`La scène est trop longue (${mots.length} mots) : ${MAX_WORDS} mots au maximum.`);
  }

  // 2. Mots inventés. Le vocabulaire du plan et du sujet est accepté d'office ;
  // pour les autres, on ne condamne qu'un mot qui ne ressemble pas à du
  // français, sinon on refuserait des mots rares mais vrais.
  const vocab = new Set((ctx?.vocabulaire || []).map((w) => norm(w)));
  const inventes: string[] = [];
  for (const raw of mots) {
    const w = norm(raw);
    // Au-delà de quatre lettres, un mot sans aucune voyelle ni forme
    // française est un mot fabriqué : « xkrttp » n'existe dans aucune langue.
    if (!w || w.length <= 4) continue;
    if (vocab.has(w)) continue;
    if (!looksInvented(raw)) continue;
    if (!inventes.includes(w)) inventes.push(w);
  }
  if (inventes.length) {
    problems.push(`Mot inventé : ${inventes.slice(0, 4).join(", ")}. Utilise un mot simple et courant.`);
  }

  // 3. Le lien avec la scène d'avant : un mot porteur commun, ou une cause qui
  // cite l'objet de la scène précédente. Sans ce lien, l'histoire saute.
  if (prev) {
    const before = new Set(content(String(prev.narration || "")).map(stem));
    const objetAvant = prev.objet ? norm(prev.objet) : "";
    const cause = norm(String(scene?.cause || ""));
    const faitAvant = new Set(content(String(prev.fait || "")).map(stem));
    const partage = content(narration).some((w) => before.has(stem(w)) || faitAvant.has(stem(w)));
    const causeCite = objetAvant.length > 3 && cause.includes(objetAvant);
    if (!partage && !causeCite) {
      problems.push(
        "Pas de lien avec la scène d'avant : reprends un objet, un geste ou un mot de la scène précédente.",
      );
    }
  }

  // 3 bis. Deux scènes qui commencent par les mêmes mots racontent la même
  // chose. Vu sur un vrai script : « Émile, manteau trempé traverse le quai »
  // puis « traverse le couloir » : même phrase, décor changé.
  if (prev) {
    const debut = (t: string) => norm(t).split(" ").filter(Boolean).slice(0, 4).join(" ");
    const a = debut(narration);
    const b = debut(String(prev.narration || ""));
    if (a.split(" ").length >= 3 && a === b) {
      problems.push("La scène commence comme la précédente : change le geste et le sujet de la phrase.");
    }
  }

  // 4. Le décor existe-t-il vraiment ? Le moteur 3D ne sait pas filmer un lieu
  // absent de sa liste : la scène partirait dans le décor par défaut.
  if (scene?.lieu) {
    const lieu = norm(scene.lieu);
    const connus = (ctx?.lieux || []).map((l) => norm(l));
    if (connus.length && !connus.includes(lieu)) {
      problems.push(`Lieu inconnu : « ${scene.lieu} ». Choisis un décor de la liste : ${connus.slice(0, 8).join(", ")}.`);
    }
  }

  // 4 bis. L'objet existe-t-il dans le catalogue du moteur 3D ?
  if (scene?.objet) {
    const objet = norm(scene.objet);
    const connus = (ctx?.objets || []).map((o) => norm(o));
    if (connus.length && !connus.includes(objet)) {
      problems.push(`Objet hors catalogue : « ${scene.objet} ». Choisis un objet de la liste : ${connus.slice(0, 8).join(", ")}.`);
    }
  }

  // 5. Le geste doit être jouable par le moteur.
  if (scene?.action) {
    const action = norm(scene.action);
    const connues = (ctx?.actions || []).map((a) => norm(a));
    if (connues.length && !connues.includes(action)) {
      problems.push(`Action inconnue : « ${scene.action} ». Choisis un verbe de la liste : ${connues.slice(0, 8).join(", ")}.`);
    }
  }

  // 6. Interdits : ils ne passent jamais, même si le reste est bon.
  const interdits = [...INTERDITS, ...(ctx?.motsInterdits || []).map((w) => norm(w))];
  const n = ` ${norm(narration)} `;
  const trouves = interdits.filter((w) => w && new RegExp(`(^|[^a-z])${w}`, "i").test(n));
  if (trouves.length) {
    problems.push(`Sujet interdit : ${trouves.slice(0, 3).join(", ")}. Ne parle ni de handicap, ni de maladie, ni de violence.`);
  }

  // 7 bis. L'identifiant anglais du décor s'est glissé dans la phrase :
  // « il traverse street ». Le spectateur voit un mot du moteur, pas du français.
  const fuite = IDS_ANGLAIS.find((id) => new RegExp(`(^|[^a-zéèêàùçûôîï])${id}([^a-zéèêàùçûôîï]|$)`, "i").test(narration));
  if (fuite) {
    problems.push(`Nom de décor anglais dans la phrase : « ${fuite} ». Écris le lieu en français.`);
  }

  // 7 ter. Le découpage : 2 ou 3 phrases courtes, une image chacune.
  if (narration) {
    if (mots.length >= MIN_WORDS) {
      const phrases = phrasesDe(narration);
      if (phrases.length < MIN_PHRASES) {
        problems.push(`La scène fait ${phrases.length} phrase : il en faut ${MIN_PHRASES} ou ${MAX_PHRASES}, courtes.`);
      } else if (phrases.length > MAX_PHRASES) {
        problems.push(`La scène fait ${phrases.length} phrases : ${MAX_PHRASES} au maximum.`);
      }
      for (const phrase of phrases) {
        // Tous les mots comptent ici, même « le » et « 3 ».
        const n = phrase.split(/\s+/).filter(Boolean).length;
        if (n > MAX_PHRASE_WORDS) {
          problems.push(`Une phrase fait ${n} mots : ${MAX_PHRASE_WORDS} au maximum. Coupe-la en deux.`);
          break;
        }
        if (n < MIN_PHRASE_WORDS) {
          problems.push(`Une phrase fait ${n} mots : il en faut ${MIN_PHRASE_WORDS} au moins.`);
          break;
        }
      }
    }
    const remplis = REMPLISSAGE.filter((a) => new RegExp(`(^|[^a-z])${a}([^a-z]|$)`, "i").test(narration));
    if (remplis.length) {
      problems.push(`Adjectif de remplissage : ${remplis.slice(0, 3).join(", ")}. Montre le fait au lieu de le qualifier.`);
    }
    const nPlein = ` ${norm(narration)} `;
    const formules = PHRASES_INTERDITES.filter((f) => nPlein.includes(` ${f}`));
    if (formules.length) {
      problems.push(`Formule de remplissage : « ${formules[0]} ». Ajoute une action ou une conséquence concrète.`);
    }
  }

  // 7. Une fin de phrase de remplissage ferme la scène sans fait.
  const creuse = formuleCreuse(narration);
  if (creuse) {
    problems.push(`Fin de phrase de remplissage : « ${creuse} ». Termine par un fait, un objet ou un chiffre.`);
  }

  return { ok: problems.length === 0, problems };
}
