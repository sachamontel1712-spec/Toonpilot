/**
 * Import d'un script déjà écrit.
 *
 * Pourquoi : le modèle de texte gratuit peut se taire plusieurs jours. Un
 * script écrit à la main (JSON ou texte structuré) doit pouvoir entrer dans la
 * même chaîne (contrôles, voix, rendu) sans passer par le modèle et sans être
 * réécrit. Rien ici n'appelle le réseau : ce fichier ne fait que lire du texte.
 */
import { rythmeDepuisVoix } from "./agents";
import { garantirTitre, reecrireTitresSansPrenoms, validerTitre } from "./titreScene";
import { resoudreAction } from "./actions";
import { analyserBeat } from "./beats";

export type ImportedScene = {
  temps?: string;
  ton?: string;
  fait?: string;
  cause?: string;
  action?: string;
  lieu?: string;
  heure?: string;
  objet?: string;
  qui?: string;
  fin?: boolean;
  narration: string;
  titre?: string;
  text?: string;
  emoji?: string;
  mood?: string;
  /** Série 28 : type de plan du beat (action, foule, insert, reaction, face). */
  planType?: string;
  /** Nombre de figurants pour un plan foule (5 à 7, série 29). */
  figurants?: number;
  /** Verbe d'origine quand il a fallu le repli « marcher + geste de bras ». */
  actionSource?: string;
};

export type ImportedPlan = {
  objectif?: string;
  objetCle?: string;
  temps: { id: string; resume?: string; ton?: string; scenes: number }[];
};

export type ImportedScript = {
  title?: string;
  hook?: string;
  caption?: string;
  hashtags?: string[];
  styleId?: string;
  voiceId?: string;
  /** Vrai quand aucun temps n'était écrit et que le parseur les a déduits par la position. */
  tempsDeduits?: boolean;
  /** Titres créés depuis le verbe + lieu (non bloquant). */
  titresCrees?: number;
  /** Titres normalisés (casse / ponctuation). */
  titresCorriges?: number;
  /** Numéros (1-based) des titres réécrits sans prénom (série 27). */
  titresSansPrenom?: number[];
  titresAvert?: string[];
  /** Série 28 : verbes sans animation (repli marcher + geste de bras). */
  actionsRepli?: string[];
  actionsAvert?: string[];
  plan: ImportedPlan;
  scenes: ImportedScene[];
};

/**
 * Vitesse de la voix Edge fr-homme mesurée sur un MP4 rendu : 410 mots en
 * 97,4 s, soit 4,21 mots par seconde. C'est la mesure qui fait foi.
 */
export const MOTS_PAR_SECONDE = 4.21;
export const DUREE_MIN = 86;
export const DUREE_MAX = 94;

/** Mêmes six temps que le contrôle d'histoire, dans l'ordre imposé. */
const TEMPS_ORDRE = ["a", "b", "c", "d", "e", "f"];
const TEMPS_NOM: Record<string, string> = {
  a: "retour",
  b: "ses 24 h",
  c: "problème causé",
  d: "tentative",
  e: "départ",
  f: "chute",
};

/** « SCÈNE 3 », « --- SCENE 12 --- », « Scene 4 : ». */
const LIGNE_SCENE = /^-*\s*scene\s+(\d+)\s*-*\s*:?$/;

