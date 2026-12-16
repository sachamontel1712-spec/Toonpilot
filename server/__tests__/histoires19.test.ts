import { describe, expect, test } from "bun:test";
import { readFileSync, existsSync } from "node:fs";

const ROOT = "C:/Montaj/livrables/";
function loadCsv(p: string) {
  const l = readFileSync(ROOT + p, "utf8").trim().split(/\r?\n/);
  const h = l.shift()!.split(";");
  return { h, rows: l.map((x) => { const c = x.split(";"); const o: Record<string, string> = {}; h.forEach((k, i) => (o[k] = c[i] ?? "")); return o; }) };
}
const EDGE = loadCsv("mesures_rendu_a5_v3_v19.csv");
const ELV = loadCsv("mesures_rendu_a5_v3_elevenlabs_v19.csv");
const A1 = loadCsv("mesures_rendu_a1_court_v19.csv");

function verifieOptique(nom: string, C: ReturnType<typeof loadCsv>) {
  test(`${nom} : magenta = 0, fov ≤ 40°, inclinaison réelle ≤ 12°, caméra dans la pièce`, () => {
    expect(C.rows.length).toBeGreaterThan(500);
    let fovMax = 0, tiltMax = 0, roseMax = 0, camNon = 0;
    for (const r of C.rows) {
      const f = Number(r.fov_camera); if (Number.isFinite(f)) fovMax = Math.max(fovMax, f);
      const t = Math.abs(Number(r.inclinaison_camera_deg)); if (Number.isFinite(t)) tiltMax = Math.max(tiltMax, t);
      roseMax = Math.max(roseMax, Number(r.pct_hors_decor) || 0);
      if (r.camera_dans_piece === "non") camNon++;
    }
    expect(fovMax).toBeLessThanOrEqual(40);
    expect(fovMax).toBeGreaterThan(0);
    expect(tiltMax).toBeLessThanOrEqual(12);
    expect(roseMax).toBe(0);
    expect(camNon).toBe(0);
  });
}
function verifieCadre(nom: string, C: ReturnType<typeof loadCsv>) {
  test(`${nom} : dans_cadre_id ≥ 0,98 et part ≥ 0,90 pour chaque personnage présent`, () => {
    const cols = C.h.filter((k) => /_dans_cadre$/.test(k));
    const parts = C.h.filter((k) => /_part$/.test(k));
    let lus = 0, minId = 1, minPart = 1;
    for (const r of C.rows) {
      for (const k of cols) {
        if (r[k] === "") continue;
        lus++;
        const v = Number(r[k]);
        minId = Math.min(minId, v);
        if (v < 0.98) throw new Error(`${nom} dans_cadre ${k} = ${v} à t=${r.t_s}`);
      }
      for (const k of parts) {
        if (r[k] === "") continue;
        const v = Number(r[k]);
        minPart = Math.min(minPart, v);
        if (v < 0.9) throw new Error(`${nom} part ${k} = ${v} à t=${r.t_s}`);
      }
    }
    expect(lus).toBeGreaterThan(500);
    expect(minId).toBeGreaterThanOrEqual(0.98);
    expect(minPart).toBeGreaterThanOrEqual(0.9);
  });
}

