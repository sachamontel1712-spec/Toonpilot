import { describe, expect, test } from "bun:test";
import {
  ACTION_IDS,
  actionFromText,
  actionKey,
  buildOneShotPrompt,
  buildPlanPrompt,
  keepStructureFields,
  planFromRaw,
} from "../llm";
import { sceneForVideo } from "../scenePayload";
import type { StoryPlan } from "../storycheck";

const style: any = {
  name: "Blocs",
  tone: "léger",
  tagline: "",
  nicheTags: ["#test"],
  emojis: ["🙂"],
  voice: "fr-homme",
  topics: [],
};

describe("verbe d'action du plan", () => {
  test("le prompt du plan donne les 14 verbes", () => {
    const p = buildPlanPrompt("Chaque mois, quelqu'un du quartier revient.", style, "fr", 18);
    expect(ACTION_IDS.length).toBe(14);
    for (const id of ACTION_IDS) expect(p).toContain(id);
    expect(p).toContain("ACTION");
    expect(p).toContain("geste");
    expect(p).toContain("\"action\"");
  });

  test("le plan lit le verbe déclaré", () => {
    const plan = planFromRaw({
      accroche: "quelqu'un revient",
      scenes: [
        { temps: "a", ton: "drôle", fait: "il frappe", cause: "la règle", action: "frapper" },
        { temps: "b", ton: "drôle", fait: "il répare la roue", cause: "la porte", action: "Réparer" },
      ],
    });
    expect(plan.outline?.[0].action).toBe("frapper");
    // la casse ne compte pas
    expect(plan.outline?.[1].action).toBe("reparer");
  });

  test("sans verbe déclaré, le parseur le déduit du fait", () => {
    const plan = planFromRaw({
      accroche: "quelqu'un revient",
      scenes: [
        { temps: "a", ton: "drôle", fait: "il démonte la roue du vélo", cause: "la règle" },
      ],
    });
    expect(plan.outline?.[0].action).toBe("reparer");
  });

  test("un verbe inconnu est remplacé par la déduction, jamais par un vide", () => {
    expect(actionKey("danser")).toBe("");
    const plan = planFromRaw({
      accroche: "x",
      scenes: [{ temps: "a", ton: "drôle", fait: "il court vers la mairie", cause: "c", action: "danser" }],
    });
    expect(plan.outline?.[0].action).toBe("courir");
  });

  test("un plan vide ne casse rien", () => {
    const plan = planFromRaw({});
    expect(plan.outline).toEqual([]);
    expect(actionFromText("")).toBe("marcher");
  });
});

describe("déduction du verbe depuis la phrase", () => {
  test("six phrases donnent le bon geste", () => {
    expect(actionFromText("Il démonte la roue arrière dans la cour")).toBe("reparer");
    expect(actionFromText("Il frappe chez Lila pour prévenir")).toBe("frapper");
    expect(actionFromText("Le gardien lève la barrière")).toBe("barriere");
    expect(actionFromText("Il pose le vélo devant le porche")).toBe("poser");
    expect(actionFromText("Sami explique tout au gardien")).toBe("parler");
    expect(actionFromText("Lila roule sur le vélo rouge")).toBe("rouler");
  });

  test("une phrase sans geste retombe sur la marche", () => {
    expect(actionFromText("Le quartier attend la nuit")).toBe("marcher");
  });
});

describe("report du verbe jusqu'à la vidéo", () => {
  test("le scénariste voit le geste de chaque scène", () => {
    const plan: StoryPlan = {
      objetCle: "velo",
      outline: [
        { temps: "a", ton: "drôle", fait: "il pousse le vélo", cause: "la règle", lieu: "street", action: "pousser" },
      ],
    };
    const p = buildOneShotPrompt("sujet", style, "fr", 1, 90, undefined, plan);
    expect(p).toContain("action : pousser");
  });

  test("keepStructureFields reporte le geste", () => {
    const scenes: any[] = [{ narration: "a" }];
    keepStructureFields(scenes, [{ temps: "a", ton: "drôle", fait: "f", cause: "c", action: "frapper" }]);
    expect(scenes[0].action).toBe("frapper");
  });

  test("la scène d'une vidéo garde le geste", () => {
    const v: any = sceneForVideo({ narration: "il frappe", action: "frapper" }, { emoji: "🙂" });
    expect(v.action).toBe("frapper");
    const old: any = sceneForVideo({ narration: "il frappe" }, { emoji: "🙂" });
    expect(old.action).toBeUndefined();
  });
});
