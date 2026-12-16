import { describe, expect, test } from "bun:test";
import { readFileSync, existsSync, readdirSync } from "node:fs";

const ROOT = "C:/Montaj/livrables/";
function loadCsv(p: string) {
  const l = readFileSync(ROOT + p, "utf8").trim().split(/\r?\n/);
  const h = l.shift()!.split(";");
  return { h, rows: l.map((x) => { const c = x.split(";"); const o: Record<string, string> = {}; h.forEach((k, i) => (o[k] = c[i] ?? "")); return o; }) };
}
const EDGE = loadCsv("mesures_rendu_a5_v3_v20.csv");
const ELV = loadCsv("mesures_rendu_a5_v3_elevenlabs_v20.csv");
const RENDUS: [string, ReturnType<typeof loadCsv>][] = [["Edge", EDGE], ["ElevenLabs", ELV]];
// Carton de fin : les dernières images (sans sous-titre) sont couvertes par le
// carton de fin ; on ne mesure pas les personnages derrière lui.
function finDeScene(C: ReturnType<typeof loadCsv>) {
  let t = 0;
  for (const r of C.rows) if (r.sub_mot !== "") t = Number(r.t_s);
  return t;
}
const FIN: Record<string, number> = { Edge: finDeScene(EDGE), ElevenLabs: finDeScene(ELV) };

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