/** « Lieu : x », « temps = a », « Texte lu : « ... » ». */
const LIGNE_CHAMP = /^([a-z'’ ]{2,24})\s*[:=]\s*(.*)$/i;

/** Noms de champs acceptés, sans accent et en minuscules. */
const ALIAS: Record<string, string> = {
  lieu: "lieu", lieux: "lieu", location: "lieu", decor: "lieu", setting: "lieu", endroit: "lieu",
  heure: "heure", heures: "heure", hour: "heure", moment: "heure", quand: "heure",
  action: "action", geste: "action", mouvement: "action",
  texte: "narration", "texte lu": "narration", narration: "narration", phrase: "narration",
  dialogue: "narration", voix: "narration", histoire: "narration",
  temps: "temps", "temps de structure": "temps", structure: "temps", etape: "temps",
  ton: "ton", tone: "ton", registre: "ton",
  fait: "fait", objectif: "fait", but: "fait", "ce qui arrive": "fait",
  cause: "cause", "suite de": "cause", suite: "cause", raison: "cause", lien: "cause",
  obstacle: "obstacle",
  objet: "objet", "objet cle": "objet", prop: "objet",
  // Série 32 : type de plan explicite (un beat = un plan typé) et figurants.
  type: "planType", plantype: "planType", "type de plan": "planType",
  figurants: "figurants", "nb figurants": "figurants",
  qui: "qui", personnage: "qui", focus: "qui",
  emoji: "emoji",
  text: "text", "texte a l ecran": "text", ecran: "text", "mot cle": "text",
  titre: "title", title: "title",
  cartouche: "titre", bandeau: "titre", "titre ecran": "titre", "titre de scene": "titre", titrescene: "titre",
  accroche: "hook", hook: "hook",
  legende: "caption", caption: "caption",
  hashtags: "hashtags",
  style: "styleId", styleid: "styleId",
  voixid: "voiceId", voiceid: "voiceId",
};

function plat(s: string): string {
  return String(s || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[«»"“”]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function nettoieTexte(s: string): string {
  return String(s || "")
    .replace(/^[«"“'\s]+/, "")
    .replace(/[»"”'\s]+$/, "")
    .replace(/\s+/g, " ")
    .trim();
}

function mots(s: string): number {
  return String(s || "").trim().split(/\s+/).filter(Boolean).length;
}

/** « a RETOUR » → { id: "a", resume: "retour" }. */
function litTemps(valeur: string): { id?: string; resume?: string } {
  const v = plat(valeur);
  if (!v) return {};
  const m = v.match(/^([a-f])\b\s*(.*)$/);
  if (m) return { id: m[1], resume: m[2] ? nettoieTexte(m[2]) : TEMPS_NOM[m[1]] };
  // « retour », « ses 24 h »… sans la lettre
  for (const [id, resume] of Object.entries(TEMPS_NOM)) {
    if (v === resume || v.startsWith(resume)) return { id, resume };
  }
  return {};
}

/** Une scène importée : les champs vides restent absents, jamais inventés. */
function sceneDepuis(valeurs: Record<string, string>): ImportedScene | null {
  const narration = nettoieTexte(valeurs.narration || "");
  const temps = litTemps(valeurs.temps || "");
  const s: ImportedScene = { narration };
  if (temps.id) s.temps = temps.id;
  if (valeurs.ton) s.ton = nettoieTexte(valeurs.ton);
  if (valeurs.fait) s.fait = nettoieTexte(valeurs.fait);
  if (valeurs.cause) s.cause = nettoieTexte(valeurs.cause);
  if (valeurs.action) s.action = nettoieTexte(valeurs.action);
  if (valeurs.lieu) s.lieu = nettoieTexte(valeurs.lieu);
  if (valeurs.heure) s.heure = nettoieTexte(valeurs.heure);
  if (valeurs.objet) s.objet = nettoieTexte(valeurs.objet);
  if (valeurs.qui) s.qui = nettoieTexte(valeurs.qui);
  if (valeurs.titre) s.titre = nettoieTexte(valeurs.titre);
  if (valeurs.text) s.text = nettoieTexte(valeurs.text).toUpperCase();
  if (valeurs.emoji) s.emoji = nettoieTexte(valeurs.emoji);
  if (valeurs.mood) s.mood = nettoieTexte(valeurs.mood);
  if (valeurs.planType) {
    const pt = plat(valeurs.planType);
    if (["action", "foule", "insert", "reaction", "face"].includes(pt)) s.planType = pt;
  }
  if (valeurs.figurants && Number.isFinite(Number(valeurs.figurants)) && Number(valeurs.figurants) > 0) {
    s.figurants = Math.max(5, Math.min(7, Number(valeurs.figurants)));
  }
  if (!narration && !s.text) return null;
  return s;
}

/** Lit un bloc « champ : valeur » avec ses lignes de continuation. */
function litBloc(lignes: string[]): ImportedScene | null {
  const valeurs: Record<string, string> = {};
  let dernier = "";
  for (const brute of lignes) {
    const ligne = brute.trim();
    if (!ligne) continue;
    const m = ligne.match(LIGNE_CHAMP);
    const cle = m ? ALIAS[plat(m[1]).replace(/\s+/g, " ")] : undefined;
    if (m && cle) {
      valeurs[cle] = m[2].trim();
      dernier = cle;
    } else if (dernier) {
      // Ligne de continuation : « Texte lu : « … » » s'étale sur trois lignes.
      valeurs[dernier] = `${valeurs[dernier]} ${ligne}`.trim();
    }
  }
  return sceneDepuis(valeurs);
}

/** Texte structuré : blocs « SCÈNE n » ou paragraphes séparés par une ligne vide. */
function parseTexte(texte: string): ImportedScript {
  // Un script numéroté (« 1. … street/nuit poser ») se lit comme des blocs :
  // c'est le format des scripts déjà acceptés (livrables/test_ab/A1.txt).
  // Sans cette lecture, le fichier entier passait pour un titre et zero scène
  // en sortait, donc aucune distribution et aucun décor déclaré.
  const NUM = /^\s*(\d{1,2})\s*[.)]\s+(.+)$/;
  // En-tête « VOIX : eleven-npcz » : règle la fenêtre de durée contrôlée à l'import.
  let voixEntete = "";
  const lignesTexte = texte.replace(/\r/g, "").split("\n").filter((l) => {
    const mv = l.match(/^\s*VOIX\s*:\s*([a-z][a-z0-9]*-[a-z0-9-]+)\s*$/i);
    if (mv && !voixEntete) {
      voixEntete = mv[1].trim();
      return false;
    }
    return true;
  });
  const source: string[] = [];
  for (const brute of lignesTexte) {
    // Série 32 : directives de beat en fin de ligne, après une barre verticale :
    // « … bakery/midi ranger | type=insert objet=ticket ». Elles ne comptent
    // jamais dans la narration (donc pas dans les mots).
    const mDir = brute.match(/^(.*?)\s+\|\s*((?:(?:type|plan|objet|figurants)\s*=\s*[a-zA-Zà-ÿ0-9_-]+\s*)+)$/);
    const directives: Record<string, string> = {};
    const ligneUtile = mDir ? mDir[1] : brute;
    if (mDir) {
      for (const kv of mDir[2].trim().split(/\s+/)) {
        const iE = kv.indexOf("=");
        if (iE > 0) directives[plat(kv.slice(0, iE))] = kv.slice(iE + 1).trim();
      }
    }
    const m = ligneUtile.match(NUM);
    if (!m) {
      source.push(brute);
      continue;
    }
    // Série 21 : le titre de scène entre crochets ([UN ASCENSEUR HONNÊTE])
    // devient le gros titre à l'écran ; il ne touche pas à la narration.
    const mTitre = m[2].match(/\[([^\]]+)\]/);
    const titreScene = mTitre ? nettoieTexte(mTitre[1]) : "";
    let corps = m[2].replace(/\[[^\]]*\]/g, " ").replace(/\s+/g, " ").trim();
    let lieu = "", heure = "", action = "";
    // Fin de ligne : « street/nuit poser », parfois suivie d'un symbole (⚠).
    const queue = corps.match(/([a-zà-ÿ_-]+)\/([a-zà-ÿ_-]+)\s+([a-zà-ÿ_-]+)(?=[^a-zà-ÿ]*$)/i);
    if (queue) {
      lieu = queue[1];
      heure = queue[2];
      action = queue[3];
      corps = corps.slice(0, queue.index).trim();
    }
    source.push(`SCENE ${m[1]}`, `narration: ${corps}`);
    if (titreScene) source.push(`cartouche: ${titreScene}`);
    if (lieu) source.push(`lieu: ${lieu}`, `heure: ${heure}`, `action: ${action}`);
    if (directives.type || directives.plan) source.push(`type: ${directives.type || directives.plan}`);
    if (directives.objet) source.push(`objet: ${directives.objet}`);
    if (directives.figurants) source.push(`figurants: ${directives.figurants}`);
    source.push("");
  }
  const lignes = source;
  const champs: Record<string, string> = {};
  const blocs: string[][] = [];
  let courant: string[] = [];
  let vuScene = false;

  const ferme = () => {
    if (courant.some((l) => l.trim())) blocs.push(courant);
    courant = [];
  };

  for (const brute of lignes) {
    const ligne = brute.trim();
    // Le test se fait sur la ligne aplatie : « SCÈNE » porte un accent que
    // /i ne rapproche pas de « scene ».
    if (LIGNE_SCENE.test(plat(ligne))) {
      ferme();
      vuScene = true;
      continue;
    }
    // Titre de section ou fin de document : on arrête les scènes.
    if (/^=+$/.test(ligne) || /^-{3,}$/.test(ligne)) {
      if (vuScene && blocs.length) break;
      continue;
    }
    courant.push(brute);
  }
  ferme();

  // Rien qui ressemble à une scène : on retombe sur les champs d'en-tête seuls.
  const scenes = blocs
    .map((b) => {
      const hasField = b.some((l) => {
        const m = l.trim().match(LIGNE_CHAMP);
        return m ? !!ALIAS[plat(m[1]).replace(/\s+/g, " ")] : false;
      });
      if (!hasField) {
        // Ligne de prose hors bloc : titre, accroche, phrase d'introduction.
        const premier = b.map((l) => l.trim()).filter(Boolean)[0] || "";
        const m = premier.match(LIGNE_CHAMP);
        const cle = m ? ALIAS[plat(m[1]).replace(/\s+/g, " ")] : undefined;
        if (m && cle && !["narration", "temps", "ton", "fait", "cause"].includes(cle)) {
          champs[cle] = nettoieTexte(m[2]);
        }
        return null;
      }
      return litBloc(b);
    })
    .filter(Boolean) as ImportedScene[];

  return finit({
    title: champs.title,
    hook: champs.hook,
    caption: champs.caption,
    styleId: champs.styleId,
    voiceId: champs.voiceId || voixEntete || undefined,
    plan: planDepuis(null, scenes),
    scenes,
  });
}

/** Complète ce qui se déduit des scènes, sans toucher au texte. */
/**
 * Les six temps déduits par la POSITION quand le script n'en porte aucun.
 * 18 scènes → a:1-2, b:3-7, c:8-10, d:11-15, e:16-17, f:18 (2-5-3-5-2-1).
 * Autre taille : proportionnel aux mêmes poids, au moins 1 scène par temps.
 */
export function tempsParPosition(n: number): string[] {
  const ids = ["a", "b", "c", "d", "e", "f"];
  const poids = [2, 5, 3, 5, 2, 1];
  if (n < ids.length) return [];
  const brut = poids.map((p) => Math.max(1, Math.round((n * p) / 18)));
  let diff = n - brut.reduce((a, b) => a + b, 0);
  for (const k of [1, 3, 0, 2, 4, 5]) while (diff < 0 && brut[k] > 1) { brut[k]--; diff++; }
  for (const k of [1, 3, 0, 2, 4, 5]) while (diff > 0) { brut[k]++; diff--; }
  const out: string[] = [];
  ids.forEach((id, k) => { for (let j = 0; j < brut[k]; j++) out.push(id); });
  return out;
}

function finit(s: ImportedScript): ImportedScript {
  const scenes = s.scenes;
  let tempsDeduits = !!s.tempsDeduits;
  // Aucun temps écrit nulle part : on les déduit par la position (le texte
  // n'est jamais touché). Des temps écrits restent prioritaires.
  if (scenes.length && !scenes.some((x) => !!x.temps)) {
    const ids = tempsParPosition(scenes.length);
    if (ids.length === scenes.length) {
      scenes.forEach((x, i) => { x.temps = ids[i]; });
      tempsDeduits = true;
    }
  }
  if (scenes.length) {
    // La dernière scène est la chute : sans ce drapeau, le rendu n'a pas de
    // plan de fin. On le pose ici au lieu de laisser le moteur deviner.
    if (scenes[scenes.length - 1].fin === undefined) scenes[scenes.length - 1].fin = true;
  }
  // Série 22 : chaque scène porte un titre valide. Manquant : créé depuis le
  // verbe + lieu (non bloquant). Invalide : normalisé si possible, sinon créé.
  let titresCrees = 0;
  let titresCorriges = 0;
  for (const sc of scenes) {
    const g = garantirTitre(sc);
    sc.titre = g.titre;
    if (g.cree) titresCrees += 1;
    if (g.corrige) titresCorriges += 1;
  }
  // Série 27 : un titre ne contient un prénom que s'il est indispensable
  // (première apparition, chute) ; au plus 1 titre sur 6. Réécriture du titre
  // seulement, même fonction que le générateur (non bloquant).
  let titresSansPrenom: number[] = [];
  let titresAvert: string[] = [];
  if (scenes.length) {
    const rt = reecrireTitresSansPrenoms(scenes as any[]);
    for (let i = 0; i < scenes.length; i++) {
      const t = (rt.scenes[i] as any)?.titre;
      if (t) scenes[i].titre = t;
    }
    titresSansPrenom = rt.reecrits;
    titresAvert = rt.avertissements;
  }
  // Série 28 : verbe → animation du catalogue V1 ; verbe inconnu = repli
  // « marcher + geste de bras » + avertissement (jamais bloquant, jamais figé).
  const actionsRepli: string[] = [];
  const actionsAvert: string[] = [];
  for (const sc of scenes) {
    if (sc.action) {
      const ra = resoudreAction(sc.action);
      if (ra.repli) {
        sc.actionSource = sc.action;
        actionsRepli.push(sc.action);
        if (ra.avertissement) actionsAvert.push(ra.avertissement);
      }
      sc.action = ra.id || sc.action;
    }
    // Un beat = un plan : le type de plan est fixé ici (action, foule, insert,
    // reaction, face) pour que le rendu montre le geste de la phrase.
    const b = analyserBeat(0, sc.narration, sc.action || "", sc.objet || "");
    // Série 32 : un type de plan écrit dans le script (type=insert, etc.) est
    // prioritaire ; sinon le type est déduit de la phrase comme avant.
    const ptEcrit = plat(sc.planType || "");
    sc.planType = ["action", "foule", "insert", "reaction", "face"].includes(ptEcrit) ? ptEcrit : b.type;
    if (sc.planType === "foule") {
      sc.figurants = Math.max(5, Math.min(7, Number(sc.figurants) || Number(b.figurants) || 7));
    } else if (b.figurants && !sc.figurants) {
      sc.figurants = b.figurants;
    }
  }
  return {
    ...s,
    tempsDeduits: tempsDeduits || undefined,
    plan: planDepuis(s.plan, scenes),
    ...(titresCrees ? { titresCrees } : {}),
    ...(titresCorriges ? { titresCorriges } : {}),
    ...(titresSansPrenom.length ? { titresSansPrenom } : {}),
    ...(titresAvert.length ? { titresAvert } : {}),
    ...(actionsRepli.length ? { actionsRepli, actionsAvert } : {}),
  };
}

/** Le plan se relit dans les scènes : six temps, combien de scènes chacun. */
function planDepuis(plan: ImportedPlan | null | undefined, scenes: ImportedScene[]): ImportedPlan {
  const compte = new Map<string, { id: string; resume?: string; ton?: string; scenes: number }>();
  for (const s of scenes) {
    const id = s.temps || "";
    if (!id) continue;
    const deja = compte.get(id);
    if (deja) deja.scenes += 1;
    else compte.set(id, { id, resume: TEMPS_NOM[id], ton: s.ton, scenes: 1 });
  }
  const temps = [...compte.values()].sort((a, b) => a.id.localeCompare(b.id));
  return {
    objectif: plan?.objectif,
    objetCle: plan?.objetCle,
    temps: temps.length ? temps : (plan?.temps || []),
  };
}

/** Objet JSON : accepte les clés françaises et anglaises. */
function parseJson(obj: any): ImportedScript {
  const scenes: ImportedScene[] = (Array.isArray(obj?.scenes) ? obj.scenes : [])
    .map((s: any) => {
      if (!s || typeof s !== "object") return null;
      const narration = String(s.narration ?? s.texte ?? s.text_lu ?? s.phrase ?? "");
      const out: ImportedScene = { narration: nettoieTexte(narration) };
      const temps = litTemps(String(s.temps ?? s.tempsStructure ?? ""));
      if (temps.id) out.temps = temps.id;
      if (s.ton) out.ton = String(s.ton);
      if (s.fait) out.fait = String(s.fait);
      if (s.cause || s.suiteDe) out.cause = String(s.cause ?? s.suiteDe);
      if (s.action) out.action = String(s.action);
      if (s.lieu) out.lieu = String(s.lieu);
      if (s.heure) out.heure = String(s.heure);
      if (s.objet) out.objet = String(s.objet);
      if (s.qui) out.qui = String(s.qui);
      const titreJson = s.titre ?? s.cartouche ?? s.titleEcran ?? s.bandeau;
      if (titreJson) out.titre = nettoieTexte(String(titreJson));
      if (s.fin === true) out.fin = true;
      if (s.text) out.text = String(s.text);
      if (s.emoji) out.emoji = String(s.emoji);
      if (s.mood) out.mood = String(s.mood);
      if (s.planType) out.planType = String(s.planType);
      if (Number.isFinite(Number(s.figurants)) && Number(s.figurants) > 0) out.figurants = Math.max(5, Math.min(7, Number(s.figurants)));
      return out.narration ? out : null;
    })
    .filter(Boolean) as ImportedScene[];
  return finit({
    title: obj?.title ? String(obj.title) : undefined,
    hook: obj?.hook ? String(obj.hook) : undefined,
    caption: obj?.caption ? String(obj.caption) : undefined,
    hashtags: Array.isArray(obj?.hashtags) ? obj.hashtags.map(String) : undefined,
    styleId: obj?.styleId ? String(obj.styleId) : undefined,
    voiceId: obj?.voiceId ? String(obj.voiceId) : undefined,
    plan: planDepuis(
      obj?.plan
        ? {
            objectif: obj.plan.objectif ? String(obj.plan.objectif) : undefined,
            objetCle: obj.plan.objetCle ? String(obj.plan.objetCle) : undefined,
            temps: [],
          }
        : null,
      scenes,
    ),
    scenes,
  });
}

/** Point d'entrée : JSON (objet ou chaîne) ou texte structuré. */
export function parseImportedScript(input: string | object): ImportedScript {
  if (input && typeof input === "object" && !Array.isArray(input)) {
    if (Array.isArray((input as any).scenes)) return parseJson(input);
  }
  const texte = String(input ?? "").replace(/^\uFEFF/, "").trim();
  if (!texte) return finit({ plan: { temps: [] }, scenes: [] });
  const sansFence = texte
    .replace(/^```[a-z]*\s*/i, "")
    .replace(/\s*```$/, "")
    .trim();
  if (sansFence.startsWith("{") || sansFence.startsWith("[")) {
    try {
      const obj = JSON.parse(sansFence);
      if (Array.isArray(obj)) return finit({ plan: planDepuis(null, []), scenes: parseJson({ scenes: obj }).scenes });
      return parseJson(obj);
    } catch {
      // JSON cassé : on essaie le texte structuré plutôt que d'échouer net.
    }
  }
  return parseTexte(sansFence);
}

export type ImportCheck = {
  ok: boolean;
  temps: string;
  durationS: number;
  words: number;
  voiceId: string;
  tempsDeduits?: boolean;
  problems: string[];
  /** Série 28 : mode essai de style (durée hors fenêtre acceptée avec alerte). */
  essaiStyle?: boolean;
  avertissements?: string[];
  actionsRepli?: string[];
  actionsAvert?: string[];
};

/**
 * Contrôles d'entrée, les mêmes que la génération : six temps dans l'ordre,
 * une scène par temps au moins, et 86 à 94 s de voix estimée.
 */
export function checkImportedScript(
  script: ImportedScript,
  vitesse = 1,
  voiceId?: string,
  opts?: { essaiStyle?: boolean } | boolean,
): ImportCheck {
  const essaiStyle = typeof opts === "object" ? !!opts?.essaiStyle : !!opts;
  const problems: string[] = [];
  const avertissements: string[] = [];
  const dureeProblems: string[] = [];
  const scenes = script?.scenes || [];
  if (!scenes.length) problems.push("Aucune scène : le fichier ne contient pas de scène lisible.");
  const voix = String(voiceId || script?.voiceId || "fr-homme");
  const rythme = rythmeDepuisVoix(voix, 90);

  const vus: string[] = [];
  scenes.forEach((s, i) => {
    const n = i + 1;
    if (!s.narration || mots(s.narration) < 3) problems.push(`Scène ${n} : le texte lu est vide ou trop court.`);
    if (!s.temps) problems.push(`Scène ${n} : pas de temps de structure (a à f).`);
    else vus.push(s.temps);
    const vt = validerTitre(s.titre);
    if (!String(s.titre || "").trim()) {
      problems.push(`Scène ${n} : titre manquant (4 mots maximum, en majuscules).`);
    } else if (!vt.ok) {
      problems.push(`Scène ${n} : titre invalide « ${s.titre} » (${vt.problemes.join(" ; ")}).`);
    }
  });

  const ordre = vus.join("");
  for (const id of TEMPS_ORDRE) {
    if (!vus.includes(id)) {
      problems.push(`Le temps ${id} (${TEMPS_NOM[id]}) n'a aucune scène.`);
    }
  }
  // Les temps doivent avancer, jamais reculer.
  for (let i = 1; i < vus.length; i++) {
    if (vus[i] < vus[i - 1]) {
      problems.push(`Les temps reculent à la scène ${i + 1} : ${vus[i - 1]} puis ${vus[i]}.`);
      break;
    }
  }

  const words = scenes.reduce((n, s) => n + mots(s.narration), 0);
  let durationS = 0;
  if (rythme.provider === "eleven") {
    // ElevenLabs George : 2,65 mots/s ; fenêtre 225-250 mots (85-94 s).
    durationS = Math.round(words / rythme.motsParSeconde);
    if (scenes.length && words < rythme.minMots) {
      dureeProblems.push(
        `Durée estimée ${durationS} s : il faut ${rythme.minMots} à ${rythme.maxMots} mots (${rythme.minSecondes} à ${rythme.maxSecondes} s) pour la voix ElevenLabs. Allonge les phrases déjà écrites, sans ajouter de scène.`,
      );
    } else if (words > rythme.maxMots) {
      dureeProblems.push(
        `Durée estimée ${durationS} s : il faut ${rythme.minMots} à ${rythme.maxMots} mots (${rythme.minSecondes} à ${rythme.maxSecondes} s) pour la voix ElevenLabs. Coupe des mots, garde les six temps.`,
      );
    }
  } else {
    // Plafond ferme de vitesse (série 27) : 1,05 au plus. Le texte doit tenir
    // dans la fenêtre à cette vitesse, jamais en accélérant davantage la voix.
    const debit = MOTS_PAR_SECONDE * Math.min(1.05, Math.max(1, Number(vitesse) || 1));
    durationS = Math.round(words / debit);
    if (scenes.length && durationS < DUREE_MIN) {
      dureeProblems.push(
        `Durée estimée ${durationS} s : il faut ${DUREE_MIN} à ${DUREE_MAX} s. Allonge les phrases déjà écrites, sans ajouter de scène.`,
      );
    }
    if (durationS > DUREE_MAX) {
      dureeProblems.push(
        `Durée estimée ${durationS} s : il faut ${DUREE_MIN} à ${DUREE_MAX} s. Coupe des mots, garde les six temps.`,
      );
    }
  }
  if (dureeProblems.length) {
    if (essaiStyle) {
      avertissements.push(
        `Essai de style : durée hors fenêtre acceptée (${durationS} s, ${words} mots, voix ${voix}). Fenêtre normale : ${rythme.minSecondes}-${rythme.maxSecondes} s (${rythme.minMots}-${rythme.maxMots} mots).`,
      );
    } else {
      problems.push(...dureeProblems);
    }
  }
  if (script.actionsRepli?.length) {
    avertissements.push(...(script.actionsAvert || []));
  }

  return {
    ok: problems.length === 0,
    temps: ordre,
    durationS,
    words,
    voiceId: voix,
    tempsDeduits: script.tempsDeduits || undefined,
    problems,
    ...(essaiStyle ? { essaiStyle: true } : {}),
    ...(avertissements.length ? { avertissements } : {}),
    ...(script.actionsRepli?.length ? { actionsRepli: script.actionsRepli, actionsAvert: script.actionsAvert } : {}),
  };
}
