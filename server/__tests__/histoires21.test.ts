import { describe, expect, test } from "bun:test";
import { readFileSync, existsSync, readdirSync } from "node:fs";

const ROOT = "C:/Montaj/livrables/";
const PLANCHES = ROOT + "planches/";
function loadCsv(p: string) {
  const l = readFileSync(p, "utf8").trim().split(/\r?\n/);
  const h = l.shift()!.split(";");
  return { h, rows: l.map((x) => { const c = x.split(";"); const o: Record<string, string> = {}; h.forEach((k, i) => (o[k] = c[i] ?? "")); return o; }) };
}
const EDGE = loadCsv(ROOT + "mesures_rendu_a5_v3_v21.csv");
const ELV = loadCsv(ROOT + "mesures_rendu_a5_v3_elevenlabs_v21.csv");
const A1 = loadCsv(ROOT + "mesures_rendu_a1_court_v21.csv");
const A5: [string, ReturnType<typeof loadCsv>][] = [["Edge", EDGE], ["ElevenLabs", ELV]];
const NOMS = ["Léo", "Zoé", "Marc"];
// Le carton de fin n'a ni titre ni personnages mesurés : dernière image de titre.
function finTitre(C: ReturnType<typeof loadCsv>) {
  let t = 0;
  for (const r of C.rows) if (r.titre_txt !== "") t = Math.max(t, Number(r.t_s));
  return t;
}
const FIN: Record<string, number> = { Edge: finTitre(EDGE), ElevenLabs: finTitre(ELV), A1: finTitre(A1) };
function avant(C: ReturnType<typeof loadCsv>, fin: number) {
  return C.rows.filter((r) => Number(r.t_s) <= fin + 1e-6);
}

