import { describe, expect, it } from "bun:test";
import {
  buildOneShotPrompt,
  buildPlanPrompt,
  buildSensePrompt,
  parseSense,
  planFromRaw,
  reviewSense,
  type Script,
} from "../llm";

const style = {
  name: "Toon",
  tagline: "dessins simples",
  tone: "drôle",
  nicheTags: ["#toon"],
  emojis: ["🎬"],
} as any;

function scene(n: number, extra: Record<string, unknown> = {}) {
  return {
    narration: `Scène ${n} : le revenant avance vers son objectif dans le quartier.`,
    text: "AVANCE",
    emoji: "🎬",
    mood: "neutral",
    temps: "abcdef"[Math.min(5, Math.floor(n / 4))],
    ton: n % 2 ? "drôle" : "tendre",
    fait: `fait ${n}`,
    cause: `cause ${n}`,
    ...extra,
  };
}

function script(n = 6): Script {
  return {
    title: "Le revenant du quartier",
    hook: "Chaque mois, quelqu'un revient.",
    caption: "question",
    hashtags: ["#toon"],
    scenes: Array.from({ length: n }, (_, i) => scene(i + 1)),
    source: "ai",
    provider: "free",
    targetSeconds: 90,
    estimatedSeconds: 90,
    algoScore: 0,
    agents: [],
  } as any;
}

describe("plan avec objectif et obstacle", () => {
  it("demande un objectif, un obstacle par scène et donne des exemples", () => {
    const p = buildPlanPrompt("Chaque mois, quelqu'un du quartier revient des morts.", style, "fr", 18);
    expect(p).toContain("objectif");
    expect(p).toContain("obstacle");
    // les exemples « objectif → obstacle → réaction » sont là
    expect(p).toContain("rendre un vélo réparé");
    expect(p).toContain("le nouveau gérant le prend pour un voleur");
    // les interdictions sont écrites noir sur blanc
    expect(p).toContain("handicap");
    expect(p).toContain("pantoufles à trois pommes");
    expect(p).toContain("fauteuil roulant");
  });

  it("garde l'obstacle quand le plan en donne un", () => {
    const plan = planFromRaw({
      accroche: "Chaque mois, quelqu'un revient.",
      objectif: "rendre le vélo réparé à Lila",
      scenes: [
        { temps: "a", ton: "drôle", fait: "il arrive devant l'atelier", obstacle: "la porte est fermée", cause: "il revient" },
      ],
    });
    expect(plan.objectif).toBe("rendre le vélo réparé à Lila");
    expect(plan.outline?.[0].obstacle).toBe("la porte est fermée");
  });

  it("lit un plan d'avant, sans objectif ni obstacle, sans rien casser", () => {
    const plan = planFromRaw({ accroche: "Chaque mois, quelqu'un revient.", scenes: [{ temps: "a", ton: "drôle", fait: "il arrive", cause: "il revient" }] });
    expect(plan.objectif).toBe("");
    expect(plan.outline?.length).toBe(1);
    expect(plan.outline?.[0].obstacle).toBe("");
  });

  it("ne jette pas sur une réponse vide", () => {
    const plan = planFromRaw(null);
    expect(plan.objectif).toBe("");
    expect(plan.outline).toEqual([]);
  });

  it("le scénariste voit l'objectif et l'obstacle de chaque scène", () => {
    const plan = planFromRaw({
      accroche: "Chaque mois, quelqu'un revient.",
      objectif: "rendre le vélo réparé à Lila",
      scenes: [
        { temps: "a", ton: "drôle", fait: "il arrive devant l'atelier", obstacle: "la porte est fermée", cause: "il revient" },
        { temps: "b", ton: "tendre", fait: "il cherche le vélo", obstacle: "le stock est vendu", cause: "la porte est fermée" },
      ],
    });
    const prompt = buildOneShotPrompt("Chaque mois, quelqu'un revient.", style, "fr", 2, 10, undefined, plan);
    expect(prompt).toContain("objectif");
    expect(prompt).toContain("rendre le vélo réparé à Lila");
    expect(prompt).toContain("obstacle : la porte est fermée");
    expect(prompt).toContain("handicap");
  });
});

