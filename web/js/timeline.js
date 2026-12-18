/**
 * Timeline audio du film : la voix dicte la durée.
 *
 * Règle (série 26) : chaque scène dure au moins sa voix + 0,1 s de silence ;
 * la scène suivante démarre après la fin de la voix précédente, jamais pendant.
 *
 * Avant : GAP = -0,22 et TAIL = +0,22 donnaient une durée de scène
 * (audioDur + 0,22) plus longue que la voix, la scène suivante collée à la fin
 * de la voix précédente (0 ms de silence) et des sous-titres étirés sur la
 * durée de scène au lieu de la voix.
 *
 * Module pur (aucun accès DOM) : testable par bun.
 */

/** Silence mini entre la fin d'une voix et le début de la suivante. */
export const PAUSE_VOIX = 0.1;
/** Silence mini cible entre deux voix de scènes différentes. */
export const SILENCE_MINI = 0.08;
/** Durée de la carte de fin (série). */
export const END_CARD = 1.6;

export function estimateDur(text) {
  const words = (text || "").trim().split(/\s+/).filter(Boolean).length;
  return Math.max(1.8, Math.min(6, words / 2.6 + 0.5));
}

/**
 * Construit les instants de chaque scène.
 * `buffers[i]` est le tampon audio décodé de la scène i (ou null/absent).
 * La voix est jouée à `rate` : sa durée réelle sur la timeline est
 * buffer.duration / rate. La scène dure voix + PAUSE_VOIX.
 */
export function buildTimeline(video, buffers, rate = 1, targetSeconds = 0) {
  const r = Math.max(0.5, Number(rate) || 1);
  const bases = (video.scenes || []).map((s, i) => {
    const raw = buffers?.[i]?.duration;
    const audioDur = raw ? raw / r : undefined;
    return audioDur || estimateDur(s.narration);
  });
  let t = 0;
  const scenes = video.scenes.map((s, i) => {
    const audioDur = bases[i];
    const dur = audioDur + PAUSE_VOIX;
    const item = { ...s, start: t, dur, audioDur, voiceStart: t, voiceEnd: t + audioDur };
    t += dur;
    return item;
  });
  return { scenes, total: t + END_CARD, endStart: t };
}

/**
 * État des voix à l'instant t : scènes dont la voix sonne, durée de
 * chevauchement (0 si une seule voix), dans/hors scène.
 */
export function etatVoixAu(timeline, t) {
  const actifs = [];
  const scenes = timeline.scenes || [];
  for (let i = 0; i < scenes.length; i++) {
    const s = scenes[i];
    if (!(s.audioDur > 0)) continue;
    if (t >= s.start && t < s.start + s.audioDur) {
      actifs.push({ scene: i + 1, debut: s.start, fin: s.start + s.audioDur, sceneFin: s.start + s.dur });
    }
  }
  let ov = 0;
  for (let a = 0; a < actifs.length; a++) {
    for (let b = a + 1; b < actifs.length; b++) {
      ov += Math.min(actifs[a].fin, actifs[b].fin) - Math.max(actifs[a].debut, actifs[b].debut);
    }
  }
  const dans = actifs.length ? actifs.every((a) => a.fin <= a.sceneFin + 1e-6) : null;
  return {
    scenes: actifs.map((a) => a.scene),
    chevauchement: Math.max(0, ov),
    dans_ou_hors: dans == null ? "" : dans ? "dans" : "hors",
  };
}

/**
 * Mesure audio complète d'une timeline : clips (scène, début, fin), une
 * frontière par paire de scènes voisines, max de chevauchement, silence mini,
 * voix hors scène.
 */
export function mesureVoix(timeline) {
  const clips = (timeline.scenes || []).map((s, i) => ({
    scene: i + 1,
    debut: +s.start.toFixed(3),
    fin: +(s.start + s.audioDur).toFixed(3),
    scene_debut: +s.start.toFixed(3),
    scene_fin: +(s.start + s.dur).toFixed(3),
    duree: +s.audioDur.toFixed(3),
    dans_scene: s.start + s.audioDur <= s.start + s.dur + 1e-6,
  }));
  let chevauchementMax = 0;
  let silenceMin = null;
  const frontieres = [];
  for (let i = 0; i + 1 < clips.length; i++) {
    const a = clips[i];
    const b = clips[i + 1];
    const ov = Math.max(0, a.fin - b.debut);
    const gap = b.debut - a.fin;
    if (ov > chevauchementMax) chevauchementMax = ov;
    if (silenceMin == null || gap < silenceMin) silenceMin = gap;
    frontieres.push({
      scene: a.scene,
      voix_fin_s: a.fin,
      scene_suivante: b.scene,
      voix_debut_s: b.debut,
      chevauchement_s: +ov.toFixed(3),
      silence_s: +gap.toFixed(3),
    });
  }
  const horsScene = clips.filter((c) => !c.dans_scene).map((c) => c.scene);
  const ok =
    chevauchementMax <= 1e-6 &&
    horsScene.length === 0 &&
    (silenceMin == null || silenceMin >= SILENCE_MINI - 1e-6);
  return {
    clips,
    frontieres,
    chevauchement_voix_s_max: +chevauchementMax.toFixed(3),
    silence_min_s: silenceMin == null ? null : +silenceMin.toFixed(3),
    voix_hors_scene: horsScene,
    ok,
  };
}
