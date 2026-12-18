/**
 * Série 27 — titres sans prénoms, plafond global des mentions, sens en 3 phrases,
 * petits objets tenus à la main, vitesse de lecture ≤ 1,05.
 * Fournisseur factice uniquement : aucun réseau, aucune clé.
 */
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { reecrireTitresSansPrenoms, titreContientPrenom, validerTitre } from "../titreScene";
import { plafondPrenoms, plafondsPrenoms, lireRelecture, evaluerSens, scenesARelancer, promptRelance, promptRelecture } from "../relecture";
import { parseImportedScript, checkImportedScript } from "../importScript";
import { distributionDuTexte } from "../distribution";
import { smallScript } from "../smallScript";
import { createBudget } from "../budget";
import { getStyle } from "../styles";
import { ACTION_IDS } from "../llm";
import { VITESSE_MAX, controleVitesse, fenetreDureeNaturelle, dureeAvecVitesse, vitesseLue } from "../vitesse";
// @ts-ignore module navigateur pur
import { objetsPortesParScene, specObjetMain, OBJET_HAUTEUR_MIN, OBJETS_A_MAIN } from "../../web/js/casting.js";

function scriptDe(f: string) {
  const sc = parseImportedScript(readFileSync(f, "utf8")).scenes as any[];
  const dist = distributionDuTexte(sc as any) || {
    heros: { nom: "Léo", trait: "" },
    secondaire: { nom: "Sara", trait: "" },
    central: { nom: "Marc", trait: "" },
  };
  return { sc, dist };
}

describe("titres sans prénoms (A5_v3, A1, E1)", () => {
  for (const [nom, fichier] of [
    ["A5_v3", "livrables/test_ab/A5_v3.txt"],
    ["A1", "livrables/test_ab/A1.txt"],
    ["E1", "livrables/test_ab/E1_banc.txt"],
  ] as [string, string][]) {
    test(`${nom} : au plus 1 titre sur 6 contient un prénom, titres valides`, () => {
      const { sc, dist } = scriptDe(fichier);
      const noms = ["heros", "secondaire", "central"].map((r) => String(dist[r]?.nom || "")).filter(Boolean);
      const rt = reecrireTitresSansPrenoms(sc, dist);
      const avec = rt.scenes.filter((s: any) => titreContientPrenom(s.titre, noms)).length;
      expect(avec).toBeLessThanOrEqual(Math.max(1, Math.floor(sc.length / 6)));
      for (const s of rt.scenes as any[]) expect(validerTitre(s.titre).ok).toBe(true);
      // même fonction, deuxième passe : rien ne bouge (idempotent)
      const rt2 = reecrireTitresSansPrenoms(rt.scenes, dist);
      expect(rt2.reecrits).toEqual([]);
    });
  }

  test("A1 : les titres à prénom sont réécrits par la même fonction, pas à la main", () => {
    const imp = parseImportedScript(readFileSync("livrables/test_ab/A1.txt", "utf8")) as any;
    expect(imp.titresSansPrenom?.length || 0).toBeGreaterThan(0);
    expect(imp.scenes.every((s: any) => validerTitre(s.titre).ok)).toBe(true);
  });

  test("import : la règle s'applique aussi au texte importé", () => {
    const lignes = Array.from({ length: 6 }, (_, i) => `${i + 1}. Marc regarde la porte et il attend le retour. [MARC REGARDE ENCORE] street/nuit regarder`).join("\n");
    const imp = parseImportedScript(`SUJET : test\n${lignes}`);
    const avec = imp.scenes.filter((s: any) => titreContientPrenom(s.titre, ["MARC"])).length;
    expect(avec).toBeLessThanOrEqual(1);
  });
});

