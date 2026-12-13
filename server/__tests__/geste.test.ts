import { describe, expect, test } from "bun:test";
import { gesteConforme, verbeJoue, verbesJoues } from "../verbe";
import { REMPLISSAGE, validateScene } from "../sceneValidate";
import { groupeNominalTropRepete } from "../distribution";
import { MAX_APPELS, smallScript, tempsFor } from "../smallScript";
import { MAX_MOTS, MIN_MOTS, MOTS_PAR_SECONDE, motsPourSecondes, secondesDeMots } from "../agents";
import { createBudget } from "../budget";
import { getStyle } from "../styles";
import { ACTION_IDS } from "../llm";
import { SET_IDS_SERVER, decorPhrase } from "../decors";

/**
 * Le geste, la liste noire et la durée : trois règles de forme, vérifiées sans
 * fournisseur. Le faux modèle ne rend que les phrases écrites ici.
 */

const style = getStyle("roblox");
const ACTIONS = [...ACTION_IDS];

describe("le geste du plan se lit dans la phrase", () => {
  test("« glisse la lettre sous la porte » n'est pas pousser", () => {
    const texte = "Léo glisse la lettre sous la porte. Il recule d'un pas.";
    expect(verbesJoues(texte)).toContain("poser");
    expect(verbesJoues(texte)).not.toContain("pousser");
    expect(gesteConforme(texte, "pousser")).toBe(false);
    expect(gesteConforme(texte, "poser")).toBe(true);
  });

  test("« s'éloigne » n'est pas pousser", () => {
    const texte = "Marc s'éloigne sans un mot. Le couloir reste vide.";
    expect(verbeJoue(texte)).toBe("marcher");
    expect(gesteConforme(texte, "pousser")).toBe(false);
    expect(gesteConforme(texte, "marcher")).toBe(true);
  });

  test("le geste écrit est reconnu", () => {
    expect(gesteConforme("Sami pousse le carton. Le carton avance.", "pousser")).toBe(true);
    expect(gesteConforme("Sami frappe à la porte. Personne ne répond.", "frapper")).toBe(true);
  });

  test("une phrase sans verbe connu ne condamne pas le geste", () => {
    expect(gesteConforme("Le palier reste silencieux. La porte est fermée.", "pousser")).toBe(true);
  });

  test("un plan qui se trompe : l'étiquette d'action suit la phrase", async () => {
    const n = 6;
    const plan = JSON.stringify({
      objectif: "rendre la lettre à la voisine",
      objetCle: "lettre",
      revenant: "Marc, veste grise",
      heros: "Sami, écharpe bleue",
      scenes: Array.from({ length: n }, (_, i) => ({
        temps: tempsFor(i, n),
        lieu: SET_IDS_SERVER[i],
        heure: "jour",
        action: "pousser",
        fait: `Sami glisse la lettre ${i + 1}`,
        obstacle: `Marcel regarde ${decorPhrase(SET_IDS_SERVER[i])}`,
      })),
    });
    const ask = async (prompt: string) => {
      if (prompt.includes("DÉCORS (choisis")) return plan;
      const id = Number(prompt.match(/SCÈNE : (\d+)/)?.[1] || 1);
      return JSON.stringify({
        narration: `Sami glisse la lettre ${id} sous la porte ${id + 1}. Marcel regarde ${decorPhrase(SET_IDS_SERVER[id - 1])} un long moment.`,
      });
    };
    const script = await smallScript({
      topic: "Chaque mois, quelqu'un du quartier revient des morts.",
      lang: "fr",
      style,
      sceneCount: n,
      targetSeconds: 90,
      budget: createBudget(120_000),
      ask,
      actions: ACTIONS,
      seed: 4,
    });
    for (const scene of script.scenes) {
      // Le plan disait pousser ; la phrase glisse la lettre : poser.
      expect(scene.action).toBe("poser");
    }
  });
});

describe("la liste noire des adjectifs de remplissage", () => {
  const ctx = { lieux: SET_IDS_SERVER, actions: ACTIONS };

  for (const mot of ["glacé", "amer", "cruellement", "intensément", "obstinément", "inexorable", "fatidique", "funeste", "sombre", "cruel"]) {
    test(`« ${mot} » est refusé`, () => {
      expect(REMPLISSAGE).toContain(mot);
      const r = validateScene({ narration: `Sami pousse le carton ${mot}. Marcel regarde la porte.` }, null, ctx);
      expect(r.problems.join(" ")).toMatch(/remplissage/i);
    });
  }
});

