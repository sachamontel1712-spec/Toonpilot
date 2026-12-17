/**
 * Série 22 : estimation de durée et alerte quota, AVANT tout appel de voix.
 * Débits mesurés : Edge fr-homme 4,21 mots/s ; ElevenLabs George 2,65 mots/s.
 * Module pur : utilisé par l'écran de création et les tests.
 */
export const RYTHME_EDGE = 4.21;
export const RYTHME_ELEVEN = 2.65;
export const LIMITE_CARACTERES = 3000;
export const FENETRE_EDGE = { minMots: 362, maxMots: 396, minSecondes: 86, maxSecondes: 94 };
export const FENETRE_ELEVEN = { minMots: 225, maxMots: 250, minSecondes: 85, maxSecondes: 94 };

export function providerVoix(voiceId, voices = []) {
  const id = String(voiceId || "");
  const trouve = Array.isArray(voices) ? voices.find((v) => v && v.id === id) : null;
  const p = String(trouve?.provider || "").toLowerCase();
  if (p.includes("eleven") || /^eleven/i.test(id)) return "eleven";
  return "edge";
}

export function rythmeDeVoix(voiceId, voices = []) {
  const provider = providerVoix(voiceId, voices);
  const eleven = provider === "eleven";
  const motsParSeconde = eleven ? RYTHME_ELEVEN : RYTHME_EDGE;
  const f = eleven ? FENETRE_ELEVEN : FENETRE_EDGE;
  return {
    voiceId: String(voiceId || (eleven ? "eleven" : "fr-homme")),
    provider,
    motsParSeconde,
    minMots: f.minMots,
    maxMots: f.maxMots,
    minSecondes: f.minSecondes,
    maxSecondes: f.maxSecondes,
    cibleMots: Math.max(f.minMots, Math.min(f.maxMots, Math.round(90 * motsParSeconde))),
  };
}

export function texteDesScenes(scenes = []) {
  return (Array.isArray(scenes) ? scenes : [])
    .map((s) => String(s?.narration || s?.text || "").replace(/\s+/g, " ").trim())
    .filter(Boolean)
    .join(" ");
}

export function estimationDepuisScenes(scenes = [], voiceId, voices = [], targetSeconds = 90) {
  const r = rythmeDeVoix(voiceId, voices);
  const texte = texteDesScenes(scenes);
  const mots = texte ? texte.split(/\s+/).filter(Boolean).length : 0;
  const caracteres = texte.length;
  const secondes = Math.round(mots / r.motsParSeconde);
  const cibleMots = Math.max(r.minMots, Math.min(r.maxMots, Math.round(Number(targetSeconds || 90) * r.motsParSeconde)));
  const horsFenetre = mots < r.minMots || mots > r.maxMots;
  const alerteQuota = caracteres > LIMITE_CARACTERES;
  return {
    ...r,
    texte,
    mots,
    caracteres,
    secondes,
    cibleMots,
    horsFenetre,
    alerteQuota,
  };
}

/** Texte lisible de l'estimation, avec alerte fenêtre et alerte quota. */
export function messageEstimation(e) {
  const nomVoix = e.provider === "eleven" ? "ElevenLabs" : "Edge";
  const morceaux = [
    `Durée estimée : ≈ ${e.secondes} s (${e.mots} mots à ${e.motsParSeconde} mots/s, ${nomVoix} ; ${e.caracteres} caractères).`,
    `Fenêtre ${e.minSecondes}–${e.maxSecondes} s : ${e.minMots}–${e.maxMots} mots (cible ${e.cibleMots}).`,
  ];
  if (e.horsFenetre) {
    morceaux.push(`Hors fenêtre pour cette voix : il faut ${e.minMots} à ${e.maxMots} mots.`);
  }
  if (e.alerteQuota) {
    morceaux.push(`ALERTE QUOTA : ${e.caracteres} caractères, au-delà de 3 000 caractères autorisés par la voix ElevenLabs.`);
  }
  return morceaux.join(" ");
}
