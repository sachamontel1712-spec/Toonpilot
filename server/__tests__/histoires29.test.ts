/**
 * Série 29 — gestes lisibles à mi-plan, mesure « face caméra », coq en modèle
 * simple, couleur de haut par rôle, casting (première personne). Aucun appel
 * réseau : les mesures viennent du relevé 3D livrables/mesures_gestes_v29.json.
 */
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { VERBES_MESURES, SEUILS, lireGeste, partFaceCamera } from "../../web/js/gestes.js";
import { premierePersonne, sujetDeScene, acteursDuGeste } from "../../web/js/casting.js";
import { emojiObjet, sceneProp } from "../../web/js/sets.js";

const MES = JSON.parse(readFileSync("livrables/mesures_gestes_v29.json", "utf8"));
const DIST = {
  narrateur: "noe",
  heros: { nom: "Noé", role: "heros" },
  secondaire: { nom: "La boulangère", role: "secondaire" },
  central: { nom: "Mamie Odette", role: "central" },
};

describe("série 29 — gestes lisibles par verbe (seuils mesurés)", () => {
  test("les six verbes à règle sont mesurés sur le terrain", () => {
    expect(VERBES_MESURES).toEqual(["tomber", "ramasser", "donner", "frapper", "regarder", "crier"]);
    for (const v of VERBES_MESURES) {
      const m = MES.verbes[v];
      expect(m).toBeTruthy();
      expect(m.action_jouee).toBe(v);
    }
  });

  for (const v of VERBES_MESURES) {
    test(`verbe « ${v} » : lisible au milieu du plan (règle + mesure réelle)`, () => {
      const r = lireGeste(v, MES.verbes[v]);
      expect(r).not.toBeNull();
      expect(r!.ok).toBe(true);
    });
  }

  test("un geste contraire est refusé (pas de complaisance)", () => {
    const debout = { ...MES.verbes.tomber, geste: { ...MES.verbes.tomber.geste, debout: true } };
    expect(lireGeste("tomber", debout)!.ok).toBe(false);
    const sansObjet = { ...MES.verbes.ramasser, objet: null };
    expect(lireGeste("ramasser", sansObjet)!.ok).toBe(false);
    const teteDroite = { ...MES.verbes.regarder, geste: { ...MES.verbes.regarder.geste, tete_yaw_rel_deg: 5 } };
    expect(lireGeste("regarder", teteDroite)!.ok).toBe(false);
    const boucheFermee = { ...MES.verbes.crier, geste: { ...MES.verbes.crier.geste, bouche_ouverte: false } };
    expect(lireGeste("crier", boucheFermee)!.ok).toBe(false);
    const objetLoin = { ...MES.verbes.frapper, geste: { ...MES.verbes.frapper.geste, main_droite: [9, 9, 9] } };
    expect(lireGeste("frapper", objetLoin)!.ok).toBe(false);
    const mainsJointes = { ...MES.verbes.donner, geste: { ...MES.verbes.donner.geste, mains_ecart: 0.1 } };
    expect(lireGeste("donner", mainsJointes)!.ok).toBe(false);
    expect(lireGeste("marcher", {})).toBeNull();
    expect(SEUILS.frapper.bras_leve_deg_min).toBe(75);
  });

  test("R1 : chaque geste d'action mesuré à mi-plan est lisible", () => {
    const attendus: Record<number, string> = { 4: "frapper", 8: "tomber", 10: "ramasser", 11: "regarder", 15: "crier", 17: "donner" };
    for (const [num, verbe] of Object.entries(attendus)) {
      const b = MES.beats[Number(num) - 1];
      expect(b).toBeTruthy();
      expect(b.action_jouee).toBe(verbe);
      const r = lireGeste(verbe, b);
      expect({ beat: Number(num), main: b.objet_mains, ...(r || { ok: false }) }).toMatchObject({ ok: true });
    }
  });
});

