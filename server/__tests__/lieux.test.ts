import { describe, expect, test } from "bun:test";
import { DECOR_IDS, actKey, buildOneShotPrompt, buildPlanPrompt, groupKey, hourKey, keepStructureFields, planFromRaw, providerDown } from "../llm";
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

describe("plan : décor, heure et objet", () => {
  test("le prompt du plan donne la liste réelle des décors", () => {
    const p = buildPlanPrompt("Chaque mois, quelqu'un du quartier revient.", style, "fr", 18);
    expect(p).toContain("objetCle");
    for (const id of DECOR_IDS) expect(p).toContain(id);
    expect(p).toContain("heure");
    expect(p).toContain("aube");
    expect(p).toContain("nuit");
    expect(p).toContain("qui");
    expect(p).toContain("fin");
  });

  test("le prompt du scénariste reprend l'objet et le décor de chaque scène", () => {
    const plan: StoryPlan = {
      objectif: "poser le vélo devant la porte",
      objetCle: "velo",
      outline: [
        { temps: "a", ton: "drôle", fait: "Marcel revient", cause: "la règle", lieu: "street", heure: "nuit", qui: "revenant" },
        { temps: "f", ton: "tendre", fait: "Lila roule", cause: "il est parti", lieu: "street", heure: "jour", qui: "heros", fin: true },
      ],
    };
    const p = buildOneShotPrompt("sujet", style, "fr", 2, 90, undefined, plan);
    expect(p).toContain("velo");
    expect(p).toContain("décor : street");
    expect(p).toContain("heure : nuit");
    expect(p).toContain("image de fin");
  });

  test("un plan d'avant (sans ces champs) reste lisible et ne jette pas", () => {
    const plan = planFromRaw({
      element: "le vélo",
      accroche: "quelqu'un revient",
      scenes: [{ temps: "a", ton: "drôle", fait: "il revient", cause: "la règle" }],
    });
    expect(plan.outline?.[0].lieu).toBe("");
    expect(plan.outline?.[0].heure).toBe("");
    expect(plan.objetCle).toBe("");
    const empty = planFromRaw({});
    expect(empty.outline).toEqual([]);
  });

  test("le parseur garde lieu, heure, objet, qui et fin", () => {
    const plan = planFromRaw({
      objetCle: "vélo",
      scenes: [
        { temps: "a", ton: "drôle", fait: "il revient", cause: "la règle", lieu: "atelier", heure: "nuit", qui: "revenant", objet: "velo", fin: true },
      ],
    });
    const s = plan.outline?.[0] as any;
    expect(plan.objetCle).toBe("velo");
    expect(s.lieu).toBe("workshop");
    expect(s.heure).toBe("nuit");
    expect(s.qui).toBe("revenant");
    expect(s.objet).toBe("velo");
    expect(s.fin).toBe(true);
  });

  test("les identifiants sont traduits et bornés", () => {
    expect(groupKey("Atelier")).toBe("workshop");
    expect(groupKey("la vitrine du magasin")).toBe("shop");
    expect(groupKey("sur la lune")).toBe("");
    expect(hourKey("deux heures du matin")).toBe("nuit");
    expect(hourKey("à six heures")).toBe("aube");
    expect(hourKey("le matin")).toBe("jour");
    expect(hourKey("n'importe quoi")).toBe("");
    expect(actKey("revenant")).toBe("revenant");
    expect(actKey("un chat")).toBe("");
  });

  test("keepStructureFields reporte aussi le décor, l'heure et l'objet", () => {
    const scenes: any[] = [{ narration: "a" }, { narration: "b" }];
    keepStructureFields(scenes, [
      { temps: "a", ton: "drôle", fait: "f", cause: "c", lieu: "street", heure: "nuit", objet: "velo", qui: "heros", fin: false },
    ]);
    expect(scenes[0].lieu).toBe("street");
    expect(scenes[0].heure).toBe("nuit");
    expect(scenes[0].objet).toBe("velo");
    expect(scenes[1].lieu).toBeUndefined();
  });

  test("la scène d'une vidéo garde le décor, l'heure et l'objet", () => {
    const v: any = sceneForVideo(
      { narration: "il roule", text: "VELO", lieu: "street", heure: "jour", objet: "velo", qui: "heros", fin: true },
      { emoji: "🙂" },
    );
    expect(v.lieu).toBe("street");
    expect(v.heure).toBe("jour");
    expect(v.objet).toBe("velo");
    expect(v.qui).toBe("heros");
    expect(v.fin).toBe(true);
    const old: any = sceneForVideo({ narration: "il roule" }, { emoji: "🙂" });
    expect(old.fin).toBeUndefined();
  });
});

describe("fournisseur injoignable", () => {
  test("le message est clair et porte un code", () => {
    const e = providerDown(new Error("The operation was aborted due to timeout"));
    expect(e.message).toContain("Fournisseur injoignable");
    expect(e.message).toContain("timeout");
    expect((e as any).code).toBe("PROVIDER_DOWN");
    const bare = providerDown();
    expect(bare.message).toContain("Fournisseur injoignable");
  });
});