describe("plafond global des mentions de prénoms (voix + sous-titres + titres)", () => {
  test("plafonds 10 / 6 / 4 pour 18 scènes", () => {
    expect(plafondsPrenoms(18)).toEqual({ heros: 10, secondaire: 6, central: 4 });
    expect(plafondsPrenoms(6)).toEqual({ heros: 3, secondaire: 2, central: 1 });
  });

  test("compte voix, sous-titres et titres séparément et au total", () => {
    const dist = { heros: { nom: "Lina" }, secondaire: { nom: "Tom" }, central: { nom: "Inès" } };
    const scenes = Array.from({ length: 18 }, () => ({ narration: "Lina appelle Tom.", text: "LINA", titre: "INÈS ARRIVE" }));
    const pl = plafondPrenoms(scenes, dist);
    expect(pl.detail.voix.heros).toBe(18);
    expect(pl.detail.voix.secondaire).toBe(18);
    expect(pl.detail.sousTitres.heros).toBe(18);
    expect(pl.detail.titres.central).toBe(18);
    expect(pl.counts.heros).toBe(36);
    expect(pl.counts.secondaire).toBe(18);
    expect(pl.counts.central).toBe(18);
    expect(pl.ok).toBe(false);
    expect(pl.avertissements.join(" ")).toContain("voix 18, sous-titres 18, titres 0");
  });

  test("un film sobre passe le plafond", () => {
    const dist = { heros: { nom: "Lina" }, secondaire: { nom: "Tom" }, central: { nom: "Inès" } };
    const scenes = Array.from({ length: 18 }, (_, i) => ({
      narration: i < 8 ? "Lina regarde le banc." : i < 13 ? "Tom regarde le banc." : i < 16 ? "Inès regarde le banc." : "Le banc reste vide.",
      text: "",
      titre: i === 0 ? "LINA ARRIVE" : "LE BANC RESTE",
    }));
    const pl = plafondPrenoms(scenes, dist);
    expect(pl.counts.heros).toBe(9); // 8 voix + 1 titre
    expect(pl.counts.secondaire).toBe(5);
    expect(pl.counts.central).toBe(3);
    expect(pl.ok).toBe(true);
  });
});

