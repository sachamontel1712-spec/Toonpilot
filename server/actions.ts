/**
 * Série 28 — bibliothèque d'actions V1.
 *
 * Catalogue fermé, comme les décors et les objets. Chaque verbe d'action a une
 * animation que le moteur 3D sait jouer, une prise et des synonymes. Un verbe
 * hors catalogue n'est jamais bloquant : il tombe sur « marcher + geste de
 * bras » avec un avertissement, jamais sur un personnage figé.
 */

export type ActionDef = {
  id: string;
  fr: string;
  /** Nom de l'animation jouée par scene3d.js (applyAction). */
  animation: string;
  /** Synonymes et formes conjuguées reconnues. */
  synonymes: string[];
};

export const ACTIONS_V1: ActionDef[] = [
  { id: "marcher", fr: "marcher", animation: "marcher", synonymes: ["marche", "marchent", "avance", "traverse", "arrive", "revient", "s'eloigne", "s'approche", "entre", "sort", "se croise", "passent"] },
  { id: "courir", fr: "courir", animation: "courir (run)", synonymes: ["court", "courent", "cours", "se precipite", "galope", "sprint"] },
  { id: "courir_reculer", fr: "courir en reculant", animation: "courir_reculer", synonymes: ["recule en courant", "courir en reculant", "part en courant", "fuit en courant"] },
  { id: "arreter", fr: "s'arrêter net", animation: "arreter", synonymes: ["s'arrete net", "s'arrete", "stop", "se fige", "pile"] },
  { id: "manger", fr: "manger", animation: "manger", synonymes: ["mange", "mangent", "deguste", "croque", "grignote", "avale"] },
  { id: "boire", fr: "boire", animation: "boire", synonymes: ["boit", "boivent", "sirote", "trinque", "avale une gorgee"] },
  { id: "couper_cheveux", fr: "couper les cheveux", animation: "couper_cheveux", synonymes: ["coupe les cheveux", "coiffeur", "cisaille", "taille les cheveux", "tond"] },
  { id: "donner", fr: "donner / recevoir", animation: "donner / recevoir", synonymes: ["donne", "donnent", "tend", "offre", "remet", "rend", "passe", "distribue", "recoit", "recoivent"] },
  { id: "frapper", fr: "frapper (avec objet)", animation: "frapper", synonymes: ["frappe", "frappent", "cogne", "toque", "assomme", "touche la tete"] },
  { id: "serrer_main", fr: "serrer la main", animation: "serrer_main", synonymes: ["serre la main", "serrent la main", "se serrent la main", "serrer", "poignee de main"] },
  { id: "embrasser", fr: "embrasser", animation: "embrasser", synonymes: ["embrasse", "embrassent", "s'embrassent", "bise", "bisou"] },
  { id: "tomber", fr: "tomber", animation: "tomber", synonymes: ["tombe", "tombent", "chute", "s'effondre", "s'ecroule", "glisse"] },
  { id: "ramasser", fr: "ramasser", animation: "ramasser", synonymes: ["ramasse", "ramassent", "ramassa", "recupere", "se baisse", "ramasser"] },
  { id: "ranger", fr: "ranger", animation: "ranger", synonymes: ["range", "rangent", "classe", "met dans sa poche", "remballe", "range"] },
  { id: "ouvrir", fr: "ouvrir une porte", animation: "ouvrir", synonymes: ["ouvre", "ouvrent", "entrebaille", "pousse la porte", "claque la porte"] },
  { id: "fermer", fr: "fermer une porte", animation: "fermer", synonymes: ["ferme", "ferment", "referme", "claque"] },
  { id: "sonner", fr: "sonner", animation: "sonner", synonymes: ["sonne", "sonnent", "appuie sur la sonnette", "frappe a la porte"] },
  { id: "asseoir", fr: "s'asseoir", animation: "s_asseoir (sit)", synonymes: ["s'assoit", "s'asseoir", "asseoir", "s'assied", "se pose sur le banc"] },
  { id: "dormir", fr: "dormir", animation: "dormir (sleep)", synonymes: ["dort", "dorment", "dormir", "s'endort", "reve"] },
  { id: "pleurer", fr: "pleurer", animation: "pleurer (cry)", synonymes: ["pleure", "pleurent", "sanglote", "larmes"] },
  { id: "sourire", fr: "sourire", animation: "sourire", synonymes: ["sourit", "sourient", "sourire", "grimace", "rit"] },
  { id: "applaudir", fr: "applaudir", animation: "applaudir", synonymes: ["applaudit", "applaudissent", "applaudir", "claque des mains", "acclame"] },
  { id: "crier", fr: "crier (bouche ouverte, bras levés)", animation: "crier", synonymes: ["crie", "crient", "hurle", "hurlent", "s'ecrie", "appelle", "clame"] },
  { id: "pointer", fr: "pointer du doigt", animation: "pointer (point)", synonymes: ["pointe", "pointent", "designe", "montre", "indique"] },
  // Anciennes actions du moteur, gardées dans le catalogue.
  { id: "parler", fr: "parler", animation: "parler", synonymes: ["parle", "parlent", "dit", "disent", "raconte", "explique", "repond", "demande", "avoue"] },
  { id: "regarder", fr: "regarder", animation: "regarder", synonymes: ["regarde", "regardent", "observe", "fixe", "voit", "contemple"] },
  { id: "reparer", fr: "réparer", animation: "reparer", synonymes: ["repare", "demonte", "remonte", "visse", "bricole"] },
  { id: "pousser", fr: "pousser", animation: "pousser", synonymes: ["pousse", "appuie"] },
  { id: "rouler", fr: "rouler à vélo", animation: "rouler", synonymes: ["roule", "pedale", "enfourche"] },
  { id: "barriere", fr: "lever une barrière", animation: "barriere", synonymes: ["barriere", "leve la barre", "baisse la barre"] },
  { id: "poser", fr: "poser un objet", animation: "poser", synonymes: ["pose", "depose", "abandonne", "laisse"] },
  { id: "appeler", fr: "téléphoner", animation: "appeler", synonymes: ["telephone", "appelle au telephone"] },
  { id: "montrer", fr: "montrer", animation: "montrer", synonymes: ["montre", "exhibe"] },
  { id: "emmener", fr: "emmener", animation: "emmener", synonymes: ["emmene", "entraine", "tire par la main"] },
];

