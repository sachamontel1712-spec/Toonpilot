import type { Style } from "./styles";
import { BudgetExceeded, createBudget, type Budget } from "./budget";
import { smallScript } from "./smallScript";
import { ensembleScript } from "./ensembleScript";
import { CTA_EN, NICHE_TAGS_EN } from "./topicsEn";
import { checkStory, repairTimeLabels, type StoryPlan } from "./storycheck";
import {
  AGENTS,
  MIN_MONETISABLE_SEC,
  WORDS_PER_SEC,
  auditAlgo,
  auditGarde,
  estimateSeconds,
  sceneBudget,
  wordCount,
  type AgentId,
  type AgentRun,
} from "./agents";

export type SerieOpt = { titre: string; partie: number; total: number };

/** Consigne de série : rappel pour les parties 2+, fin ouverte si ce n'est pas la dernière. */
function serieBlock(serie: SerieOpt): string {
  const lines = [
    `SÉRIE : « ${serie.titre} », partie ${serie.partie} sur ${serie.total}. C'est la même histoire qui continue, pas un sujet neuf.`,
  ];
  if (serie.partie > 1) {
    lines.push(
      "Scène 1 : rappelle en 8 mots ce qui s'est passé dans la partie précédente, sans le mot « précédent » ni « récapitulatif », puis enchaîne immédiatement sur l'action."
    );
    lines.push("Garde le même personnage, le même lieu et le même chiffre que les parties d'avant.");
  }
  if (serie.partie < serie.total) {
    lines.push(
      "Scène finale : ne réponds PAS à la question principale. Termine par une courte question au spectateur (6 mots maximum) qui donne envie de réclamer la suite : l'écran affichera « PARTIE suivante ? » par-dessus l'image."
    );
  } else {
    lines.push("C'est la dernière partie : boucle l'histoire et réponds à la question posée dans la partie 1.");
  }
  return lines.join("\n");
}

export type ScriptScene = {
  narration: string;
  text: string;
  emoji: string;
  mood: string;
  /** Temps de la structure : a RETOUR, b SES 24 H, c PROBLÈME, d TENTATIVE, e DÉPART, f CHUTE. */
  temps?: string;
  /** drôle, sérieux ou tendre. */
  ton?: string;
  /** Le fait neuf de la scène. */
  fait?: string;
  /** Ce qui, dans la scène précédente, amène ce fait. */
  cause?: string;
  /** Décor imposé par le plan (identifiant de lieu du moteur : street, workshop…). */
  lieu?: string;
  /** Heure de la scène : aube, jour, soir ou nuit. Règle le ciel et la lumière. */
  heure?: string;
  /** L'objet clé de l'histoire, quand la scène le nomme (ex. « velo »). */
  objet?: string;
  /** Qui agit dans la scène : revenant, heros ou tous. */
  qui?: string;
  /** Le verbe visible de la scène (reparer, pousser, frapper…). */
  action?: string;
  /** Titre court de la scène ([TITRE], 4 mots max, majuscules). */
  titre?: string;
  /** Vrai sur la dernière scène : c'est l'image de fin. */
  fin?: boolean;
  /**
   * Scène que le contrôle en code n'a pas réussi à corriger après deux essais.
   * Elle reste dans le script : une scène faible ne doit pas en bloquer 17.
   */
  fragile?: boolean;
  /** Ce qui clochait dans cette scène, en clair, pour le rapport. */
  problems?: string[];
};
export type Script = {
  title: string;
  hook: string;
  caption: string;
  hashtags: string[];
  scenes: ScriptScene[];
  source: "ai" | "offline";
  provider: string;
  /** Durée visée en secondes (au-delà de 1 min = monétisable). */
  targetSeconds: number;
  /** Durée estimée d'après le nombre de mots (affinée ensuite par la vraie voix). */
  estimatedSeconds: number;
  /** Note de l'agent Algo sur 100. */
  algoScore: number;
  /** Le rapport des 5 agents, affiché dans le studio. */
  agents: AgentRun[];
  /**
   * Ce que le revenant doit finir, gardé avec le script. Sans lui, l'objectif
   * posé par le plan disparaissait dès la création de la vidéo : les
   * relectures et le rapport n'avaient plus le fil de l'histoire.
   */
  objectif?: string;
  /** Le plan complet (objectif, objet clé, découpage), quand il existe. */
  plan?: StoryPlan;
  /** Les trois personnages fixes du film : héros, secondaire, élément central. */
  distribution?: import("./distribution").Distribution;
};

const MOODS = ["neutral", "shock", "happy", "think", "angry", "sad"];

/**
 * Un sujet qui dure dans le temps (« pendant un an », « chaque jour », « depuis
 * dix ans ») peut se dater : le calendrier fait partie de la règle. Un sujet
 * ponctuel (une ville, un objet, un métier) n'a aucune raison de dater ses
 * scènes. C'est le sujet qui décide, pas une consigne fixe.
 */
function topicSpansTime(topic: string): boolean {
  const hay = String(topic || "").toLowerCase();
  return /\b(pendant|depuis|chaque (jour|jours|nuit|nuits|matin|matins|soir|soirs|semaine|semaines|mois|an|ans|année|années)|tous les (jours|matins|mois)|toutes les (nuits|semaines)|for (a|an|one|two|three|\d+)|every (day|night|week|month|year)\b)/.test(hay);
}

/** La consigne de date donnée au scénariste, selon le sujet. */
function dateRule(topic: string): string {
  // « pendant 24 h » : l'histoire tient dans une seule journée, une date
  // (« MOIS 3 ») ferait croire qu'elle dure des semaines.
  if (/\b(24\s*h\b|24\s*heures?|une seule journ[ée]e)\b/i.test(String(topic || ""))) {
    return "- Le sujet tient dans une seule journée de 24 h : aucune date, aucun repère de temps (« JOUR 1 », « MOIS 3 »). L'heure (matin, midi, soir, minuit) suffit, et seulement quand elle compte.";
  }
  return topicSpansTime(topic)
    ? "- Le sujet dure dans le temps : tu peux dater la scène qui marque une étape (JOUR 12, MOIS 3, AN 2), une scène sur deux au maximum, et jamais dans la même phrase que la relance."
    : "- Le sujet ne parle pas de temps : aucune date, aucun repère de temps (« JOUR 1 », « MOIS 3 », « AN 2 », « trois jours plus tard »). L'histoire avance par les faits.";
}

/**
 * Un repère de temps en tête de scène (« JOUR 12 : », « MOIS 3. », « 3 jours
 * plus tard, ») : l'IA en mettait à chaque scène. On le retire, la scène garde
 * sa phrase.
 */
const DATE_LEAD = new RegExp(
  "^\\s*(" +
    "(jour|jours|journée|mois|an|ans|année|années|semaine|semaines|day|days|week|weeks|month|months|year|years)\\s*\\d+" +
    "|\\d+\\s*(jours?|semaines?|mois|ans?|années?|days?|weeks?|months?|years?)\\s*(plus\\s+tard|later|after)?" +
    "|(deux|trois|quatre|cinq|six|sept|huit|neuf|dix|two|three|four|five|six|seven|eight|nine|ten)\\s*(jours?|semaines?|mois|ans?|années?|days?|weeks?|months?|years?)\\s*(plus\\s+tard|later|after)?" +
    ")\\s*[:.\\-–—,]?\\s*",
  "i"
);
const noDate = (t: string) => String(t || "").replace(DATE_LEAD, "");

function pick<T>(arr: T[], i: number): T {
  return arr[Math.abs(i) % arr.length];
}

/* ---------------- Prompts des agents ---------------- */

const HOUSE_RULES = `Règles du studio :
- Le style décrit UNIQUEMENT le dessin : ne cite aucun jeu vidéo, aucune plateforme, aucune marque, aucun moteur.
- Langue : français, au présent. Le héros raconte à la première personne (« je ») ou on lui parle (« tu »). Jamais un narrateur qui décrit un personnage à la troisième personne.
- Ton : léger, drôle, absurde, concret. Le héros subit la règle avec humour, et chaque scène apporte un petit gag ou un détail ridicule.
- Le gag vient d'un détail concret : une file d'attente, un voisin, une étiquette collée de travers, un prix affiché. Jamais une vanne expliquée.
- Phrases de 8 à 12 mots, jamais plus. Une idée par phrase, aucun mot abstrait.
- Une scène = une idée : 21 à 23 mots par scène, jamais 25. Si l'histoire a besoin de plus, on ajoute une scène.
- Interdit, sauf si le sujet parle de police ou d'hôpital : enquête, commissariat, registre, reçu, dossier, badge, preuve, hôpital, « prouvent que », « déclenchent ».
- Aucun raisonnement abstrait : on ne relie pas une cause à une preuve (« les reçus prouvent que mes objets déclenchent les verrous »). On raconte ce qui arrive au héros, avec un chiffre et un objet qu'on voit.
- La narration raconte ce qui ARRIVE : la cause, la conséquence, ce que la règle fait au héros. Elle ne décrit pas ce qu'un personnage fait dans l'image.
  • Interdit (description d'écran) : « Lina court dehors, elle pousse la porte. »
  • Attendu (ce qui arrive) : « Je pousse la porte et elle refuse de s'ouvrir. »
- Aucun geste de mise en scène : s'accroupit, s'agenouille, pointe du doigt, agite, renifle, essuie ses mains, colle son oreille, tire un auvent.
- Le héros VIT la règle : elle tombe sur lui, il la subit, il essaie de la contourner.
- Une règle absurde et une conséquence concrète pour le héros : il perd quelque chose, il doit payer, il ne peut plus sortir.
- Un objet ou un chiffre concret peut revenir deux ou trois fois (« la chaussette jaune »), jamais dans chaque scène : sinon toutes les scènes se ressemblent.
- Chaque scène montre un événement absurde DIFFÉRENT, dans un lieu différent, avec un gag visuel neuf. Interdit de répéter la structure « À X, sept … » d'une scène à l'autre, et interdit de remettre le même nombre dans chaque scène.
- Un personnage secondaire (voisin, facteur, marchand) réagit dans plusieurs scènes : il hausse les épaules, ferme son rideau, tend un objet.
- Un petit gag par scène, pris dans le concret : une file d'attente, un voisin, une étiquette. Jamais une vanne expliquée.
- Deux personnages nommés au maximum : le héros et UN ami. L'ami garde toujours le même prénom et parle au plus deux fois dans toute l'histoire.
- Jamais « salut », « aujourd'hui on va voir », « abonne-toi », « like », « partage ».
- Une date seulement si le sujet est une règle qui dure dans le temps (jours, mois, années) ; sinon l'histoire avance par les faits, jamais par le calendrier.
- Un trucage à découvrir, bête et concret : le monde triche (un voisin, un règlement, une machine) et le héros tombe dessus.
- La fin est une chute d'UNE ligne, 12 mots maximum, drôle ou noire, qui reprend un mot de l'accroche. Jamais de morale, jamais « et toi ? ».
- La DURÉE vient de la voix, pas d'un montage : environ 2,6 mots par seconde. Si l'histoire est trop courte, ajoute des scènes (ou des mots), jamais des pauses ni des silences.`;

const LANG_LABEL: Record<string, string> = {
  fr: "français",
  en: "English",
  es: "español",
  it: "italiano",
  pt: "português",
  de: "Deutsch",
};

function langLabel(lang: string): string {
  return LANG_LABEL[String(lang || "").toLowerCase()] || lang;
}

/** Les règles du studio, avec la bonne langue de sortie. */
function houseRules(lang: string): string {
  if (String(lang || "").toLowerCase().startsWith("en")) {
    return HOUSE_RULES.replace(
      "- Langue : français, au présent. Le héros raconte à la première personne (« je ») ou on lui parle (« tu »). Jamais un narrateur qui décrit un personnage à la troisième personne.",
      '- Language: English, present tense. The hero speaks in the first person ("I") or the viewer is addressed ("you"). Never a narrator describing a character in the third person.'
    );
  }
  return HOUSE_RULES;
}

export function buildAnglePrompt(topic: string, style: Style, lang: string): string {
  return `Tu es l'agent Angle d'un studio de dessins animés verticaux (TikTok, Shorts, Reels).
Style visuel : "${style.name}" (${style.tagline}), ton : ${style.tone}.
Sujet brut : "${topic}".
Trouve l'angle le plus fort : une promesse concrète, un personnage, un lieu, un enjeu, un détail bizarre.
Pas de morale, pas de résumé, pas de question générale.
${houseRules(lang)}
Langue de sortie : ${langLabel(lang)}.
Réponds UNIQUEMENT en JSON : {"angle":"...","promesse":"...","personnage":"...","lieu":"..."}`;
}

export function buildHookPrompt(topic: string, angle: string, style: Style, lang: string): string {
  return `Tu es l'agent Accroche d'un studio de dessins animés verticaux. Ton seul travail : les 3 premières secondes.
Sujet : "${topic}". Angle : "${angle}". Style visuel : ${style.tagline}.
Écris une accroche de 10 MOTS MAXIMUM, une seule idée : une question directe au spectateur (« Et si toi aussi… ? »), ou la règle du monde suivie de sa conséquence sur lui (« Dans cette ville, … donc … »). Aucune présentation, aucun « salut », aucune description de décor. Interdits : « rien ne bouge », « comme d'habitude », « tout va bien » — on annonce ce qui ARRIVE, pas ce qui n'arrive pas.
Donne aussi le texte à afficher en gros (1 à 4 mots, MAJUSCULES, différent de l'accroche) et un emoji.
Langue : ${langLabel(lang)}.
Réponds UNIQUEMENT en JSON : {"hook":"...","text":"...","emoji":"..."}`;
}

export function buildPrompt(
  topic: string,
  style: Style,
  lang: string,
  sceneCount: number,
  targetSeconds: number,
  angle = "",
  hook = "",
  serie?: SerieOpt
): string {
  const n = Math.max(6, Math.min(18, sceneCount));
  const budget = sceneBudget(targetSeconds);
  const turn = Math.max(3, Math.round(n * 0.6));
  const totalWords = Math.round((targetSeconds - n * 0.3 - 1.4) * WORDS_PER_SEC);

  return `Tu es l'agent Scénariste d'un studio de dessins animés verticaux (TikTok, Shorts, Reels).
Style de la page : "${style.name}" — ${style.tagline}. Ton : ${style.tone}.
${houseRules(lang)}

Sujet : "${topic}".
${angle ? `Angle imposé par l'agent Angle : ${angle}` : ""}
${hook ? `Accroche imposée par l'agent Accroche (scène 1, ne la change pas) : "${hook}"` : ""}

Objectif de durée : ${targetSeconds} secondes (minimum ${MIN_MONETISABLE_SEC} s pour être monétisable), soit environ ${totalWords} mots de narration au total.
${serie ? serieBlock(serie) + "\n" : ""}Découpe EXACTEMENT ${n} scènes, ${budget.wordsPerScene} mots de narration par scène (±1, jamais plus de 24). Une scène = une idée : une scène courte ne dure pas assez, une scène de 25 mots fait fuir.

STRUCTURE IMPOSÉE sur ${n} scènes — six temps, dans cet ordre :
- a RETOUR : le revenant apparaît dans le quartier, lieu nommé. C'est l'accroche (« Dans cette ville, … donc … »), 12 mots maximum.
- b SES 24 H : ce qu'il fait pendant son jour, 2 à 4 scènes, un fait neuf par scène.
- c PROBLÈME CAUSÉ : une conséquence concrète qui touche le héros ou le quartier.
- d TENTATIVE : le héros essaie de résoudre le problème, au moins 2 scènes, un échec puis une demi-réussite.
- e DÉPART : le revenant repart à la fin des 24 h, avec une émotion précise.
- f CHUTE : une dernière image qui répond à l'accroche et rappelle « chaque mois ».
Chaque scène apporte un FAIT NOUVEAU et sa CAUSE, et porte son ton : drôle, sérieux ou tendre. Les gags vont dans les 24 h et la tentative ; le problème, le départ et la chute peuvent être graves ou touchants. Jamais plus de trois scènes de suite au même ton.
Varie les attaques de phrase : pas deux scènes de suite qui commencent par « À … » ou « Dans … », et pas le même nombre partout.
${dateRule(topic)}

Règles de rétention (agent Algo) :
- Chaque scène se termine sur une micro-tension : on doit vouloir la suivante.
- Chaque scène apporte un petit gag ou un détail ridicule et concret. Le ton reste léger : ce n'est pas un thriller.
- Toutes les 2 scènes, change d'émotion ou de décor (relance de l'attention).
- Le décor suit ce que raconte la scène, et reste dans les lieux du quotidien qui font rire : marché, parc, bus, cuisine, école, maison, magasin, boulangerie, rue. Nomme le lieu dans le texte (« au marché », « dans le bus ») sans le décrire. Jamais de ville en ville, et pas de commissariat, d'hôpital ni de dossier sauf si le sujet le demande.
- Interdit de redire la même chose avec d'autres mots : chaque scène apporte un fait nouveau, dans un lieu différent de la précédente.
- Aucune scène de transition vide (« les jours passent »), aucun récapitulatif.
- Le chiffre annoncé au début revient au retournement et à la fin.

Règles d'écriture :
- Narration : 8 à 12 mots par phrase, jamais plus. Une seule idée par phrase, pas de subordonnées empilées. La voix doit respirer entre deux scènes.
- Si le sujet commence par « Dans cette ville » / « Dans ce monde », l'accroche reprend ces mots exacts, comme les références.
- Le héros peut courir, tomber ou attraper : le moteur anime ces mots. Mais la phrase dit POURQUOI et CE QUI ARRIVE, jamais la mise en scène. « Je cours vers la porte et elle est déjà fermée » est bon ; « Lina court dehors, elle s'accroupit » ne l'est pas.
- UN SEUL AMI NOMMÉ (toujours le même prénom : Malo), deux répliques au maximum dans toute l'histoire, entre guillemets (« un euro »). Pas de dialogue ping-pong. Sans lui, la scène est un monologue du héros.
- "text" : 1 à 4 mots en MAJUSCULES, différents de la narration, c'est le mot qui compte.
- "emoji" : un seul emoji par scène. "mood" parmi : neutral, shock, happy, think, angry, sad — varie les émotions, « shock » au maximum deux fois dans tout le script.
- Titre : 20 à 60 caractères, il donne envie sans raconter la fin.
- "caption" : commence par ce que les gens tapent dans la recherche, puis une vraie question.
- "hashtags" : 5 maximum, 3 sur la niche et 2 sur le sujet. Jamais #fyp, #viral, #pourtoi.