describe("le sens en 3 phrases (fournisseur factice)", () => {
  const SCRIPT = "Dans cet immeuble, l'ascenseur ne monte que si on dit la vérité. Léo montre le gâteau à Marc. La cabine ne bouge pas. Léo avoue sa faute. L'ascenseur monte enfin au sixième.";
  const OK = {
    regle: "L'ascenseur ne monte que si le passager dit la vérité sur le gâteau.",
    but: "Léo veut monter au sixième avec le gâteau, mais l'ascenseur bloque chaque mensonge.",
    chute: "Quand Léo avoue la vérité sur son invitation, l'ascenseur monte enfin.",
  };

  test("trois phrases concrètes : OK", () => {
    const s = evaluerSens({ regle: { phrase: OK.regle, scenes: [1, 2] }, but: { phrase: OK.but, scenes: [3] }, chute: { phrase: OK.chute, scenes: [5] } }, SCRIPT, 5);
    expect(s.ok).toBe(true);
    expect(s.problemes).toEqual([]);
    expect(s.regle).toContain("ascenseur");
  });

  test("phrase vide, vague ou qui contredit le script : KO", () => {
    const vide = evaluerSens({ regle: { phrase: "", scenes: [1] }, but: OK.but, chute: OK.chute }, SCRIPT, 5);
    expect(vide.ok).toBe(false);
    expect(vide.problemes[0]).toContain("vide");
    const vague = evaluerSens({ regle: OK.regle, but: "Une histoire importante.", chute: OK.chute }, SCRIPT, 5);
    expect(vague.ok).toBe(false);
    expect(vague.problemes[0]).toContain("vague");
    const generique = evaluerSens({ regle: "C'est une règle importante du film.", but: OK.but, chute: OK.chute }, SCRIPT, 5);
    expect(generique.ok).toBe(false);
    const contredit = evaluerSens({ regle: OK.regle, but: OK.but, chute: "La chute ne change rien au problème de Léo." }, SCRIPT, 5);
    expect(contredit.ok).toBe(false);
    expect(contredit.problemes[0]).toContain("contredit");
  });

  test("lireRelecture : sens KO => script KO, scènes du sens relancées, prompt de relance avec les phrases", () => {
    const raw = JSON.stringify({
      regle: { ok: true, preuves: [1, 2, 3, 4, 5, 6], motif: "" },
      but: { ok: true, preuves: [2, 3], motif: "" },
      chute: { ok: true, preuves: [18], motif: "" },
      noms: { ok: true, preuves: [1, 2], motif: "" },
      sens: {
        regle: { phrase: "L'ascenseur ne monte que si le passager dit la vérité.", scenes: [2, 3] },
        but: { phrase: "Une histoire importante.", scenes: [4] },
        chute: { phrase: "Léo avoue et l'ascenseur monte au sixième.", scenes: [18] },
      },
    });
    const rel = lireRelecture(raw, 18, SCRIPT + " " + Array.from({ length: 18 }, () => SCRIPT).join(" "))!;
    expect(rel.ok).toBe(false);
    expect(rel.sens?.ok).toBe(false);
    expect(rel.sens?.problemes.join(" ")).toContain("vague");
    const scenes = scenesARelancer(rel, 18);
    expect(scenes).toContain(4);
    const pr = promptRelance([{ narration: "Léo regarde la cabine." }, { narration: "Léo attend." }, { narration: "Léo hésite." }, { narration: "Léo ment." }], [3], rel);
    expect(pr).toContain("RÈGLE DU MONDE");
    expect(pr).toContain("sens :");
  });

  test("promptRelecture demande les 3 phrases à partir du script", () => {
    const p = promptRelecture([{ narration: "Léo avoue." }], "sujet", "but");
    expect(p).toContain("sens");
    expect(p).toContain("à partir du SCRIPT");
    expect(p).toContain("que change la chute");
  });

  test("générateur : un sens vague déclenche la réécriture ciblée de la scène citée", async () => {
    const style = getStyle("roblox");
    const PHRASE = "Sami traverse la cour avec le ballon rouge et il regarde le mur gris encore.";
    const CORRIGEE = "Sami avance vers le ballon rouge. Il regarde le mur gris encore.";
    const plan = JSON.stringify({
      objectif: "rapporter le ballon",
      objetCle: "ballon",
      heros: "Sami, veste rouge",
      secondaire: "Lina, casquette bleue",
      central: "Marcel, veste grise",
      scenes: Array.from({ length: 6 }, (_, i) => ({
        temps: i === 0 ? "a" : i === 5 ? "f" : "b",
        lieu: "street",
        heure: "jour",
        action: "marcher",
        obstacle: "Marcel attend",
        fait: `Sami traverse la rue avec le ballon ${i + 1}`,
        qui: "heros",
      })),
    });
    const prompts: string[] = [];
    let relanceVue = "";
    const ask = async (prompt: string) => {
      prompts.push(prompt);
      if (prompt.startsWith("Tu prépares un film")) return plan;
      if (prompt.startsWith("Tu es le relecteur de sens")) {
        return JSON.stringify({
          regle: { ok: true, preuves: [1, 2, 3, 4, 5, 6], motif: "" },
          but: { ok: true, preuves: [1, 2], motif: "" },
          chute: { ok: true, preuves: [6], motif: "" },
          noms: { ok: true, preuves: [1, 2], motif: "" },
          sens: {
            regle: { phrase: "Sami traverse la cour avec le ballon rouge.", scenes: [1, 2] },
            but: { phrase: "Le ballon roule.", scenes: [3] },
            chute: { phrase: "Sami rapporte le ballon à Lina dans la cour.", scenes: [6] },
          },
        });
      }
      if (prompt.startsWith("Tu réécris UNE scène pour corriger un défaut de sens")) {
        relanceVue = prompt;
        return JSON.stringify({ narration: CORRIGEE });
      }
      if (prompt.startsWith("Tu réécris UNE scène")) return JSON.stringify({ narration: PHRASE });
      return JSON.stringify({ narration: PHRASE, titre: "TRAVERSE LA COUR" });
    };
    const script: any = await smallScript({
      topic: "Sami traverse la cour avec le ballon rouge. Lina l'attend près du mur. Marcel arrive et il regarde.",
      lang: "fr",
      style,
      sceneCount: 6,
      targetSeconds: 90,
      voiceId: "fr-homme",
      budget: createBudget(200_000),
      ask,
      actions: [...ACTION_IDS],
      seed: 2,
    });
    expect(relanceVue).not.toBe("");
    expect(relanceVue).toContain("sens :");
    expect(relanceVue).toContain("SCÈNE 3 ACTUELLE");
    expect(script.scenes[2].narration).toBe(CORRIGEE);
    expect(script.relecture.sens.ok).toBe(false);
  });
});

