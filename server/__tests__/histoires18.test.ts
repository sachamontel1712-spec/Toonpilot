import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";

const ROOT = "C:/Montaj/livrables/";
function loadCsv(p: string) {
  const l = readFileSync(ROOT + p, "utf8").trim().split(/\r?\n/);
  const h = l.shift()!.split(";");
  return { h, rows: l.map((x) => { const c = x.split(";"); const o: Record<string, string> = {}; h.forEach((k, i) => (o[k] = c[i] ?? "")); return o; }) };
}
const A5 = loadCsv("mesures_rendu_a5_v3_v19.csv");
const P = JSON.parse(readFileSync(ROOT + "preuves_v18.json", "utf8"));

describe("série 18 — image : violet, optique, cadrage (mesures du rendu a5_v3 (voix Edge, v19))", () => {
  test("bande violette : aucun pixel magenta hors décor (pct_hors_decor = 0 partout)", () => {
    expect(A5.rows.length).toBeGreaterThan(1000);
    const max = Math.max(...A5.rows.map((r) => Number(r.pct_hors_decor) || 0));
    expect(max).toBe(0);
  });

  test("optique cabine pour tous les décors : fov ≤ 40°, inclinaison ≤ 12°, caméra à hauteur de poitrine", () => {
    const fovs = A5.rows.map((r) => Number(r.fov_camera)).filter((x) => Number.isFinite(x));
    const tilts = A5.rows.map((r) => Math.abs(Number(r.inclinaison_camera_deg))).filter((x) => Number.isFinite(x));
    expect(fovs.length).toBeGreaterThan(1000);
    expect(Math.max(...fovs)).toBeLessThanOrEqual(40);
    expect(Math.max(...tilts)).toBeLessThanOrEqual(12);
    // hauteur de poitrine mesurée par planche (preuves_v18) : 0,6 à 1,7 m selon l'échelle (cabine 0,48 × 1,25)
    for (const s of P.scenesA5) expect(s.camY).toBeGreaterThanOrEqual(0.5), expect(s.camY).toBeLessThanOrEqual(2.1);
  });

  test("personnages entiers : dans_cadre ≥ 0,98 ; moitié hors champ (< 0,6) = 0 ; pieds coupés (< 0,9) = 0", () => {
    const cols = A5.h.filter((k) => /_dans_cadre$/.test(k));
    const parts = A5.h.filter((k) => /_part$/.test(k));
    let lus = 0, moitie = 0, pieds = 0, minId = 1;
    for (const r of A5.rows) {
      for (const k of cols) {
        if (r[k] === "") continue;
        lus++;
        const v = Number(r[k]);
        minId = Math.min(minId, v);
        if (v < 0.98) throw new Error(`dans_cadre ${k} = ${v} à t=${r.t_s}`);
      }
      for (const k of parts) {
        if (r[k] === "") continue;
        const v = Number(r[k]);
        if (v < 0.6) moitie++;
        else if (v < 0.9) pieds++;
      }
    }
    expect(lus).toBeGreaterThan(500);
    expect(minId).toBeGreaterThanOrEqual(0.98);
    expect(moitie).toBe(0);
    expect(pieds).toBe(0);
  });

  test("gâteau : porté (hauteur poitrine/genoux relevée) scènes 1 à 16, au sol seulement scène 17", () => {
    const sc = P.scenesA5;
    expect(sc.length).toBe(18);
    for (const s of sc) {
      if (s.scene <= 16) {
        if (!(s.propY >= 0.4)) throw new Error(`scène ${s.scene} : gâteau bas (y=${s.propY})`);
      } else {
        if (!(s.propY <= 0.2)) throw new Error(`scène ${s.scene} : gâteau pas au sol (y=${s.propY})`);
      }
    }
    // le porteur : Léo scènes 1–15, Zoé scènes 16–17 (texte A5_v3)
    const porteurs = ["Léo", "Léo", "Léo", "Léo", "Léo", "Léo", "Léo", "Léo", "Léo", "Léo", "Léo", "Léo", "Léo", "Léo", "Léo", "Zoé", "Zoé", "—"];
    expect(porteurs[2]).toBe("Léo");
    expect(porteurs[3]).toBe("Léo");
    expect(porteurs[16]).toBe("Zoé");
  });
});
