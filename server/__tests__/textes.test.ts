/**
 * Les trois défauts de texte vus sur un vrai script :
 *   1. le remplissage répété (« Il te reste 111 jours. » à chaque scène) ;
 *   2. l'identifiant de décor anglais resté dans une phrase (« traverse street ») ;
 *   3. l'objectif du plan perdu dès la création de la vidéo.
 * Chaque essai vise un défaut, sans réseau ni horloge réelle.
 */
import { describe, expect, test } from "bun:test";
import { offlineScript, ACTION_IDS } from "../llm";
import { smallScript, tempsFor } from "../smallScript";
import { createBudget } from "../budget";
import { getStyle } from "../styles";
import { SET_IDS_SERVER, IDS_ANGLAIS, decorPhrase, resolveDecor } from "../decors";
import { validateScene } from "../sceneValidate";

const style = getStyle("roblox");

/** Un sujet « monde » : la règle dure dans le temps, le compteur tourne. */
const SUJET_MONDE = "Dans cette ville, tout le monde voit les jours qu'il te reste";

describe("le remplissage répété", () => {
  test("le compteur ne revient pas dans chaque phrase", () => {
    const script = offlineScript(SUJET_MONDE, style, 18);
    // La formule de remplissage, pas le sujet : « Il te reste 111 jours. »
    // ne doit pas fermer chaque scène. Une seule fois : quand le compteur
    // arrive à zéro. Le reste du temps, le repère est à l'écran.
    const avecReste = script.scenes.filter((s) => /il te reste \d+ jours/i.test(s.narration));
    expect(avecReste.length).toBe(1);
    expect(avecReste[0].narration).toMatch(/il te reste 0 jours/i);
  });

  test("deux scènes ne disent jamais la même phrase", () => {
    const script = offlineScript(SUJET_MONDE, style, 18);
    const textes = script.scenes.map((s) => s.narration.trim().toLowerCase());
    expect(new Set(textes).size).toBe(textes.length);
  });

  test("le repère de temps reste à l'écran, même sans la phrase", () => {
    const script = offlineScript(SUJET_MONDE, style, 18);
    const reperes = script.scenes.filter((s) => /^(JOUR|MOIS|AN|EUX)\b/.test(String(s.text || "").trim()));
    expect(reperes.length).toBeGreaterThan(2);
  });

  test("un sujet sans durée ne reçoit aucun compteur", () => {
    const script = offlineScript("Un chien qui garde la boulangerie du quartier", style, 12);
    expect(script.scenes.some((s) => /il te reste/i.test(s.narration))).toBe(false);
  });
});

describe("l'identifiant de décor anglais dans une phrase", () => {
  test("le décor se dit en français, avec son article", () => {
    expect(decorPhrase("street")).toBe("la rue");
    expect(decorPhrase("workshop")).toBe("l'atelier");
    expect(decorPhrase("atelier")).toBe("l'atelier");
    expect(resolveDecor("mairie")).toBe("townhall");
  });

  test("une phrase qui garde « street » est refusée", () => {
    const r = validateScene(
      { narration: "Marcel traverse street sans un mot de plus.", lieu: "street", action: "marcher" },
      null,
      { lieux: SET_IDS_SERVER, actions: [...ACTION_IDS] },
    );
    expect(r.ok).toBe(false);
    expect(r.problems.join(" ")).toMatch(/décor anglais/i);
  });

  test("la même phrase en français passe", () => {
    const r = validateScene(
      { narration: "Marcel traverse la rue et compte trois pas devant la porte.", lieu: "street", action: "marcher" },
      null,
      { lieux: SET_IDS_SERVER, actions: [...ACTION_IDS] },
    );
    expect(r.problems.join(" ")).not.toMatch(/décor anglais/i);
  });

  test("un fournisseur muet ne fabrique aucune phrase-type : la création s'arrête", async () => {
    // Le plan répond, les scènes non : plus de secours écrit par le code.
    const plan = JSON.stringify({
      objectif: "rendre le vélo réparé à la petite voisine",
      objetCle: "velo",
      revenant: "Marcel, veste bleue",
      heros: "Sami, tee-shirt orange",
      scenes: Array.from({ length: 8 }, (_, i) => ({ temps: tempsFor(i, 8), lieu: SET_IDS_SERVER[i], heure: "jour", action: "marcher" })),
    });
    await expect(
      smallScript({
        topic: "Chaque mois, quelqu'un du quartier revient des morts",
        lang: "fr",
        style,
        sceneCount: 8,
        targetSeconds: 90,
        budget: createBudget(60_000),
        ask: async (prompt: string) => (prompt.includes("DÉCORS (choisis") ? plan : ""),
        actions: [...ACTION_IDS],
      }),
    ).rejects.toThrow(/SCENE_SANS_PHRASE/);
  });
});

describe("l'objectif du plan", () => {
  test("il suit le script, même quand des scènes sont fragiles", async () => {
    const plan = JSON.stringify({
      objectif: "rendre le vélo réparé à la petite voisine",
      objetCle: "velo",
      revenant: "Marcel, veste bleue",
      heros: "Sami, tee-shirt orange",
      scenes: Array.from({ length: 6 }, (_, i) => ({ temps: tempsFor(i, 6), lieu: SET_IDS_SERVER[i], heure: "jour", action: "marcher" })),
    });
    const script = await smallScript({
      topic: "Chaque mois, quelqu'un du quartier revient des morts",
      lang: "fr",
      style,
      sceneCount: 6,
      targetSeconds: 90,
      budget: createBudget(60_000),
      ask: async (prompt: string) =>
        prompt.includes("DÉCORS (choisis")
          ? plan
          : JSON.stringify({ narration: "Sami pousse le vélo trois dans la rue. Marcel attend devant la porte." }),
      actions: [...ACTION_IDS],
    });
    expect(script.objectif).toBe("rendre le vélo réparé à la petite voisine");
  });

  test("aucune scène ne contient la phrase-type « se heurte à un obstacle »", async () => {
    const plan = JSON.stringify({
      objectif: "rendre le vélo réparé à la petite voisine",
      objetCle: "velo",
      revenant: "Marcel, veste bleue",
      heros: "Sami, tee-shirt orange",
      scenes: Array.from({ length: 8 }, (_, i) => ({ temps: tempsFor(i, 8), lieu: SET_IDS_SERVER[i], heure: "jour", action: "marcher" })),
    });
    const script = await smallScript({
      topic: "Chaque mois, quelqu'un du quartier revient des morts",
      lang: "fr",
      style,
      sceneCount: 8,
      targetSeconds: 90,
      budget: createBudget(60_000),
      ask: async (prompt: string) =>
        prompt.includes("DÉCORS (choisis")
          ? plan
          : JSON.stringify({ narration: "Sami pousse le vélo trois dans la rue. Marcel attend devant la porte." }),
      actions: [...ACTION_IDS],
    });
    for (const scene of script.scenes) expect(String(scene.narration)).not.toContain("se heurte à un obstacle");
  });
});