describe("relecteur de sens", () => {
  it("lit un rapport qui dit « non » et garde les numéros de scènes", () => {
    const r = parseSense({
      objectif: "rendre le vélo",
      scenes: [
        { n: 1, veut: "entrer", arrive: "la porte est fermée", suite: "il arrive", clair: "oui" },
        { n: 2, veut: "rien", arrive: "un gag", suite: "aucune", clair: "non" },
      ],
      faibles: [3],
    });
    expect(r.faibles).toEqual([2, 3]);
    expect(r.scenes[1].clair).toBe(false);
  });

  it("ne jette pas sur un rapport illisible", () => {
    expect(parseSense(null).faibles).toEqual([]);
    expect(parseSense("oui").faibles).toEqual([]);
  });

  it("demande, scène par scène, ce que veut le revenant et la suite logique", () => {
    const p = buildSensePrompt(script(3), { objectif: "rendre le vélo" }, "fr");
    expect(p).toContain("veut");
    expect(p).toContain("arrive");
    expect(p).toContain("suite");
    expect(p).toContain("rendre le vélo");
  });

  it("réécrit seulement les scènes incomprises et garde la structure", async () => {
    const s = script(6);
    const answers = [
      JSON.stringify({ objectif: "rendre le vélo", scenes: [], faibles: [3] }),
      JSON.stringify({
        title: "Le revenant du quartier",
        scenes: s.scenes.map((x, i) =>
          i === 2
            ? { narration: "Il secoue la grille de l'atelier fermé et le nouveau gérant appelle la mairie.", text: "FERMÉ", emoji: "🔒", mood: "shock" }
            : { narration: x.narration, text: x.text, emoji: x.emoji, mood: x.mood },
        ),
      }),
      JSON.stringify({ objectif: "rendre le vélo", scenes: [], faibles: [] }),
    ];
    let calls = 0;
    const out = await reviewSense({
      script: s,
      plan: { objectif: "rendre le vélo" },
      lang: "fr",
      llm: { provider: "free", apiKey: "", model: "", ollamaUrl: "" },
      call: async () => answers[Math.min(calls++, answers.length - 1)],
    });
    expect(out.relances).toBe(1);
    expect(out.faibles).toEqual([]);
    expect(out.script.scenes[2].narration).toContain("secoue la grille");
    expect(out.script.scenes[2].temps).toBe(s.scenes[2].temps);
    expect(out.script.scenes[2].fait).toBe(s.scenes[2].fait);
    expect(out.script.scenes[0].narration).toBe(s.scenes[0].narration);
  });

  it("garde le script quand le relecteur tombe en panne", async () => {
    const s = script(6);
    const before = s.scenes.map((x) => x.narration);
    const out = await reviewSense({
      script: s,
      lang: "fr",
      llm: { provider: "free", apiKey: "", model: "", ollamaUrl: "" },
      call: async () => {
        throw new Error("IA gratuite : une seule génération toutes les 45 s");
      },
    });
    expect(out.script.scenes.map((x) => x.narration)).toEqual(before);
    expect(out.relances).toBe(0);
  });

  it("ne relance jamais plus de deux fois", async () => {
    let calls = 0;
    const out = await reviewSense({
      script: script(6),
      lang: "fr",
      llm: { provider: "free", apiKey: "", model: "", ollamaUrl: "" },
      call: async () => {
        calls++;
        if (calls % 2 === 1) return JSON.stringify({ scenes: [], faibles: [1] });
        return JSON.stringify({ scenes: [{ narration: "Une autre scène qui montre l'obstacle du moment." }] });
      },
    });
    expect(out.relances).toBeLessThanOrEqual(2);
    expect(calls).toBeLessThanOrEqual(5);
  });
});
