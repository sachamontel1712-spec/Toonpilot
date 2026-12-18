/**
 * Un script écrit par PETITS APPELS.
 *
 * Pourquoi : un seul gros appel de 18 scènes casse au moindre défaut (JSON
 * tronqué, lieu inventé, scène incompréhensible) et coûte tout le budget. Ici :
 *   1. un appel court donne le plan (objectif, noms, lieu/heure/action par scène) ;
 *   2. un appel PAR scène écrit une phrase, avec le temps, l'obstacle et la
 *      scène d'avant en entrée ;
 *   3. chaque scène est contrôlée en code (`validateScene`) ; seule la scène
 *      fautive est réécrite, deux essais au maximum ;
 *   4. une scène qui échoue quand même ne bloque pas les autres : elle garde sa
 *      meilleure version et porte `fragile: true`.
 * Tous les appels prennent leur délai dans le budget de la création.
 */
import type { Style } from "./styles";
import type { Script, ScriptScene, SerieOpt } from "./llm";
import { BudgetExceeded, type Budget } from "./budget";

import { MIN_SCENE_MOTS, validateScene } from "./sceneValidate";
import { SET_IDS_SERVER, decorPhrase, decorsPrompt, resolveDecor } from "./decors";
import { OBJET_IDS_SERVER, corrigerCataloguePlan, objetsPrompt } from "./catalogue";
import {
  distributionPrompt,
  elementsEtrangers,
  genreDePersonnage,
  etiquetteDepuisFait,
  groupeNominalTropRepete,
  groupeTropRepete,
  lireDistribution,
  chuteProblemes,
  nommeHeros,
  nomsInconnus,
  partHeros,
  roleChange,
  traitsDuSujet,
  type Distribution,
} from "./distribution";
import { lireRelecture, plafondPrenoms, plafondsPrenoms, promptRelecture, promptRelance, scenesARelancer, type Relecture } from "./relecture";
import { gesteConforme, verbesJoues } from "./verbe";
import { secondesDeMots, rythmeDepuisVoix } from "./agents";
import { TITRE_MAX_MOTS, reecrireTitresSansPrenoms, titreDepuisVerbeLieu, validerTitre } from "./titreScene";

/**
 * Le plafond d'appels d'un script : le plan, les scènes, les corrections et la
 * relecture. Au-delà, les corrections facultatives s'arrêtent au lieu de
 * repartir en boucle. 34 reste sous les 35 demandés.
 */
export const MAX_APPELS = 34;

/** Heures que le moteur 3D sait éclairer. */
const HEURES = ["aube", "jour", "soir", "nuit"];

/** Découpage des six temps, du plus rare au plus fréquent (18 scènes → aabbbbbcccdddddeef). */
const TEMPS_WEIGHTS: [string, number][] = [
  ["a", 0.11],
  ["b", 0.28],
  ["c", 0.17],
  ["d", 0.28],
  ["e", 0.11],
  ["f", 0.06],
];

/** Le temps de chaque scène selon sa position, sans jamais en oublier un. */
export function tempsFor(index: number, sceneCount: number): string {
  const n = Math.max(6, sceneCount);
  const counts = TEMPS_WEIGHTS.map(([id, w]) => [id, Math.round(w * n)] as [string, number]);
  // au moins une scène par temps, puis on comble jusqu'à n
  for (const c of counts) if (c[1] < 1) c[1] = 1;
  let sum = counts.reduce((a, c) => a + c[1], 0);
  let k = 0;
  while (sum < n) {
    counts[k % counts.length][1]++;
    sum++;
    k++;
  }
  while (sum > n) {
    const i = counts.findIndex((c) => c[1] > 1);
    if (i < 0) break;
    counts[i][1]--;
    sum--;
  }
  let at = 0;
  for (const [id, count] of counts) {
    if (index >= at && index < at + count) return id;
    at += count;
  }
  return "f";
}

export type SmallArgs = {
  topic: string;
  lang: string;
  style: Style;
  sceneCount: number;
  targetSeconds: number;
  /** Voix choisie dans les réglages : règle la fenêtre de mots (Edge 4,21 mots/s, ElevenLabs 2,65 mots/s). */
  voiceId?: string;
  serie?: SerieOpt;
  budget: Budget;
  /** Un appel au fournisseur, avec son délai déjà pris dans le budget. */
  ask: (prompt: string, capMs?: number) => Promise<string>;
  /** Verbes que le moteur sait jouer (ACTION_IDS). */
  actions: string[];
  /** Graine du tirage d'obstacles (tests). */
  seed?: number;
  /** Délai minimal entre deux appels au fournisseur, en ms (0 = aucun). */
  espacementMs?: number;
  /** Plafond d'appels de cette passe (34 par défaut). */
  maxAppels?: number;
  /** Scènes déjà écrites par une passe précédente : on reprend après elles. */
  deja?: any[];
  /** Appelé après chaque scène valide (la tâche l'enregistre tout de suite). */
  onScene?: (scene: any, index: number, total: number) => void;
  /** Série 28 : narrateur à la première personne (vrai par défaut). */
  narrateur?: boolean;
};

type PlanScene = {
  temps: string;
  lieu: string;
  heure: string;
  action: string;
  obstacle: string;
  /** Le fait de la scène, écrit par le plan : il donne l'étiquette de l'écran. */
  fait: string;
  /** Qui agit : heros, revenant ou tous. */
  qui: string;
};