describe("un groupe nominal répété", () => {
  test("« costume gris » quatre fois : la scène est refusée", () => {
    const avant = "Le costume gris avance. Le costume gris recule. Le costume gris attend.";
    expect(groupeNominalTropRepete("Le costume gris s'arrête devant la porte.", avant)).toBe("costume gris");
  });

  test("trois fois passent encore", () => {
    const avant = "Le costume gris avance. Le costume gris recule.";
    expect(groupeNominalTropRepete("Le costume gris s'arrête devant la porte.", avant)).toBeNull();
  });

  test("les mots vides ne comptent pas comme un groupe nominal", () => {
    const avant = "dans la rue. dans la rue. dans la rue.";
    expect(groupeNominalTropRepete("dans la cour, il attend.", avant)).toBeNull();
  });
});

describe("la durée mesurée", () => {
  test("410 mots font 97 s, la mesure du MP4 rendu", () => {
    expect(MOTS_PAR_SECONDE).toBe(4.21);
    expect(secondesDeMots(410)).toBe(97);
  });

  test("90 s visent 379 mots, dans la fenêtre 362-396", () => {
    expect(motsPourSecondes(90)).toBe(379);
    expect(motsPourSecondes(90)).toBeGreaterThanOrEqual(MIN_MOTS);
    expect(motsPourSecondes(90)).toBeLessThanOrEqual(MAX_MOTS);
  });

  test("le script affiche les secondes du calcul mesuré", async () => {
    const n = 6;
    const plan = JSON.stringify({
      objectif: "rendre le vélo réparé",
      objetCle: "velo",
      revenant: "Marcel, veste bleue",
      heros: "Sami, tee-shirt orange",
      scenes: Array.from({ length: n }, (_, i) => ({
        temps: tempsFor(i, n),
        lieu: SET_IDS_SERVER[i],
        heure: "jour",
        action: "marcher",
        fait: `Sami traverse la rue ${i + 1}`,
        obstacle: `Marcel attend ${i + 2} minutes`,
      })),
    });
    const ask = async (prompt: string) => {
      if (prompt.includes("DÉCORS (choisis")) return plan;
      const id = Number(prompt.match(/SCÈNE : (\d+)/)?.[1] || 1);
      return JSON.stringify({
        narration: `Sami traverse la rue ${id} avec le vélo. Marcel attend près du mur ${id}. Il regarde la porte ${id + 1}.`,
      });
    };
    const script = await smallScript({
      topic: "Chaque mois, quelqu'un du quartier revient des morts.",
      lang: "fr",
      style,
      sceneCount: n,
      targetSeconds: 90,
      budget: createBudget(120_000),
      ask,
      actions: ACTIONS,
      seed: 6,
    });
    const mots = script.scenes.reduce((a, s) => a + s.narration.split(/\s+/).filter(Boolean).length, 0);
    expect(script.estimatedSeconds).toBe(secondesDeMots(mots));
  });
});

describe("le plafond d'appels", () => {
  test("34 appels au plus par script", () => {
    expect(MAX_APPELS).toBeLessThanOrEqual(35);
  });

  test("un faux modèle bavard reste sous le plafond", async () => {
    const n = 18;
    const plan = JSON.stringify({
      objectif: "rendre le vélo",
      objetCle: "velo",
      revenant: "Marcel, veste bleue",
      heros: "Sami, tee-shirt orange",
      scenes: Array.from({ length: n }, (_, i) => ({
        temps: tempsFor(i, n),
        lieu: SET_IDS_SERVER[i % SET_IDS_SERVER.length],
        heure: "jour",
        action: "marcher",
        fait: `Sami traverse la rue ${i + 1}`,
        obstacle: `Marcel attend ${i + 2} minutes`,
      })),
    });
    let appels = 0;
    const ask = async (prompt: string) => {
      appels += 1;
      if (prompt.includes("DÉCORS (choisis")) return plan;
      // Une phrase toujours fautive : le pipeline veut corriger sans fin.
      return JSON.stringify({ narration: "Trop court." });
    };
    try {
      await smallScript({
        topic: "Chaque mois, quelqu'un du quartier revient des morts.",
        lang: "fr",
        style,
        sceneCount: n,
        targetSeconds: 90,
        budget: createBudget(300_000),
        ask,
        actions: ACTIONS,
        seed: 8,
      });
    } catch {
      // Une scène sans phrase arrête la création : c'est permis.
    }
    expect(appels).toBeLessThanOrEqual(MAX_APPELS);
  });
});