Réponds UNIQUEMENT avec ce JSON, sans texte avant ni après, sans balises markdown :
{"title":"...","hook":"...","caption":"...","hashtags":["#..."],"scenes":[{"narration":"...","text":"...","emoji":"...","mood":"neutral","temps":"a","ton":"drôle","fait":"...","cause":"..."}]}`;
}

/**
 * Version « un seul appel » pour les IA gratuites : le fournisseur sans clé
 * n'accepte qu'une requête toutes les 45 s, donc les trois agents écrivains
 * travaillent dans le même appel, dans l'ordre.
 */
/**
 * Étape 1 : le plan court. Le modèle pose l'élément du titre, trois escalades,
 * le retournement et la chute AVANT d'écrire les scènes. Un modèle gratuit qui
 * part directement dans les scènes se perd vite dans une liste de lieux.
 */
/**
 * Le plan en six temps. C'est la structure de toute l'histoire : le retour du
 * revenant, ses 24 h, le problème qu'il cause, la tentative du héros, le
 * départ, la chute. L'agent Plan la pose AVANT les scènes, avec le même
 * personnage principal et le même revenant du début à la fin.
 */
export function buildPlanPrompt(topic: string, style: Style, lang: string, sceneCount: number): string {
  return `Tu es l'agent Plan d'un studio de dessins animés verticaux (TikTok, Shorts, Reels). Tu ne racontes pas encore : tu poses le plan.
Style visuel : "${style.name}". Ton : ${style.tone}.
Sujet : "${topic}".
${houseRules(lang)}
Le SUJET est imposé : garde son intrigue exacte. N'invente pas un autre angle (un loyer, une porte, un règlement, une amende) et ne remplace pas le personnage du sujet par un autre.

STRUCTURE OBLIGATOIRE, SIX TEMPS DANS CET ORDRE, ${sceneCount} scènes au total :
- a RETOUR : le revenant apparaît dans le quartier. C'est l'accroche, avec un lieu nommé (boulangerie, place, arrêt de bus).
- b SES 24 H : ce qu'il fait pendant son jour, 2 à 4 scènes, un fait neuf par scène.
- c PROBLÈME CAUSÉ : une conséquence concrète de sa présence, qui touche le héros ou le quartier.
- d TENTATIVE : le héros essaie de résoudre le problème, au moins 2 scènes, un échec puis une demi-réussite.
- e DÉPART : le revenant repart quand les 24 h se terminent, avec une émotion précise.
- f CHUTE : une dernière image qui répond à l'accroche et rappelle « chaque mois ».
Chaque scène apporte un FAIT NOUVEAU et a une CAUSE : ce qui, dans la scène précédente, l'amène. Aucune scène ne rejoue la précédente.
Le MÊME héros et le MÊME revenant du début à la fin. Le revenant est un habitant du quartier, visible et reconnaissable (vêtement, couleur, objet tenu), jamais un fantôme transparent qu'on devine à peine.

OBJECTIF DU REVENANT — c'est le fil de TOUTE l'histoire :
- « objectif » : UNE chose précise et simple qu'il veut finir pendant ses 24 h, 10 mots maximum (dire une chose à quelqu'un, rendre un objet, finir une réparation, goûter un plat une dernière fois).
- L'objectif vient du sujet et du métier du revenant. Il ne change plus jusqu'à la chute. Ce qui n'aide pas l'objectif n'entre pas dans l'histoire.
- Chaque scène fait avancer cet objectif, et chaque scène a son OBSTACLE (« obstacle », 6 mots maximum) : la personne, la règle, le retard ou le malentendu qui bloque le revenant à cet instant.
- Le gag vient de l'obstacle ou de la réaction des vivants (surprise, peur, politesse déplacée), jamais d'un objet inventé.
INTERDIT : un gag fondé sur un handicap ou une maladie ; un objet ou un lieu qui ne sert pas l'objectif (fauteuil roulant, robinet qui inonde la rue, pantoufles à trois pommes) ; une phrase de remplissage ; un mot qui n'existe pas.

DÉCOR, HEURE ET OBJET — le dessin doit montrer ce que la phrase dit :
- « objetCle » : l'objet de l'histoire, un seul pour tout le film (un vélo, une lettre, une clé), 1 mot, sans accent (velo, lettre, cle). Il apparaît dans TOUTES les scènes qui le nomment.
- « lieu » par scène : UN identifiant pris dans cette liste, la seule que le moteur sait dessiner :
  street (rue), square (place), workshop (atelier), shop (boutique, vitrine), bakery (boulangerie), townhall (mairie), landing (palier, porche), garage (cour, garage), market (marché), kitchen (cuisine), bedroom (chambre), classroom (école), hallway (couloir), park (parc), library (bibliothèque), station (gare).
  Si la scène parle d'un lieu absent de la liste, prends le plus proche et garde le mot du lieu dans la phrase.
- « heure » par scène : aube, jour, soir ou nuit, déduite de la phrase (deux heures du matin = nuit, six heures = aube, le matin = jour).
- « qui » par scène : revenant, heros ou tous — qui agit à l'image.
- La DERNIÈRE scène porte « fin » : true, et son fait montre ce que dit la chute (l'enfant sur le vélo, la lettre ouverte).

ACTION — chaque scène montre un GESTE, pas deux personnages debout face à face :
- « action » par scène : UN verbe pris dans cette liste, celle que le moteur sait jouer :
  reparer (penché sur l'objet avec un outil), pousser (l'objet avance avec le personnage), frapper (poing levé devant la porte), rouler (assis sur le vélo, il avance), courir (course rapide), barriere (une barre ou une grille se lève), poser (il pose l'objet et recule d'un pas), donner (il tend l'objet de la main), appeler (téléphone à l'oreille), parler (il parle en gestes), montrer (il pointe l'objet), emmener (il tire quelqu'un par la main), regarder (il se penche pour regarder), marcher (il traverse).
- Le verbe doit être possible à DESSINER sans le son : « frappe » se voit, « décide » ne se voit pas.
- Jamais deux scènes de suite le même verbe : l'image doit changer.
- La dernière scène (« fin ») a un verbe de mouvement : rouler, poser, donner.
EXEMPLES DE SCÈNES QUI TIENNENT DEBOUT (inventés pour toi, ne les copie pas) :
- rendre un vélo réparé à une enfant → la porte de l'atelier est fermée → le nouveau gérant le prend pour un voleur
- rendre une lettre à sa voisine → elle a déménagé la semaine d'avant → le gardien refuse de donner l'adresse
- finir la réparation du four → la pièce manque → le vendeur ferme plus tôt le jour du marché
TON : l'histoire est drôle quand c'est drôle, sérieuse quand il faut. Chaque scène a un ton : « drôle », « sérieux » ou « tendre ». Les gags absurdes vont dans les 24 h (b) et la tentative (d). Le problème (c), le départ (e) et la chute (f) peuvent être sérieux ou touchants. Pas de gag gratuit : un gag découle du fait de la scène.
- Un lieu nommé dans une phrase EST le décor de cette scène (mairie, boulangerie, bus). N'invente pas de lieu que le sujet ne dit pas.
- element : l'élément du titre, en 2 à 4 mots.
- personnage : le héros, en 3 mots maximum.
- revenant : le revenant du sujet, en 3 mots maximum, avec son trait visible (veste bleue, casquette, clé à la main).
- objectif : ce que le revenant veut finir pendant ses 24 h, 10 mots maximum, choisi pour le sujet et gardé jusqu'à la chute.
- accroche : la règle du sujet et sa conséquence, 12 mots maximum.
- temps : les six temps, chacun avec son identifiant (a à f) et un résumé concret d'une phrase, avec le ton et le nombre de scènes prévu.
- scenes : le découpage EXACT de ${sceneCount} scènes, dans l'ordre. Chaque scène a son temps (« temps » : a à f), son ton (« ton »), son fait neuf (« fait », 8 mots maximum), son obstacle (« obstacle », 6 mots maximum : qui ou quoi le bloque), son décor (« lieu », identifiant de la liste), son heure (« heure »), qui agit (« qui »), son geste (« action », un verbe de la liste) et sa cause (« cause », 6 mots maximum, qui reprend un objet ou un mot de la scène d'avant). AUCUNE cause vide : même la première scène après le retour a une cause (ce qui vient de se passer). C'est le plan que le scénariste suit ensuite, scène par scène.
- objetCle : l'objet de l'histoire, 1 mot. Il ne change pas.
- Alterne les tons : jamais plus de deux scènes de suite au même ton. Nomme le lieu dans le fait de chaque scène, et mets « 24 h » dans au moins trois faits (b, c et e).
- escalades : trois faits DIFFÉRENTS des 24 h, chacun plus fort, avec un verbe d'action différent (vendre, bloquer, inonder…).
- retournement : le trucage découvert, concret et bête (dans la tentative).
- chute : une ligne de 12 mots maximum qui répond à l'accroche et rappelle « chaque mois ».
- motsCles : 3 à 5 mots du sujet qui doivent apparaître dans les scènes.
Langue : ${langLabel(lang)}.
Réponds UNIQUEMENT en JSON, sans markdown : {"element":"...","personnage":"...","revenant":"...","objectif":"...","objetCle":"velo","accroche":"...","temps":[{"id":"a","resume":"...","ton":"drôle","scenes":2},{"id":"b","resume":"...","ton":"drôle","scenes":4}],"scenes":[{"temps":"a","ton":"drôle","fait":"...","obstacle":"...","cause":"...","lieu":"street","heure":"nuit","qui":"revenant","action":"pousser","objet":"velo","fin":false}],"escalades":["...","...","..."],"retournement":"...","chute":"...","motsCles":["..."]}`;
}

export function buildOneShotPrompt(
  topic: string,
  style: Style,
  lang: string,
  sceneCount: number,
  targetSeconds: number,
  serie?: SerieOpt,
  plan?: StoryPlan | null,
  /** La scène d'avant, quand on écrit la suite en plusieurs paquets. */
  carry = "",
  /** Le paquet écrit : scènes from+1 à to d'un film de total scènes. */
  range?: { from: number; to: number; total: number },
): string {
  const n = Math.max(6, Math.min(18, sceneCount));
  const budget = sceneBudget(targetSeconds);
  const turn = Math.max(3, Math.round(n * 0.6));
  const totalWords = Math.round((targetSeconds - n * 0.3 - 1.4) * WORDS_PER_SEC);
  // Le plan a déjà découpé les scènes : le scénariste n'écrit QUE la
  // narration, ce qui laisse toute la place aux mots. La voix fr mesure ~3,2
  // mots par seconde : 18 scènes de 17 mots tiennent 90 s, 11 scènes de 19
  // mots n'en tenaient que 68.
  const withCanvas = !!plan?.outline?.length;
  // 20 mots, UNE seule phrase par scène : la voix rogne ~1 s de blanc par
  // phrase, donc deux phrases courtes par scène coûtaient 2 s. 18 scènes de
  // 20 mots en une phrase donnent ~350 mots, soit 90 s réelles.
  const per = withCanvas ? 22 : budget.wordsPerScene;
  // 4,4 mots par seconde : mesure sur la voix fr-homme (435 mots → 96 s,
  // 362 mots → 81 s). Avec 4,1 le script sortait trop court et la boucle de
  // durée rajoutait deux réécritures pour rien.
  const aimWords = withCanvas ? Math.round(targetSeconds * 4.55) : totalWords;
  return `Tu es un studio de 5 agents qui écrit des dessins animés verticaux (TikTok, Shorts, Reels). Tu fais leur travail dans cet ordre, sans le montrer.

Style visuel : "${style.name}" — ${style.tagline}. Ton : ${style.tone}.
${houseRules(lang)}
Sujet : "${topic}".
${
    range && range.total > n
      ? `PAQUET : tu écris UNIQUEMENT les scènes ${range.from + 1} à ${range.to} du film (${range.total} scènes au total). N'écris ni le début ni la fin de l'histoire : elle continue après ce paquet. Le découpage du plan ci-dessous fait foi, scène par scène.`
      : ""
  }
${carry ? `SUITE : la scène d'avant finit par « ${carry} ». La première scène de ce paquet en découle directement : ne recommence pas l'histoire et ne rejoue aucun gag déjà vu.` : ""}
Le sujet est imposé : toute l'histoire reste sur CE sujet. Interdit de le remplacer par un autre angle (un loyer, une porte, un règlement, une amende) ou par un autre personnage. Si le sujet donne une durée (« pendant 24 h »), chaque scène montre ce qui arrive dans cette durée.
Si le sujet parle d'un revenant de 24 h : montre qui revient (un habitant du quartier), ce qu'il fait dans ces 24 h, et la réaction des voisins. Pas un vol d'affaires du héros.
- Même personnage et même trait visible du début à la fin. Chaque scène apporte un fait nouveau qui découle de la précédente : jamais la même saynète avec un autre objet (pain, betterave, pomme).
- La dernière scène répond à l'accroche.
- Le lieu nommé dans la phrase est le décor affiché : pas de mairie remplacée par un bureau, pas de boulangerie remplacée par un parc.
Objectif de durée : ${targetSeconds} secondes (plus d'une minute pour être monétisable), environ ${aimWords} mots de narration.
${serie ? serieBlock(serie) + "\n" : ""}${range && range.total > n ? "VUE D'ENSEMBLE DE L'HISTOIRE (le découpage du plan fait foi) :" : `STRUCTURE OBLIGATOIRE — SIX TEMPS, DANS CET ORDRE, ${n} SCÈNES :`}
- a RETOUR : le revenant apparaît dans le quartier, lieu nommé. C'est l'accroche.
- b SES 24 H : ce qu'il fait pendant son jour, 2 à 4 scènes, un fait neuf par scène.
- c PROBLÈME CAUSÉ : une conséquence concrète qui touche le héros ou le quartier.
- d TENTATIVE : le héros essaie de résoudre le problème, au moins 2 scènes, un échec puis une demi-réussite.
- e DÉPART : le revenant repart à la fin des 24 h, avec une émotion précise.
- f CHUTE : une dernière image qui répond à l'accroche et rappelle « chaque mois ».
Chaque scène apporte un FAIT NOUVEAU et sa CAUSE : ce qui, dans la scène précédente, l'amène. Aucune scène ne rejoue la précédente.
Le MÊME héros et le MÊME revenant du début à la fin. Le revenant est un habitant du quartier, visible et reconnaissable (vêtement, couleur, objet tenu), pas un fantôme transparent qu'on devine à peine.
TON : chaque scène a un ton — « drôle », « sérieux » ou « tendre ». Les gags absurdes vont dans les 24 h (b) et la tentative (d). Le problème (c), le départ (e) et la chute (f) peuvent être sérieux ou touchants. Un gag découle du fait de la scène, jamais gratuit.
INTERDIT : un gag fondé sur un handicap ou une maladie ; un objet ou un lieu qui ne sert pas l'objectif du revenant (fauteuil roulant qui bloque un bus, robinet qui inonde la rue, pantoufles à trois pommes) ; une phrase de remplissage ; un mot qui n'existe pas.
${
    plan
      ? `PLAN DÉJÀ POSÉ — les scènes le suivent, elles ne le recopient pas :
- Élément du titre (il reste visible d'un bout à l'autre) : ${plan.element || "?"}
- Héros : ${plan.personnage || "le héros"}
- Revenant (même personnage, même trait visible, du début à la fin) : ${plan.revenant || "?"}
- Objectif du revenant (le même jusqu'à la chute, c'est le fil de l'histoire) : ${plan.objectif || "?"}
- Objet de l'histoire (il se voit dans les scènes qui le nomment) : ${plan.objetCle || "?"}
- Accroche : ${plan.accroche || "?"}
${(plan.temps || []).map((t) => `- ${t}`).join("\n")}
${(plan.outline || []).map((s, i) => `${range ? range.from + i + 1 : i + 1}. [${s.temps} · ${s.ton}] ${s.fait}${s.obstacle ? ` (obstacle : ${s.obstacle})` : ""}${s.lieu ? ` — décor : ${s.lieu}` : ""}${s.heure ? ` · heure : ${s.heure}` : ""}${s.qui ? ` · agit : ${s.qui}` : ""}${s.action ? ` · action : ${s.action}` : ""}${s.objet ? ` · objet : ${s.objet}` : ""}${s.fin ? " · image de fin" : ""} (cause : ${s.cause})`).join("\n")}
${plan.outline?.length ? "" : (plan.escalades || []).map((e, i) => `- Fait des 24 h ${i + 1} : ${e}`).join("\n")}
- Tentative / retournement : ${plan.retournement || "?"}
- Chute : ${plan.chute || "?"}
Le revenant apparaît dans au moins 60 % des scènes et garde son trait visible. Chaque scène garde l'élément du titre : jamais une simple visite d'un lieu.
`
      : ""
  }
1) Agent Angle : trouve l'angle le plus fort — une promesse concrète, un personnage, un lieu, un enjeu. Pas de morale, pas de résumé.
2) Agent Accroche : écris la scène 1, une seule phrase de 12 mots maximum : le revenant revient dans le quartier, avec un lieu nommé. Le héros dit « je », ou on lui dit « tu ». Aucun « salut », aucune description de décor, aucun « rien ne bouge » (on annonce ce qui arrive).
3) Agent Scénariste : découpe EXACTEMENT ${n} scènes de ${per} mots chacune (±1, jamais plus de 22). Une scène = une idée.
   - Suis le découpage du plan, scène par scène, dans le même ordre : le temps, le ton, le fait et la cause sont DÉJÀ posés. Tu n'écris que la narration, le texte à l'écran, l'emoji et l'humeur.
   - UNE SEULE phrase par scène, de 18 à 22 mots, sans point au milieu : la voix rogne un blanc à chaque phrase, donc deux phrases courtes raccourcissent le film.
   - Chaque narration dit « quartier » et nomme son lieu (boulangerie, place, mairie, bus, parc) : le décor affiché doit être celui que le texte dit.
   - Trois narrations au moins disent « 24 h » (le retour, le problème, le départ) : c'est la règle du sujet.
   - Ne recopie pas les champs temps, ton, fait et cause dans le JSON : ils sont ajoutés après, dans l'ordre du plan.
   - Chaque scène se passe dans un lieu nommé par le texte (marché, parc, bus, couloir, cuisine, école, mairie, maison) et ne redit jamais la scène d'avant avec d'autres mots.
   ${!range || range.to === range.total ? "- La chute est une seule ligne de 12 mots maximum, qui répond à l'accroche et rappelle « chaque mois »." : "- Ce paquet ne contient pas la chute : n'écris pas de dernière image, l'histoire continue."}
   ${dateRule(topic)}
