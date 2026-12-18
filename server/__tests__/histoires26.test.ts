import { describe, expect, test } from "bun:test";
import { buildTimeline, mesureVoix, etatVoixAu, PAUSE_VOIX, SILENCE_MINI, END_CARD } from "../../web/js/timeline.js";

/** Faux tampons audio : seule la durée compte pour la timeline. */
const bufs = (durees: number[]) => durees.map((d) => ({ duration: d }));
const film = (n: number) => ({ scenes: Array.from({ length: n }, (_, i) => ({ narration: "mot ".repeat(18).trim(), i })) });

describe("timeline dictée par l'audio (série 26)", () => {
  test("chaque scène dure la voix + 0,1 s et la suivante est décalée", () => {
    const tl = buildTimeline(film(3), bufs([5, 12, 3]) as any, 1);
    expect(tl.scenes[0].start).toBeCloseTo(0, 6);
    expect(tl.scenes[0].dur).toBeCloseTo(5 + PAUSE_VOIX, 6);
    expect(tl.scenes[1].start).toBeCloseTo(5.1, 6);
    expect(tl.scenes[1].dur).toBeCloseTo(12.1, 6);
    expect(tl.scenes[2].start).toBeCloseTo(17.2, 6);
    expect(tl.total).toBeCloseTo(5.1 + 12.1 + 3.1 + END_CARD, 6);
  });

  test("la voix jouée à rate dure buffer/rate, comme dans buildTimeline", () => {
    const tl = buildTimeline(film(2), bufs([8.352, 9.096]) as any, 1.129);
    const attendu0 = 8.352 / 1.129;
    expect(tl.scenes[0].audioDur).toBeCloseTo(attendu0, 6);
    expect(tl.scenes[0].dur).toBeCloseTo(attendu0 + PAUSE_VOIX, 6);
    expect(tl.scenes[1].start).toBeCloseTo(attendu0 + PAUSE_VOIX, 6);
  });

  test("18 scènes : aucun chevauchement, silence mini 0,1 s, voix dans leur scène", () => {
    const durees = Array.from({ length: 18 }, (_, i) => 6 + (i % 5) * 0.4);
    const tl = buildTimeline(film(18), bufs(durees) as any, 1.129);
    const m = mesureVoix(tl);
    expect(m.ok).toBe(true);
    expect(m.chevauchement_voix_s_max).toBe(0);
    expect(m.silence_min_s).toBe(0.1);
    expect(m.voix_hors_scene).toEqual([]);
    expect(m.clips.length).toBe(18);
    expect(m.frontieres.length).toBe(17);
    for (let i = 0; i < 17; i++) {
      expect(m.frontieres[i].chevauchement_s).toBe(0);
      expect(m.frontieres[i].silence_s).toBeGreaterThanOrEqual(SILENCE_MINI);
      expect(m.frontieres[i].voix_debut_s).toBeCloseTo(m.frontieres[i].voix_fin_s + 0.1, 3);
    }
    for (const c of m.clips) {
      expect(c.fin).toBeLessThanOrEqual(c.scene_fin + 1e-6);
      expect(c.scene_fin - c.fin).toBeCloseTo(PAUSE_VOIX, 3);
    }
  });

  test("une voix absente garde sa durée estimée et la scène suivante reste décalée", () => {
    const tl = buildTimeline(film(2), [null, { duration: 4 }] as any, 1);
    expect(tl.scenes[0].audioDur).toBeGreaterThan(1);
    expect(tl.scenes[1].start).toBeCloseTo(tl.scenes[0].dur, 6);
    expect(mesureVoix(tl).ok).toBe(true);
  });

  test("etatVoixAu : voix, silence, et détection d'un chevauchement fabriqué", () => {
    const tl = buildTimeline(film(2), bufs([4, 4]) as any, 1);
    const pendant = etatVoixAu(tl, 1);
    expect(pendant.scenes).toEqual([1]);
    expect(pendant.chevauchement).toBe(0);
    expect(pendant.dans_ou_hors).toBe("dans");
    const silence = etatVoixAu(tl, 4.05);
    expect(silence.scenes).toEqual([]);
    expect(silence.dans_ou_hors).toBe("");
    // Timeline fautive : scène 2 démarrée 0,3 s avant la fin de la voix 1.
    const fautive: any = tl;
    fautive.scenes[1].start -= 0.3;
    fautive.scenes[1].dur -= 0.3;
    const ov = etatVoixAu(fautive, 3.9);
    expect(ov.scenes).toEqual([1, 2]);
    expect(ov.chevauchement).toBeCloseTo(0.2, 6);
    const m = mesureVoix(fautive);
    expect(m.ok).toBe(false);
    expect(m.chevauchement_voix_s_max).toBeCloseTo(0.2, 3);
  });

  test("une voix plus longue que sa scène est signalée hors scène", () => {
    const tl = buildTimeline(film(1), bufs([3]) as any, 1);
    const fautive: any = tl;
    fautive.scenes[0].dur = 2; // scène plus courte que la voix (3 s)
    const m = mesureVoix(fautive);
    expect(m.voix_hors_scene).toEqual([1]);
    expect(m.ok).toBe(false);
    expect(etatVoixAu(fautive, 2.5).dans_ou_hors).toBe("hors");
  });
});