/** Lit le premier objet JSON d'une réponse, même entourée de texte. */
function firstJson(raw: string): any {
  const t = String(raw || "").replace(/```[a-z]*/g, "");
  const start = t.indexOf("{");
  const end = t.lastIndexOf("}");
  if (start < 0 || end <= start) throw new Error("réponse sans JSON");
  return JSON.parse(t.slice(start, end + 1));
}

/**
 * Les prénoms de la distribution réellement cités dans un texte.
 * Sert à la règle « deux personnages nommés au maximum ».
 */
export function nomsNommes(texte: string, distribution: any): string[] {
  const t = " " + String(texte || "") + " ";
  const vus: string[] = [];
  for (const role of ["heros", "secondaire", "central"]) {
    const nom = String(distribution?.[role]?.nom || "").trim();
    if (!nom) continue;
    if (new RegExp("(^|[^\\p{L}])" + nom.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "([^\\p{L}]|$)", "iu").test(t)) vus.push(nom);
  }
  return vus;
}

function norm(s: any): string {
  return String(s || "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

function words(s: any): string[] {
  return norm(s).split(" ").filter((w) => w.length > 3);
}

/** Découpe un texte en phrases normalisées (ponctuation forte). */
function phrasesNorm(texte: string): string[] {
  return String(texte || "")
    .split(/[.!?…]+/)
    .map((p) => norm(p))
    .filter(Boolean);
}

/** Une même phrase, ou un même début de trois mots, ne revient pas plus de
 *  deux fois dans tout le film. Rend la clé fautive, sinon "". */
export function repetitionDePhrase(narration: string, texteAvant: string): string {
  const avant = phrasesNorm(texteAvant);
  const neuves = phrasesNorm(narration);
  for (const ph of neuves) {
    const total = avant.filter((x) => x === ph).length + neuves.filter((x) => x === ph).length;
    if (total > 2) return ph.split(" ").slice(0, 8).join(" ");
  }
  const debut = (p: string) => p.split(" ").slice(0, 3).join(" ");
  const avantD = avant.map(debut).filter((d) => d.split(" ").length === 3);
  const neufsD = neuves.map(debut).filter((d) => d.split(" ").length === 3);
  for (const d of new Set(neufsD)) {
    const total = avantD.filter((x) => x === d).length + neufsD.filter((x) => x === d).length;
    if (total > 2) return d;
  }
  return "";
}

/** Le mot « immobile » ne sert qu'une fois dans tout le film. */
export function motImmobileDejaDit(narration: string, texteAvant: string): boolean {
  const re = /\bimmobiles?\b/;
  return re.test(norm(narration)) && re.test(norm(texteAvant));
}

/** La scène montre-t-elle le fait du plan ? Au moins un mot porteur commun. */
export function montreLeFait(narration: string, fait: string): boolean {
  const f = words(fait);
  if (!f.length) return true;
  const vus = new Set(words(narration));
  return f.some((w) => vus.has(w));
}

/**
 * Exemple de script écrit à la main (A5_main, sujet de l'ascenseur). Il est
 * donné au modèle comme EXEMPLE DE FORME seulement : un autre sujet, dont il ne
 * doit reprendre ni les noms (Léo, Marc, Zoé), ni les objets (gâteau,
 * ascenseur), ni les décors.
 */
export const EXEMPLE_A5_MAIN = [
  "Dans cet immeuble, l'ascenseur ne monte que si on dit la vérité. Léo arrive, un gâteau dans les bras.",
  "Léo montre le gâteau à Marc, le gardien. Il dit : « Je l'ai fait moi-même ! » Marc sourit, pas du tout convaincu.",
  "Léo pose le gâteau et appuie sur le six. La cabine ne bouge pas d'un centimètre. Le petit bouton rouge reste éteint.",
  "Léo tente un petit mensonge : « Je n'ai peur de rien ! » Les lumières clignotent et la cabine tremble. L'ascenseur ne se laisse pas duper.",
  "Léo appelle Marc à l'aide depuis le palier. Marc répond sans quitter sa loge : « Dis-lui la vérité ! » Léo soupire, le gâteau toujours en main.",
  "Léo avoue enfin : « Je n'ai pas fait ce gâteau. » L'ascenseur frémit et monte jusqu'au deuxième étage. Léo sourit, un peu soulagé.",
  "Léo regarde les chiffres lumineux monter. Il repense à Zoé, sa voisine du sixième. Le deuxième étage lui paraît bien trop bas.",
  "Au troisième, la cabine s'arrête net. Léo frappe contre la porte, tout énervé. Rien ne répond, la règle attend encore une vérité.",
  "La porte s'ouvre sur Zoé, des livres plein les bras. Elle regarde le gâteau et sourit. Léo cache son embarras derrière un sourire.",
  "Zoé demande : « C'est toi qui l'as fait, ce gâteau ? » Léo ouvre la bouche, mais la cabine tremble déjà. Il hésite entre mensonge et vérité.",
  "Léo avoue qu'il a peur du chien du gardien. L'ascenseur monte au quatrième étage dans un grincement. Zoé éclate de rire, surprise et ravie.",
  "Zoé donne un livre à Léo en souriant. Elle avoue qu'elle triche toujours au Scrabble. Le cinquième étage s'allume aussitôt.",
  "Léo regarde le chiffre cinq briller au-dessus de la porte. Plus qu'un étage, mais la cabine s'arrête encore. Le dernier mensonge pèse le plus lourd.",
  "Léo pousse le bouton six de toutes ses forces. Rien ne se passe, la cabine attend une dernière vérité. Zoé retient son souffle derrière lui.",
  "Léo murmure : « Je voulais t'inviter, Zoé, le gâteau n'était qu'une excuse. » La cabine s'illumine tout entière. Zoé reste un instant sans voix.",
  "L'ascenseur monte enfin jusqu'au sixième étage. Léo et Zoé marchent sur le palier. Elle tient le gâteau comme un trésor.",
  "Zoé pose le gâteau devant sa porte. Elle avoue qu'elle le savait depuis longtemps. Léo rougit jusqu'au bout des oreilles.",
  "Léo regarde Zoé : la vérité fait monter plus que l'ascenseur.",
].join("\n");

export async function smallScript(args: SmallArgs): Promise<Script> {
  const { topic, style, sceneCount, targetSeconds, budget } = args;
  // Chaque appel prend son délai DANS le budget commun : un appel lent ne doit
  // jamais laisser croire qu'il reste du temps pour les scènes suivantes.
  let calls = 0;
  const espacementMs = Math.max(0, Number(args.espacementMs) || 0);
  const plafond = Math.max(1, Number(args.maxAppels) || MAX_APPELS);
  let dernierAppel = 0;
  const ask = async (prompt: string, capMs = 30_000): Promise<string> => {
    if (!budget.canSpend()) throw new BudgetExceeded(budget.totalMs);
    if (calls >= plafond) {
      const err = new Error(`plafond de ${plafond} appels atteint pour cette passe`);
      (err as any).code = "MAX_APPELS";
      throw err;
    }
    const timeoutMs = budget.slice(capMs);
    if (timeoutMs < 3_000) throw new BudgetExceeded(budget.totalMs);
    calls += 1;
    const t0 = Date.now();
    try {
      // Espacement : un appel ne part jamais moins de espacementMs après le précédent.
      if (espacementMs > 0 && dernierAppel > 0) {
        const attente = dernierAppel + espacementMs - Date.now();
        if (attente > 0) await new Promise((r) => setTimeout(r, attente));
      }
      dernierAppel = Date.now();
      return await args.ask(prompt, Math.max(2_000, timeoutMs - (Date.now() - t0)));
    } finally {
      budget.spend(Date.now() - t0);
    }
  };
  /** Les appels encore permis : sert à couper les corrections facultatives. */
  const reste = () => plafond - calls;
  const actions = args.actions?.length ? args.actions : ["marcher"];
  const english = String(args.lang || "").toLowerCase().startsWith("en");
  const n = Math.max(6, Math.min(18, sceneCount));
  // Série 22 : la fenêtre de mots dépend de la voix choisie.
  const rythme = rythmeDepuisVoix(args.voiceId || "fr-homme", targetSeconds);
  const fenetreMots = `${rythme.minMots}–${rythme.maxMots} mots (${rythme.minSecondes}–${rythme.maxSecondes} s à ${rythme.motsParSeconde} mots/s, voix ${rythme.provider === "eleven" ? "ElevenLabs" : "Edge"})`;
  const cibleMots = Math.max(rythme.minMots, Math.min(rythme.maxMots, Math.round(Number(targetSeconds || 90) * rythme.motsParSeconde)));
  const parScene = Math.max(rythme.minSceneMots, Math.min(rythme.maxSceneMots, Math.round(cibleMots / n)));
  const capsPrenoms = plafondsPrenoms(n);
  const narrateur = args.narrateur !== false && !english;
  const consigneNarrateur = narrateur
    ? [
        "MODE NARRATEUR À LA PREMIÈRE PERSONNE (par défaut) :",
        "- Accroche : « Dans ma [rue/ville/école/immeuble], [règle absurde] ». Puis « Moi, c'est [prénom] » UNE SEULE FOIS (scène 1).",
        "- Ensuite le narrateur dit « je » ; les AUTRES personnages sont des rôles (ma mère, le boulanger, mamie, le facteur, la voisine), prénoms rares (plafond série 27).",
        "- Structure : règle absurde → 3 à 4 gags concrets en rafale → enjeu personnel → escalade → retournement → question finale au spectateur (« Et toi, ... ? »).",
        "- Chaque phrase de narration = un beat = un plan qui MONTRE le geste du verbe (sujet, action, objet, décor). Interdit : un personnage debout qui parle à la caméra. Le plan « face caméra » est réservé à l'accroche, à la chute et à la question finale (≤ 20 % du temps).",
        "- Le modèle écrit les beats avec décor / sujet / verbe / objet, chacun dans les catalogues (décors, objets, actions).",
      ].join("\n")
    : "";

  // ---- 1. Le plan : un seul appel court, liste fermée de décors et de verbes.
  const planPrompt = [
    english ? "You plan a short vertical video." : "Tu prépares un film vertical court.",
    `SUJET : ${topic}`,
    `FENÊTRE DE MOTS : ${n} scènes, ${fenetreMots} ; cible ${cibleMots} mots (≈ ${parScene} mots par scène).`,
    `PLAFOND DES PRÉNOMS (tout le film) : héros ≤ ${capsPrenoms.heros}, secondaire ≤ ${capsPrenoms.secondaire}, central ≤ ${capsPrenoms.central} mentions ; au-delà, emploie il, elle ou le rôle.`,
    `GENRE DÉDUIT : déduis le genre de chaque personnage (m ou f) de son prénom, des pronoms et des accords du SUJET ; ne l'invente pas.`,
    consigneNarrateur,
    english
      ? "Answer ONLY with compact JSON: {\"objectif\":\"what the returning character must finish, 8 words max\",\"objetCle\":\"one id from the OBJETS list\",\"revenant\":\"name + one visible detail\",\"heros\":\"name + one visible detail\",\"scenes\":[{\"temps\":\"a|b|c|d|e|f\",\"lieu\":\"<one id from the list>\",\"heure\":\"aube|jour|soir|nuit\",\"action\":\"<one verb from the list>\"}]}"
      : "Réponds UNIQUEMENT par un JSON compact : {\"objectif\":\"ce que le revenant doit finir, 8 mots maximum\",\"objetCle\":\"un identifiant de la liste OBJETS\",\"heros\":\"prénom + un détail visible PRIS DU SUJET (sinon le prénom seul)\",\"secondaire\":\"prénom + un détail visible PRIS DU SUJET (sinon le prénom seul)\",\"central\":\"le revenant ou l'objet central : prénom ou nom + un détail PRIS DU SUJET (sinon le nom seul)\",\"scenes\":[{\"temps\":\"a|b|c|d|e|f\",\"lieu\":\"<un identifiant de la liste>\",\"heure\":\"aube|jour|soir|nuit\",\"action\":\"<un verbe de la liste>\",\"obstacle\":\"l'obstacle de CETTE scène, tiré du sujet, 10 mots maximum\",\"fait\":\"le fait de la scène, 8 mots maximum\",\"qui\":\"heros|revenant|tous\"}]}",
    english ? `DÉCORS (choisis un identifiant, rien d'autre) : ${decorsPrompt()}` : `DÉCORS (choisis un identifiant, rien d'autre) : ${decorsPrompt()}`,
    english ? `OBJETS DESSINABLES (choisis un identifiant de la liste, rien d'autre) : ${objetsPrompt()}` : `OBJETS DESSINABLES (choisis un identifiant de la liste, rien d'autre) : ${objetsPrompt()}`,
    english ? `VERBES VISIBLES : ${actions.join(", ")}` : `VERBES VISIBLES : ${actions.join(", ")}`,
    english
      ? "- Six beats, in order: a return, b the 24 hours, c the trouble it causes, d the attempt, e the departure, f the ending. Never two beats missing.\n- One scene per entry, exactly " + n + " entries.\n- Beat f is the last entry.\n- No illness, no disability, no absurd object."
      : "- Six temps, dans l'ordre : a le retour, b ses 24 h, c le problème causé, d la tentative, e le départ, f la chute. Aucun temps manquant.\n- Une scène par entrée, exactement " + n + " entrées.\n- Le temps f est la dernière entrée.\n- Pas de maladie, pas de handicap, pas d'objet absurde.\n- DISTRIBUTION FIXE : trois noms seulement (heros, secondaire, central) ; un trait seulement s'il est écrit dans le SUJET (sinon aucun trait : rien d'inventé). Ces noms ne changent jamais, et aucun autre prénom n'apparaît dans le film.\n- L'OBJET CLÉ et chaque OBSTACLE sortent du SUJET. Aucun objet venu d'une autre histoire n'entre dans le film.\n- Chaque entrée a un « fait » de 8 mots maximum : c'est le texte de l'écran.\n- La dernière entrée reprend un mot du sujet et retourne la règle en 12 mots maximum, sans lieu ni objet nouveau.",
  ].join("\n");

  const rawPlan = await ask(planPrompt, 30_000);
  const parsed = firstJson(rawPlan);
  const objectif = String(parsed?.objectif || "").replace(/\s+/g, " ").trim().slice(0, 90) || topic;
  const modelScenes: any[] = Array.isArray(parsed?.scenes) ? parsed.scenes : [];
  const catalogue = await corrigerCataloguePlan({
    sujet: topic,
    objetBrut: parsed?.objetCle,
    cellules: modelScenes,
    ask: (p, ms) => ask(p, ms ?? 30_000),
  });
  const objetCle = catalogue.objetCle;
  const revenant = String(parsed?.revenant || parsed?.central || "").trim().slice(0, 60);
  const heros = String(parsed?.heros || "").trim().slice(0, 60);
  // La distribution est fixée par le plan : trois noms, trois rôles. Un trait
  // que le SUJET ne dit pas (« cicatrice au front ») est retiré : le modèle
  // l'avait inventé au plan et le répétait dans les scènes (fuite entre scripts).
  const distBrute =
    lireDistribution({ heros: parsed?.heros, secondaire: parsed?.secondaire, central: parsed?.central ?? parsed?.revenant }) ||
    lireDistribution({ heros: heros || "Le héros", secondaire: parsed?.secondaire || "l'ami", central: revenant || objetCle || "l'objet" });
  const distribution = distBrute ? traitsDuSujet(distBrute, `${topic} ${objectif}`) : null;
  // Genre déduit : le plan ne le donne pas toujours ; on le lit dans le prénom,
  // les pronoms et les accords du SUJET (jamais inventé).
  if (distribution) {
    const nomsTous = [distribution.heros.nom, distribution.secondaire.nom, distribution.central.nom];
    for (const role of ["heros", "secondaire", "central"] as const) {
      const p = distribution[role];
      if (!p.genre) {
        const g = genreDePersonnage(p.nom, p.trait, topic, nomsTous.filter((x) => x !== p.nom));
        if (g === "m" || g === "f") p.genre = g;
      }
    }
  }

  // ---- 2. Aucune banque d'obstacles : le plan les tire du SUJET. Une liste
  // figée injectait « vélo », « ruban bleu » ou « brocante » dans un film sur
  // un ascenseur.

  const planScene: PlanScene[] = [];
  for (let i = 0; i < n; i++) {
    const cell = modelScenes[i] || {};
    const temps = /^[a-f]$/.test(String(cell?.temps || "")) ? String(cell.temps) : tempsFor(i, n);
    const lieu = catalogue.lieux[i] || resolveDecor(cell?.lieu);
    const heure = HEURES.includes(norm(cell?.heure)) ? norm(cell?.heure) : i < n * 0.6 ? "jour" : "nuit";
    const action = actions.includes(norm(cell?.action)) ? norm(cell?.action) : "marcher";
    planScene.push({
      temps,
      lieu,
      heure,
      action,
      obstacle: String(cell?.obstacle || "").replace(/\s+/g, " ").trim().slice(0, 90),
      fait: String(cell?.fait || "").replace(/\s+/g, " ").trim().slice(0, 90),
      qui: ["heros", "revenant", "tous"].includes(norm(cell?.qui)) ? norm(cell?.qui) : "heros",
    });
  }
  // Le temps f est toujours la dernière entrée, et a toujours son obstacle.
  planScene[n - 1].temps = "f";

  // ---- 3. Une scène par appel, contrôlée en code, réécrite seule si elle faut.
  const vocabulaire = [
    ...new Set([
      ...words(topic),
      ...words(objectif),
      // Les noms de la distribution NETTOYÉS seulement : le plan brut (« Sami,
      // cicatrice au front ») mettait le trait inventé dans le vocabulaire de
      // chaque scène, et le modèle le répétait.
      ...words(distribution ? `${distribution.heros.nom} ${distribution.secondaire.nom} ${distribution.central.nom}` : `${heros} ${revenant}`),
      ...words(objetCle),
      ...planScene.flatMap((s) => [...words(s.fait), ...words(s.obstacle)]),
    ]),
  ];
  // reprise : les scènes déjà écrites restent, on ne les réécrit pas
  const scenes: ScriptScene[] = [...((args.deja as ScriptScene[]) || [])];
  // La fenêtre de mots et la cible par scène viennent du rythme de la voix.
  // Tout le texte déjà écrit : sert à refuser un groupe de mots répété.
  let texteAvant = "";
  let regenerated = 0;
  let titresCrees = 0;
  const MOODS: Record<string, string> = { a: "neutral", b: "neutral", c: "shock", d: "happy", e: "sad", f: "happy" };

  for (let i = scenes.length; i < n; i++) {
    const cell = planScene[i];
    const prev = i > 0 ? scenes[i - 1] : null;
    const consigneScene = english
      ? `Answer ONLY with JSON: {"narration":"one sentence, ${rythme.minSceneMots} to ${rythme.maxSceneMots} words, concrete, showing the gesture","text":"1 to 3 words for the screen","titre":"scene title in CAPITALS ([TITRE]), ${TITRE_MAX_MOTS} words max, no name repeated three times"}`
      : `Réponds UNIQUEMENT par un JSON : {"narration":"2 ou 3 phrases courtes, ${rythme.minSceneMots} à ${rythme.maxSceneMots} mots au total (compte-les), une image par phrase","text":"1 à 4 mots pour l'écran","titre":"titre de la scène en MAJUSCULES ([TITRE]), ${TITRE_MAX_MOTS} mots maximum, sans prénom répété trois fois"}`;
    const base = [
      english ? "You write ONE scene of a short vertical video." : "Tu écris UNE scène d'un film vertical court.",
      `SUJET : ${topic}`,
      english ? `GOAL OF THE RETURNING CHARACTER : ${objectif}` : `OBJECTIF DU REVENANT : ${objectif}`,
      `SCÈNE : ${i + 1} sur ${n}`,
      `FENÊTRE DU FILM : ${fenetreMots} ; cette scène ≈ ${parScene} mots.`,
      `PLAFOND DES PRÉNOMS : héros ≤ ${capsPrenoms.heros}, secondaire ≤ ${capsPrenoms.secondaire}, central ≤ ${capsPrenoms.central} mentions sur tout le film ; au-delà, emploie il, elle ou le rôle.`,
      `GENRE DÉDUIT : respecte le genre indiqué dans la DISTRIBUTION FIXE (homme/femme) ; ne change jamais les pronoms ni les accords.`,
      consigneNarrateur,
      `TEMPS : ${cell.temps} (${cell.obstacle})`,
      `DÉCOR : ${cell.lieu} | HEURE : ${cell.heure} | GESTE : ${cell.action} | QUI AGIT : ${cell.qui}`,
      cell.fait ? `LIGNE DU PLAN POUR CETTE SCÈNE : ${cell.fait}` : "",
      distribution ? `DISTRIBUTION FIXE (aucun autre prénom n'entre dans le film) :\n${distributionPrompt(distribution)}` : "",
      prev ? `SCÈNE D'AVANT : ${prev.narration}` : "SCÈNE D'AVANT : aucune, c'est la première.",
      i > 0 ? "« Dans cette ville » ne s'écrit qu'à la scène 1." : "",
      i === n - 1
        ? "DERNIÈRE SCÈNE : reprends un mot du sujet, retourne la règle de l'accroche, 12 mots maximum. Aucun lieu ni objet absent du plan."
        : "",
      consigneScene,
      `EXEMPLE D'UN AUTRE SUJET (ne rien en reprendre : ni noms, ni objets, ni décors) :\n${EXEMPLE_A5_MAIN}`,
      `Interdit : les adjectifs de remplissage (cruel, funeste, fatidique, sombre, glacial).`,
      `ÉTIQUETTE IMPOSÉE : l'écran affiche le fait du plan, pas une invention.`,
      `Mots déjà connus (n'en invente aucun) : ${vocabulaire.slice(0, 40).join(", ")}`,
    ].join("\n");

    let best: { narration: string; text: string; titre?: string } | null = null;
    let bestProblems: string[] = [];
    let bestAvert: string[] = [];
    for (let tries = 0; tries < 2; tries++) {
      // Un second essai, c'est une scène régénérée (compteur du rapport).
      if (tries === 1) regenerated++;
      if (tries === 1 && reste() <= 12) break;
      const prompt = tries === 0 ? base : `${base}\n\nCorrige ces défauts : ${bestProblems.join(" ; ")}`;
      let raw = "";
      try {
        raw = await ask(prompt, 30_000);
      } catch (e: any) {
        // Le budget épuisé n'est pas une scène ratée : toute la création
        // s'arrête et repartira en attente.
        if (e?.code === "BUDGET_EXCEEDED" || e?.code === "MAX_APPELS") throw e;
        // Un appel muet ne condamne pas la scène suivante : on garde le
        // meilleur essai et on marque la scène comme fragile.
        bestProblems = [`appel sans réponse : ${String(e?.message || e).slice(0, 80)}`];
        break;
      }
      let cand: any = null;
      try {
        cand = firstJson(raw);
      } catch {
        bestProblems = ["réponse illisible"];
        continue;
      }
      const narration = String(cand?.narration || "").replace(/\s+/g, " ").trim();
      const titreBrut = String(cand?.titre || "").trim();
      const titreCheck = validerTitre(titreBrut);
      if (!narration) {
        bestProblems = ["scène vide"];
        continue;
      }
      const check = validateScene(
        { narration, temps: cell.temps, lieu: cell.lieu, heure: cell.heure, action: cell.action, objet: objetCle || undefined },
        prev ? { narration: prev.narration, objet: prev.objet } : null,
        { lieux: SET_IDS_SERVER, actions, vocabulaire, objets: OBJET_IDS_SERVER },
      );
      // GÉNÉRATEUR SIMPLIFIÉ — trois règles BLOQUANTES seulement (la scène est
      // relancée) : au plus 2 prénoms (et aucun prénom hors distribution), le
      // fait du plan est montré, la scène fait 15 à 28 mots (la chute garde sa
      // limite de 12 mots, en avertissement).
      // TOUT LE RESTE est un AVERTISSEMENT noté dans la scène, sans relance :
      // liste noire, « immobile », répétitions, phrase courte, élément hors
      // plan, geste non lu, role, chute.
      const bloq: string[] = [];
      const avert: string[] = [...check.problems];
      if (distribution) {
        const inconnus = nomsInconnus(narration, distribution);
        if (inconnus.length) {
          bloq.push(
            `Prénom absent de la distribution : ${inconnus.slice(0, 3).join(", ")}. Seuls comptent ${distribution.heros.nom}, ${distribution.secondaire.nom} et ${distribution.central.nom}.`,
          );
        }
        const change = roleChange(narration, cell.qui, distribution);
        if (change) avert.push(change);
        if (i > 0 && !nommeHeros(narration, distribution)) avert.push(`Nomme le héros ${distribution.heros.nom}.`);
      }
      if (i > 0 && /dans cette ville/i.test(narration)) {
        avert.push("« Dans cette ville » ne s'écrit qu'à la scène 1 (l'accroche).");
      }
      const groupe = groupeTropRepete(narration, texteAvant);
      if (groupe) avert.push(`Groupe de mots déjà dit plus de deux fois : « ${groupe} ». Dis-le autrement.`);
      // BLOQUANT : deux personnages nommés au maximum.
      const cites = nomsNommes(narration + " " + (cell.fait || ""), distribution);
      if (cites.length > 2) {
        bloq.push("Garde 2 personnages : les autres restent hors scène ou sans nom.");
      }
      const nom = groupeNominalTropRepete(narration, texteAvant);
      if (nom) avert.push(`Groupe nominal déjà dit plus de trois fois : « ${nom} ». Dis-le autrement.`);
      const rep = repetitionDePhrase(narration, texteAvant);
      if (rep) avert.push(`La même phrase ou le même début de trois mots revient plus de deux fois : « ${rep} ». Change la phrase.`);
      if (motImmobileDejaDit(narration, texteAvant)) {
        avert.push("Le mot « immobile » a déjà servi dans le film : dis-le autrement.");
      }
      // BLOQUANT : le fait du plan doit se lire dans la scène.
      if (cell.fait && !montreLeFait(narration, cell.fait)) {
        bloq.push(`La scène ne montre pas le fait du plan : « ${cell.fait} ». Montre-le par le fait, pas par une idée.`);
      }
      // BLOQUANT : longueur de la scène selon la voix (Edge 15-28, ElevenLabs 9-18), sauf la chute.
      const nbMots = String(narration).split(/\s+/).filter(Boolean).length;
      if (i === n - 1) {
        if (nbMots > rythme.maxSceneMots) bloq.push(`La scène fait ${nbMots} mots : ${rythme.maxSceneMots} au maximum.`);
      } else if (nbMots < rythme.minSceneMots || nbMots > rythme.maxSceneMots) {
        bloq.push(`La scène fait ${nbMots} mots : il en faut de ${rythme.minSceneMots} à ${rythme.maxSceneMots}.`);
      }
      // Série 22 : titre [TITRE] court, en majuscules, sans prénom répété trois fois.
      // Fourni invalide : bloquant (deux essais). Manquant : créé depuis verbe + lieu, non bloquant.
      if (titreBrut && !titreCheck.ok) {
        bloq.push(`Titre de scène invalide (${titreCheck.problemes.join(" ; ")}) : « ${titreBrut} ». Écris un titre en MAJUSCULES, ${TITRE_MAX_MOTS} mots maximum, sans prénom répété trois fois.`);
      }
      // Le geste du plan doit se lire dans la phrase : avertissement.
      if (!gesteConforme(narration, cell.action)) {
        const joues = verbesJoues(narration);
        avert.push(
          `Le geste du plan (${cell.action}) ne se lit pas : la phrase montre ${joues.join(" ou ")}. Écris le geste ${cell.action}.`,
        );
      }
      // Rien d'étranger au sujet : ni vélo, ni ruban, ni brocante venus d'ailleurs.
      const etrangers = elementsEtrangers(
        narration,
        [topic, objectif, objetCle, ...planScene.map((s) => `${s.fait} ${s.obstacle} ${decorPhrase(s.lieu)}`)].join(" "),
      );
      if (etrangers.length) {
        avert.push(`Élément absent du sujet et du plan : ${etrangers.slice(0, 3).join(", ")}. Reste dans l'histoire du plan.`);
      }
      if (i === n - 1) {
        // Ce qui existe déjà : le sujet, les faits du plan, les scènes d'avant.
        const connu = [topic, objectif, ...planScene.map((s) => `${s.fait} ${s.obstacle}`), texteAvant].join(" ");
        avert.push(...chuteProblemes(narration, topic, planScene.map((s) => decorPhrase(s.lieu)), connu));
      }
      if (!bloq.length) {
        best = { narration, text: etiquetteDepuisFait(cell.fait || narration), titre: titreCheck.ok ? titreCheck.titre : "" };
        // Les avertissements restent notés dans la scène, sans relance.
        bestProblems = avert;
        break;
      }
      // Les défauts affichés sont ceux de la phrase GARDÉE, pas du dernier
      // essai : sinon le rapport accuse une scène qui n'est pas au script.
      if (!best) {
        best = { narration, text: etiquetteDepuisFait(cell.fait || narration), titre: titreCheck.ok ? titreCheck.titre : "" };
        bestProblems = bloq;
        bestAvert = avert;
      }
    }

    // L'étiquette vient du fait de CETTE scène, jamais de l'obstacle d'une autre.
    // Aucun gabarit : on garde la meilleure phrase du modèle, même imparfaite.
    // Sans aucune phrase, la création s'arrête avec une raison claire.
    if (!best) {
      throw new Error(
        `SCENE_SANS_PHRASE : scène ${i + 1} sans réponse du fournisseur${bestProblems[0] ? ` (${bestProblems[0]})` : ""}.`,
      );
    }
    const narration = best.narration;
    // Le plan peut se tromper : si la phrase joue un autre geste, l'étiquette
    // d'action suit la phrase, sinon le moteur 3D joue le mauvais geste.
    const joues = verbesJoues(narration);
    const actionFinale = joues.includes(cell.action) || !joues.length ? cell.action : joues[0];
    texteAvant += " " + narration;
    const titreValide = best.titre && validerTitre(best.titre).ok ? validerTitre(best.titre).titre : "";
    const titreScene = titreValide || titreDepuisVerbeLieu(actionFinale, cell.lieu);
    if (!titreValide) titresCrees += 1;
    const sc: ScriptScene = {
      narration,
      // L'étiquette vient du fait de CETTE scène, jamais d'une invention du modèle.
      text: etiquetteDepuisFait(cell.fait || narration),
      emoji: (style as any)?.emojis?.[i % ((style as any)?.emojis?.length || 1)] || "🎬",
      mood: MOODS[cell.temps] || "neutral",
      temps: cell.temps,
      ton: cell.temps === "c" || cell.temps === "e" ? "sérieux" : cell.temps === "d" || cell.temps === "f" ? "tendre" : "drôle",
      fait: cell.fait || objectif,
      cause: prev ? String(prev.fait || prev.narration).slice(0, 120) : "la règle du quartier",
      lieu: cell.lieu,
      heure: cell.heure,
      objet: objetCle || undefined,
      qui: i === 0 || cell.temps === "d" ? "revenant" : "heros",
      action: actionFinale,
      titre: titreScene,
      fin: i === n - 1 ? true : undefined,
    };
    if (bestProblems.length || bestAvert.length) {
      sc.fragile = true;
      // Bloques (scène gardée malgré tout) puis avertissements, sans doublon.
      sc.problems = [...new Set([...bestProblems, ...bestAvert])];
    }
    const avertCat = [
      ...catalogue.parScene.filter((a) => a.i === i).map((a) => a.message),
      ...(i === n - 1 ? catalogue.messagesPlan : []),
    ];
    if (avertCat.length) {
      sc.fragile = true;
      sc.problems = [...new Set([...(sc.problems || []), ...avertCat])];
    }
    scenes.push(sc);
    args.onScene?.(sc, i, n);
  }

  let ajustees = 0;

  // ---- (Plancher de 20 mots et appel d'étoffement retirés : la règle bloquante
  // est 15 à 28 mots par scène, posée à chaque scène. La scène courte reste
  // un avertissement.)

  // ---- DURÉE PAR VOIX : on ne relance jamais tout le film. Si l'estimation
  // sort de la fenêtre de la voix (Edge 86-94 s / 362-396 mots ; ElevenLabs
  // 85-94 s / 225-250 mots), seules les trois scènes les plus longues (ou les
  // plus courtes) sont réécrites, en un seul passage.
  const compter = (t: string) => String(t || "").split(/\s+/).filter(Boolean).length;
  const motsTotal = () => scenes.reduce((a, s) => a + compter(s.narration), 0);
  const secondes = () => secondesDeMots(motsTotal(), rythme);
  const horsFenetre = () =>
    rythme.provider === "eleven"
      ? motsTotal() < rythme.minMots || motsTotal() > rythme.maxMots
      : secondes() < rythme.minSecondes || secondes() > rythme.maxSecondes;
  {
    const tropLong = rythme.provider === "eleven" ? motsTotal() > rythme.maxMots : secondes() > rythme.maxSecondes;
    const cibles = !horsFenetre()
      ? []
      : [...scenes.keys()]
          .map((i) => ({ i, mots: compter(scenes[i].narration) }))
          .sort((a, b) => (tropLong ? b.mots - a.mots : a.mots - b.mots))
          .slice(0, 3);
    for (const cible of cibles) {
      if (reste() <= 9) break;
      const sc = scenes[cible.i];
      // H4 : coupe (ou rallonge) assez pour ramener le total dans la fenêtre de
      // la voix, réparti sur les scènes ciblées (3 au plus → 3 appels au plus ici).
      const ecart = tropLong ? motsTotal() - rythme.maxMots : rythme.minMots - motsTotal();
      const pas = Math.max(rythme.provider === "eleven" ? 3 : 5, Math.ceil(Math.max(0, ecart) / 3));
      const vise = tropLong
        ? Math.max(rythme.minSceneMots, cible.mots - pas)
        : Math.min(rythme.maxSceneMots, cible.mots + pas);
      const prompt = [
        "Tu réécris UNE scène, sans changer son fait ni son lieu.",
        `SUJET : ${topic}`,
        `SCÈNE ${cible.i + 1} sur ${n} : ${sc.narration}`,
        `Garde les mêmes personnages, le même fait et le même titre. Écris ${vise} mots (±2).`,
        `FENÊTRE : ${fenetreMots}.`,
        distribution ? `DISTRIBUTION FIXE :\n${distributionPrompt(distribution)}` : "",
        `Réponds UNIQUEMENT par un JSON : {"narration":"..."}`,
      ]
        .filter(Boolean)
        .join("\n");
      try {
        // Ces appels sont comptés à part : ce ne sont pas des scènes neuves.
        const raw = await ask(prompt, 30_000);
        const cand = firstJson(raw);
        const narration = String(cand?.narration || "").replace(/\s+/g, " ").trim();
        if (!narration) continue;
        const avant = cible.i > 0 ? scenes[cible.i - 1] : null;
        const check = validateScene(
          { narration, temps: sc.temps, lieu: sc.lieu, heure: sc.heure, action: sc.action, objet: sc.objet },
          avant ? { narration: avant.narration, objet: avant.objet } : null,
          { lieux: SET_IDS_SERVER, actions, vocabulaire, objets: OBJET_IDS_SERVER },
        );
        if (check.ok) {
          sc.narration = narration;
          sc.text = etiquetteDepuisFait(sc.fait || narration);
          ajustees += 1;
        }
      } catch {
        // Une réécriture muette ne casse rien : la scène reste telle quelle.
      }
    }
  }

  // H4 : si le total reste hors fenêtre après ce passage ciblé, l'avertissement
  // reste noté sur la dernière scène (on ne relance pas en boucle).
  if (scenes.length && horsFenetre()) {
    const last0 = scenes[scenes.length - 1];
    last0.problems = [
      ...(last0.problems || []),
      `Durée estimée ${secondes().toFixed(1)} s (${motsTotal()} mots, ${rythme.motsParSeconde} mots/s, ${rythme.voiceId}) : la fenêtre est ${rythme.minSecondes}-${rythme.maxSecondes} s (${rythme.minMots}-${rythme.maxMots} mots).`,
    ];
    last0.fragile = true;
  }

  // ---- PRÉNOMS : règle NON BLOQUANTE (1 mention par personnage toutes les
  // 2 scènes). Avertissement + réécriture ciblée des 3 scènes les plus chargées.
  if (distribution && scenes.length) {
    const pl0 = plafondPrenoms(scenes, distribution);
    if (!pl0.ok) {
      for (const idx of pl0.scenesTropChargees.slice(0, 3)) {
        if (reste() <= 3) break;
        const sc = scenes[idx];
        try {
          const rawP = await ask(
            [
              "Réécris UNE scène sans changer son fait ni son lieu.",
              "SUJET : " + topic,
              "SCÈNE " + (idx + 1) + " : " + sc.narration,
              "NOM DU HÉROS : " + distribution.heros.nom + " ; SECOND : " + distribution.secondaire.nom + " ; TROISIÈME : " + distribution.central.nom,
              "Remplace les prénoms par il, elle, le rôle (le gardien, la voisine, le héros) ou l'objet. N'écris un prénom que s'il est indispensable. Garde 15 à 28 mots et le même fait.",
              "Réponds UNIQUEMENT par un JSON : {\"narration\":\"...\"}",
            ].join("\n"),
            30_000,
          );
          const candP = firstJson(rawP);
          const narP = String(candP?.narration || "").replace(/\s+/g, " ").trim();
          if (!narP) continue;
          const avantP = idx > 0 ? scenes[idx - 1] : null;
          const ckP = validateScene(
            { narration: narP, temps: sc.temps, lieu: sc.lieu, heure: sc.heure, action: sc.action, objet: sc.objet },
            avantP ? { narration: avantP.narration, objet: avantP.objet } : null,
            { lieux: SET_IDS_SERVER, actions, vocabulaire, objets: OBJET_IDS_SERVER },
          );
          if (ckP.ok) {
            const old = sc.narration;
            sc.narration = narP;
            sc.text = etiquetteDepuisFait(sc.fait || narP);
            const pl1 = plafondPrenoms(scenes, distribution);
            if (!pl1.ok && JSON.stringify(pl1.counts) >= JSON.stringify(pl0.counts)) {
              sc.narration = old;
              sc.text = etiquetteDepuisFait(sc.fait || old);
            }
            ajustees += 1;
          }
        } catch {}
      }
    }
  }

  // ---- CHUTE : deux relances n'ont pas suffi. Un dernier appel dédié sur la
  // seule scène 18, en 12 mots maximum ; s'il échoue, la scène reste fragile.
  const last = scenes[n - 1];
  if (last && compter(last.narration) > 12 && reste() > 6) {
    try {
      const raw = await ask(
        [
          "Réécris la dernière scène d'un film, en 12 mots maximum, en 2 phrases.",
          `SUJET : ${topic}`,
          `SCÈNE 18 ACTUELLE : ${last.narration}`,
          "Reprends un mot du sujet, réponds à l'accroche, aucun lieu ni objet absent du plan.",
          distribution ? `DISTRIBUTION FIXE :\n${distributionPrompt(distribution)}` : "",
          `Réponds UNIQUEMENT par un JSON : {"narration":"12 mots maximum"}`,
        ]
          .filter(Boolean)
          .join("\n"),
        30_000,
      );
      const cand = firstJson(raw);
      const narration = String(cand?.narration || "").replace(/\s+/g, " ").trim();
      const connu = [topic, objectif, ...planScene.map((s) => `${s.fait} ${s.obstacle}`), texteAvant].join(" ");
      if (
        narration &&
        compter(narration) <= 12 &&
        !chuteProblemes(narration, topic, planScene.map((s) => decorPhrase(s.lieu)), connu).length
      ) {
        last.narration = narration;
        last.text = etiquetteDepuisFait(planScene[n - 1].fait || narration);
        delete last.problems;
        last.fragile = false;
        ajustees += 1;
      }
    } catch {
      // Le refus est permis : la scène garde sa version et ses défauts affichés.
    }
  }

  // ---- RELECTEUR DE SENS : trois questions, oui/non avec preuves de scène.
  // UN seul passage : on ne relit jamais tout le film deux fois. Une règle
  // violée déclenche la relance des scènes citées, trois au plus.
  let relecture: Relecture | null = null;
  let relectures = 0;
  if (reste() >= 5) {
    try {
      relectures += 1;
      const raw = await ask(promptRelecture(scenes.map((s) => ({ narration: s.narration })), topic, objectif), 40_000);
      const rel = lireRelecture(raw, n, `${topic} ${objectif} ${scenes.map((s) => s.narration).join(" ")}`);
      if (rel) {
        relecture = rel;
        const cibles = rel.ok ? [] : scenesARelancer(rel, n).slice(0, Math.max(0, Math.min(3, reste() - 2)));
        for (const num of cibles) {
          // scenesARelancer rend des numéros de scène (1 = la première).
          const idx = Math.max(0, Math.min(n - 1, num - 1));
          const sc = scenes[idx];
          const cell = planScene[idx];
          try {
            relectures += 1;
            const rawFix = await ask(promptRelance(scenes.map((s) => ({ narration: s.narration })), [idx], rel), 30_000);
          const cand = firstJson(rawFix);
          const narration = String(cand?.narration || "").replace(/\s+/g, " ").trim();
          if (!narration) continue;
          const avant = idx > 0 ? scenes[idx - 1] : null;
          const check = validateScene(
            { narration, temps: sc.temps, lieu: sc.lieu, heure: sc.heure, action: sc.action, objet: sc.objet },
            avant ? { narration: avant.narration, objet: avant.objet } : null,
            { lieux: SET_IDS_SERVER, actions, vocabulaire, objets: OBJET_IDS_SERVER },
          );
            if (check.ok) {
              sc.narration = narration;
              sc.text = etiquetteDepuisFait(cell.fait || narration);
            }
          } catch {
            // Une relance muette ne casse pas le film.
          }
        }
      }
    } catch {
      // Une relecture muette ne casse pas le film : le verdict reste absent.
    }
  }

  // Le héros doit tenir le film : au moins 7 scènes sur 10 le nomment.
  const part = distribution ? partHeros(scenes.map((s) => s.narration), distribution) : 0;
  if (distribution && part < 0.7) {
    scenes[scenes.length - 1].problems = [
      ...(scenes[scenes.length - 1].problems || []),
      `Le héros n'est nommé que dans ${Math.round(part * 100)} % des scènes : il en faut 70 %.`,
    ];
    scenes[scenes.length - 1].fragile = true;
  }

  // Plafond des prénoms : règle NON bloquante. L'avertissement est posé en
  // dernier, car la relance de la chute remplace les problèmes de la scène 18.
  if (distribution && scenes.length) {
    const plF = plafondPrenoms(scenes, distribution);
    if (!plF.ok) {
      const lastP = scenes[scenes.length - 1];
      lastP.problems = [...(lastP.problems || []), ...plF.avertissements];
      lastP.fragile = true;
    }
  }

  // ---- TITRES SANS PRÉNOMS (série 27, non bloquant) : au plus 1 titre sur 6
  // contient un prénom (première apparition, chute). Réécriture du titre
  // seulement, par la même fonction que l'import et la mise à jour des scripts.
  let titresTouches: number[] = [];
  let titresAvert: string[] = [];
  if (scenes.length) {
    const rt = reecrireTitresSansPrenoms(scenes as any[], distribution || undefined);
    if (rt.reecrits.length) {
      for (let i = 0; i < scenes.length; i++) {
        const t = (rt.scenes[i] as any)?.titre;
        if (t) scenes[i].titre = t;
      }
      titresTouches = rt.reecrits;
    }
    titresAvert = rt.avertissements;
    if (titresAvert.length && scenes.length) {
      const lastT = scenes[scenes.length - 1];
      lastT.problems = [...(lastT.problems || []), ...titresAvert];
    }
  }
  // Re-contrôle le plafond global (voix + sous-titres + titres) : un
  // avertissement clair est posé sur la dernière scène s'il reste dépassé.
  if (distribution && scenes.length) {
    const plT = plafondPrenoms(scenes as any, distribution);
    if (!plT.ok) {
      const lastP2 = scenes[scenes.length - 1];
      lastP2.problems = [...new Set([...(lastP2.problems || []), ...plT.avertissements])];
      lastP2.fragile = true;
    }
  }
  const title = topic.replace(/\s+/g, " ").trim().slice(0, 90);
  const hashtags = [...new Set(words(topic).slice(0, 3))].map((w) => `#${w}`);
  return {
    title,
    hook: topic,
    caption: objectif,
    // L'objectif suit le script : sans lui, la vidéo le perdait à l'enregistrement.
    objectif,
    // La distribution ne change pas d'un bout à l'autre du film.
    distribution: distribution || undefined,
    // Le verdict du relecteur, avec ses preuves : le rapport le cite tel quel.
    relecture: relecture || undefined,
    ...({ partHeros: distribution ? part : undefined } as any),
    hashtags: hashtags.length ? hashtags : ["#histoire"],
    scenes,
    source: "ai",
    provider: "small",
    targetSeconds,
    // Débit mesuré de la voix choisie (Edge 4,21 ; ElevenLabs George 2,65).
    estimatedSeconds: secondes(),
    algoScore: 0,
    agents: [],
    // Compteurs de la création, lus par le rapport de fiabilité.
    ...({ stats: { calls, regenerated, ajustees, relectures, secondes: secondes(), titresCrees, titresSansPrenom: titresTouches, titresAvert: titresAvert.length, voiceId: rythme.voiceId, motsParSeconde: rythme.motsParSeconde, fenetreMots: [rythme.minMots, rythme.maxMots], budgetS: Math.round(budget.totalMs / 1000), spentMs: budget.spentMs } } as any),
  } as Script;
}