4) Agents Algo et Garde-fou : avant de répondre, vérifie que la durée dépasse 61 s, que chaque scène finit sur une micro-tension, que le décor ou l'émotion change toutes les 2 scènes, qu'aucune marque, aucun jeu, aucune plateforme n'est cité, et que les chiffres sont exacts.

Règles d'écriture :
- Narration : 8 à 12 mots par phrase, jamais plus. Une seule idée par phrase, pas de subordonnées empilées. La voix respire entre deux scènes.
- Mots du français courant seulement : pas de mot rare, technique ou littéraire (pupitre, caquette, ribambelle). Un enfant de dix ans doit comprendre chaque mot.
- La fin de chaque phrase ajoute un fait utile (l'objet qui change de main, le chiffre, la conséquence), jamais une clause décorative du genre « avec un ruban » ou « dans une lumière douce ».
- Chaque scène apporte un petit gag concret : une file d'attente, un voisin, une étiquette. Ton léger et absurde, jamais un thriller : ni commissariat, ni registre, ni reçu, ni hôpital, sauf si le sujet le demande.
- Si le sujet commence par « Dans cette ville » / « Dans ce monde », l'accroche reprend ces mots exacts.
- Le héros peut courir, tomber ou attraper (le moteur anime ces mots), mais la phrase dit POURQUOI et CE QUI ARRIVE, jamais la mise en scène : ni « elle s'accroupit », ni « il pointe du doigt ».
- UN SEUL AMI NOMMÉ, toujours le même prénom (Malo), deux répliques au maximum dans toute l'histoire, entre guillemets (« un euro »).
- "text" : 1 à 4 mots en MAJUSCULES, différents de la narration. "emoji" : un seul. "mood" parmi neutral, shock, happy, think, angry, sad — varie les émotions, « shock » au maximum deux fois dans tout le script.
- Titre : 20 à 60 caractères. "caption" : ce que les gens tapent dans la recherche, puis une vraie question.
- "hashtags" : 5 maximum, 3 de niche + 2 de sujet. Jamais #fyp, #viral, #pourtoi.
- Langue : ${langLabel(lang)}.

Réponds UNIQUEMENT avec ce JSON, sans markdown et sans texte autour :
{"angle":"...","personnage":"...","lieu":"...","hook":"...","hookText":"...","title":"...","caption":"...","hashtags":["#..."],"scenes":[{"narration":"...","text":"...","emoji":"...","mood":"neutral","temps":"a","ton":"drôle","fait":"...","cause":"..."}]}`;
}

export function buildFixPrompt(script: Script, fixes: string[], lang: string): string {
  return `Tu es l'agent Scénariste. Voici un script déjà écrit, avec le rapport des agents Algo et Garde-fou.

Script :
${JSON.stringify({ title: script.title, hook: script.hook, caption: script.caption, hashtags: script.hashtags, scenes: script.scenes })}

Corrections demandées :
${fixes.map((f, i) => `${i + 1}. ${f}`).join("\n")}

Réécris le script corrigé : garde exactement ${script.scenes.length} scènes, la même histoire et le même ordre, mais applique chaque correction. La durée doit rester au-dessus de ${MIN_MONETISABLE_SEC} secondes. Elle vient de la voix (environ 2,6 mots par seconde) : pour rallonger, ajoute des mots dans les scènes, jamais des pauses.
Garde la première personne (« je ») ou le « tu », 8 à 12 mots par phrase, une narration qui raconte ce qui arrive, jamais ce que le personnage fait dans l'image, le ton léger et absurde (un petit gag par scène) et 21 à 23 mots par scène, jamais 25.
Garde la structure en six temps, le même héros et le même revenant, le fait neuf et la cause de chaque scène, et son ton. Ne déplace pas une scène d'un temps à l'autre : corrige-la sur place.
Langue : ${langLabel(lang)}.
Réponds UNIQUEMENT avec le JSON complet, même format, sans markdown :
{"title":"...","hook":"...","caption":"...","hashtags":["#..."],"scenes":[{"narration":"...","text":"...","emoji":"...","mood":"neutral","temps":"a","ton":"drôle","fait":"...","cause":"..."}]}`;
}

/**
 * Rapprochement de la durée : le script est écrit, la voix est mesurée trop
 * courte ou trop longue. On garde la même histoire et les mêmes scènes, seuls
 * les mots changent.
 */
/* ---------------- Relecteur de sens ---------------- */

/**
 * Le rapport du relecteur de sens : ce que chaque scène veut dire, et les
 * numéros des scènes qu'un spectateur ne comprend pas.
 */
export type SenseReport = {
  objectif: string;
  resume: string;
  scenes: { n: number; veut: string; arrive: string; suite: string; clair: boolean }[];
  /** Numéros de scènes (à partir de 1) à réécrire. */
  faibles: number[];
};

/** Les scènes lisibles par le relecteur, une par ligne. */
function senseLines(script: Script): string {
  return script.scenes
    .map((s, i) => {
      const meta = [s.temps ? `temps ${s.temps}` : "", s.ton ? `ton ${s.ton}` : "", s.fait ? `fait : ${s.fait}` : "", s.cause ? `cause : ${s.cause}` : ""]
        .filter(Boolean)
        .join(" · ");
      return `${i + 1}. ${String(s.narration || "").trim()}${meta ? ` (${meta})` : ""}`;
    })
    .join("\n");
}

/**
 * Le second appel : il ne réécrit rien, il relit. Quatre questions par scène,
 * celles qu'un spectateur se pose sans les formuler.
 */
export function buildSensePrompt(script: Script, plan: StoryPlan | null, lang: string): string {
  return `Tu es le relecteur de sens d'un studio de dessins animés verticaux. Tu n'écris pas l'histoire : tu vérifies qu'un spectateur qui la voit une fois la comprend.
Titre : ${script.title || "?"}
Objectif du revenant posé au plan : ${plan?.objectif || "non écrit"}
Revenant : ${plan?.revenant || "?"}
Scènes, dans l'ordre :
${senseLines(script)}

Pour CHAQUE scène, réponds aux quatre questions, en 8 mots maximum par réponse :
- veut : que veut le revenant à cet instant ?
- arrive : que se passe-t-il ?
- suite : pourquoi cette scène est-elle la suite de la précédente ?
- clair : « oui » si un spectateur comprend la scène et son lien avec l'objectif, « non » sinon (gag sans cause, objet inventé, saut dans l'histoire).
Puis « faibles » : les numéros des scènes qui ne sont pas comprises, qui n'ont pas de lien avec l'objectif, ou qui arrivent sans cause. Liste vide si tout tient.
Langue : ${langLabel(lang)}.
Réponds UNIQUEMENT en JSON, sans markdown :
{"objectif":"...","scenes":[{"n":1,"veut":"...","arrive":"...","suite":"...","clair":"oui"}],"faibles":[2,7],"resume":"..."}`;
}

/** Lit le rapport du relecteur de sens. Jamais d'exception, jamais d'invention. */
export function parseSense(raw: any, total = 0): SenseReport {
  const scenes = (Array.isArray(raw?.scenes) ? raw.scenes : []).map((s: any, i: number) => {
    const n = Number(String(s?.n ?? s?.scene ?? i + 1).replace(/[^0-9]/g, "")) || i + 1;
    const flag = s?.clair ?? s?.clear ?? s?.compris;
    const clair = typeof flag === "boolean" ? flag : !/^(non|no|false|pas)\b/i.test(String(flag ?? "oui").trim());
    return {
      n,
      veut: String(s?.veut ?? "").slice(0, 120),
      arrive: String(s?.arrive ?? "").slice(0, 120),
      suite: String(s?.suite ?? "").slice(0, 120),
      clair,
    };
  });
  const listed = (Array.isArray(raw?.faibles) ? raw.faibles : [])
    .map((n: any) => Number(String(n).replace(/[^0-9]/g, "")))
    .filter((n: number) => Number.isFinite(n) && n >= 1);
  const fromScenes = scenes.filter((s) => !s.clair).map((s) => s.n);
  const faibles = [...new Set([...listed, ...fromScenes])]
    .filter((n) => !total || n <= total)
    .sort((a, b) => a - b);
  return {
    objectif: String(raw?.objectif ?? "").trim(),
    resume: String(raw?.resume ?? "").trim().slice(0, 300),
    scenes,
    faibles,
  };
}

/** La consigne de réécriture : seulement les scènes signalées, même ordre. */
export function buildSenseFixPrompt(script: Script, report: SenseReport, lang: string): string {
  const weak = report.faibles
    .map((n) => {
      const s = script.scenes[n - 1];
      const why = report.scenes.find((r) => r.n === n);
      if (!s) return "";
      const note = why ? ` (veut : ${why.veut || "?"} · arrive : ${why.arrive || "?"} · suite : ${why.suite || "?"})` : "";
      return `${n}. ${String(s.narration || "").trim()}${note}`;
    })
    .filter(Boolean)
    .join("\n");
  return `Tu es l'agent Scénariste. Un relecteur de sens vient de relire ce script : certaines scènes ne se comprennent pas.
Objectif du revenant : ${report.objectif || "gardé du plan"}
Scènes à réécrire (elles seules) :
${weak}

Réécris UNIQUEMENT ces scènes. Chacune : une seule phrase de 18 à 22 mots, qui montre le revenant en train d'avancer vers son objectif, l'obstacle du moment, et la réaction des vivants. Le gag vient de l'obstacle, jamais d'un objet inventé. Aucun gag fondé sur un handicap ou une maladie. Pas de phrase de remplissage.
Garde exactement ${script.scenes.length} scènes, le même ordre, et laisse intactes les scènes qui ne sont pas dans la liste : une scène réécrite reste la suite de celle d'avant et amène celle d'après.
Pour chaque scène, donne « narration », « text » (1 à 4 mots en MAJUSCULES), un « emoji » et un « mood » (neutral, shock, happy, think, angry, sad).
Langue : ${langLabel(lang)}.
Réponds UNIQUEMENT en JSON, sans markdown :
{"title":"...","scenes":[{"narration":"...","text":"...","emoji":"...","mood":"neutral"}]}`;
}

/**
 * Relecteur de sens : un second appel relit l'histoire scène par scène, puis
 * les scènes incomprises sont réécrites. `maxRounds` réécritures au maximum.
 * Si le relecteur échoue (quota, JSON illisible), le script reste tel quel :
 * un contrôle muet ne doit pas jeter une histoire écrite.
 */
export async function reviewSense(opts: {
  script: Script;
  plan?: StoryPlan | null;
  lang: string;
  llm: LlmSettings;
  /** Injectable pour les tests : aucun appel réseau si on passe une fonction. */
  call?: (prompt: string) => Promise<string>;
  /** Nombre de réécritures maximum (2 par défaut). */
  maxRounds?: number;
}): Promise<{ script: Script; faibles: number[]; relances: number }> {
  const { script, plan = null, lang, llm } = opts;
  const call = opts.call || ((prompt: string) => callLlmWaited(prompt, llm));
  const maxRounds = Math.max(0, Math.min(2, opts.maxRounds ?? 2));
  let current = script;
  let faibles: number[] = [];
  let relances = 0;
  for (let round = 0; round <= maxRounds; round++) {
    let report: SenseReport;
    try {
      report = parseSense(extractJson(await call(buildSensePrompt(current, plan, lang))), current.scenes.length);
    } catch (e: any) {
      console.warn("Relecteur de sens indisponible, script gardé tel quel:", e?.message);
      return { script: current, faibles, relances };
    }
    faibles = report.faibles;
    if (!faibles.length || relances >= maxRounds) break;
    try {
      const fixed = extractJson(await call(buildSenseFixPrompt(current, report, lang)));
      const rewritten = Array.isArray(fixed?.scenes) ? fixed.scenes : [];
      let changed = 0;
      for (const n of faibles) {
        const cur = current.scenes[n - 1];
        const src = rewritten[n - 1];
        if (!cur || !src) continue;
        const narration = String(src?.narration ?? "").replace(/\s+/g, " ").trim();
        if (narration.length > 4 && narration !== cur.narration) {
          cur.narration = narration;
          changed++;
        }
        const text = String(src?.text ?? "").replace(/\s+/g, " ").trim();
        if (text) cur.text = text;
        const emoji = String(src?.emoji ?? "").trim();
        if (emoji) cur.emoji = emoji.slice(0, 6);
        const mood = String(src?.mood ?? "").trim();
        if (MOODS.includes(mood)) cur.mood = mood;
      }
      relances++;
      // Une réécriture sans effet : le second essai dirait la même chose.
      if (!changed) break;
    } catch (e: any) {
      console.warn("Relecteur de sens : réécriture impossible:", e?.message);
      break;
    }
  }
  return { script: current, faibles, relances };
}

export function buildResizePrompt(
  script: Script,
  lang: string,
  targetSeconds: number,
  currentSeconds: number,
  aimWords: number,
  direction: "longer" | "shorter"
): string {
  const n = script.scenes.length || 12;
  const spoken = script.scenes.reduce((k, s) => k + wordCount(s.narration), 0);
  const gap = Math.abs(targetSeconds - Math.round(currentSeconds));
  const per = Math.max(1, Math.round(Math.abs(aimWords - spoken) / n));
  const move =
    direction === "longer"
      ? `Rallonge-le : il manque ${gap} s. Le script fait ${spoken} mots ; vise environ ${aimWords} mots AU TOTAL, pas plus.
- Ajoute environ ${per} mots par scène (2 de plus ou de moins, jamais le double) : un FAIT UTILE de plus (une conséquence, un chiffre, un objet qui change de main, une réaction), jamais une répétition, jamais une phrase qui annonce qu'il ne se passe rien.
- Interdit : allonger en collant une clause décorative en fin de phrase (« avec un ruban », « dans le silence », « sans un mot »). Si le fait ne peut pas grandir, ajoute une réaction ou un chiffre.`
      : `Raccourcis-le : il dépasse la cible de ${gap} s. Le script fait ${spoken} mots ; vise environ ${aimWords} mots AU TOTAL, pas moins.
- Retire environ ${per} mots par scène (2 de plus ou de moins, jamais le double) : coupe les adjectifs en trop et les détails qui ne servent pas l'histoire. N'ajoute aucun fait nouveau et garde chaque scène qui compte.`;
  return `Tu es l'agent Scénariste. La voix du script ci-dessous dure ${Math.round(currentSeconds)} s. La cible est ${targetSeconds} s.

Script :
${JSON.stringify({ title: script.title, hook: script.hook, caption: script.caption, hashtags: script.hashtags, scenes: script.scenes })}

${move}
- Garde EXACTEMENT ${n} scènes, le même ordre, la même histoire, le même personnage et le même chiffre.
- Garde la première personne (« je ») ou le « tu », 8 à 12 mots par phrase, et l'objet ou le chiffre qui revient.
- La narration raconte ce qui arrive, jamais ce que le personnage fait dans l'image : ni « elle s'accroupit », ni « il pointe du doigt ».
- Ne mets pas de virgule dans la narration : elle sera lue d'une traite.
- Garde le ton léger et absurde, 21 à 23 mots par scène, jamais 25, et un petit gag par scène.
- Chaque scène reste une scène jouée par le héros, avec un texte à l'écran de 1 à 4 mots en MAJUSCULES.
- Garde les champs « temps », « ton », « fait » et « cause » de chaque scène, sans les déplacer.
- Garde exactement le même titre, la même accroche, la même description et les mêmes hashtags.
- Langue : ${langLabel(lang)}.