describe("série 20 — a5_v3 (Edge et ElevenLabs, cache) : 4 corrections de Sacha", () => {
  for (const [nom, C] of RENDUS) {
    verifieOptique(nom, C);

    test(`${nom} : aucun masque par image (masques_nb = 0) — les éléments ne disparaissent plus`, () => {
      let n = 0;
      for (const r of C.rows) {
        n++;
        if (Number(r.masques_nb) !== 0) throw new Error(`${nom} : ${r.masques_nb} masque(s) (${r.masques_noms}) à t=${r.t_s}`);
      }
      expect(n).toBeGreaterThan(500);
    });

    test(`${nom} : dans_cadre_id ≥ 0,98 pour chaque personnage présent ; part ≥ 0,90 hors passage de porte`, () => {
      const cols = C.h.filter((k) => /_dans_cadre$/.test(k));
      const parts = C.h.filter((k) => /_part$/.test(k));
      let lus = 0, minId = 1, minPart = 1, minPartTransition = 1;
      for (const r of C.rows) {
        if (Number(r.t_s) > FIN[nom]) continue;
        const enMarche = r.transition !== "" && Number(r.portes_ouvertes) > 0;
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
          if (enMarche) { minPartTransition = Math.min(minPartTransition, v); if (v < 0.5) throw new Error(`${nom} part en transition ${k} = ${v} à t=${r.t_s}`); }
          else { minPart = Math.min(minPart, v); if (v < 0.9) throw new Error(`${nom} part ${k} = ${v} à t=${r.t_s}`); }
        }
      }
      expect(lus).toBeGreaterThan(500);
      expect(minId).toBeGreaterThanOrEqual(0.98);
      expect(minPart).toBeGreaterThanOrEqual(0.9);
      expect(minPartTransition).toBeGreaterThanOrEqual(0.5);
    });

    test(`${nom} : gâteau tenu DANS LES MAINS (dans_mains = 1, parent = porteur) scènes 1–15 Léo, 16 Zoé ; posé scènes 17–18`, () => {
      let tenus = 0, poses = 0;
      for (const r of C.rows) {
        if (Number(r.t_s) > FIN[nom]) continue;
        if (r.objet_porte_nom !== "🎂") continue;
        if (r.objet_porte_visible === "") continue; // gâteau caché avec son porteur avant l'entrée
        const idx = Number(r.scene_idx);
        const porteur = r.porteur;
        if (idx <= 14) {
          if (porteur !== "Léo") throw new Error(`${nom} scène ${idx + 1} : porteur ${porteur} au lieu de Léo`);
          if (r.objet_dans_mains !== "1") throw new Error(`${nom} scène ${idx + 1} : gâteau pas dans les mains à t=${r.t_s} (dans_mains=${r.objet_dans_mains})`);
          if (r.objet_parent !== "heros") throw new Error(`${nom} scène ${idx + 1} : parent ${r.objet_parent} au lieu de heros à t=${r.t_s}`);
          if (Number(r.objet_porte_visible) < 0.55) throw new Error(`${nom} scène ${idx + 1} : gâteau visible ${r.objet_porte_visible} à t=${r.t_s}`);
          tenus++;
        } else if (idx === 15) {
          if (porteur !== "Zoé") throw new Error(`${nom} scène 16 : porteur ${porteur} au lieu de Zoé`);
          if (r.objet_dans_mains !== "1") throw new Error(`${nom} scène 16 : gâteau pas dans les mains à t=${r.t_s} (dans_mains=${r.objet_dans_mains})`);
          if (r.objet_parent !== "secondaire") throw new Error(`${nom} scène 16 : parent ${r.objet_parent} au lieu de secondaire à t=${r.t_s}`);
          if (Number(r.objet_porte_visible) < 0.55) throw new Error(`${nom} scène 16 : gâteau visible ${r.objet_porte_visible} à t=${r.t_s}`);
          tenus++;
        } else {
          if (r.objet_parent !== "propHolder") throw new Error(`${nom} scène ${idx + 1} : gâteau posé mais parent ${r.objet_parent}`);
          if (Number(r.objet_porte_visible) < 0.9) throw new Error(`${nom} scène ${idx + 1} : gâteau posé visible ${r.objet_porte_visible}`);
          poses++;
        }
      }
      expect(tenus).toBeGreaterThan(300);
      expect(poses).toBeGreaterThan(100);
    });

    test(`${nom} : gâteau jamais absent quand son porteur est visible`, () => {
      for (const r of C.rows) {
        if (Number(r.t_s) > FIN[nom]) continue;
        const idx = Number(r.scene_idx);
        const porteur = idx <= 14 ? "Léo" : "Zoé";
        const col = C.h.find((k) => k === `${porteur}_part`);
        if (!col) continue;
        if (r[col] === "") continue; // porteur pas encore entré / déjà sorti
        if (r.objet_porte_nom !== "🎂") throw new Error(`${nom} : gâteau absent à t=${r.t_s} alors que ${porteur} est visible`);
      }
    });

    test(`${nom} : transitions visibles — portes 0→1→0 et déplacement continu (pas de coupe sèche)`, () => {
      const attendus: Record<number, { type: string; qui: "heros" | "sec"; zFin: number }[]> = {
        2: [{ type: "entree", qui: "heros", zFin: 0.15 }],
        5: [{ type: "entree", qui: "heros", zFin: 0.15 }],
        8: [{ type: "entreeZoe", qui: "sec", zFin: 0.15 }],
        4: [{ type: "sortie", qui: "heros", zFin: 0.05 }],
        15: [{ type: "sortie", qui: "sec", zFin: 0.12 }, { type: "sortie", qui: "heros", zFin: 0.05 }],
      };
      for (const [idxStr, cas] of Object.entries(attendus)) {
        const idx = Number(idxStr);
        const rows = C.rows.filter((r) => Number(r.scene_idx) === idx);
        expect(rows.length).toBeGreaterThan(10);
        for (const c of cas) {
          const ks = rows.map((r) => Number(r.portes_ouvertes));
          if (rows.some((r) => r.transition !== c.type)) throw new Error(`${nom} scène ${idx + 1} : transition ${rows[0].transition} au lieu de ${c.type}`);
          if (Math.min(...ks) !== 0 || Math.max(...ks) !== 1) throw new Error(`${nom} scène ${idx + 1} : portes k min=${Math.min(...ks)} max=${Math.max(...ks)}`);
          if (!ks.some((k) => k > 0 && k < 1)) throw new Error(`${nom} scène ${idx + 1} : aucune image de porte en mouvement`);
          const zCol = c.qui === "heros" ? "heros_z" : "sec_z";
          const zs = rows.map((r) => Number(r[zCol]));
          const zMin = Math.min(...zs);
          if (!(zMin < -3)) throw new Error(`${nom} scène ${idx + 1} (${c.qui}) : z min ${zMin} (le personnage n'est pas vu entrer/sortir)`);
          const zFin = Number(rows[rows.length - 1][zCol]);
          if (Math.abs(zFin - c.zFin) > 0.05) throw new Error(`${nom} scène ${idx + 1} (${c.qui}) : z final ${zFin} au lieu de ${c.zFin}`);
          // déplacement continu : aucun saut d'une image à l'autre
          let maxSaut = 0;
          for (let i = 1; i < zs.length; i++) maxSaut = Math.max(maxSaut, Math.abs(zs[i] - zs[i - 1]));
          if (maxSaut > 0.35) throw new Error(`${nom} scène ${idx + 1} (${c.qui}) : saut de ${maxSaut.toFixed(3)} en une image`);
          // le personnage est visible pendant sa marche (z entre -4 et 0)
          const enMarche = rows.filter((r) => { const z = Number(r[zCol]); return z > -4 && z < -0.2; });
          if (enMarche.length < 5) throw new Error(`${nom} scène ${idx + 1} (${c.qui}) : seulement ${enMarche.length} images de marche`);
        }
      }
    });

    test(`${nom} : places fixes en intérieur — aucun va-et-vient ni glissement latéral`, () => {
      const parScene: Record<number, { hx: number[]; hz: number[]; px: number[]; pz: number[] }> = {};
      for (const r of C.rows) {
        if (r.transition !== "" || Number(r.t_s) >= FIN[nom]) continue;
        const idx = Number(r.scene_idx);
        const s = (parScene[idx] ??= { hx: [], hz: [], px: [], pz: [] });
        if (r.heros_x !== "") { s.hx.push(Number(r.heros_x)); s.hz.push(Number(r.heros_z)); }
        if (r.sec_x !== "") { s.px.push(Number(r.sec_x)); s.pz.push(Number(r.sec_z)); }
      }
      for (const [idxStr, s] of Object.entries(parScene)) {
        for (const [nomCol, arr] of [["heros_x", s.hx], ["heros_z", s.hz], ["sec_x", s.px], ["sec_z", s.pz]] as const) {
          if (arr.length < 2) continue;
          const amp = Math.max(...arr) - Math.min(...arr);
          if (amp > 0.002) throw new Error(`${nom} scène ${Number(idxStr) + 1} : ${nomCol} varie de ${amp.toFixed(3)} (déplacement sans but)`);
        }
      }
    });
  }

  test("planches v20 : toutes présentes, INDEX_v20.txt complet (7 colonnes, une ligne par planche)", () => {
    const dir = ROOT + "planches/";
    const fichiers = readdirSync(dir).filter((f) => /^(a5v20|elv20)_.*\.jpg$/.test(f));
    expect(fichiers.length).toBeGreaterThan(60);
    const idx = readFileSync(dir + "INDEX_v20.txt", "utf8").trim().split(/\r?\n/);
    const lignes = idx.filter((l) => /\.jpg/.test(l));
    expect(lignes.length).toBe(fichiers.length);
    const entete = idx.find((l) => /^Colonnes/i.test(l)) || "";
    for (const col of ["décor", "personnages", "entiers", "bande violette", "gâteau", "tête coupée"]) {
      if (!entete.includes(col)) throw new Error("en-tête sans colonne " + col);
    }
    const vus = new Set<string>();
    for (const l of lignes) {
      const ch = l.split(" ; ");
      if (ch.length !== 7) throw new Error("7 colonnes attendues : " + l);
      const f = ch[0].trim();
      if (!/^(a5v20|elv20)_.*\.jpg$/.test(f)) throw new Error("fichier attendu : " + l);
      if (!existsSync(dir + f)) throw new Error("planche absente : " + f);
      vus.add(f);
      for (const i of [1, 2, 5]) if (!ch[i].trim()) throw new Error("champ vide : " + l);
      for (const i of [3, 4, 6]) if (!/^(oui|non)\b/.test(ch[i].trim())) throw new Error("oui/non attendu : " + l);
    }
    for (const f of fichiers) if (!vus.has(f)) throw new Error("planche sans ligne INDEX : " + f);
  });
});
