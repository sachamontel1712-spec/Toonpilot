/**
 * Série 27 : plafond ferme de la vitesse de lecture des voix.
 *
 * La voix est jouée avec `playbackRate` = vitesse (settings.voice.speed).
 * Au-delà de 1,05, les pauses s'écrasent et la parole devient difficile à
 * suivre (retour d'écoute Sacha sur a1_court). Si la durée naturelle dépasse
 * la fenêtre, on raccourcit le TEXTE ou on accepte la durée avec un
 * avertissement ; on n'accélère jamais au-delà de 1,05.
 */
export const VITESSE_MAX = 1.05;
export const DUREE_MIN_VOIX = 90;
export const DUREE_MAX_VOIX = 94;

/** Vitesse réellement appliquée à la lecture pour une vidéo / des réglages. */
export function vitesseLue(settings: any, video?: any): number {
  const brut = video?.vitesseLecture ?? video?.speed ?? settings?.voice?.speed ?? 1;
  const v = Number(brut);
  return Number.isFinite(v) && v > 0 ? v : 1;
}

/** Contrôle : la vitesse de lecture ne dépasse jamais 1,05. */
export function controleVitesse(vitesse: number): boolean {
  const v = Number(vitesse);
  return Number.isFinite(v) && v > 0 && v <= VITESSE_MAX + 1e-9;
}

/**
 * Fenêtre de durée jugée sur la durée naturelle (voix à vitesse 1) divisée
 * par 1,05 au plus : une voix naturelle de 98,7 s tient en 94 s à 1,05.
 */
export function fenetreDureeNaturelle(vitesse = VITESSE_MAX): { minNaturelle: number; maxNaturelle: number } {
  const v = Math.min(VITESSE_MAX, Math.max(1, Number(vitesse) || 1));
  return { minNaturelle: DUREE_MIN_VOIX * v, maxNaturelle: DUREE_MAX_VOIX * v };
}

/** Durée à l'écran pour une durée naturelle et une vitesse ≤ 1,05. */
export function dureeAvecVitesse(naturelleSecondes: number, vitesse = VITESSE_MAX): number {
  const v = Math.min(VITESSE_MAX, Math.max(1, Number(vitesse) || 1));
  return Number(naturelleSecondes) / v;
}