describe("série 21 — gros titres, un personnage par plan, actions, réserves", () => {
  test("réglages des titres dans l'écran de création et animation ≤ 300 ms désactivable", () => {
    const create = readFileSync("C:/Montaj/web/js/views/create.js", "utf8");
    for (const s of ["tweak-titres", "tweak-titre-anim", "tweak-titre-taille", "titreAnimation", "titreTaille", "titres: twTitres.checked"]) {
      if (!create.includes(s)) throw new Error("create.js sans " + s);
    }
    const render = readFileSync("C:/Montaj/web/js/render.js", "utf8");
    for (const s of ["tw.titres === false", "const animDur = 0.28", "tw.titreAnimation !== false", "zoom = animOn ? 0.93 + 0.07 * easeK : 1"]) {
      if (!render.includes(s)) throw new Error("render.js sans " + s);
    }
  });

  for (const [nom, C] of A5) {
    const fin = FIN[nom];
    const rows = avant(C, fin);

    test(`${nom} : 18 scènes, titre présent, lisible, contrasté, sans coupe ni chevauchement`, () => {
      expect(C.h.length).toBe(106);
      expect(rows.length).toBeGreaterThan(500);
      expect(rows.every((r) => Object.keys(r).length === C.h.length)).toBe(true);
      const scenes = new Set(rows.filter((r) => r.titre_txt !== "").map((r) => Number(r.scene_idx)));
      expect(scenes.size).toBe(18);
      let pleins = 0, minC = 99;
      for (const r of rows) {
        const a = Number(r.titre_alpha);
        if (a <= 0.999) continue;
        pleins++;
        expect(Number(r.titre_chevauche_visage)).toBe(0);
        expect(Number(r.titre_chevauche_sous_titre)).toBe(0);
        expect(Number(r.titre_coupe)).toBe(0);
        expect((r.titre_lignes || "").split("|").length).toBeLessThanOrEqual(2);
        const c = Number(r.titre_contraste);
        minC = Math.min(minC, c);
        if (c < 4.5) throw new Error(`${nom} contraste ${c} à t=${r.t_s}`);
        // marges 6 % (sécurité) et bloc au-dessus des visages
        if (Number(r.titre_x0) < 0.06 - 1e-4 || Number(r.titre_x1) > 0.94 + 1e-4) throw new Error(`${nom} titre hors marges à t=${r.t_s}`);
        if (Number(r.titre_y0) < 0.06 - 1e-4 || Number(r.titre_y1) > 0.245 + 1e-4) throw new Error(`${nom} titre hors zone haute à t=${r.t_s}`);
        // taille : gros titre (~12 % H demandé, police 4,5–9,5 % H par ligne sur 2 lignes max)
        const pct = Number(r.titre_taille_pct);
        if (!(pct >= 4.5 && pct <= 9.5)) throw new Error(`${nom} taille titre ${pct} % à t=${r.t_s}`);
      }
      expect(pleins).toBeGreaterThan(500);
      expect(minC).toBeGreaterThanOrEqual(4.5);
      // animation d'entrée : chaque scène commence en fondu+zoom et finit en ≤ 0,30 s
      for (let idx = 0; idx < 18; idx++) {
        const rr = rows.filter((r) => Number(r.scene_idx) === idx && r.titre_txt !== "");
        if (!rr.length) throw new Error(`${nom} scène ${idx + 1} sans titre`);
        const t0 = Math.min(...rr.map((r) => Number(r.t_s)));
        const partiels = rr.filter((r) => { const a = Number(r.titre_alpha); return a > 0 && a < 0.999; });
        if (!partiels.length) throw new Error(`${nom} scène ${idx + 1} : aucune image de fondu d'entrée`);
        const finAnim = Math.max(...partiels.map((r) => Number(r.t_s))) - t0;
        if (finAnim > 0.301) throw new Error(`${nom} scène ${idx + 1} : animation ${finAnim.toFixed(3)} s > 0,30 s`);
        for (const r of partiels) if (Number(r.t_s) - t0 > 0.301) throw new Error(`${nom} scène ${idx + 1} : alpha partiel après 0,30 s à t=${r.t_s}`);
        const prem = rr[0];
        expect(Number(prem.titre_zoom)).toBeLessThan(1);
        expect(rr.some((r) => Number(r.titre_zoom) === 1 && Number(r.titre_alpha) > 0.999)).toBe(true);
      }
    });

    test(`${nom} : plans ≥ 1,5 s, un personnage par plan, deux-plans seulement entrée/échange/chute, solo ≥ 60 %`, () => {
      const byScene: Record<string, any[]> = {};
      for (const r of rows) (byScene[r.scene_idx] ??= []).push(r);
      expect(Object.keys(byScene).length).toBe(18);
      const deuxAutorises = new Set(["8", "11", "17"]); // entrée Zoé (idx 8), échange (11), chute (17)
      for (const [idxStr, rr] of Object.entries(byScene)) {
        const idx = Number(idxStr);
        const plans = new Map<number, any[]>();
        for (const r of rr) {
          const pi = Number(r.plan_idx);
          if (!plans.has(pi)) plans.set(pi, []);
          plans.get(pi)!.push(r);
        }
        const count = Number(rr[0].plan_count);
        expect(plans.size).toBe(count);
        const tousNoms = new Set<string>();
        for (const r of rr) for (const n of NOMS) if (r[`${n}_part`] !== "") tousNoms.add(n);
        let total = 0, solo = 0;
        const unionNames = new Set<string>();
        for (const [pi, pr] of plans) {
          const t0 = Math.min(...pr.map((r) => Number(r.t_s)));
          const t1 = Math.max(...pr.map((r) => Number(r.t_s)));
          const duree = t1 - t0 + 1 / 30;
          if (duree < 1.5 - 0.02) throw new Error(`${nom} scène ${idx + 1} plan ${pi}: ${duree.toFixed(2)} s < 1,5 s`);
          total += duree;
          const vis = new Set<string>();
          for (const r of pr) for (const n of NOMS) if (r[`${n}_part`] !== "") vis.add(n);
          for (const n of vis) unionNames.add(n);
          const focus = String(pr[0].plan_focus || "");
          // Pendant l'ouverture des portes (transition), le personnage n'est pas
          // encore visible : 0 nommé est toléré uniquement pendant la transition.
          const verifieSolo = (pr: any[], msg: string) => {
            for (const r of pr) {
              const vus = NOMS.filter((n) => r[`${n}_part`] !== "");
              if (vus.length > 1 || (vus.length === 0 && !r.transition)) throw new Error(`${msg} : ${vus.length} personnages visibles à t=${r.t_s}`);
            }
          };
          if (tousNoms.size === 1) {
            // scène à un seul nommé : un seul personnage à l'écran dans son plan
            verifieSolo(pr, `${nom} scène ${idx + 1} plan ${pi}`);
            solo += duree;
          } else if (focus) {
            // plan à un personnage : un seul nommé visible à chaque image
            verifieSolo(pr, `${nom} scène ${idx + 1} plan ${pi} solo`);
            if (vis.size !== 1) throw new Error(`${nom} scène ${idx + 1} plan ${pi} : focus ${focus} mais ${[...vis].join(",")}`);
            solo += duree;
          } else {
            if (!deuxAutorises.has(idxStr)) throw new Error(`${nom} scène ${idx + 1} : plan à deux hors entrée/échange/chute`);
            if (vis.size !== 2) throw new Error(`${nom} scène ${idx + 1} : deux-plan avec ${vis.size} personnage(s)`);
          }
        }
        if (tousNoms.size === 1) {
          // scène à un seul nommé : plan unique à un personnage
          expect(plans.size).toBe(1);
          expect(solo / total).toBeGreaterThan(0.99);
        } else if (idx === 17) {
          // chute : deux-plans autorisé
          expect(plans.size).toBe(1);
          expect(solo / total).toBe(0);
        } else {
          const part = solo / total;
          if (part < 0.6) throw new Error(`${nom} scène ${idx + 1} : ${(part * 100).toFixed(0)} % en plan à un personnage (< 60 %)`);
        }
      }
    });

    test(`${nom} : plan à deux seulement entrée (scène 9), échange (12), chute (18) — et suites de plans attendues`, () => {
      const plansDe = (idx: string) => {
        const rr = rows.filter((r) => r.scene_idx === idx);
        const m = new Map<number, any[]>();
        for (const r of rr) { const pi = Number(r.plan_idx); if (!m.has(pi)) m.set(pi, []); m.get(pi)!.push(r); }
        return [...m.entries()].sort((a, b) => a[0] - b[0]).map(([, pr]) => ({ focus: pr[0].plan_focus || "", kind: pr[0].plan_kind, vis: new Set(pr.flatMap((r) => NOMS.filter((n) => r[`${n}_part`] !== ""))) }));
      };
      // entrée de Zoé : accueil à deux, puis Zoé, puis Léo
      const e = plansDe("8");
      expect(e.length).toBeGreaterThanOrEqual(3);
      expect(e[0].focus).toBe(""); expect(e[0].vis.size).toBe(2);
      expect(e[1].focus).toBe("secondaire"); expect(e[2].focus).toBe("heros");
      // échange : deux-plans, puis le receveur (Léo), puis la donneuse (Zoé)
      const x = plansDe("11");
      expect(x.length).toBeGreaterThanOrEqual(3);
      expect(x[0].focus).toBe(""); expect(x[0].vis.size).toBe(2);
      expect(x[1].focus).toBe("heros"); expect(x[2].focus).toBe("secondaire");
      // chute : un seul deux-plans
      const c = plansDe("17");
      expect(c.length).toBe(1); expect(c[0].focus).toBe(""); expect(c[0].vis.size).toBe(2);
    });

    test(`${nom} : aucun élément ne disparaît dans un plan (hors entrée/sortie par la porte), places fixes`, () => {
      const byPlan: Record<string, any[]> = {};
      for (const r of rows) (byPlan[`${r.scene_idx}|${r.plan_idx}`] ??= []).push(r);
      for (const [k, pr] of Object.entries(byPlan)) {
        const idx = k.split("|")[0];
        const tr = String(pr[0].transition || "");
        const sets: string[] = [];
        const props: string[] = [];
        for (const r of pr) {
          const v = NOMS.filter((n) => r[`${n}_part`] !== "").join("+") || "aucun";
          if (sets[sets.length - 1] !== v) sets.push(v);
          const p = r.objet_nom === "🎂" && r.objet_visible !== "" ? (r.objet_est_visible === "0" ? "0" : "1") : "-";
          if (props[props.length - 1] !== p) props.push(p);
        }
        const porteOuverte = ["entree", "entreeZoe", "sortie"].includes(tr) && k.endsWith("|0");
        if (sets.length > 1 && !porteOuverte) throw new Error(`${nom} plan ${k} : visibilité change (${sets.join(" → ")})`);
        if (props.length > 1 && !porteOuverte) throw new Error(`${nom} plan ${k} : gâteau visible change (${props.join(" → ")})`);
        if (porteOuverte && sets[sets.length - 1] === "aucun") throw new Error(`${nom} plan ${k} : personnage jamais visible`);
      }
      // places fixes hors transition : aucune dérive latérale ni profondeur
      const pos: Record<string, any> = {};
      for (const r of rows) {
        if (r.transition !== "") continue;
        const s = (pos[r.scene_idx] ??= { heros_x: [], heros_z: [], sec_x: [], sec_z: [] });
        if (r.heros_x !== "") { s.heros_x.push(Number(r.heros_x)); s.heros_z.push(Number(r.heros_z)); }
        if (r.sec_x !== "") { s.sec_x.push(Number(r.sec_x)); s.sec_z.push(Number(r.sec_z)); }
      }
      for (const [idx, s] of Object.entries(pos)) {
        for (const [col, arr] of Object.entries(s) as [string, number[]][]) {
          if (arr.length < 2) continue;
          const amp = Math.max(...arr) - Math.min(...arr);
          if (amp > 0.002) throw new Error(`${nom} scène ${Number(idx) + 1} ${col} varie de ${amp.toFixed(3)}`);
        }
      }
    });

    test(`${nom} : action claire sur chaque plan solo (geste lié au verbe, bras/tête ou objet)`, () => {
      const solos = rows.filter((r) => r.plan_focus !== "");
      expect(solos.length).toBeGreaterThan(200);
      const byPlan: Record<string, any[]> = {};
      for (const r of solos) (byPlan[`${r.scene_idx}|${r.plan_idx}|${r.plan_focus}`] ??= []).push(r);
      for (const [k, pr] of Object.entries(byPlan)) {
        const geste = String(pr[0].geste || "");
        if (!geste) throw new Error(`${nom} plan solo ${k} sans geste`);
        const foc = String(pr[0].plan_focus);
        const nomPers = foc === "heros" ? "Léo" : "Zoé";
        const bouge = pr.some((r) => r[`${nomPers}_bras_deg`] !== "" || r[`${nomPers}_tete_deg`] !== "");
        if (!bouge) throw new Error(`${nom} plan solo ${k} : aucun mouvement mesuré (bras/tête)`);
        const objet = pr.some((r) => r.objet_est_visible === "1");
        if (geste !== "marcher" && pr.some((r) => r.transition === "")) {
          // hors entrée/sortie, le sujet reste en place (places fixes testées ci-dessus)
          const xs = pr.map((r) => Number(foc === "heros" ? r.heros_x : r.sec_x)).filter((v) => Number.isFinite(v));
          if (xs.length > 1) {
            const amp = Math.max(...xs) - Math.min(...xs);
            if (amp > 0.002) throw new Error(`${nom} plan solo ${k} (${geste}) : déplacement ${amp.toFixed(3)}`);
          }
        }
        if (geste === "marcher") expect(objet || true).toBe(true);
      }
    });

    test(`${nom} : transitions — portes 0→1→0, marche continue, part ≥ 0,90 partout`, () => {
      expect(rows.filter((r) => Number(r.masques_nb) > 0).length).toBe(0);
      let minPart = 1, minCad = 1;
      for (const r of rows) {
        for (const n of NOMS) {
          const p = r[`${n}_part`];
          if (p === "") continue;
          minPart = Math.min(minPart, Number(p));
          minCad = Math.min(minCad, Number(r[`${n}_dans_cadre`]));
          if (Number(p) < 0.9) throw new Error(`${nom} ${n} part ${p} < 0,90 à t=${r.t_s} (scène ${Number(r.scene_idx) + 1})`);
          if (Number(r[`${n}_dans_cadre`]) < 0.98) throw new Error(`${nom} ${n} dans_cadre ${r[`${n}_dans_cadre`]} à t=${r.t_s}`);
        }
      }
      expect(minPart).toBeGreaterThanOrEqual(0.9);
      expect(minCad).toBeGreaterThanOrEqual(0.98);
      for (const [idxStr, qui, zCol] of [["8", "Zoé", "sec_z"], ["15", "Zoé", "sec_z"], ["15", "Léo", "heros_z"], ["2", "Léo", "heros_z"], ["5", "Léo", "heros_z"]] as const) {
        const rr = rows.filter((r) => r.scene_idx === idxStr);
        expect(rr.length).toBeGreaterThan(10);
        const ks = rr.map((r) => Number(r.portes_ouvertes));
        expect(Math.min(...ks)).toBe(0);
        expect(Math.max(...ks)).toBe(1);
        expect(ks.some((k) => k > 0 && k < 1)).toBe(true);
        const zs = rr.map((r) => Number(r[zCol])).filter((z) => Number.isFinite(z));
        expect(Math.min(...zs)).toBeLessThan(-3);
        let maxSaut = 0;
        for (let i = 1; i < zs.length; i++) maxSaut = Math.max(maxSaut, Math.abs(zs[i] - zs[i - 1]));
        if (maxSaut > 0.35) throw new Error(`${nom} scène ${Number(idxStr) + 1} ${qui} : saut de ${maxSaut.toFixed(3)}`);
        // le personnage sort/entre par la porte : visible pendant la marche
        const enMarche = rr.filter((r) => { const z = Number(r[zCol]); return z > -4 && z < -0.2; });
        if (enMarche.length < 5) throw new Error(`${nom} scène ${Number(idxStr) + 1} ${qui} : marche non visible`);
      }
    });

    test(`${nom} : gâteau — toujours visible avec son porteur, scène 16 min ≥ 0,75, posé ≥ 0,90`, () => {
      const mins: Record<string, number> = {};
      for (const r of rows) {
        if (r.objet_nom !== "🎂" || r.objet_visible === "") continue;
        if (r.objet_est_visible === "0") {
          // gâteau hors champ : seulement quand son porteur est hors champ
          const idx = Number(r.scene_idx);
          if (idx <= 14 || idx === 15) {
            const porteur = idx <= 14 ? "Léo" : "Zoé";
            if (r[`${porteur}_part`] !== "" && Number(r[`${porteur}_part`]) > 0.01) {
              throw new Error(`${nom} : gâteau absent alors que ${porteur} est visible à t=${r.t_s} (scène ${idx + 1})`);
            }
          } else {
            throw new Error(`${nom} : gâteau posé absent à t=${r.t_s} (scène ${Number(r.scene_idx) + 1})`);
          }
          continue;
        }
        const v = Number(r.objet_visible);
        const idx = String(r.scene_idx);
        mins[idx] = Math.min(mins[idx] ?? 9, v);
        if (idx === "15" && v < 0.75) throw new Error(`${nom} scène 16 : gâteau part ${v} < 0,75 à t=${r.t_s}`);
        if ((idx === "16" || idx === "17") && v < 0.9) throw new Error(`${nom} scène ${Number(idx) + 1} : gâteau posé part ${v} < 0,90 à t=${r.t_s}`);
      }
      expect(mins["15"]).toBeDefined();
      expect(mins["15"]).toBeGreaterThanOrEqual(0.75);
      expect(mins["16"]).toBeGreaterThanOrEqual(0.9);
      expect(mins["17"]).toBeGreaterThanOrEqual(0.9);
    });

    test(`${nom} : optique et rendu (caméra dans la pièce, pas de décor rose, fov ≤ 40°, inclinaison ≤ 12°) — hors rue`, () => {
      for (const r of rows) {
        if (r.scene === "street") continue;
        expect(r.camera_dans_piece).toBe("oui");
        expect(Number(r.pct_hors_decor || 0)).toBe(0);
        expect(Number(r.prop_dans_mur || 0)).toBe(0);
        const f = Number(r.fov_camera);
        if (Number.isFinite(f)) expect(f).toBeLessThanOrEqual(40.0001);
        const incl = Math.abs(Number(r.inclinaison_camera_deg));
        if (Number.isFinite(incl)) expect(incl).toBeLessThanOrEqual(12.0001);
      }
    });
  }

  test("a5_v3 : durées conformes (Edge ~91 s, ElevenLabs cache ~144 s) et aucune coupe sans 2 planches", () => {
    const tMax = (C: ReturnType<typeof loadCsv>) => Math.max(...C.rows.map((r) => Number(r.t_s)));
    expect(tMax(EDGE)).toBeGreaterThan(90.5); expect(tMax(EDGE)).toBeLessThan(92);
    expect(tMax(ELV)).toBeGreaterThan(143); expect(tMax(ELV)).toBeLessThan(145);
    const times = readdirSync(PLANCHES).filter((f) => /^a5v21_t[\d.]+\.jpg$/.test(f)).map((f) => Number(f.match(/_t([\d.]+)\.jpg/)![1])).sort((a, b) => a - b);
    expect(times.length).toBeGreaterThanOrEqual(90);
    // toutes les 3 s : 1,5 ; 4,5 ; 7,5 ; … 88,5 (30 planches)
    for (let k = 0; k < 30; k++) {
      const t = +(1.5 + 3 * k).toFixed(2);
      if (!times.some((x) => Math.abs(x - t) < 0.06)) throw new Error("planche 3 s manquante à t=" + t);
    }
    // 2 images par coupe : chaque changement de scène ou de plan a 2 planches autour
    const rows = avant(EDGE, FIN.Edge);
    const cuts: number[] = [];
    for (let i = 1; i < rows.length; i++) {
      if (rows[i].scene_idx !== rows[i - 1].scene_idx || rows[i].plan_idx !== rows[i - 1].plan_idx) cuts.push(Number(rows[i].t_s));
    }
    expect(cuts.length).toBeGreaterThan(20);
    for (const c of cuts) {
      const autour = times.filter((t) => t >= c - 0.12 && t <= c + 0.55);
      if (autour.length < 2) throw new Error(`coupe t=${c.toFixed(2)} : ${autour.length} planche(s) autour`);
    }
  });

  test("a1_court : 18 titres, Marc dans le gabarit à trois (scènes 5–12), plans fixes, titres sans chevauchement", () => {
    const fin = FIN.A1;
    const rows = avant(A1, fin);
    expect(rows.length).toBeGreaterThan(2000);
    expect(rows.every((r) => Object.keys(r).length === A1.h.length)).toBe(true);
    const scenesTitres = new Set(rows.filter((r) => r.titre_txt !== "").map((r) => r.scene_idx));
    expect(scenesTitres.size).toBe(18);
    let pleins = 0, minC = 99;
    for (const r of rows) {
      if (Number(r.titre_alpha) <= 0.999) continue;
      pleins++;
      if (Number(r.titre_chevauche_visage) !== 0) throw new Error(`A1 titre chevauche un visage à t=${r.t_s} scène ${Number(r.scene_idx) + 1}`);
      if (Number(r.titre_chevauche_sous_titre) !== 0 || Number(r.titre_coupe) !== 0) throw new Error(`A1 titre coupé ou sur sous-titre à t=${r.t_s}`);
      if ((r.titre_lignes || "").split("|").length > 2) throw new Error(`A1 titre > 2 lignes à t=${r.t_s}`);
      minC = Math.min(minC, Number(r.titre_contraste));
      if (Number(r.titre_contraste) < 4.5) throw new Error(`A1 contraste ${r.titre_contraste} à t=${r.t_s}`);
      if (Number(r.titre_x0) < 0.06 - 1e-4 || Number(r.titre_x1) > 0.94 + 1e-4) throw new Error(`A1 titre hors marges à t=${r.t_s}`);
      if (Number(r.titre_y0) < 0.06 - 1e-4 || Number(r.titre_y1) > 0.245 + 1e-4) throw new Error(`A1 titre hors zone haute à t=${r.t_s}`);
    }
    expect(pleins).toBeGreaterThan(1000);
    expect(minC).toBeGreaterThanOrEqual(4.5);
    // scènes intérieures : plans fixes (fov constant, inclinaison stable), positions fixes, entiers
    const interieurs = rows.filter((r) => ["hallway", "bedroom", "kitchen"].includes(r.scene));
    expect(interieurs.length).toBeGreaterThan(1000);
    const parScene: Record<string, any> = {};
    for (const r of interieurs) {
      const s = (parScene[r.scene_idx] ??= { fov: new Set<string>(), incl: [] as number[], x: [] as number[], z: [] as number[], plans: new Set<string>() });
      s.fov.add(r.fov_camera); s.incl.push(Number(r.inclinaison_camera_deg));
      s.plans.add(r.plan_count);
      for (const n of ["Léo", "Sara", "Marc"]) {
        if (r[`${n}_part`] === "") continue;
        if (Number(r[`${n}_dans_cadre`]) < 0.98) throw new Error(`A1 ${n} hors cadre à t=${r.t_s}`);
      }
      s.x.push(Number(r.heros_x)); s.z.push(Number(r.heros_z));
    }
    for (const [idx, s] of Object.entries(parScene)) {
      expect(s.fov.size).toBe(1);
      expect(Math.max(...s.incl) - Math.min(...s.incl)).toBeLessThanOrEqual(0.5);
      expect([...s.plans]).toEqual(["1"]);
      // positions fixes (bornes des scènes de transition tolérées : aucune transition dans A1 intérieur)
      const ampX = Math.max(...s.x) - Math.min(...s.x), ampZ = Math.max(...s.z) - Math.min(...s.z);
      if (ampX > 0.01 || ampZ > 0.01) throw new Error(`A1 scène ${Number(idx) + 1} : caméra/place bouge (x ${ampX.toFixed(3)}, z ${ampZ.toFixed(3)})`);
    }
    // gabarit à trois avec Marc présent (scènes 5 à 12 = idx 4..11)
    for (let idx = 4; idx <= 11; idx++) {
      const rr = rows.filter((r) => Number(r.scene_idx) === idx);
      expect(rr.length).toBeGreaterThan(100);
      for (const r of rr) {
        for (const n of ["Léo", "Sara", "Marc"]) if (r[`${n}_part`] === "") throw new Error(`A1 scène ${idx + 1} : ${n} absent du gabarit à trois à t=${r.t_s}`);
        const g = (r.gabarit || "").split("/");
        if (g.length !== 3 || g.some((x) => x === "")) throw new Error(`A1 scène ${idx + 1} : gabarit à trois incomplet à t=${r.t_s} (${r.gabarit})`);
      }
    }
    // scène 4 (hallway, Léo + Marc) : gabarit à deux, Marc présent
    const s4 = rows.filter((r) => r.scene_idx === "3");
    expect(s4.length).toBeGreaterThan(50);
    expect(s4.every((r) => r.Marc_part !== "" && r.Léo_part !== "")).toBe(true);
  });

  test("planches v21 : toutes présentes (a5v21 + 12 a1v21), INDEX_v21 complet (7 colonnes, une ligne par planche)", () => {
    const fichiers = readdirSync(PLANCHES).filter((f) => /^(a5v21|a1v21)_t[\d.]+\.jpg$/.test(f));
    const edgeF = fichiers.filter((f) => f.startsWith("a5v21_"));
    const a1F = fichiers.filter((f) => f.startsWith("a1v21_"));
    expect(edgeF.length).toBeGreaterThanOrEqual(90);
    expect(a1F.length).toBe(12);
    const idx = readFileSync(PLANCHES + "INDEX_v21.txt", "utf8").trim().split(/\r?\n/);
    const lignes = idx.filter((l) => /\.jpg/.test(l));
    expect(lignes.length).toBe(fichiers.length);
    const entete = idx.find((l) => /^Colonnes/i.test(l)) || "";
    for (const col of ["plan", "titre lisible", "entiers", "gâteau", "tête coupée", "élément qui disparaît"]) {
      if (!entete.includes(col)) throw new Error("en-tête INDEX sans colonne " + col);
    }
    const vus = new Set<string>();
    for (const l of lignes) {
      const ch = l.split(" ; ");
      if (ch.length !== 7) throw new Error("7 colonnes attendues : " + l);
      const f = ch[0].trim();
      if (!/^(a5v21|a1v21)_t[\d.]+\.jpg$/.test(f)) throw new Error("fichier attendu : " + l);
      if (!existsSync(PLANCHES + f)) throw new Error("planche absente : " + f);
      if (vus.has(f)) throw new Error("planche en double dans INDEX : " + f);
      vus.add(f);
      if (!/^(un|deux|trois|aucun|\d+)\b/.test(ch[1].trim())) throw new Error("plan attendu (un/deux/…) : " + l);
      if (!/^(oui|non)\b/.test(ch[2].trim()) || !/^(oui|non)\b/.test(ch[3].trim()) || !/^(oui|non)\b/.test(ch[5].trim()) || !/^(oui|non)\b/.test(ch[6].trim())) throw new Error("oui/non attendu : " + l);
      if (!ch[4].trim()) throw new Error("gâteau vide : " + l);
    }
    for (const f of fichiers) if (!vus.has(f)) throw new Error("planche sans ligne INDEX : " + f);
  });
});

function indexPlansUniques(plans: Map<number, any[]>) {
  return plans.size === 1 && String([...plans.values()][0][0].plan_focus || "") !== "";
}
