/**
 * Série 28 — un beat = un plan.
 *
 * Chaque scène du script est un beat (une phrase de narration). On lui donne
 * un type de plan lisible :
 *   action   : le sujet fait le geste du verbe dans le décor (plan moyen)
 *   foule    : 5 à 7 figurants (série 29 : foules aérées) font tous le même geste
 *   insert   : gros plan de l'objet clé (tasse, clé, baguette, panneau)
 *   reaction : un visage, court (≤ 1,5 s)
 *   face     : personnage debout qui regarde la caméra (accroche, chute,
 *              question) — réservé à ≤ 20 % du temps.
 *
 * Aucun réseau, aucune horloge : testable seul.
 */

export type TypePlan = "action" | "foule" | "insert" | "reaction" | "face";

export type Beat = {
  index: number;
  phrase: string;
  type: TypePlan;
  action: string;
  objet: string;
  /** Le geste du verbe se voit-il ? (toujours vrai sauf face pure) */
  actionVisible: boolean;
  figurants: number;
};

const norm = (s: any) =>
  String(s || "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/['’]/g, " ")
    .replace(/\s+/g, " ")
    .trim();

const FOULES = /\b(tout le monde|les gens|la rue se met|toute la rue|tout change|personne ne parle|la foule|ils crient|ils applaudissent|les voisins|les passants|la file|les clients)\b/;
const REACTIONS = /\b(bouche ouverte|sourit|sourire|regardait|observe|tremblait|bravo|elle me repond|repondu|regarde la camera)\b/;
const OBJETS_INSERT = /\b(baguette|croissant|orange|oranges|cle|tasse|ballon|lettre|photo|appareil|carnet|sac|miroir|coq|panneau|porte|sonnette|ticket|tickets|etiquette|chaussette|gateau|cle)\b/;
const FACE = /\b(et toi|tu dis|tu attends|moi, c'est|alors toi|question)\b/;

/** Complète le type de plan et le geste d'un beat à partir de sa phrase. */
export function analyserBeat(index: number, phrase: string, action = "", objet = ""): Beat {
  const t = norm(phrase);
  let type: TypePlan = "action";
  if (FOULES.test(t)) type = "foule";
  else if (FACE.test(t)) type = "face";
  else if (REACTIONS.test(t) && !/\b(regarde|regardait|observe)\b.{0,18}\b(objet|baguette|orange|sac|cle|tasse)\b/.test(t)) type = "reaction";
  else if (OBJETS_INSERT.test(t) && /\b(recu|recoit|offert|claque|roulaient|regardait|en main|sorti|mange|boit|coupe)\b/.test(t)) type = "insert";
  if (!action) action = type === "foule" ? "crier" : "marcher";
  return {
    index,
    phrase: String(phrase || "").trim(),
    type,
    action,
    objet,
    actionVisible: type !== "face" || !!action,
    figurants: type === "foule" ? 7 : 0,
  };
}

/** Analyse toutes les scènes d'un film (une scène = un beat dans le pipeline). */
export function beatsDuFilm(scenes: { narration?: string; action?: string; objet?: string; planType?: string; figurants?: number }[]): Beat[] {
  return (scenes || []).map((s, i) => {
    const b = analyserBeat(i, String(s.narration || ""), String(s.action || ""), String(s.objet || ""));
    if (s.planType === "action" || s.planType === "foule" || s.planType === "insert" || s.planType === "reaction" || s.planType === "face") b.type = s.planType;
    if (Number.isFinite(Number(s.figurants)) && Number(s.figurants) > 0) b.figurants = Math.max(5, Math.min(7, Number(s.figurants)));
    if (b.type === "foule" && !b.figurants) b.figurants = 7;
    return b;
  });
}