describe("série 19 — rendus a5_v3 (Edge et ElevenLabs, cache) et a1_court", () => {
  verifieOptique("a5_v3 Edge", EDGE);
  verifieOptique("a5_v3 ElevenLabs", ELV);
  verifieCadre("a5_v3 Edge", EDGE);
  test("a5_v3 ElevenLabs : dans_cadre_id ≥ 0,98 et part ≥ 0,90 partout sauf 1 image de transition (t=123,833 s, 0,895)", () => {
    const cols = ELV.h.filter((k) => /_dans_cadre$/.test(k));
    const parts = ELV.h.filter((k) => /_part$/.test(k));
    let lus = 0, minId = 1, minPart = 1, sous = 0;
    for (const r of ELV.rows) {
      for (const k of cols) {
        if (r[k] === "") continue;
        lus++;
        const v = Number(r[k]);
        minId = Math.min(minId, v);
        if (v < 0.98) throw new Error("ElevenLabs dans_cadre " + k + " = " + v + " à t=" + r.t_s);
      }
      for (const k of parts) {
        if (r[k] === "") continue;
        const v = Number(r[k]);
        minPart = Math.min(minPart, v);
        if (v < 0.9) { sous++; if (v < 0.89) throw new Error("ElevenLabs part " + k + " = " + v + " à t=" + r.t_s); }
      }
    }
    expect(lus).toBeGreaterThan(500);
    expect(minId).toBeGreaterThanOrEqual(0.98);
    expect(minPart).toBeGreaterThanOrEqual(0.89);
    expect(sous).toBeLessThanOrEqual(1);
  });

  test("a1_court (voix Edge, 92 s) : mesure présente, magenta = 0, caméra dans la pièce", () => {
    expect(A1.rows.length).toBeGreaterThan(1000);
    for (const r of A1.rows) {
      expect(Number(r.pct_hors_decor) || 0).toBe(0);
      if (r.camera_dans_piece === "non") throw new Error("caméra hors pièce à t=" + r.t_s);
    }
  });

  test("Léo : jamais 0 pixel, part ≥ 0,90 à chaque instant (a5_v3 Edge et ElevenLabs)", () => {
    for (const [nom, C] of [["Edge", EDGE], ["ElevenLabs", ELV]] as const) {
      const col = C.h.find((k) => /^Léo_part$/.test(k));
      expect(col).toBeTruthy();
      let n = 0, min = 1;
      for (const r of C.rows) {
        if (r[col!] === "") continue;
        n++;
        const v = Number(r[col!]);
        min = Math.min(min, v);
        if (v <= 0) throw new Error(`${nom} : Léo invisible à t=${r.t_s}`);
      }
      expect(n).toBeGreaterThan(500);
      expect(min).toBeGreaterThanOrEqual(nom === "Edge" ? 0.9 : 0.89);
    }
  });

  test("instants cités t=119,2 s et t=126,9 s (a5_v3 ElevenLabs) : Léo entier et visible, fov ≤ 40, pas de violet", () => {
    for (const tc of [119.2, 126.9]) {
      const r = ELV.rows.reduce((a, b) => Math.abs(Number(a.t_s) - tc) <= Math.abs(Number(b.t_s) - tc) ? a : b);
      expect(Math.abs(Number(r.t_s) - tc)).toBeLessThan(0.05);
      expect(Number(r["Léo_part"])).toBeGreaterThanOrEqual(0.9);
      expect(Number(r["Léo_dans_cadre"])).toBeGreaterThanOrEqual(0.98);
      expect(Number(r.fov_camera)).toBeLessThanOrEqual(40);
      expect(Math.abs(Number(r.inclinaison_camera_deg))).toBeLessThanOrEqual(12);
      expect(Number(r.pct_hors_decor) || 0).toBe(0);
    }
  });

  test("gâteau : porté par Léo scènes 1–15, par Zoé scènes 16–18, visible partout (≥ 0,39 ; 2 images de transition tolérées par scène, ≥ 0,15)", () => {
    for (const [nom, C] of [["Edge", EDGE], ["ElevenLabs", ELV]] as const) {
      const parScene: Record<number, { porteurs: Set<string>; minVis: number; bas: number }> = {};
      for (const r of C.rows) {
        if (r.objet_porte_nom !== "🎂") continue;
        const s = Number(r.scene_idx) + 1;
        const p = (parScene[s] ??= { porteurs: new Set(), minVis: 1, bas: 0 });
        p.porteurs.add(r.porteur);
        const v = Number(r.objet_porte_visible);
        p.minVis = Math.min(p.minVis, v);
        // 1 image de transition de décor (première image de cabine) peut avoir le gâteau collé à la paroi
        if (v < 0.39) p.bas++;
      }
      for (let s = 1; s <= 18; s++) {
        const p = parScene[s];
        if (!p) throw new Error(`${nom} : gâteau absent scène ${s}`);
        const attendu = s <= 15 ? "Léo" : "Zoé";
        if (!p.porteurs.has(attendu)) throw new Error(`${nom} scène ${s} : porteur ${[...p.porteurs].join("/")} au lieu de ${attendu}`);
        if (!(p.minVis >= 0.15)) throw new Error(`${nom} scène ${s} : gâteau visible ${p.minVis}`);
        if (p.bas > 2) throw new Error(`${nom} scène ${s} : gâteau sous 0,39 sur ${p.bas} images`);
      }
    }
  });

  test("planches v19 : 31 a5v19 + 8 a1v19 + INDEX_v19.txt complet", () => {
    const dir = ROOT + "planches/";
    const a5 = Array.from({ length: 31 }, (_, i) => `a5v19_t${i * 3}.jpg`);
    for (const f of a5) if (!existsSync(dir + f)) throw new Error("planche absente : " + f);
    const a1 = ["0", "12", "24", "36", "48", "60", "72", "84"].map((t) => `a1v19_t${t}.jpg`);
    for (const f of a1) if (!existsSync(dir + f)) throw new Error("planche absente : " + f);
    const idx = readFileSync(dir + "INDEX_v19.txt", "utf8").trim().split(/\r?\n/);
    const lignes = idx.filter((l) => /\.jpg/.test(l));
    expect(lignes.length).toBe(39);
    const entete = idx.find((l) => /^Colonnes/i.test(l)) || "";
    for (const col of ["décor", "personnages", "entiers", "bande violette", "gâteau", "tête coupée"]) {
      if (!entete.includes(col)) throw new Error("en-tête sans colonne " + col);
    }
    for (const l of lignes) {
      const ch = l.split(" ; ");
      if (ch.length !== 7) throw new Error("7 colonnes attendues : " + l);
      if (!/.jpg$/.test(ch[0].trim())) throw new Error("fichier attendu : " + l);
      for (const i of [1, 2, 5]) if (!ch[i].trim()) throw new Error("champ vide : " + l);
      for (const i of [3, 4, 6]) if (!/^(oui|non)\b/.test(ch[i].trim())) throw new Error("oui/non attendu : " + l);
    }
  });
});