describe("petits objets tenus à la main (clé, lettre, tasse, ballon)", () => {
  const dist = {
    heros: { nom: "Lina", genre: "f" },
    secondaire: { nom: "Tom", genre: "m" },
    central: { nom: "Inès", genre: "f" },
  };
  const spec = (emoji: string) => specObjetMain(emoji);

  test("spécifications : les 4 objets existent, hauteur min ≥ 10 %", () => {
    expect(OBJET_HAUTEUR_MIN).toBeGreaterThanOrEqual(0.1);
    for (const emoji of ["🔑", "✉️", "☕", "⚽"]) {
      expect(OBJETS_A_MAIN).toContain(emoji);
      const s = spec(emoji);
      expect(s).toBeTruthy();
      expect(s.echelle).toBeGreaterThan(1);
      expect(s.prise.length).toBeGreaterThan(0);
    }
    expect(spec("🔑").prise).toBe("pince");
    expect(spec("✉️").prise).toBe("deux_doigts");
    expect(spec("☕").prise).toBe("anse");
    expect(spec("⚽").prise).toBe("deux_mains");
  });

  test("clé : porteur constant tant que le script ne la donne ni ne la pose", () => {
    const scenes = [
      { narration: "Lina tient la clé dans sa main.", objet: "cle", text: "LA CLÉ" },
      { narration: "Lina marche vers le banc.", text: "LE BANC" },
      { narration: "Lina regarde le banc.", text: "LE BANC" },
      { narration: "Lina donne la clé à Tom.", objet: "cle", text: "LA CLÉ" },
      { narration: "Tom avance vers la porte.", text: "LA PORTE" },
      { narration: "Tom pose la clé sur le banc.", objet: "cle", text: "LA CLÉ" },
      { narration: "Tom regarde la porte.", text: "LA PORTE" },
    ];
    const out = objetsPortesParScene(scenes as any, dist);
    expect(out[0].id).toBe("cle");
    expect(out[0].porteur).toBe("heros");
    expect(out[0].tenu).toBe(true);
    expect(out[1].porteur).toBe("heros");
    expect(out[2].porteur).toBe("heros");
    expect(out[4].porteur).toBe("secondaire"); // la clé passe de main en main
    expect(out[4].tenu).toBe(true);
    expect(out[5].pose).toBe(true); // posée seulement quand le texte le dit
    expect(out[5].tenu).toBe(false);
    expect(out[6].pose).toBe(true); // reste posée tant que rien ne la reprend
  });

  test("lettre, tasse, ballon : chacun reste dans la main de son porteur", () => {
    const cas: [string, string, string][] = [
      ["lettre", "Tom tient la lettre dans sa main.", "secondaire"],
      ["tasse", "Lina tient la tasse par l'anse.", "heros"],
      ["ballon", "Tom tient le ballon dans les bras.", "secondaire"],
    ];
    for (const [objet, narration, porteur] of cas) {
      const out = objetsPortesParScene([{ narration, objet, text: objet.toUpperCase() }, { narration: "Tom regarde le mur gris.", text: "LE MUR" }] as any, dist);
      const emoji = out[0].emoji;
      expect(out[0].porteur).toBe(porteur);
      expect(out[0].tenu).toBe(true);
      expect(spec(emoji)).toBeTruthy();
      expect(out[1].porteur).toBe(porteur);
      expect(out[1].tenu).toBe(true);
    }
  });
});

describe("vitesse de lecture ≤ 1,05", () => {
  test("plafond ferme : 1,05 accepté, 1,129 refusé", () => {
    expect(VITESSE_MAX).toBe(1.05);
    expect(controleVitesse(1.05)).toBe(true);
    expect(controleVitesse(1.0)).toBe(true);
    expect(controleVitesse(1.129)).toBe(false);
    expect(vitesseLue({ voice: { speed: 1.129 } })).toBeCloseTo(1.129, 4);
  });

  test("fenêtre jugée sur la durée naturelle ÷ 1,05 au plus", () => {
    const f = fenetreDureeNaturelle(1.05);
    expect(f.maxNaturelle).toBeCloseTo(98.7, 4);
    expect(dureeAvecVitesse(98.7, 1.05)).toBeCloseTo(94, 4);
    expect(dureeAvecVitesse(99.4, 1.05)).toBeGreaterThan(94);
  });

  test("import : la durée estimée plafonne la vitesse à 1,05 (pas 1,08)", () => {
    const scenes = Array.from({ length: 18 }, (_, i) => ({
      narration: "Sami avance vers le ballon rouge dans la cour avec Lina.",
      temps: "abcdef"[(i * 6) / 18 | 0],
      titre: "LE BALLON ROULE",
    }));
    const imp: any = { scenes, voiceId: "fr-homme", plan: { temps: [] } };
    const a105 = checkImportedScript(imp, 1.05, "fr-homme");
    // même texte avec 1,08 ou 1,129 : la durée ne raccourcit plus au-delà de 1,05
    const a108 = checkImportedScript(imp, 1.08, "fr-homme");
    expect(a108.durationS).toBe(a105.durationS);
  });

  test("textes raccourcis A1 et A5_v3 : 90–94 s à 1,05", () => {
    const j = JSON.parse(readFileSync("scratch/serie27_maj.json", "utf8"));
    expect(j.vitesses.apres).toBeLessThanOrEqual(1.05);
    for (const k of ["A1", "A5_v3"]) {
      const ap = j.textes[k].apres;
      expect(ap.mots).toBeLessThan(j.textes[k].avant.mots);
      expect(ap.timeline_s).toBeGreaterThanOrEqual(90);
      expect(ap.timeline_s).toBeLessThanOrEqual(94);
    }
  });
});
