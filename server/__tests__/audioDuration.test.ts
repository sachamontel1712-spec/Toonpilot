import { describe, expect, test } from "bun:test";
import { dureeMp3, durationsDemandees, dureeFichier } from "../audioDuration.ts";

// Cette chronologie sert de référence : 18 pistes de la vidéo A1.
const VIDEO = "v_mxm6s6s15vsp";
const NOMS = Array.from({ length: 18 }, (_, i) => `${VIDEO}_s${i}.mp3`);

describe("duree audio lue dans le fichier", () => {
  test("une piste connue dure 5,01 s", async () => {
    expect(await dureeFichier(`${VIDEO}_s0.mp3`)).toBeCloseTo(5.01, 1);
  });

  test("un fichier absent donne 0, jamais une estimation", async () => {
    expect(await dureeFichier("nexistepas_s0.mp3")).toBe(0);
  });

  test("un nom hors dossier média est refusé", async () => {
    expect(await dureeFichier("../secret.mp3")).toBe(0);
  });

  test("total de la chronologie dans la cible de 86 à 94 s", async () => {
    const d = await durationsDemandees(NOMS.join(","));
    const total = NOMS.reduce((s, n) => s + (d[n] || 0), 0);
    // La cible du produit, pas une valeur figée : dès qu'une phrase change,
    // le total change. Ce test protège la cible, pas un nombre d'hier.
    expect(total).toBeGreaterThanOrEqual(86);
    expect(total).toBeLessThanOrEqual(94);
  });

  test("aucune piste vide", async () => {
    const d = await durationsDemandees(NOMS.join(","));
    expect(NOMS.filter((n) => !(d[n] > 0))).toEqual([]);
  });

  test("dureeMp3 refuse un tampon vide", () => {
    expect(dureeMp3(new Uint8Array(0))).toBe(0);
  });
});

// Garde : l'estimation ne doit pas revenir dans sceneDurations.
describe("sceneDurations n'estime plus", () => {
  test("pas d'estimation, et la route des durees est interrogee", async () => {
    const src = await Bun.file("web/js/render.js").text();
    const i = src.indexOf("export async function sceneDurations");
    expect(i).toBeGreaterThan(-1);
    const fin = src.indexOf("\n}", i);
    const corps = src.slice(i, fin + 2);
    expect(corps).not.toContain("estimateDur(");
    expect(corps).toContain("/api/media-durations");
  });
});