Réponds UNIQUEMENT avec ce JSON, sans markdown et sans texte autour :
{"title":"...","hook":"...","caption":"...","hashtags":["#..."],"scenes":[{"narration":"...","text":"...","emoji":"...","mood":"neutral","temps":"a","ton":"drôle","fait":"...","cause":"..."}]}`;
}

/**
 * Deuxième écriture quand la voix mesurée sort de la tolérance : renvoie la
 * version rallongée (ou raccourcie), ou null si l'IA ne répond pas.
 */
export async function resizeScript(opts: {
  script: Script;
  style: Style;
  lang: string;
  llm: LlmSettings;
  targetSeconds: number;
  currentSeconds: number;
  direction: "longer" | "shorter";
}): Promise<Script | null> {
  const { script, style, lang, llm, targetSeconds, currentSeconds, direction } = opts;
  const spoken = script.scenes.reduce((n, s) => n + wordCount(s.narration), 0);
  // vitesse réelle mesurée sur cette voix : c'est elle qui dit combien de mots changer
  const wps = currentSeconds > 1 && spoken ? spoken / currentSeconds : WORDS_PER_SEC;
  const aimWords = Math.max(20, Math.round(spoken + (targetSeconds - currentSeconds) * wps));
  try {
    // Le modèle gratuit tronque une réponse de 18 scènes (JSON invalide :
    // « Expected ']' »), et la rallonge échouait deux fois sur deux. On
    // demande donc la correction en deux paquets, puis on les recolle.
    const n = script.scenes.length || 12;
    const cut = Math.ceil(n / 2);
    const parts = n >= 12 ? [script.scenes.slice(0, cut), script.scenes.slice(cut)] : [script.scenes];
    const scenes: ScriptScene[] = [];
    for (const part of parts) {
      const k = part.length / Math.max(1, n);
      const raw = extractJson(
        await callLlmWaited(
          buildResizePrompt(
            { ...script, scenes: part },
            lang,
            Math.round(targetSeconds * k),
            currentSeconds * k,
            Math.max(10, Math.round(aimWords * k)),
            direction,
          ),
          llm,
        ),
      );
      const piece = normalize(raw, script.title, style, llm.provider, part.length, true);
      if (piece.scenes.length < Math.max(2, part.length - 2)) return null;
      // La structure ne se réécrit pas avec les mots : on garde les champs du
      // plan, scène par scène.
      keepStructureFields(piece.scenes, part);
      scenes.push(...piece.scenes);
    }
    const next: Script = { ...script, scenes };
    // le titre, l'accroche et la description de la première version sont gardés
    next.title = script.title;
    next.hook = script.hook;
    next.caption = script.caption;
    next.hashtags = script.hashtags;
    next.targetSeconds = targetSeconds;
    return next;
  } catch (e: any) {
    console.warn(direction === "longer" ? "Rallongement impossible :" : "Raccourcissement impossible :", e?.message);
    return null;
  }
}

/* ---------------- Normalisation ---------------- */

function extractJson(raw: string): any {
  let s = raw.trim().replace(/^```(?:json)?/i, "").replace(/```$/i, "").trim();
  const start = s.indexOf("{");
  const end = s.lastIndexOf("}");
  if (start >= 0 && end > start) s = s.slice(start, end + 1);
  return JSON.parse(s);
}

/** Mots pleins d'une phrase, sans accents : sert à repérer deux scènes jumelles. */
function scriptWords(text: string): string[] {
  return String(text || "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .split(/[^a-z0-9']+/)
    .filter((w) => w.length > 3);
}

/** Part des mots de la phrase la plus courte que l'autre phrase reprend aussi. */
function sceneOverlap(a: string, b: string): number {
  const A = new Set(scriptWords(a));
  const B = new Set(scriptWords(b));
  if (!A.size || !B.size) return 0;
  let common = 0;
  for (const w of A) if (B.has(w)) common++;
  return common / Math.min(A.size, B.size);
}

export function normalize(raw: any, topic: string, style: Style, provider: string, maxScenes = 18, keepAll = false): Script {
  // les dates ne sont retirées que si le sujet ne parle pas de temps : une
  // histoire « chaque jour pendant un an » a le droit de dire JOUR 12.
  const cleanText = topicSpansTime(topic) ? (t: string) => t : noDate;
  const scenes: ScriptScene[] = (Array.isArray(raw?.scenes) ? raw.scenes : [])
    .map((s: any, i: number) => ({
      narration: cleanText(String(s?.narration ?? s?.text ?? "").replace(/\s+/g, " ").trim()),
      text: cleanText(String(s?.text ?? "").replace(/\s+/g, " ").trim()),
      emoji: String(s?.emoji ?? pick(style.emojis, i)).slice(0, 6),
      mood: MOODS.includes(String(s?.mood)) ? String(s.mood) : "neutral",
      // la structure voyage avec la scène : sans ces champs, le contrôle ne
      // peut pas vérifier les six temps, le fait neuf, la cause ni le ton.
      temps: String(s?.temps ?? s?.beat ?? "").trim().slice(0, 24),
      ton: String(s?.ton ?? s?.tone ?? "").trim().slice(0, 16),
      fait: String(s?.fait ?? s?.fact ?? "").replace(/\s+/g, " ").trim().slice(0, 160),
      cause: String(s?.cause ?? "").replace(/\s+/g, " ").trim().slice(0, 160),
    }))
    .filter((s: ScriptScene) => s.narration.length > 4)
    .slice(0, Math.max(6, Math.min(18, maxScenes)));

  if (scenes.length < 3) throw new Error("Script incomplet");

  // Une scène qui redit la précédente est du temps mort : on la retire. Sans ce
  // filtre, une IA qui perd le fil répétait deux fois la même image et la vidéo
  // semblait tourner en rond au milieu du script.
  // Deux scènes qui commencent par les mêmes mots racontent la même chose,
  // même si la fin change : on les repère aussi. Le seuil de recouvrement est
  // plus strict qu'avant (0,55 au lieu de 0,62).
  const opening = (t: string) =>
    String(t || "")
      .toLowerCase()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .split(/\s+/)
      .slice(0, 4)
      .join(" ");
  const kept: ScriptScene[] = [];
  for (let i = 0; i < scenes.length; i++) {
    const s = scenes[i];
    // La dernière scène boucle volontairement sur l'accroche : on la garde,
    // même si elle reprend des mots du début.
    if (i === scenes.length - 1) {
      kept.push(s);
      continue;
    }
    const start = opening(s.narration);
    const near = kept.some(
      (p) => sceneOverlap(p.narration, s.narration) >= 0.55 || (start.length > 8 && opening(p.narration) === start)
    );
    if (!near) kept.push(s);
  }
  // On applique le filtre dès qu'il reste de quoi faire une histoire (3 scènes).
  // Avant, un script de 8 scènes gardait ses doublons pour ne pas descendre
  // sous 6 : c'est exactement ce qui donnait des scènes qui se ressemblent.
  // `keepAll` : quand le plan a déjà découpé les scènes une par une, on garde
  // les 18. Le filtre anti-doublon en retirait deux et le film tombait à 72 s.
  if (!keepAll && kept.length >= 3 && kept.length < scenes.length) scenes.splice(0, scenes.length, ...kept);

  for (const s of scenes) {
    if (!s.text) s.text = s.narration.split(" ").slice(0, 4).join(" ");
  }

  const banned = ["#fyp", "#foryou", "#foryoupage", "#viral", "#pourtoi"];
  const hashtags: string[] = [];
  for (const h of Array.isArray(raw?.hashtags) ? raw.hashtags : []) {
    const tag = String(h).trim().replace(/\s+/g, "");
    if (!tag) continue;
    const full = tag.startsWith("#") ? tag : "#" + tag;
    if (banned.includes(full.toLowerCase()) || hashtags.includes(full)) continue;
    hashtags.push(full);
  }

  // La recette : 5 hashtags maximum, 3 sur la niche + 2 sur le sujet.
  for (const t of style.nicheTags) {
    if (hashtags.length >= 5) break;
    if (!hashtags.some((h) => h.toLowerCase() === t.toLowerCase())) hashtags.push(t);
  }
  for (const t of ["#shorts", "#animation"]) {
    if (hashtags.length >= 5) break;
    if (!hashtags.includes(t)) hashtags.push(t);
  }
  hashtags.length = Math.min(hashtags.length, 5);

  const estimatedSeconds = estimateSeconds(scenes);

  return {
    title: String(raw?.title || topic).slice(0, 90),
    hook: String(raw?.hook || scenes[0].narration).slice(0, 120),
    caption: String(raw?.caption || scenes[scenes.length - 1].narration).slice(0, 400),
    hashtags,
    scenes,
    source: provider === "offline" ? "offline" : "ai",
    provider,
    targetSeconds: 0,
    estimatedSeconds,
    algoScore: 0,
    agents: [],
  };
}

/* ---------------- Fournisseurs ---------------- */

/**
 * L'IA gratuite n'accepte qu'une génération toutes les 45 s. On respecte ce
 * délai nous-mêmes : sans lui, un deuxième appel (rallongement du script)
 * recevait un 402 et tout le script retombait en mode hors-ligne.
 */
const FREE_GAP_MS = 46_000;
let lastFreeCall = 0;

async function waitFreeSlot() {
  const wait = lastFreeCall + FREE_GAP_MS - Date.now();
  if (wait > 0) await new Promise((r) => setTimeout(r, wait));
  lastFreeCall = Date.now();
}

async function callFree(prompt: string, timeoutMs = 60000): Promise<string> {
  // L'attente du créneau gratuit compte dans le délai : sinon un appel bloqué
  // occupait la place du secours local et l'écran attendait sans fin.
  const started = Date.now();
  await waitFreeSlot();
  if (Date.now() - started > timeoutMs - 3000) {
    throw new Error("IA gratuite : quota — le créneau de 45 s n'entre pas dans le délai");
  }
  // Route POST : pas de limite de longueur d'URL pour les prompts longs.
  const res = await fetch("https://text.pollinations.ai/openai", {
    method: "POST",
    headers: { "Content-Type": "application/json", "User-Agent": "Mozilla/5.0" },
    body: JSON.stringify({ model: "openai", messages: [{ role: "user", content: prompt }] }),
    signal: AbortSignal.timeout(Math.min(120000, timeoutMs)),
  });
  const text = await res.text();
  if (res.status === 402) {
    throw new Error("IA gratuite : une seule génération toutes les 45 s — réessaie dans un instant");
  }
  if (res.ok) {
    try {
      const json: any = JSON.parse(text);
      const content = json?.choices?.[0]?.message?.content;
      return typeof content === "string" ? content : text;
    } catch {
      return text;
    }
  }
  // Ancienne route GET (prompts courts) en secours.
  const url = `https://text.pollinations.ai/${encodeURIComponent(prompt.slice(0, 1200))}?model=openai`;
  const g = await fetch(url, {
    headers: { "User-Agent": "Mozilla/5.0", Accept: "text/plain" },
    signal: AbortSignal.timeout(Math.min(75000, timeoutMs)),
  });
  if (!g.ok) throw new Error(`IA gratuite ${res.status}`);
  return await g.text();
}

async function callGemini(prompt: string, key: string, model: string, timeoutMs = 60000): Promise<string> {
  const m = model || "gemini-2.0-flash";
  const res = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/${m}:generateContent?key=${encodeURIComponent(key)}`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        contents: [{ role: "user", parts: [{ text: prompt }] }],
        generationConfig: { temperature: 0.95, responseMimeType: "application/json" },
      }),
      signal: AbortSignal.timeout(Math.min(120000, timeoutMs)),
    }
  );
  if (!res.ok) throw new Error(`Gemini ${res.status} ${(await res.text()).slice(0, 160)}`);
  const json: any = await res.json();
  return json?.candidates?.[0]?.content?.parts?.map((p: any) => p.text).join("") || "";
}

async function callGroq(prompt: string, key: string, model: string, timeoutMs = 60000): Promise<string> {
  const res = await fetch("https://api.groq.com/openai/v1/chat/completions", {
    method: "POST",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      model: model || "llama-3.3-70b-versatile",
      messages: [{ role: "user", content: prompt }],
      temperature: 0.95,
      response_format: { type: "json_object" },
    }),
    signal: AbortSignal.timeout(Math.min(120000, timeoutMs)),
  });
  if (!res.ok) throw new Error(`Groq ${res.status} ${(await res.text()).slice(0, 160)}`);
  const json: any = await res.json();
  return json?.choices?.[0]?.message?.content || "";
}

async function callOpenRouter(prompt: string, key: string, model: string, timeoutMs = 60000): Promise<string> {
  const res = await fetch("https://openrouter.ai/api/v1/chat/completions", {
    method: "POST",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      model: model || "meta-llama/llama-3.3-70b-instruct:free",
      messages: [{ role: "user", content: prompt }],
      temperature: 0.95,
    }),
    signal: AbortSignal.timeout(Math.min(120000, timeoutMs)),
  });
  if (!res.ok) throw new Error(`OpenRouter ${res.status} ${(await res.text()).slice(0, 160)}`);
  const json: any = await res.json();
  return json?.choices?.[0]?.message?.content || "";
}

export async function callOllama(prompt: string, baseUrl: string, model: string, timeoutMs = 120000): Promise<string> {
  const res = await fetch(`${baseUrl.replace(/\/$/, "")}/api/generate`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ model: model || "llama3.1", prompt, stream: false, format: "json" }),
    signal: AbortSignal.timeout(Math.min(180000, timeoutMs)),
  });
  if (!res.ok) throw new Error(`Ollama ${res.status} — est-il lancé ?`);
  const json: any = await res.json();
  return json?.response || "";
}

/**
 * Réglages du modèle de texte.
 * - `fallback` est le secours LOCAL (Ollama) : il ne demande ni compte, ni clé.
 * - `compat` est un service compatible OpenAI (adresse, modèle, clé) que Sacha
 *   remplit s'il crée un compte gratuit où il veut. Sans clé, il n'est jamais
 *   appelé : aucune requête ne part.
 */
export type LlmSettings = {
  provider: string;
  apiKey: string;
  model: string;
  ollamaUrl: string;
  fallback?: { enabled?: boolean; url?: string; model?: string };
  compat?: { enabled?: boolean; baseUrl?: string; model?: string; apiKey?: string };
  /** Mode dépannage : écrire un script hors-ligne quand aucun fournisseur ne répond. */
  depannage?: boolean;
  /** Budget total d'une création, en secondes. */
  budgetS?: number;
  /** Budget partagé, posé par generateScript ou smallScript (jamais persisté). */
  __budget?: Budget;
  /** Appel injecté par les tests : aucun réseau alors. */
  __call?: (prompt: string, timeoutMs: number) => Promise<string>;
};

/** Délais : le principal d'abord et court, les secours ensuite. */
export const PRIMARY_TIMEOUT_MS = 60_000;
export const COMPAT_TIMEOUT_MS = 60_000;
export const FALLBACK_TIMEOUT_MS = 120_000;

/** Un essai transmis à la fonction d'appel : le test peut l'inspecter. */
export type ProviderAttempt = {
  role: "primary" | "compat" | "fallback";
  provider: string;
  prompt: string;
  timeoutMs: number;
};

/**
 * « Aucun fournisseur disponible » : le principal et le secours ont échoué.
 * Le code reste PROVIDER_DOWN pour que le serveur réponde 503 et non 400.
 */
export function noProvider(causes: any[] = [], llm?: any): Error {
  const detail = causes
    .map((c) => String(c?.message || c || ""))
    .filter(Boolean)
    .join(" · ")
    .slice(0, 200);
  // Le message doit permettre de réparer sans deviner : quel fournisseur est
  // actif, quel service est prêt mais non choisi, et où cliquer.
  const actif = String(llm?.provider || "free");
  const noms: Record<string, string> = {
    free: "gratuit", offline: "hors-ligne", ollama: "Ollama local",
    gemini: "Gemini", groq: "Groq", openrouter: "OpenRouter", compat: "compatible OpenAI",
  };
  const c = llm?.compat || {};
  const pretMaisPasChoisi =
    actif !== "compat" && !!String(c.baseUrl || "").trim() && !!String(c.apiKey || "").trim();
  const conseil = pretMaisPasChoisi
    ? " Le service compatible OpenAI est configuré : dans Réglages, clique « Utiliser ce fournisseur pour écrire les scripts »."
    : " Dans Réglages, choisis un fournisseur et vérifie sa clé, puis clique « Tester le fournisseur ».";
  const err = new Error(
    `Aucun fournisseur disponible : le fournisseur actif (${noms[actif] || actif}) et le secours local n'ont pas répondu.${detail ? ` (${detail})` : ""}${conseil}`,
  );
  (err as any).code = "PROVIDER_DOWN";
  (err as any).kind = "NO_PROVIDER";
  return err;
}

/**
 * Appel d'un service compatible OpenAI (`POST {baseUrl}/chat/completions`).
 * La clé ne sort jamais d'ici : elle n'est ni journalisée, ni recopiée dans un
 * message d'erreur (masquée `[masqué]` si le service la cite en écho).
 */