describe("série 29 — mesure honnête « face caméra » et tête coupée", () => {
  test("R1 : sujet debout face caméra ≤ 20 % du film", () => {
    const p = partFaceCamera(MES.beats);
    expect(p.total).toBeGreaterThan(55);
    expect(p.ratio).toBeLessThanOrEqual(0.2);
    expect(p.ratio).toBeCloseTo(0.0955, 3);
    // le seul plan face (série 18) et le plan 1 (action/wide, immobile) comptent
    const face = MES.beats.filter((b: any) => b.face_camera).map((b: any) => b.idx + 1);
    expect(face).toContain(18);
    expect(face).not.toContain(4);
    expect(face).not.toContain(8);
    expect(face).not.toContain(17);
  });

  test("R1 : aucune tête coupée sur le sujet principal (18 beats)", () => {
    const coupes = MES.beats.filter((b: any) => b.tete_coupee).map((b: any) => b.idx + 1);
    expect(coupes).toEqual([]);
    for (const b of MES.beats) {
      if (b.planType === "insert" || b.planType === "foule") continue;
      expect(b.principal).toBeTruthy();
      expect(b.principal.part).toBeGreaterThan(0.5);
    }
  });

  test("R1 : l'objet cité est visible et entier dans les inserts et les gestes", () => {
    const parScene: Record<number, string> = { 4: "🥖", 9: "🍊", 10: "🍊", 11: "🥖", 12: "🥖", 15: "🐓", 17: "🍊" };
    for (const [num, nom] of Object.entries(parScene)) {
      const b = MES.beats[Number(num) - 1];
      expect(b.objet).toBeTruthy();
      expect(b.objet.nom).toBe(nom);
      expect(b.objet.dedans).toBeGreaterThanOrEqual(0.6);
      // insert lisible : l'objet occupe une part franche du cadre (20–70 %)
      if (b.planType === "insert") {
        expect(b.objet.taille_ecran).toBeGreaterThanOrEqual(0.2);
        expect(b.objet.taille_ecran).toBeLessThanOrEqual(0.7);
        expect(b.objet.dedans).toBeGreaterThanOrEqual(0.9);
      }
      // l'insert de la scène 12 (baguette) tient en entier dans le cadre
      if (Number(num) === 12) expect(b.objet.entier_ecran).toBe(true);
    }
    // l'insert de la scène 12 montre bien la baguette (pas le coq ni l'orange)
    expect(MES.beats[11].objet_scene).toBe("baguette");
    expect(MES.beats[11].objet.nom).toBe("🥖");
  });
});

describe("série 29 — apparence des rôles constante", () => {
  test("couleur de haut par rôle : une seule valeur sur tous ses beats", () => {
    const attendu: Record<string, string> = { "Noé": "#ffffff", "La boulangère": "#c53300", "Mamie Odette": "#009353", voisin: "#ea0071" };
    const vus: Record<string, Set<string>> = {};
    for (const b of MES.beats) {
      for (const p of b.persos_visibles || []) {
        const cle = p.role === "invite" ? p.nom : p.nom;
        if (!vus[cle]) vus[cle] = new Set();
        vus[cle].add(p.couleur);
      }
    }
    for (const [nom, coul] of Object.entries(attendu)) {
      expect(vus[nom]).toBeTruthy();
      expect([...vus[nom]]).toEqual([coul]);
    }
    // Noé reste blanc même quand le narrateur est « il/heros » sans nom
    const noe = MES.beats.filter((b: any) => (b.persos_visibles || []).some((p: any) => p.nom === "Noé")).map((b: any) => b.persos_visibles.find((p: any) => p.nom === "Noé").couleur);
    expect(noe.length).toBeGreaterThan(2);
    expect(new Set(noe)).toEqual(new Set(["#ffffff"]));
  });
});

describe("série 29 — coq en modèle simple et lecture du sujet", () => {
  test("« le coq du voisin » donne le modèle coq (🐓), pas un humain ni un autre objet", () => {
    const phrase = "Depuis, personne n'a osé lui dire que le coq du voisin chante dès six heures.";
    expect(sceneProp({ narration: phrase })).toBe("🐓");
    expect(emojiObjet("coq")).toBe("🐓");
    expect(sceneProp({ narration: "Au coin, la boulangère nous observait, baguette en main." })).toBe("🥖");
    expect(sceneProp({ narration: "Je me suis penché pour ramasser mon orange." })).toBe("🍊");
  });

  test("première personne : « mon/ma/mes » ne fait plus de « je »", () => {
    expect(premierePersonne("Mon dos tremblait.")).toBe(false);
    expect(premierePersonne("Je me suis couvert la tête. Elle m'a souri.")).toBe(true);
    expect(premierePersonne("Ma sœur regarde la rue.")).toBe(false);
  });

  test("le sujet du geste est le pronom ou le nom de la phrase, pas le narrateur par défaut", () => {
    expect(sujetDeScene({ narration: "Au coin, la boulangère nous observait, baguette en main. Mon dos tremblait.", action: "regarder" }, DIST)).toBe("secondaire");
    expect(acteursDuGeste({ narration: "Au coin, la boulangère nous observait, baguette en main. Mon dos tremblait.", action: "regarder" }, DIST)).toEqual(["secondaire"]);
    expect(sujetDeScene({ narration: "Mamie Odette m'a répondu : « Bonjour Noé, tu veux une orange ?", action: "donner" }, DIST)).toBe("central");
    expect(sujetDeScene({ narration: "Depuis, personne n'a osé lui dire que le coq du voisin chante dès six heures.", action: "crier" }, DIST)).toBe("heros");
  });
});