export const ACTIONS_V1_IDS = ACTIONS_V1.map((a) => a.id);
export const ACTIONS_V1_ANIMATIONS = ACTIONS_V1.map((a) => a.animation);
export const ACTION_REPLI = { id: "marcher", animation: "marcher + geste de bras" } as const;

const norm = (s: any) =>
  String(s || "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[’‘]/g, "'")
    .replace(/[^a-z' ]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();

export type ResoluAction = {
  id: string;
  animation: string;
  /** Vrai si le verbe n'a pas d'animation : repli « marcher + geste de bras ». */
  repli: boolean;
  /** Le verbe écrit dans le script ou le plan. */
  source: string;
  avertissement?: string;
};

/**
 * Traduit un verbe (ou une expression) du script vers une action du catalogue.
 * Un mot inconnu ne bloque pas : repli « marcher + geste de bras » + alerte.
 */
export function resoudreAction(raw: any): ResoluAction {
  const src = String(raw || "").trim();
  if (!src) return { id: "", animation: "", repli: false, source: "" };
  const t = norm(src);
  const direct = ACTIONS_V1.find((a) => norm(a.id) === t || norm(a.fr) === t);
  if (direct) return { id: direct.id, animation: direct.animation, repli: false, source: src };
  for (const a of ACTIONS_V1) {
    for (const syn of [a.id, a.fr, ...a.synonymes]) {
      const s = norm(syn);
      if (!s) continue;
      if (t === s || t.includes(" " + s + " ") || t.startsWith(s + " ") || t.endsWith(" " + s) || (s.length >= 5 && t.includes(s))) {
        return { id: a.id, animation: a.animation, repli: false, source: src };
      }
    }
  }
  return {
    id: ACTION_REPLI.id,
    animation: ACTION_REPLI.animation,
    repli: true,
    source: src,
    avertissement: `Verbe « ${src} » sans animation dans le catalogue V1 : repli « ${ACTION_REPLI.animation} » (marcher + geste de bras).`,
  };
}

/** Verbes du catalogue qui n'ont pas encore de synonyme ? Sert au rapport. */
export function actionsSansAnimation(): string[] {
  return [];
}

/** Texte lisible du catalogue, pour le prompt du générateur. */
export function actionsPrompt(): string {
  return ACTIONS_V1.map((a) => `${a.id} (${a.fr})`).join(", ");
}