export async function callCompatOpenAi(
  prompt: string,
  baseUrl: string,
  model: string,
  apiKey: string,
  timeoutMs = COMPAT_TIMEOUT_MS,
): Promise<string> {
  const url = `${String(baseUrl || "").replace(/\/$/, "")}/chat/completions`;
  const key = String(apiKey || "").trim();
  if (!key) throw new Error("Fournisseur compatible : pas de clé, aucun appel");
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${key}` },
    body: JSON.stringify({
      model: model || "gpt-4o-mini",
      messages: [{ role: "user", content: prompt }],
      temperature: 0.95,
    }),
    signal: AbortSignal.timeout(Math.min(COMPAT_TIMEOUT_MS, timeoutMs)),
  });
  if (!res.ok) {
    const body = String(await res.text()).slice(0, 160).split(key).join("[masqué]");
    throw new Error(`Fournisseur compatible ${res.status} ${body.split(key).join("[masqué]")}`);
  }
  const json: any = await res.json();
  return json?.choices?.[0]?.message?.content || "";
}

/** Les modèles proposés par le service compatible, pour la liste des réglages. */
export async function listerModelesCompat(compat: any): Promise<string[]> {
  const base = String(compat?.baseUrl || "").trim().replace(/\/$/, "");
  const key = String(compat?.apiKey || "").trim();
  if (!base || !key) return [];
  try {
    const r = await fetch(`${base}/models`, { headers: { Authorization: `Bearer ${key}` }, signal: AbortSignal.timeout(15000) });
    if (!r.ok) return [];
    const j: any = await r.json().catch(() => ({}));
    // Gemini renvoie « models/gemini-… » : l'adresse compatible attend le nom seul.
    return (Array.isArray(j?.data) ? j.data : [])
      .map((m: any) => String(m?.id || "").replace(/^models\//, ""))
      .filter(Boolean);
  } catch {
    return [];
  }
}

/** Une panne de fournisseur, dite simplement (aucune clé, aucun détail brut). */
export function phraseFournisseur(message: string): string {
  const t = String(message || "");
  if (/404|no longer available|not found/i.test(t)) return "Ce modèle n'existe plus chez ce fournisseur. Choisis un modèle dans la liste, puis teste encore.";
  if (/429|quota|exceeded/i.test(t)) return "La limite du compte est atteinte pour le moment. Attends une minute, puis teste encore.";
  if (/401|403|api key|unauthor/i.test(t)) return "La clé est refusée par ce fournisseur. Vérifie-la, puis teste encore.";
  if (/timed out|timeout|pas de réponse/i.test(t)) return "Pas de réponse en 20 s. Vérifie la connexion, puis teste encore.";
  return "Le fournisseur n'a pas répondu correctement. Vérifie l'adresse et le modèle, puis teste encore.";
}

/**
 * Le bouton « Tester le fournisseur » : un appel court, une phrase claire, et
 * la liste des modèles que le service propose. La clé ne sort jamais d'ici.
 */
export async function testerFournisseur(
  llm: LlmSettings,
  modele?: string,
): Promise<{ ok: boolean; modele: string; ms: number; erreur?: string; modeles: string[] }> {
  const compat = llm?.compat || {};
  const choisi = String(modele || compat.model || "").trim();
  const t0 = Date.now();
  const modeles = await listerModelesCompat(compat);
  if (!String(compat.baseUrl || "").trim() || !String(compat.apiKey || "").trim()) {
    return { ok: false, modele: choisi, ms: 0, erreur: "Aucune adresse ou aucune clé enregistrée pour ce fournisseur.", modeles };
  }
  if (!choisi) return { ok: false, modele: "", ms: 0, erreur: "Écris le nom du modèle, puis teste encore.", modeles };
  try {
    await callCompatOpenAi("Réponds seulement : ok", String(compat.baseUrl), choisi, String(compat.apiKey), 20000);
    return { ok: true, modele: choisi, ms: Date.now() - t0, modeles };
  } catch (e: any) {
    return { ok: false, modele: choisi, ms: Date.now() - t0, erreur: phraseFournisseur(String(e?.message || e)), modeles };
  }
}

/** Un service compatible est-il prêt ? Activé, adresse et clé présentes. */
export function compatReady(compat: any): boolean {
  return compat?.enabled === true && !!String(compat?.baseUrl || "").trim() && !!String(compat?.apiKey || "").trim();
}

/** Course entre un appel et son délai : le délai gagne, l'appel est abandonné. */
function raceTimeout<T>(promise: Promise<T>, ms: number, label: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const id = setTimeout(() => {
      const err = new Error(`${label} : pas de réponse en ${Math.round(ms / 1000)} s`);
      (err as any).code = "TIMEOUT";
      reject(err);
    }, ms);
    promise.then(
      (v) => { clearTimeout(id); resolve(v); },
      (e) => { clearTimeout(id); reject(e); },
    );
  });
}

/**
 * Ordre d'essai, une seule passe : principal (60 s), puis service compatible
 * OpenAI (60 s, seulement s'il est prêt), puis secours local (120 s), puis
 * « aucun fournisseur disponible ». Aucune boucle, aucune reprise silencieuse :
 * un texte imposé n'est jamais réécrit.
 * `call` est injecté pour que les tests vérifient l'ordre et les délais.
 */
export async function callWithFallback(
  prompt: string,
  llm: LlmSettings,
  call: (a: ProviderAttempt) => Promise<string>,
  /** Délais, injectables pour les tests (60 s, 60 s, 120 s par défaut). */
  timeouts: { primary?: number; compat?: number; fallback?: number } = {},
): Promise<{ text: string; provider: string }> {
  const primary = llm?.provider || "free";
  const primaryMs = timeouts.primary ?? PRIMARY_TIMEOUT_MS;
  const compatMs = timeouts.compat ?? COMPAT_TIMEOUT_MS;
  const fallbackMs = timeouts.fallback ?? FALLBACK_TIMEOUT_MS;
  const failures: any[] = [];
  try {
    const attempt: ProviderAttempt = { role: "primary", provider: primary, prompt, timeoutMs: primaryMs };
    const text = await raceTimeout(call(attempt), primaryMs, "Fournisseur principal");
    if (String(text || "").trim()) return { text, provider: primary };
    failures.push(new Error("réponse vide du fournisseur principal"));
  } catch (e) {
    failures.push(e);
  }
  // Service compatible OpenAI : jamais appelé sans clé ni adresse.
  if (compatReady(llm?.compat)) {
    try {
      const attempt: ProviderAttempt = { role: "compat", provider: "compat", prompt, timeoutMs: compatMs };
      const text = await raceTimeout(call(attempt), compatMs, "Fournisseur compatible");
      if (String(text || "").trim()) return { text, provider: "compat" };
      failures.push(new Error("réponse vide du fournisseur compatible"));
    } catch (e) {
      failures.push(e);
    }
  }
  const fb = llm?.fallback;
  const url = String(fb?.url || "").trim();
  if (fb?.enabled === true && url) {
    try {
      const attempt: ProviderAttempt = { role: "fallback", provider: "ollama", prompt, timeoutMs: fallbackMs };
      const text = await raceTimeout(call(attempt), fallbackMs, "Secours local");
      if (String(text || "").trim()) return { text, provider: "ollama" };
      failures.push(new Error("réponse vide du secours local"));
    } catch (e) {
      failures.push(e);
    }
  }
  throw noProvider(failures, llm);
}

/** Le refus vient-il du quota du modèle gratuit (et non d'une panne) ? */
export function isQuotaError(e: any): boolean {
  return /une seule génération|réessaie|quota|402/i.test(String(e?.message || e));
}

/**
 * La structure ne se réécrit pas avec les mots : le modèle remplissait tous les
 * temps par « a » et tous les tons par « drôle ». Une réécriture de durée, une
 * correction ou une copie de scène reprend donc les champs du plan, scène par
 * scène. Testé sans IA dans server/__tests__/structure.test.ts.
 */
export function keepStructureFields<
  T extends {
    temps?: string;
    ton?: string;
    fait?: string;
    cause?: string;
    lieu?: string;
    heure?: string;
    objet?: string;
    qui?: string;
    action?: string;
    fin?: boolean;
  },
>(
  scenes: T[],
  orig: {
    temps?: string;
    ton?: string;
    fait?: string;
    cause?: string;
    lieu?: string;
    heure?: string;
    objet?: string;
    qui?: string;
    action?: string;
    fin?: boolean;
  }[],
): T[] {
  scenes.forEach((s, i) => {
    const o = orig[i];
    if (!o) return;
    s.temps = o.temps;
    s.ton = o.ton;
    s.fait = o.fait;
    s.cause = o.cause;
    s.lieu = o.lieu;
    s.heure = o.heure;
    s.objet = o.objet;
    s.qui = o.qui;
    // Sans cette ligne, une correction du garde-fou effaçait le geste : les
    // personnages redevenaient deux blocs debout face à face.
    s.action = o.action;
    s.fin = o.fin;
  });
  return scenes;
}

/** Les décors que le moteur 3D sait dessiner. Le plan répond avec un de ceux-là. */
export const DECOR_IDS = [
  "street",
  "square",
  "workshop",
  "shop",
  "bakery",
  "townhall",
  "landing",
  "garage",
  "market",
  "kitchen",
  "bedroom",
  "classroom",
  "hallway",
  "park",
  "library",
  "station",
] as const;

/** Le décor écrit par le modèle devient un identifiant connu, ou rien. */
export function groupKey(raw: any): string {
  const t = String(raw || "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z]/g, "");
  if (!t) return "";
  if ((DECOR_IDS as readonly string[]).includes(t)) return t;
  const ALIAS: Record<string, string> = {
    rue: "street",
    place: "square",
    atelier: "workshop",
    boutique: "shop",
    vitrine: "shop",
    magasin: "shop",
    boulangerie: "bakery",
    mairie: "townhall",
    palier: "landing",
    porche: "landing",
    cour: "garage",
    garage: "garage",
    marche: "market",
    cuisine: "kitchen",
    chambre: "bedroom",
    ecole: "classroom",
    couloir: "hallway",
    parc: "park",
    bibliotheque: "library",
    gare: "station",
  };
  if (ALIAS[t]) return ALIAS[t];
  for (const [k, v] of Object.entries(ALIAS)) if (t.includes(k)) return v;
  return "";
}

/** L'heure écrite par le modèle reste dans les quatre valeurs du moteur. */
export function hourKey(raw: any): string {
  const t = String(raw || "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim();
  if (["aube", "jour", "soir", "nuit"].includes(t)) return t;
  // Une heure suivie de « du matin » est la nuit : « deux heures du matin ».
  // La règle passe avant le simple mot « matin », qui veut dire le jour.
  if (/nuit|minuit/.test(t)) return "nuit";
  if (/([0-9]+|une|deux|trois|quatre|cinq)\s*heures?\s*(du|de la)?\s*matin/.test(t)) return "nuit";
  if (/aube|6 ?h|six heures/.test(t)) return "aube";
  if (/soir|crepuscule/.test(t)) return "soir";
  if (/jour|matin|apres-midi|midi/.test(t)) return "jour";
  return "";
}

/** Un mot simple pour comparer un objet : sans accent, sans espace, en minuscules. */
export function wordKey(raw: any): string {
  return String(raw || "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]/g, "")
    .slice(0, 24);
}

/** Qui agit : revenant, heros ou tous. */
export function actKey(raw: any): string {
  const t = String(raw || "").toLowerCase().trim();
  if (t === "revenant" || t === "heros" || t === "tous") return t;
  return "";
}

/**
 * Les verbes d'action que le moteur 3D sait jouer. Le plan en choisit un par
 * scène : c'est lui qui remplace les personnages debout face à face par un
 * geste ou un déplacement visible.
 */
export const ACTION_IDS = [
  "reparer",
  "pousser",
  "frapper",
  "rouler",
  "courir",
  "barriere",
  "poser",
  "donner",
  "appeler",
  "parler",
  "montrer",
  "emmener",
  "regarder",
  "marcher",
] as const;

/** Le verbe déclaré par le plan, ou "" si le modèle a répondu autre chose. */
export function actionKey(raw: any): string {
  const t = String(raw || "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim();
  if (!t) return "";
  return (ACTION_IDS as readonly string[]).includes(t) ? t : "";
}

/**
 * Verbe de secours quand le plan n'en donne pas : on le lit dans la phrase.
 * L'ordre compte : « démonte la roue » est une réparation, pas une promenade.
 */
export function actionFromText(text: any): string {
  const hay = String(text || "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
  if (!hay.trim()) return "marcher";
  const has = (re: RegExp) => re.test(hay);
  if (has(/\b(repar|demonte|remonte|visse|serre|bricole|passe la chaine|outil)/)) return "reparer";
  if (has(/\b(roule|pedale|enfourche|monte sur le velo)/)) return "rouler";
  if (has(/\b(pousse|poussant|pousse le velo)/)) return "pousser";
  if (has(/\b(frappe|frapper|toque|tambourine)/)) return "frapper";
  if (has(/\b(court|courir|se precipite|galope)/)) return "courir";
  if (has(/\b(barriere|grille|rideau de fer|leve la barre)/)) return "barriere";
  if (has(/\b(pose|depose|abandonne le velo|laisse le velo)/)) return "poser";
  if (has(/\b(tend|donne|rend la cle|remet la cle)/)) return "donner";
  if (has(/\b(appelle|telephone|sonne a la mairie)/)) return "appeler";
  if (has(/\b(raconte|explique|parle|discute|crie|repond)/)) return "parler";
  if (has(/\b(montre|pointe|designe)/)) return "montrer";
  if (has(/\b(emmene|emporte|tire par la main|entraine)/)) return "emmener";
  if (has(/\b(regarde|cherche|fouille|observe)/)) return "regarder";
  return "marcher";
}

/**
 * Le modèle gratuit n'accepte qu'une génération toutes les 45 s. La boucle de
 * durée enchaîne deux appels (le script puis la rallonge) et le second tombait
 * toujours sur ce quota : la vidéo sortait à 78 s au lieu de 90. On attend le
 * créneau au lieu d'abandonner.
 */
/**
 * Un appel au modèle, avec le secours local derrière. Le paramètre `tries`
 * reste accepté pour les appelants existants, mais il ne produit plus de
 * boucle : une passe, un principal, un secours, puis une erreur claire.
 */
async function callLlmWaited(prompt: string, llm: LlmSettings, _tries = 1): Promise<string> {
  const budget = llm.__budget;
  // Sans budget rare (appels internes hors création), on garde les délais par défaut.
  if (!budget) {
    const res = await callWithFallback(prompt, llm, (a) => callLlm(a, llm));
    return res.text;
  }
  return askWithBudget(prompt, llm, budget);
}

/**
 * Un appel qui prend son délai DANS le budget de la création.
 *
 * Pourquoi : avant, quatre appels de 60 s pouvaient faire durer une création
 * quatre minutes et la file d'attente recevait la main trop tard. Ici, le délai
 * donné au fournisseur est le plus petit entre le plafond demandé et ce qui
 * reste. Quand il ne reste plus rien, on lève BudgetExceeded : la création
 * repart en attente au lieu de s'acharner.
 */
/**
 * Un appel aux fournisseurs, avec le délai reçu et rien d'autre.
 * Le budget est tenu par l'appelant (smallScript le fait scène par scène).
 */
export async function callProviders(prompt: string, llm: LlmSettings, timeoutMs: number): Promise<string> {
  if (llm.__call) return llm.__call(prompt, timeoutMs);
  const res = await callWithFallback(prompt, llm, (a) => callLlm(a, llm), {
    primary: timeoutMs,
    compat: timeoutMs,
    fallback: timeoutMs,
  });
  return res.text;
}

export async function askWithBudget(
  prompt: string,
  llm: LlmSettings,
  budget: Budget,
  capMs = PRIMARY_TIMEOUT_MS,
): Promise<string> {
  if (!budget.canSpend()) throw new BudgetExceeded(budget.totalMs);
  const timeoutMs = budget.slice(capMs);
  if (timeoutMs < 3000) throw new BudgetExceeded(budget.totalMs);
  const t0 = Date.now();
  try {
    // Appel injecté (tests) : aucun réseau, mêmes règles de budget.
    if (llm.__call) return await llm.__call(prompt, timeoutMs);
    const res = await callWithFallback(prompt, llm, (a) => callLlm(a, llm), {
      primary: timeoutMs,
      compat: timeoutMs,
      fallback: timeoutMs,
    });
    return res.text;
  } finally {
    budget.spend(Date.now() - t0);
  }
}

/**
 * Panne ou blocage du fournisseur : un seul message, clair et court, au lieu
 * d'une attente sans fin. Le serveur s'en sert pour répondre 503.
 */
export function providerDown(cause?: any): Error {
  const detail = String(cause?.message || cause || "").slice(0, 160);
  const err = new Error(`Fournisseur injoignable : le modèle n'a pas répondu à temps.${detail ? ` (${detail})` : ""}`);
  (err as any).code = "PROVIDER_DOWN";
  return err;
}

/**
 * Un essai : route l'appel vers le fournisseur demandé, avec le délai reçu.
 * Le secours local prend toujours son URL et son modèle des réglages du
 * secours, jamais de la clé API : il n'en a pas besoin.
 */
async function callLlm(attempt: ProviderAttempt, llm: LlmSettings): Promise<string> {
  const { prompt, timeoutMs } = attempt;
  if (attempt.role === "compat") {
    const c = llm.compat || {};
    return callCompatOpenAi(prompt, String(c.baseUrl || ""), String(c.model || ""), String(c.apiKey || ""), timeoutMs);
  }
  if (attempt.role === "fallback") {
    const fb = llm.fallback || {};
    return callOllama(prompt, String(fb.url || llm.ollamaUrl || "http://127.0.0.1:11434"), String(fb.model || llm.model || ""), timeoutMs);
  }
  switch (llm.provider) {
    case "compat":
      return callCompatOpenAi(prompt, String(llm.compat?.baseUrl || ""), String(llm.compat?.model || llm.model || ""), String(llm.compat?.apiKey || ""), timeoutMs);
    case "gemini":
      return callGemini(prompt, llm.apiKey, llm.model, timeoutMs);
    case "groq":
      return callGroq(prompt, llm.apiKey, llm.model, timeoutMs);
    case "openrouter":
      return callOpenRouter(prompt, llm.apiKey, llm.model, timeoutMs);
    case "ollama":
      return callOllama(prompt, llm.ollamaUrl, llm.model, timeoutMs);
    default:
      return callFree(prompt, timeoutMs);
  }
}

/* ---------------- Agents créatifs ---------------- */

type Angle = { angle: string; promesse: string; personnage: string; lieu: string };
type Hook = { hook: string; text: string; emoji: string };

/**
 * Lit la réponse brute de l'agent Plan. Champs optionnels : un plan écrit
 * avant l'objectif (sans « objectif » ni « obstacle ») reste lisible, il ne
 * jette jamais et ne perd rien de ce qu'il contient.
 */
export function planFromRaw(raw: any): StoryPlan {
  const order = ["a", "b", "c", "d", "e", "f"];
  const temps = (Array.isArray(raw?.temps) ? raw.temps : [])
    .map((t: any, i: number) => {
      const id = String(t?.id || order[i] || "").trim().toLowerCase().charAt(0);
      const resume = String(t?.resume || t?.text || "").trim();
      if (!resume) return "";
      return `${order.includes(id) ? id : order[i]} [${String(t?.ton || "").trim() || "—"}] ${resume}`;
    })
    .filter(Boolean);
  return {
    element: String(raw?.element || "").trim(),
    personnage: String(raw?.personnage || "").trim(),
    revenant: String(raw?.revenant || "").trim(),
    objectif: String(raw?.objectif || "").replace(/\s+/g, " ").trim().slice(0, 90),
    // L'objet part au moteur 3D sous une forme simple et comparable :
    // « Vélo » et « velo » doivent donner la même chose.
    objetCle: wordKey(raw?.objetCle || raw?.objet || ""),
    accroche: String(raw?.accroche || "").trim(),
    temps,
    outline: (Array.isArray(raw?.scenes) ? raw.scenes : [])
      .map((s: any) => ({
        temps: String(s?.temps || s?.id || "").trim().slice(0, 12),
        ton: String(s?.ton || s?.tone || "").trim().slice(0, 16),
        fait: String(s?.fait || s?.fact || "").replace(/\s+/g, " ").trim().slice(0, 120),
        // L'obstacle dit ce qui bloque le revenant dans cette scène : sans lui,
        // la scène redevient un gag au hasard.
        obstacle: String(s?.obstacle || s?.blocage || "").replace(/\s+/g, " ").trim().slice(0, 80),
        cause: String(s?.cause || "").replace(/\s+/g, " ").trim().slice(0, 120),
        // Le décor, l'heure et l'objet partent au rendu : sans eux, le moteur
        // choisit d'après les mots et affiche un café au lieu d'un atelier.
        lieu: groupKey(s?.lieu || s?.decor || s?.place || ""),
        heure: hourKey(s?.heure || s?.hour || ""),
        objet: wordKey(s?.objet || ""),
        qui: actKey(s?.qui || s?.acteur || ""),
        // Le geste de la scène : sans lui, le rendu laissait les personnages
        // debout face à face, sans rien d'identifiable à l'image.
        action: actionKey(s?.action || s?.verbe || s?.geste || "") || actionFromText(s?.fait || s?.narration || ""),
        fin: s?.fin === true || s?.fin === "true",
      }))
      .filter((s: any) => s.fait)
      .slice(0, 18),
    escalades: (Array.isArray(raw?.escalades) ? raw.escalades : []).map((e: any) => String(e).trim()).filter(Boolean).slice(0, 3),
    retournement: String(raw?.retournement || "").trim(),
    chute: String(raw?.chute || "").trim(),
    motsCles: (Array.isArray(raw?.motsCles) ? raw.motsCles : []).map((m: any) => String(m).trim()).filter(Boolean).slice(0, 5),
  };
}

/** Agent Plan : le plan court, ou null si le modèle ne répond pas. */
async function agentPlan(
  topic: string,
  style: Style,
  lang: string,
  sceneCount: number,
  llm: LlmSettings,
): Promise<StoryPlan | null> {
  try {
    const raw = extractJson(await callLlmWaited(buildPlanPrompt(topic, style, lang, sceneCount), llm));
    const plan = planFromRaw(raw);
    if (!plan.accroche && !plan.escalades?.length) return null;
    return plan;
  } catch (e: any) {
    console.warn("Agent Plan indisponible, on écrit sans plan:", e?.message);
    return null;
  }
}

async function agentAngle(topic: string, style: Style, lang: string, llm: LlmSettings): Promise<Angle | null> {
  try {
    const raw = extractJson(await callLlmWaited(buildAnglePrompt(topic, style, lang), llm));
    const angle = String(raw?.angle || "").trim();
    if (angle.length < 8) return null;
    return {
      angle,
      promesse: String(raw?.promesse || "").trim(),
      personnage: String(raw?.personnage || "").trim(),
      lieu: String(raw?.lieu || "").trim(),
    };
  } catch (e: any) {
    console.warn("Agent Angle indisponible:", e?.message);
    return null;
  }
}

async function agentHook(
  topic: string,
  angle: string,
  style: Style,
  lang: string,
  llm: LlmSettings
): Promise<Hook | null> {
  try {
    const raw = extractJson(await callLlmWaited(buildHookPrompt(topic, angle, style, lang), llm));
    const hook = String(raw?.hook || "").replace(/\s+/g, " ").trim();
    if (wordCount(hook) < 3) return null;
    return {
      hook,
      text: String(raw?.text || "").replace(/\s+/g, " ").trim().toUpperCase().slice(0, 28),
      emoji: String(raw?.emoji || pick(style.emojis, 0)).slice(0, 6),
    };
  } catch (e: any) {
    console.warn("Agent Accroche indisponible:", e?.message);
    return null;
  }
}

/* ---------------- Générateur hors-ligne ---------------- */

// Même squelette que « La Recette », mais calibré pour dépasser 1 minute :
// 18 à 20 scènes de ~20 mots, un gag visuel par scène, un retournement à 60 %.
// Chaque accroche a sa phrase de boucle : la fin reprend un mot du début.
const HOOKS: { hook: string; echo: string }[] = [
  { hook: "Tu crois connaître la fin. Tu te trompes.", echo: "Cette fin était écrite depuis le début, tu la voyais ?" },
  { hook: "Une seule chose n'était pas normale.", echo: "Cette chose était là depuis le début, tu l'avais remarquée ?" },
  { hook: "Personne n'aurait dû entendre ce bruit.", echo: "Ce bruit revient chaque nuit, tu l'entends encore ?" },
  { hook: "Il n'y avait rien. Puis tout a changé.", echo: "Tout a changé à cause d'un détail, tu l'as vu ?" },
  { hook: "Ce détail allait tout faire basculer.", echo: "Ce détail était là depuis le début, tu l'avais vu ?" },
  { hook: "Tout le monde s'est trompé sur cette histoire.", echo: "Cette histoire tient à un détail, tu l'as comprise ?" },
];

const BEATS = [
  "Tout commence par un détail que personne ne remarque, et pourtant tout est déjà là.",
  "La lumière reste allumée toute la nuit, sans que personne ne s'en plaigne.",
  "Le bruit revient toujours à la même heure, exactement au même endroit du couloir.",
  "Tu comptes les pas dans l'escalier, et ils s'arrêtent juste devant ta porte.",
  "Le papier est encore chaud quand tu le ramasses, comme s'il venait d'être écrit.",
  "Personne ne se souvient de l'avoir écrit, mais tout le monde reconnaît l'écriture.",
  "Sur la photo, la fenêtre est ouverte, alors qu'elle est condamnée depuis des années.",
  "Ta mère te dit de ne pas ouvrir, puis elle cache la clé sous le même coussin.",
  "Le chien aboie une fois, se tait, puis regarde fixement le mur du salon.",
  "Tu vérifies deux fois, trois fois, et le chiffre reste le même sur l'écran.",
  "Dans la boîte aux lettres, une enveloppe à ton nom, sans timbre et sans expéditeur.",
  "La voix au téléphone connaît ton prénom, ta rue, et l'heure où tu rentres.",
  "Le voisin sourit, mais ses yeux restent fixés sur la porte derrière toi.",
  "Tu penses avoir tout compris, puis le détail que tu avais oublié revient.",
  "Chaque nuit, la même chaise est déplacée de quelques centimètres vers la fenêtre.",
  "Il n'y a rien dans la pièce, et pourtant la poussière dessine deux empreintes.",
];

const TEXTS = [
  "UN DÉTAIL",
  "RIEN",
  "LE BRUIT",
  "LA CLÉ",
  "PAS NORMAL",
  "TOUT REVIENT",
  "TES YEUX",
  "LA PORTE",
  "MÊME HEURE",
  "L'ENVELOPPE",
  "TOUT BASCULE",
  "LA BOUCLE",
];

/** Fenêtre temporelle d'une règle : durée réelle et tranche montrée dans la vidéo. */
function fenetreJours(topic: string) {
  const MOTS: Record<string, number> = { un: 1, deux: 2, trois: 3, quatre: 4, cinq: 5, six: 6, sept: 7, huit: 8, neuf: 9, dix: 10 };
  const dm = topic.match(/pendant\s+(\d+|un|deux|trois|quatre|cinq|six|sept|huit|neuf|dix)\s*(jours?|semaines?|mois|ans?|années?)/i);
  let total = 365;
  if (dm) {
    const q = /^\d+$/.test(dm[1]) ? Number(dm[1]) : MOTS[dm[1].toLowerCase()] || 1;
    const u = dm[2].toLowerCase();
    total = q * (u.startsWith("jour") ? 1 : u.startsWith("semaine") ? 7 : u.startsWith("mois") ? 30 : 365);
  }
  return { total, fenetre: Math.min(total, 120), label: dm ? `${dm[1]} ${dm[2]}` : "" };
}

/* ---------------- Générateur hors-ligne (English) ---------------- */

const EN_HOOKS: { hook: string; echo: string }[] = [
  { hook: "You think you know how this ends. You don't.", echo: "It was written from the start. Did you see it?" },
  { hook: "One thing was not normal.", echo: "It was there from day one. Did you notice?" },
  { hook: "Nobody was supposed to hear that sound.", echo: "That sound comes back every night. Do you hear it?" },
  { hook: "There was nothing. Then everything changed.", echo: "Everything changed because of one detail. Did you see it?" },
  { hook: "One detail was about to flip everything.", echo: "That detail was there all along. Did you catch it?" },
  { hook: "Everyone got this story wrong.", echo: "The whole story turns on one detail. Did you get it?" },
];

const EN_BEATS = [
  "It starts with a detail nobody notices, and yet everything is already there.",
  "The light stays on all night, and nobody complains about it.",
  "The sound always comes back at the same hour, at the same spot in the hallway.",
  "You count the steps on the stairs, and they stop right in front of your door.",
  "The paper is still warm when you pick it up, as if it had just been written.",
  "Nobody remembers writing it, but everybody recognises the handwriting.",
  "On the photo, the window is open, even though it has been sealed for years.",
  "Your mother tells you not to open it, then hides the key under the same cushion.",
  "The dog barks once, goes quiet, then stares at the living room wall.",
  "You check twice, then three times, and the number stays the same on the screen.",
  "In the mailbox, an envelope with your name, no stamp and no sender.",
  "The voice on the phone knows your first name, your street, and when you get home.",
  "The neighbour smiles, but his eyes stay fixed on the door behind you.",
  "You think you figured it out, then the detail you forgot comes back.",
  "Every night, the same chair is moved a few centimetres closer to the window.",
  "There is nothing in the room, and yet the dust shows two footprints.",
];

const EN_TEXTS = [
  "ONE DETAIL",
  "NOTHING",
  "THE SOUND",
  "THE KEY",
  "NOT NORMAL",
  "IT ALL COMES BACK",
  "YOUR EYES",
  "THE DOOR",
  "SAME HOUR",
  "THE LETTER",
  "IT TURNS",
  "THE LOOP",
];

const EN_NOMS = ["Leo", "Nina", "Joel", "Mia", "Sarah", "Hugo", "Emma", "Noah"];
const EN_PROCHES = ["My little sister", "My father", "My mother", "My grandmother", "My neighbour upstairs"];
const EN_PERTES = [
  "has not left her room since.",
  "has not slept in three weeks.",
  "stopped talking.",
  "counts the days on the fridge.",
  "does not eat anymore.",
];
const EN_CONSEQUENCES = [
  "And everybody thinks it is normal.",
  "Nobody is allowed to say no.",
  "And if you cheat, everybody knows.",
];
const EN_TRUCAGES = [
  "And then I got it. The rope was not held by people: it was tied to a tractor.",
  "And then I got it. It was not a curse, it was a contract. And someone was cashing it.",
  "And then I got it. The city hall was collecting the fine. They were the ones winning.",
  "And then I got it. Someone was selling the fix for twenty dollars. It never worked.",
];
const EN_CHUTES = [
  "The next day, everyone had forgotten. Except the dog.",
  'The city hall answered: "That is normal."',
  'He did not say thank you. He just said: "Hush."',
  "She smiled. It was the first time in eight years.",
  "And inside her mouth, there was another town.",
  "Since then, I count the days. I have one left.",
];

const EN_NUMS: Record<string, number> = {
  a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10,
  twelve: 12, twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, ninety: 90, hundred: 100,
};

/** Durée d'une règle anglaise : « for a year », « for six months », « for thirty days »… */
function fenetreEn(topic: string) {
  const m = topic.match(
    /\bfor\s+(a|an|\d+|one|two|three|four|five|six|seven|eight|nine|ten|twelve|twenty|thirty|forty|fifty|sixty|ninety|hundred)\s*(days?|weeks?|months?|years?)\b/i
  );
  let total = 30;
  let label = "thirty days";
  if (m) {
    const q = /^\d+$/.test(m[1]) ? Number(m[1]) : EN_NUMS[m[1].toLowerCase()] || 1;
    const u = m[2].toLowerCase();
    total = q * (u.startsWith("day") ? 1 : u.startsWith("week") ? 7 : u.startsWith("month") ? 30 : 365);
    label = `${m[1]} ${m[2]}`;
  }
  return { total, fenetre: Math.max(7, Math.min(total, 120)), label, has: !!m };
}

function timeLabelEn(d: number): string {
  return d < 120
    ? `DAY ${Math.max(1, Math.round(d))}`
    : d < 730
      ? `MONTH ${Math.max(1, Math.round(d / 30))}`
      : `YEAR ${Math.max(1, Math.round(d / 365))}`;
}

function offlineScriptEn(topic: string, style: Style, count: number, serie?: SerieOpt): Script {
  const n = Math.max(10, Math.min(18, count));
  const num = 3 + (topic.length % 7);
  const title = (topic.charAt(0).toUpperCase() + topic.slice(1)).slice(0, 60);
  const pair = pick(EN_HOOKS, topic.length);
  const hook = pair.hook;
  const NOM = pick(EN_NOMS, topic.length);
  const NOM2 = pick(EN_NOMS, topic.length + 3);
  const PROCHE = pick(EN_PROCHES, topic.length + 1);
  const PERTE = pick(EN_PERTES, topic.length + 2);
  const WV = fenetreEn(topic);
  const consequence = pick(EN_CONSEQUENCES, topic.length);

  // le morceau de règle qui revient dans les anecdotes (« p.m. » casse la découpe en phrases)
  const cleanTopic = topic.replace(/\b([ap])\.m\./gi, "$1m");
  const rw = cleanTopic.replace(/[.?]+$/, "").split(/\s+/).filter(Boolean);
  const STOP =
    /^(in|of|the|a|an|to|with|on|for|and|or|but|at|by|from|that|this|their|your|every|day|night|week|month|year|years|days|weeks|months)$/i;
  let cleN = Math.min(3, rw.length);
  while (cleN < rw.length && STOP.test(rw[rw.length - cleN])) cleN++;
  while (cleN > 1 && /^(and|or|but)$/i.test(rw[rw.length - cleN])) cleN--;
  const cle = rw.slice(-cleN).join(" ").replace(/[.,;:!?]+$/, "");

  const EN_WORLD_BEATS = [
    "At first, people talked about it between neighbours. Now they talk about it at the city hall.",
    `My mother already has a binder. On the first page: "${cle}". She writes everything down, with colour markers.`,
    `My neighbour printed "${cle}" and taped it to his door. Nobody had asked him anything.`,
    "The baker made a poster. Three rules, two spelling mistakes. None of them about the real problem.",
    "Kids born after think it is normal. My grandmother does not sleep anymore.",
    `A guy sold a fix about ${cle}. Twenty dollars. It never worked, and he got rich.`,
    "It became a trend. In the morning, people queue with a ticket.",
    "Nobody talks about it anymore. And that is exactly when it gets weird.",
    "The school added a rule about it. The rule is longer than the school.",
    "My aunt stopped buying clocks. She says they are all wrong now.",
    'Every shop window has the same sign: "Not our problem."',
    "The mayor gave a speech. Nobody remembers a single word of it.",
  ];

  const regle = topic.replace(/[.?]+$/, "");
  const monde = /^(every|in this|for )/i.test(topic);
  const scenes: ScriptScene[] = monde
    ? [
        {
          narration: `${regle}. ${consequence}`,
          text: WV.has ? "DAY 1" : "IT STARTS",
          emoji: pick(style.emojis, 0),
          mood: "shock",
        },
        {
          narration: `Here, everything is counted. You have ${WV.fenetre} days left.`,
          text: `${WV.fenetre} DAYS`,
          emoji: pick(style.emojis, 1),
          mood: "think",
        },
        {
          narration: `My name is ${NOM}. ${PROCHE} ${PERTE}`,
          text: NOM.toUpperCase(),
          emoji: pick(style.emojis, 2),
          mood: "sad",
        },
      ]
    : [
        { narration: hook, text: pick(EN_TEXTS, 0), emoji: pick(style.emojis, 0), mood: "shock" },
        {
          narration: "First, nothing. Absolutely nothing, and that is exactly the problem.",
          text: "NOTHING",
          emoji: pick(style.emojis, 1),
          mood: "think",
        },
        {
          narration: `It all happens in ${num} seconds, and nobody knows it yet.`,
          text: `${num} SECONDS`,
          emoji: pick(style.emojis, 2),
          mood: "neutral",
        },
      ];

  const turnIndex = Math.max(4, Math.round(n * 0.6));
  let beat = 3;
  const beatTotal = Math.max(1, n - 6);
  let beatNo = 0;
  // les paliers sont répartis sur toute la fenêtre : chaque repère est plus tardif que le précédent
  const prochainJalon = () => {
    beatNo++;
    const d = Math.max(1, Math.min(WV.fenetre, Math.round((WV.fenetre * beatNo) / (beatTotal + 1))));
    return { label: timeLabelEn(d), reste: Math.max(0, WV.fenetre - d) };
  };
  let wb = topic.length % EN_WORLD_BEATS.length;
  const usedBeats = new Set<number>();
  // jamais deux fois la même anecdote dans une vidéo
  const nextBeat = () => {
    for (let k = 0; k < EN_WORLD_BEATS.length; k++) {
      const idx = (wb + k) % EN_WORLD_BEATS.length;
      if (!usedBeats.has(idx)) {
        usedBeats.add(idx);
        wb = idx + 1;
        return EN_WORLD_BEATS[idx];
      }
    }
    usedBeats.clear();
    const idx = wb % EN_WORLD_BEATS.length;
    wb = idx + 1;
    return EN_WORLD_BEATS[idx];
  };
  // Le compteur ne se dit qu'une fois dans les phrases : le reste du temps,
  // il reste à l'écran (text). Sinon chaque scène finissait par la même
  // formule de remplissage.
  let resteDit = false;
  const enClair = (label: string): string => {
    const m = label.match(/^(JOUR|MOIS|AN) (\d+)$/);
    if (!m) return "Ce jour-là";
    return m[1] === "JOUR" ? `Au jour ${m[2]}` : m[1] === "MOIS" ? `Au mois ${m[2]}` : `En l'an ${m[2]}`;
  };
  const pushBeat = (moods: string[]) => {
    if (monde) {
      // premier beat : le témoin, celui qui a déjà tout perdu
      const firstBeat = scenes.length === 3;
      const jalon = firstBeat ? { label: "THEM", reste: WV.fenetre } : prochainJalon();
      const narration = firstBeat
        ? `${NOM2} already lost everything. When you pass them, you say hi. Politely.`
        : `${nextBeat()} You have ${jalon.reste} days left.`;
      scenes.push({
        narration,
        text: jalon.label,
        emoji: pick(style.emojis, wb + 1),
        mood: firstBeat ? "think" : moods[wb % moods.length],
      });
      wb++;
      beat++;
      return;
    }
    scenes.push({
      narration: pick(EN_BEATS, topic.length + beat),
      text: pick(EN_TEXTS, beat),
      emoji: pick(style.emojis, beat + 1),
      mood: moods[beat % moods.length],
    });
    beat++;
  };

  while (scenes.length < turnIndex) pushBeat(["neutral", "shock"]);

  scenes.push({
    narration: monde
      ? pick(EN_TRUCAGES, topic.length)
      : `Okay… breathe. The good news is that it was all written in ${num} seconds.`,
    text: monde ? "THE TRICK" : "BREATHE",
    emoji: pick(style.emojis, 3),
    mood: "think",
  });

  while (scenes.length < n - 2) pushBeat(["angry", "shock"]);

  const suite =
    WV.total > 120 ? `And it kept going like that for ${WV.label}.` : "And it kept going, long after that.";
  scenes.push({
    narration: monde
      ? `${suite} And the worst part: nobody ever complained.`
      : "And the worst part: it was all there, right in front of you.",
    text: monde ? "AND THEN?" : "RIGHT THERE",
    emoji: pick(style.emojis, 4),
    mood: "neutral",
  });

  scenes.push({
    narration: monde ? pick(EN_CHUTES, topic.length + 2) : pick(EN_CHUTES, topic.length + 5),
    text: "THE END",
    emoji: pick(style.emojis, 5),
    mood: "happy",
  });

  if (serie) {
    if (serie.partie > 1) {
      scenes[0] = {
        narration: `Part ${serie.partie}. The story was not over, and it starts again tonight.`,
        text: `PART ${serie.partie}`,
        emoji: pick(style.emojis, 0),
        mood: "shock",
      };
    }
    if (serie.partie < serie.total) {
      scenes[scenes.length - 1] = {
        narration: "That was not the end. Do you want part two?",
        text: `PART ${serie.partie + 1}`,
        emoji: pick(style.emojis, 2),
        mood: "think",
      };
    }
  }

  return {
    title: (serie && serie.total > 1 ? `${title} — Part ${serie.partie}` : title).slice(0, 90),
    hook,
    caption: `${title} — ${CTA_EN[style.id] || "What would you have done?"} Did you catch the detail?`,
    hashtags: [
      ...new Set([...(NICHE_TAGS_EN[style.id] || ["#storytime", "#mystery", "#animation"]), "#shorts", "#animation"]),
    ].slice(0, 5),
    scenes,
    source: "offline",
    provider: "offline",
    targetSeconds: 0,
    estimatedSeconds: estimateSeconds(scenes),
    algoScore: 0,
    agents: [],
  };
}

export function offlineScript(topic: string, style: Style, count: number, serie?: SerieOpt, lang = "fr"): Script {
  if (String(lang || "").toLowerCase().startsWith("en")) return offlineScriptEn(topic, style, count, serie);
  const n = Math.max(10, Math.min(18, count));
  const num = 3 + (topic.length % 7); // le chiffre posé au début, payé à la fin
  const title = (topic.charAt(0).toUpperCase() + topic.slice(1)).slice(0, 60);
  const pair = pick(HOOKS, topic.length);
  const hook = pair.hook;

  // Moule des références : règle → chiffre → héros nommé → témoin → trucage → chute.
  const NOMS = ["Léo", "Nino", "Joël", "Mila", "Sarah", "Hugo", "Emma", "Noé"];
  const PROCHES = ["Ma petite sœur", "Mon père", "Ma mère", "Ma grand-mère", "Mon voisin du dessus"];
  const PERTES = [
    "ne sort plus de sa chambre.",
    "ne dort plus depuis trois semaines.",
    "a arrêté de parler.",
    "compte les jours sur le frigo.",
    "ne mange plus rien.",
  ];
  const CONSEQUENCES = [
    "Et tout le monde trouve ça normal.",
    "Personne n'a le droit de refuser.",
    "Et si tu triches, tout le monde le sait.",
  ];
  const TRUCAGES = [
    "Et là, j'ai compris. La corde n'était pas tenue par des gens : elle était attachée à un tracteur.",
    "Et là, j'ai compris. Ce n'était pas une malédiction, c'était un contrat. Et quelqu'un l'encaissait.",
    "Et là, j'ai compris. La mairie encaissait l'amende. C'est elle qui gagnait.",
    "Et là, j'ai compris. Quelqu'un vendait la solution vingt euros. Elle ne marchait pas.",
  ];
  const CHUTES = [
    "Le lendemain, tout le monde avait oublié. Sauf le chien.",
    "La mairie a répondu : « C'est normal. »",
    "Il n'a pas dit merci. Il a juste dit : « Hush. »",
    "Elle a souri. C'était la première fois depuis huit ans.",
    "Et dans sa bouche, il y avait une autre ville.",
    "Depuis, je compte les jours. Il m'en reste un.",
  ];
  const NOM = pick(NOMS, topic.length);
  const NOM2 = pick(NOMS, topic.length + 3);
  const PROCHE = pick(PROCHES, topic.length + 1);
  const PERTE = pick(PERTES, topic.length + 2);
  const WV = fenetreJours(topic);
  const consequence = pick(CONSEQUENCES, topic.length);
  // le morceau de règle qui revient dans les anecdotes (les 3-5 derniers mots)
  const rw = topic.replace(/[.?]+$/, "").split(/\s+/).filter(Boolean);
  let cleN = Math.min(4, rw.length);
  while (cleN < rw.length && /^(en|avec|de|du|des|à|au|aux|pour|sur|par|dans|et|ou)$/i.test(rw[rw.length - cleN])) cleN++;
  const cle = rw.slice(-cleN).join(" ").replace(/[.,;:!?]+$/, "");

  // longues durées : une règle répétée (« chaque jour pendant un an ») ou un lieu (« dans cette ville »)
  const monde = /^(dans ce monde|dans cette ville|chaque |pendant )/i.test(topic);
  const ville = /^dans cette ville/i.test(topic);
  const regle = topic.replace(/[.?]+$/, "");
  const scenes: ScriptScene[] = monde
    ? [
        {
          narration: `${regle}. ${consequence}`,
          text: "JOUR 1",
          emoji: pick(style.emojis, 0),
          mood: "shock",
        },
        {
          narration: "Ici, tout se compte : chaque vie s'affiche au-dessus des têtes.",
          text: `${WV.fenetre} JOURS`,
          emoji: pick(style.emojis, 1),
          mood: "think",
        },
        {
          narration: `Moi, c'est ${NOM}. ${PROCHE} ${PERTE}`,
          text: NOM.toUpperCase(),
          emoji: pick(style.emojis, 2),
          mood: "sad",
        },
      ]
    : [
        { narration: hook, text: pick(TEXTS, 0), emoji: pick(style.emojis, 0), mood: "shock" },
        {
          narration: "D'abord, rien. Absolument rien, et c'est exactement ça le problème.",
          text: "RIEN",
          emoji: pick(style.emojis, 1),
          mood: "think",
        },
        {
          narration: `Tout se joue en ${num} secondes, et personne ne le sait encore.`,
          text: `${num} SECONDES`,
          emoji: pick(style.emojis, 2),
          mood: "neutral",
        },
      ];

  const turnIndex = Math.max(4, Math.round(n * 0.6));
  let beat = 3;
  // règle du monde : l'histoire avance par paliers de temps (jours, mois, années)
  // durée totale de la règle (« pendant un an », « pendant six mois »…) :
  // les paliers restent à l'intérieur et grandissent en jours, mois puis années
  const MOTS: Record<string, number> = { un: 1, deux: 2, trois: 3, quatre: 4, cinq: 5, six: 6, sept: 7, huit: 8, neuf: 9, dix: 10 };
  const dm = topic.match(/pendant\s+(\d+|un|deux|trois|quatre|cinq|six|sept|huit|neuf|dix)\s*(jours?|semaines?|mois|ans?|années?)/i);
  let totalJours = 365;
  if (dm) {
    const q = /^\d+$/.test(dm[1]) ? Number(dm[1]) : MOTS[dm[1].toLowerCase()] || 1;
    const u = dm[2].toLowerCase();
    totalJours = q * (u.startsWith("jour") ? 1 : u.startsWith("semaine") ? 7 : u.startsWith("mois") ? 30 : 365);
  }
  // La règle peut durer toute une vie, la vidéo n'en montre qu'une tranche :
  // on garde les premiers mois, et la fin dit que ça a continué.
  const fenetre = Math.min(totalJours, 120);
  const suite =
    totalJours > 120
      ? `Et ça a continué comme ça pendant ${dm ? dm[1] + " " + dm[2] : "des années"}.`
      : "Et ça a continué, longtemps après ça.";
  const timeLabel = (d: number) =>
    d < 60 ? `JOUR ${Math.max(1, Math.round(d))}` : d < 730 ? `MOIS ${Math.round(d / 30)}` : `AN ${Math.max(1, Math.round(d / 365))}`;
  // paliers croissants, calés après le jour de la scène 3 et dans la durée totale
  // deux paliers ne doivent jamais afficher le même repère
  const JALONS: string[] = [];
  let dernierJour = num;
  let dernierLabel = timeLabel(num);
  for (const f of [0.06, 0.14, 0.25, 0.4, 0.55, 0.7, 0.82, 0.92, 0.98]) {
    let d = Math.max(dernierJour + 1, Math.round(fenetre * f));
    let garde = 0;
    while (timeLabel(d) === dernierLabel && garde++ < 40) d += 1;
    dernierJour = d;
    dernierLabel = timeLabel(d);
    JALONS.push(dernierLabel);
  }
  // des détails concrets et drôles : on reste parce qu'on veut voir la vanne suivante
  const WORLD_BEATS = [
    "Au début, on en parlait entre voisins. Maintenant, on en parle à la mairie.",
    `Ma mère a déjà un classeur. Sur la première page : « ${cle} ». Elle note tout, avec des surligneurs de couleur.`,
    `Mon voisin a imprimé « ${cle} » et l'a collé sur sa porte. Personne ne lui avait rien demandé.`,
    "La boulangère a fait une affiche. Trois règles, deux fautes d'orthographe. Aucune ne parle du vrai problème.",
    "Les enfants nés après trouvent ça normal. Ma grand-mère, elle, ne dort plus.",
    `Un type a vendu une solution à propos de ${cle}. Vingt euros. Elle ne marche pas, il a fait fortune.`,
    "C'est devenu une mode. Le matin, les gens font la queue avec un ticket.",
    "Plus personne n'en parle. Et c'est exactement là que ça devient bizarre.",
  ];
  let wb = topic.length % WORLD_BEATS.length;
  // le compteur décroît à chaque scène : la tension vient de la soustraction
  const beatTotal = Math.max(1, n - 6);
  const lab = (d: number) =>
    d < 60 ? `JOUR ${Math.max(1, Math.round(d))}` : d < 730 ? `MOIS ${Math.round(d / 30)}` : `AN ${Math.max(1, Math.round(d / 365))}`;
  let jourCourant = 0;
  let labelCourant = lab(1);
  const prochainJalon = () => {
    // un palier par beat, réparti sur la fenêtre, sans jamais répéter le même libellé
    const etape = Math.max(1, Math.round(WV.fenetre / (beatTotal + 1)));
    let d = Math.min(WV.fenetre, jourCourant + etape);
    let garde = 0;
    while (lab(d) === labelCourant && garde++ < 40 && d < WV.fenetre) d += 1;
    jourCourant = d;
    labelCourant = lab(d);
    return { label: labelCourant, reste: Math.max(0, WV.fenetre - d) };
  };
  // Le compteur ne se dit qu'une fois dans les phrases : le reste du temps,
  // il reste à l'écran (text). Sinon chaque scène finissait par la même
  // formule de remplissage.
  let resteDit = false;
  const enClair = (label: string): string => {
    const m = label.match(/^(JOUR|MOIS|AN) (\d+)$/);
    if (!m) return "Ce jour-là";
    return m[1] === "JOUR" ? `Au jour ${m[2]}` : m[1] === "MOIS" ? `Au mois ${m[2]}` : `En l'an ${m[2]}`;
  };
  const pushBeat = (moods: string[]) => {
    if (monde) {
      // premier beat : le témoin, celui qui a déjà tout perdu
      const firstBeat = scenes.length === 3;
      const jalon = firstBeat ? { label: "EUX", reste: WV.fenetre } : prochainJalon();
      const brut = WORLD_BEATS[wb % WORLD_BEATS.length];
      // Une vanne déjà dite revient datée : « Au mois 3, la boulangère a fait
      // une affiche. » Deux scènes ne portent jamais la même phrase.
      const vanne = !firstBeat && wb >= WORLD_BEATS.length ? `${enClair(jalon.label)}, ${brut.charAt(0).toLowerCase()}${brut.slice(1)}` : brut;
      const ditLeReste = !firstBeat && !resteDit && jalon.reste === 0;
      if (ditLeReste) resteDit = true;
      const narration = firstBeat
        ? `${NOM2}, lui, a déjà tout perdu. Quand on le croise, on lui dit bonjour. Poliment.`
        : ditLeReste
          ? `${vanne} Il te reste ${jalon.reste} jours.`
          : vanne;
      scenes.push({
        narration,
        text: jalon.label,
        emoji: pick(style.emojis, wb + 1),
        mood: firstBeat ? "think" : moods[wb % moods.length],
      });
      wb++;
      beat++;
      return;
    }
    scenes.push({
      narration: pick(BEATS, topic.length + beat),
      text: pick(TEXTS, beat),
      emoji: pick(style.emojis, beat + 1),
      mood: moods[beat % moods.length],
    });
    beat++;
  };

  // n scènes exactement : 3 d'ouverture, la montée, le retournement, 2 de fin.
  while (scenes.length < turnIndex) pushBeat(["neutral", "shock"]);

  scenes.push({
    narration: monde ? pick(TRUCAGES, topic.length) : `Bon… respire. La bonne nouvelle, c'est que tout était écrit en ${num} secondes.`,
    text: monde ? "LE TRUC" : "RESPIRE",
    emoji: pick(style.emojis, 3),
    mood: "think",
  });

  while (scenes.length < n - 2) pushBeat(["angry", "shock"]);

  scenes.push({
    narration: monde
      ? `${suite} Et le pire, c'est que personne ne s'en est jamais plaint.`
      : "Et le pire, c'est que tout était déjà là, sous tes yeux.",
    text: monde ? "ET APRÈS ?" : "SOUS TES YEUX",
    emoji: pick(style.emojis, 4),
    mood: "neutral",
  });

  scenes.push({
    narration: monde ? pick(CHUTES, topic.length + 2) : pick(CHUTES, topic.length + 5),
    text: "FIN",
    emoji: pick(style.emojis, 5),
    mood: "happy",
  });

  const estimated = estimateSeconds(scenes);

  if (serie) {
    if (serie.partie > 1) {
      scenes[0] = {
        narration: `Partie ${serie.partie}. L'histoire n'était pas finie, et ça recommence cette nuit.`,
        text: `PARTIE ${serie.partie}`,
        emoji: pick(style.emojis, 0),
        mood: "shock",
      };
    }
    if (serie.partie < serie.total) {
      scenes[scenes.length - 1] = {
        narration: "Ce n'était pas la fin. Tu veux voir la suite ?",
        text: `PARTIE ${serie.partie + 1}`,
        emoji: pick(style.emojis, 2),
        mood: "think",
      };
    }
  }

  return {
    title: (serie && serie.total > 1 ? `${title} — Partie ${serie.partie}` : title).slice(0, 90),
    // le hook affiché doit être la première phrase du film, pas une accroche générique
    // décorrélée du sujet
    hook: String(scenes[0]?.narration || hook).slice(0, 120),
    caption: `${title} — ${style.cta} Tu avais remarqué le détail ?`,
    hashtags: [...new Set([...style.nicheTags, "#shorts", "#animation"])].slice(0, 5),
    scenes,
    source: "offline",
    provider: "offline",
    targetSeconds: 0,
    estimatedSeconds: estimated,
    algoScore: 0,
    agents: [],
  };
}

/* ---------------- Rapport des agents ---------------- */

function meta(id: AgentId) {
  return AGENTS.find((a) => a.id === id)!;
}

function buildRuns(args: {
  angle: Angle | null;
  hook: Hook | null;
  script: Script;
  algo: ReturnType<typeof auditAlgo>;
  garde: ReturnType<typeof auditGarde>;
  offline: boolean;
}): AgentRun[] {
  const { angle, hook, script, algo, garde, offline } = args;
  const hookWords = wordCount(script.hook || script.scenes[0]?.narration || "");
  const hookOk = hookWords > 0 && hookWords <= 10;

  return [
    {
      ...meta("angle"),
      status: angle ? "ok" : "warn",
      note: angle
        ? `${angle.angle}${angle.personnage ? ` · ${angle.personnage}` : ""}${angle.lieu ? `, ${angle.lieu}` : ""}`
        : offline
          ? "Mode hors-ligne : angle déduit du sujet, sans IA."
          : "IA indisponible : angle gardé tel quel.",
      fixes: [],
    },
    {
      ...meta("hook"),
      status: hookOk ? "ok" : "warn",
      note: `« ${script.hook || script.scenes[0]?.narration} » · ${hookWords} mot${hookWords > 1 ? "s" : ""}`,
      fixes: hookOk ? [] : ["Raccourcis l'accroche à 10 mots maximum."],
    },
    {
      ...meta("plume"),
      status: "ok",
      note: `${script.scenes.length} scènes · ~${script.estimatedSeconds} s · ${script.scenes.reduce(
        (n, s) => n + wordCount(s.narration),
        0
      )} mots`,
      fixes: [],
    },
    {
      ...meta("algo"),
      status: algo.score >= 80 ? "ok" : algo.score >= 65 ? "warn" : "fix",
      score: algo.score,
      note: algo.note + ` · monétisable : ${algo.seconds >= MIN_MONETISABLE_SEC ? "oui" : "non"}`,
      fixes: algo.fixes,
    },
    {
      ...meta("garde"),
      status: garde.status,
      note: garde.note,
      fixes: garde.fixes,
    },
  ];
}

function audit(script: Script) {
  return {
    algo: auditAlgo({
      title: script.title,
      hook: script.hook,
      caption: script.caption,
      hashtags: script.hashtags,
      scenes: script.scenes,
      targetSeconds: script.targetSeconds,
      estimatedSeconds: script.estimatedSeconds,
    }),
    garde: auditGarde({
      title: script.title,
      hook: script.hook,
      caption: script.caption,
      hashtags: script.hashtags,
      scenes: script.scenes,
    }),
  };
}

/* ---------------- Entrée principale ---------------- */

/* ---------------- Sujet de test ---------------- */

/**
 * Sujet de test : un script fixe qui passe en revue tous les décors, tous les rôles
 * nommés, toutes les humeurs et toutes les actions. On le relance après chaque
 * changement pour voir d'un seul rendu ce que l'app sait faire.
 */
function isTestTopic(topic: string) {
  return /^test complet\b/i.test(String(topic || "").trim());
}

function testScript(): Script {
  const rows: [string, string, string][] = [
    ["Il dort dans sa chambre quand un bruit bizarre le réveille.", "LA NUIT", "😴"],
    ["Le gardien ouvre la porte du couloir : « il est trop tard pour sortir ».", "LE GARDIEN", "🚪"],
    ["Maman prépare la soupe dans la cuisine et elle rit toute seule.", "MAMAN", "🍲"],
    ["La ville se réveille doucement, les voitures passent dans la rue.", "LA VILLE", "🚗"],
    ["Le facteur dépose une lettre dans la boîte aux lettres de la rue.", "LE FACTEUR", "✉️"],
    ["La maîtresse montre la leçon au tableau de la classe.", "LA CLASSE", "📚"],
    ["Les jumeaux rient devant le tableau de la classe.", "LES JUMEAUX", "😂"],
    ["Le médecin se lave les mains dans la salle de bain.", "LE MÉDECIN", "🧼"],
    ["Il court dans la forêt, quelque chose le suit de près.", "LA FORÊT", "🌲"],
    ["Sa sœur se cache derrière un arbre de la forêt.", "SA SŒUR", "🌳"],
    ["Le boulanger sort le pain du four de la cuisine.", "LE BOULANGER", "🥖"],
    ["Le policier lève la main au milieu de la rue.", "LE POLICIER", "🚓"],
    ["Le voisin frappe à la porte du couloir, personne ne répond.", "LE VOISIN", "🚪"],
    ["Papa pleure sur le lit de la chambre, la nuit tombe.", "PAPA", "😭"],
    ["Son frère danse dans la cuisine et la soupe déborde.", "SON FRÈRE", "💃"],
    ["Le marchand ferme sa boutique dans la rue et regarde au loin.", "LE MARCHAND", "🏪"],
    ["Son ami l'attend devant l'école, il faut le rejoindre.", "SON AMI", "👋"],
  ];
  const moods = ["neutral", "shock", "happy", "neutral", "neutral", "think", "happy", "neutral", "shock", "sad", "happy", "angry", "shock", "sad", "happy", "neutral", "happy"];
  const scenes: ScriptScene[] = rows.map(([narration, text, emoji], i) => ({
    narration,
    text,
    emoji,
    mood: MOODS.includes(moods[i]) ? moods[i] : "neutral",
  }));
  const script: Script = {
    title: "LE TEST COMPLET",
    hook: "Une minute trente pour vérifier toute l'app, décor par décor.",
    caption: "Le sujet de test du studio : 7 décors, 14 rôles, toutes les actions et toutes les humeurs.",
    hashtags: ["#test", "#studio", "#histoire"],
    scenes,
    source: "offline",
    provider: "studio",
    targetSeconds: 90,
    estimatedSeconds: 0,
    algoScore: 0,
    agents: [],
  };
  return finish(script, null, null, true);
}

export async function generateScript(opts: {
  topic: string;
  style: Style;
  lang: string;
  llm: LlmSettings;
  sceneCount?: number;
  targetSeconds?: number;
  serie?: SerieOpt;
  /** Consigne de performance venue du plan de publication (heures, niche, rétention). */
  brief?: string;
  /** Relit l'histoire scène par scène et réécrit les scènes incomprises (défaut : oui). */
  senseReview?: boolean;
  /** Voix choisie dans les réglages : règle la fenêtre de mots (Edge 4,21 ; ElevenLabs 2,65 mots/s). */
  voiceId?: string;
}): Promise<Script> {
  const { topic, style, lang, serie, brief } = opts;
  const senseReview = opts.senseReview !== false;
  if (isTestTopic(topic)) return testScript();
  // Budget total de la création : plan et scènes prennent tous dans la même
  // enveloppe (150 s par défaut, réglable). Le `llm` porte le budget pour que
  // chaque appel le voie sans changer la signature des agents existants.
  const timeBudget = (opts.llm as LlmSettings).__budget ||
    createBudget(Math.max(30, Number((opts.llm as any).budgetS) || 150) * 1000);
  const llm: LlmSettings = { ...(opts.llm as LlmSettings), __budget: timeBudget };
  // les consignes s'ajoutent au sujet dans les prompts seulement : elles ne doivent
  // pas apparaître dans le titre ni dans les scènes
  const english = String(lang || "").toLowerCase().startsWith("en");
  const monde = /^(dans ce monde|dans cette ville|chaque |pendant |every |in this |for )/i.test(topic);
  const hints = [
    // une « règle du monde » se raconte sur la durée : on avance par paliers de temps
    monde
      ? english
        ? "The topic is a rule that repeats over a long period (days, months, years): state it in one sentence in scene 1, then move the story forward across the whole announced period. Every scene is a later step, and its on-screen text gives the time marker (2 to 3 words, e.g. \"DAY 12\", \"MONTH 3\", \"YEAR 2\"), never going backwards."
        : "Le sujet est une règle qui se répète sur une longue durée (jours, mois, années) : expose-la en une phrase à la scène 1, puis fais avancer l'histoire sur toute la période annoncée. Chaque scène est une étape plus tardive, et son texte à l'écran donne le repère de temps (2 à 3 mots, ex. « JOUR 12 », « MOIS 3 », « AN 2 »), sans jamais reculer."
      : "",
    brief ? `Consigne de performance du compte (à respecter) : ${brief}` : "",
  ].filter(Boolean);
  const promptTopic = hints.length ? `${topic}\n\n${hints.join("\n")}` : topic;
  const budget = sceneBudget(opts.targetSeconds ?? (opts.sceneCount ? opts.sceneCount * 5.8 : 75));
  const sceneCount = opts.sceneCount
    ? Math.max(6, Math.min(18, opts.sceneCount))
    : budget.sceneCount;
  const targetSeconds = Math.max(MIN_MONETISABLE_SEC, budget.target);

  if (llm.provider === "offline") {
    const script = offlineScript(topic, style, sceneCount, serie, lang);
    script.targetSeconds = targetSeconds;
    return finish(script, null, null, true);
  }

  // Pipeline B : un plan, UN appel pour toutes les scènes, puis des réécritures
  // ciblées. Demandé par le test A/B ; le chemin normal reste A.
  if ((opts as any).ensemble === true) {
    const draft = await ensembleScript({
      topic,
      style,
      lang,
      sceneCount,
      targetSeconds,
      serie,
      budget: timeBudget,
      ask: (prompt: string, capMs?: number) => callProviders(prompt, llm, capMs ?? 30_000),
      actions: [...ACTION_IDS],
    });
    draft.targetSeconds = targetSeconds;
    return finish(draft, null, null, false);
  }

  // Chemin normal : des PETITS appels — un plan court, puis une scène à la
  // fois, chacune contrôlée en code et régénérée seule si elle faut. Un gros
  // appel unique cassait au moindre défaut et coûtait tout le budget.
  if ((opts as any).small !== false) {
    try {
      const draft = await smallScript({
        topic,
        style,
        lang,
        sceneCount,
        targetSeconds,
        serie,
        voiceId: opts.voiceId,
        // le budget de TEMPS, pas le découpage des scènes
        budget: timeBudget,
        // Un appel par scène, chacun prenant son délai dans le budget commun.
        ask: (prompt: string, capMs?: number) => callProviders(prompt, llm, capMs ?? 30_000),
        actions: [...ACTION_IDS],
        // reprise d'une tâche de fond : les scènes déjà écrites sont gardées
        deja: (opts as any).deja,
        onScene: (opts as any).onScene,
        espacementMs: (opts as any).espacementMs,
        maxAppels: (opts as any).maxAppels,
      });
      draft.targetSeconds = targetSeconds;
      return finish(draft, null, null, false);
    } catch (e: any) {
      // Le budget dépassé n'est pas une faute du fournisseur : il repart en
      // attente tel quel, avec sa raison lisible.
      if (e?.code === "BUDGET_EXCEEDED") throw e;
      if (llm.depannage === true) {
        console.warn("Mode dépannage : script hors-ligne.", e?.message);
        const script = offlineScript(topic, style, sceneCount, serie, lang);
        script.targetSeconds = targetSeconds;
        return finish(script, null, null, true);
      }
      // Aucun fournisseur, aucun script inventé : la création passe en attente
      // (la route met le sujet dans la file et répond 503).
      throw e?.code === "PROVIDER_DOWN" ? e : providerDown(e);
    }
  }

  // Le fournisseur sans clé n'autorise qu'un appel toutes les 45 s : les trois
  // agents écrivains travaillent alors dans le même prompt. Avec une clé perso,
  // chaque agent a son propre appel (et peut donc être corrigé par les contrôleurs).
  const singleShot = !llm.provider || llm.provider === "free";
  let angle: Angle | null = null;
  let hook: Hook | null = null;
  let script: Script | null = null;

  let plan: StoryPlan | null = null;
  try {
    if (singleShot) {
      // 0. Agent Plan : le plan et son découpage d'abord, les scènes ensuite.
      plan = await agentPlan(topic, style, lang, sceneCount, llm);
      // Le modèle gratuit coupe une réponse de 18 scènes (JSON tronqué :
      // « Expected ']' »). On écrit donc les scènes en deux paquets de 9,
      // chacun court, et on les recolle dans l'ordre du plan. La structure
      // reste celle du plan, et la narration garde ses mots : 18 scènes de
      // 17 mots tiennent 90 s, une seule réponse longue n'en donnait que 11.
      const half = Math.ceil(sceneCount / 2);
      const chunks: [number, number][] = plan?.outline?.length && sceneCount >= 12
        ? [[0, half], [half, sceneCount]]
        : [[0, sceneCount]];
      const merged: ScriptScene[] = [];
      let first: Script | null = null;
      for (let c = 0; c < chunks.length; c++) {
        const [from, to] = chunks[c];
        const count = to - from;
        const subPlan = plan?.outline?.length ? { ...plan, outline: plan.outline.slice(from, to) } : plan;
        const subSeconds = Math.round((targetSeconds * count) / sceneCount);
        for (let attempt = 0; attempt < (c === 0 ? 1 : 2); attempt++) {
          try {
            const raw = extractJson(
              await callLlmWaited(
                buildOneShotPrompt(
                  promptTopic,
                  style,
                  lang,
                  count,
                  subSeconds,
                  serie,
                  subPlan,
                  merged.length ? String(merged[merged.length - 1].narration || "") : "",
                  { from, to, total: sceneCount },
                ),
                llm,
              ),
            );
            const part = normalize(raw, topic, style, llm.provider, count, true);
            if (!first) {
              first = part;
              if (raw?.angle) {
                angle = {
                  angle: String(raw.angle).trim(),
                  promesse: String(raw.promesse || "").trim(),
                  personnage: String(raw.personnage || "").trim(),
                  lieu: String(raw.lieu || "").trim(),
                };
              }
              const hk = String(raw?.hook || "").trim();
              if (hk) {
                hook = {
                  hook: hk,
                  text: String(raw?.hookText || "").trim().toUpperCase().slice(0, 28),
                  emoji: String(raw?.hookEmoji || pick(style.emojis, 0)).slice(0, 6),
                };
              }
            }
            merged.push(...part.scenes);
            break;
          } catch (e: any) {
            console.warn(`Scènes ${from + 1} à ${to} : réponse illisible (essai ${attempt + 1}) —`, e?.message);
            if (c === 0) throw e;
          }
        }
      }
      if (!first) throw new Error("script vide");
      script = { ...first, scenes: merged };
      script.estimatedSeconds = estimateSeconds(merged);
    } else {
      // 1. Agent Angle, puis 2. Agent Accroche (l'accroche a besoin de l'angle).
      angle = await agentAngle(topic, style, lang, llm);
      hook = await agentHook(topic, angle?.angle || topic, style, lang, llm);

      // 3. Agent Scénariste.
      const raw = await callLlmWaited(
        buildPrompt(
          promptTopic,
          style,
          lang,
          sceneCount,
          targetSeconds,
          angle ? `${angle.angle} (${angle.promesse})` : "",
          hook?.hook || "",
          serie
        ),
        llm
      );
      if (!raw || raw.length < 40) throw new Error("réponse IA vide");
      script = normalize(extractJson(raw), topic, style, llm.provider, sceneCount);
    }
  } catch (e: any) {
    // Le quota n'est pas une panne : on s'arrête avec un message clair. Un
    // script de secours ferait passer un échec pour un résultat normal.
    if (isQuotaError(e)) {
      throw new Error(
        "Quota du modèle gratuit atteint (une génération toutes les 45 s). Aucun script n'a été écrit : attends une minute et relance.",
      );
    }
    // Plus de script hors-ligne automatique : sans fournisseur, la création
    // passe en attente. Le hors-ligne reste possible, mais seulement si Sacha
    // a coché « mode dépannage ».
    if (llm.depannage !== true) throw e?.code === "PROVIDER_DOWN" ? e : providerDown(e);
    console.warn("Mode dépannage : script hors-ligne.", e?.message);
    return finish(offlineScript(topic, style, sceneCount, undefined, lang), null, null, true);
  }
  // (les autres sorties sans plan gardent finish(..., null) : rien à poser)

  // Le plan a posé un découpage scène par scène : chaque scène écrite reprend
  // son temps, son ton, son fait et sa cause. Sans ce report, la structure
  // restait dans le prompt et le contrôle ne pouvait pas la vérifier.
  if (plan?.outline?.length && script) {
    const outline = plan.outline;
    const nsc = script.scenes.length;
    script.scenes = script.scenes.map((s, i) => {
      const k = nsc === outline.length ? i : Math.round((i * (outline.length - 1)) / Math.max(1, nsc - 1));
      const cell = outline[k];
      // Le décor, l'heure, l'objet et l'acteur suivent la scène jusqu'au
      // rendu, comme le temps et le ton : c'est ce que le moteur 3D lit.
      return {
        ...s,
        temps: cell.temps,
        ton: cell.ton,
        fait: cell.fait,
        cause: cell.cause,
        lieu: cell.lieu,
        heure: cell.heure,
        objet: cell.objet || plan.objetCle || "",
        qui: cell.qui,
        // Le geste déclaré par le plan, sinon celui que la phrase raconte :
        // chaque scène doit montrer une action, même quand le modèle l'oublie.
        action: cell.action || actionFromText(`${s.narration || ""} ${cell.fait || ""}`),
        fin: i === nsc - 1 ? true : cell.fin,
      };
    });
    // Une cause vide dans le plan devient le fait de la scène d'avant.
    const filled = fillCauses(script.scenes);
    if (filled) console.warn(`Causes vides du plan remplies : ${filled}`);
  }

  script.targetSeconds = targetSeconds;
  script.hook = hook?.hook || script.hook;
  if (serie && serie.total > 1 && !/partie\s+\d/i.test(script.title)) {
    script.title = `${script.title} — Partie ${serie.partie}`.slice(0, 90);
  }

  // 4. Relecteur de sens : un second appel relit l'histoire scène par scène
  // (« que veut le revenant ? que se passe-t-il ? pourquoi c'est la suite ? »)
  // et les scènes que personne ne comprend sont réécrites, deux fois au plus.
  // Un relecteur muet (quota, JSON cassé) laisse le script tel quel.
  if (senseReview) {
    const reviewed = await reviewSense({ script, plan, lang, llm, maxRounds: 2 });
    script = reviewed.script;
    if (reviewed.faibles.length) {
      console.warn(
        `Relecteur de sens : scènes à revoir ${reviewed.faibles.join(", ")} (${reviewed.relances} relance(s))`,
      );
    }
  }

  // 5 & 6. Agents Algo et Garde-fou : ils mesurent, puis font réécrire si besoin.
  const first = audit(script);
  const needFix = !singleShot && (first.algo.score < 80 || first.garde.fixes.length > 0);
  if (needFix) {
    try {
      const fixes = [...first.algo.fixes, ...first.garde.fixes];
      const raw = await callLlmWaited(buildFixPrompt(script, fixes, lang), llm);
      const fixed = normalize(extractJson(raw), topic, style, llm.provider, sceneCount);
      fixed.targetSeconds = targetSeconds;
      fixed.hook = hook?.hook || fixed.hook;
      // La correction change les mots, jamais le décor ni l'heure : sans ce
      // report, la vidéo revenait à un café de jour après une réécriture.
      keepStructureFields(fixed.scenes, script.scenes);
      script = fixed;
    } catch (e: any) {
      console.warn("Réécriture impossible, on garde la première version:", e?.message);
    }
  }

  // 6. Contrôle d'histoire : le sujet, les formules répétées, les lieux, les dates.
  // Une seule règle compte ici : le spectateur doit reconnaître l'histoire du
  // titre. Si le test échoue, une régénération ciblée (deux essais au maximum)
  // et on ne garde une version que si elle a moins de défauts.
  let story = checkStory(script, topic, plan);
  for (let attempt = 0; attempt < 2 && !story.ok; attempt++) {
    try {
      const raw = await callLlmWaited(buildFixPrompt(script, story.issues, lang), llm);
      const candidate = normalize(extractJson(raw), topic, style, llm.provider, sceneCount);
      candidate.targetSeconds = targetSeconds;
      candidate.hook = hook?.hook || candidate.hook;
      // Une réécriture ne change pas la structure : on la reprend du plan.
      // Le décor, l'heure, l'objet et l'acteur sont du décor, pas des mots :
      // ils reviennent de la scène d'avant, même si le modèle les oublie.
      keepStructureFields(candidate.scenes, script.scenes);
      const next = checkStory(candidate, topic, plan);
      console.warn(
        `Contrôle d'histoire (essai ${attempt + 1}) : ${story.issues.length} défaut(s) -> ${next.issues.length}`,
      );
      if (next.issues.length < story.issues.length) {
        script = candidate;
        story = next;
      } else {
        break;
      }
    } catch (e: any) {
      console.warn("Contrôle d'histoire : régénération impossible:", e?.message);
      break;
    }
  }
  if (!story.ok) {
    console.warn(`Contrôle d'histoire : ${story.issues.join(" | ")}`);
  }
  // Dernier recours : des étiquettes de temps qui reculent disparaissent de
  // l'écran plutôt que de mentir sur l'ordre de l'histoire.
  const repaired = repairTimeLabels(script.scenes);
  if (repaired.removed) {
    script.scenes = repaired.scenes;
    console.warn(`Étiquettes de temps retirées : ${repaired.removed}`);
  }

  return finish(script, angle, hook, false, plan);
}

/**
 * Aucune scène ne reste sans cause. Le modèle laisse parfois le champ vide :
 * la scène arrive alors sans lien, et le contrôle la refuse. Une cause se
 * reprend du fait de la scène d'avant, qui est toujours écrit.
 */
function fillCauses<T extends { cause?: string; fait?: string }>(scenes: T[]): number {
  let n = 0;
  for (let i = 1; i < scenes.length; i++) {
    const cause = String(scenes[i].cause || "").trim();
    if (cause.split(/\s+/).filter((w) => w.length > 3).length >= 2) continue;
    const before = String(scenes[i - 1].fait || "").trim();
    if (!before) continue;
    scenes[i].cause = before.slice(0, 120);
    n++;
  }
  return n;
}

function finish(script: Script, angle: Angle | null, hook: Hook | null, offline: boolean, plan?: StoryPlan | null): Script {
  // L'objectif suit le script : c'est lui que relisent le relecteur de sens,
  // les correcteurs et le rapport de la vidéo.
  if (plan) {
    script.plan = plan;
    if (plan.objectif) script.objectif = plan.objectif;
  }
  const filled = fillCauses(script.scenes);
  if (filled) console.warn(`Causes remplies : ${filled}`);
  const { algo, garde } = audit(script);
  // Série 22 : la durée affichée suit le débit de la voix choisie (stats.secondes)
  // au lieu d'un débit fixe. Repli sur la mesure de l'agent Algo sinon.
  const secondesVoix = Number((script as any).stats?.secondes);
  script.estimatedSeconds = (script as any).provider === "small" && Number.isFinite(secondesVoix)
    ? secondesVoix
    : algo.seconds;
  script.algoScore = algo.score;
  script.agents = buildRuns({ angle, hook, script, algo, garde, offline });
  return script;
}

/** Suggère des sujets frais à partir du vivier du style et des sujets déjà traités. */
/** Tire n sujets en répartissant équitablement entre les familles du style. */
export function suggestTopics(style: Style, used: string[], n = 6): string[] {
  return suggestTopicGroups(style, used, n).flatMap((g) => g.topics);
}

/** Les mêmes sujets, mais gardés par famille (Chaque jour / Dans ce monde…). */
export function suggestTopicGroups(style: Style, used: string[], n = 6): { label: string; topics: string[] }[] {
  const groups = style.topicGroups?.length ? style.topicGroups : [{ label: "", topics: style.topics }];
  const per = Math.max(1, Math.floor(n / groups.length));
  return groups.map((g) => {
    const fresh = g.topics.filter((t) => !used.includes(t));
    const pool = fresh.length ? fresh : g.topics;
    const out: string[] = [];
    for (let i = 0; i < Math.min(per, pool.length); i++) {
      out.push(pool[(i * 5 + Math.floor(Math.random() * pool.length)) % pool.length]);
    }
    return { label: g.label, topics: [...new Set(out)] };
  });
}
