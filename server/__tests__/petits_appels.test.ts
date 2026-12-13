/**
 * Les petits appels : un plan court, puis une scène à la fois, contrôlée en
 * code. Seule la scène fautive est réécrite, deux essais au maximum, et une
 * scène irrécupérable ne bloque pas les autres. Aucun réseau : `ask` est injecté.
 */
import { describe, expect, test } from "bun:test";
import { smallScript, tempsFor } from "../smallScript";
import { createBudget } from "../budget";
import { getStyle } from "../styles";
import { ACTION_IDS } from "../llm";
import { SET_IDS_SERVER } from "../decors";

const style = getStyle("roblox");
const ACTIONS = [...ACTION_IDS];

/** Le plan que rendrait un petit modèle : 18 scènes, décors et verbes réels. */
function planJson(n = 18): string {
  const scenes = Array.from({ length: n }, (_, i) => ({
    temps: tempsFor(i, n),
    lieu: SET_IDS_SERVER[i % SET_IDS_SERVER.length],
    heure: i < 10 ? "jour" : "nuit",
    action: ACTIONS[i % ACTIONS.length],
  }));
  return JSON.stringify({
    objectif: "rendre le vélo réparé à la petite voisine",
    objetCle: "velo",
    revenant: "Marcel, veste bleue",
    heros: "Sami, tee-shirt orange",
    scenes,
  });
}

/**
 * Une scène valable : elle reprend le mot « vélo », donc le lien tient. Le
 * début change à chaque scène : deux scènes qui commencent par les mêmes mots
 * sont refusées par le contrôle (règle 3 bis), et un faux modèle qui les répète
 * ferait échouer les compteurs d'appels.
 */
const DEBUTS = [
  "Marcel pousse le vélo rouge",
  "Sami bloque la roue du vélo",
  "La gardienne attrape le vélo",
  "L'enfant montre le vélo au facteur",
  "Le voisin cache le vélo derrière la caisse",
];
const bonneScene = (i: number) =>
  JSON.stringify({
    narration: `${DEBUTS[i % DEBUTS.length]} devant la vitrine et compte les minutes qui restent avant la fermeture de la rue numéro ${i + 1}.`,
    text: "VÉLO ROUGE",
  });

type Compteur = { plan: number; scenes: number[]; total: number };

function fauxModele(opts: { failScene?: (i: number, essai: number) => string | null; n?: number } = {}) {
  const n = opts.n ?? 18;
  const c: Compteur = { plan: 0, scenes: Array.from({ length: n }, () => 0), total: 0 };
  const ask = async (prompt: string) => {
    c.total++;
    if (prompt.includes("DÉCORS (choisis")) {
      c.plan++;
      return planJson(n);
    }
    // la scène est numérotée dans le prompt : le faux modèle compte par scène
    const id = Number(prompt.match(/SCÈNE : (\d+)/)?.[1] || 1);
    const idx = Math.max(0, Math.min(n - 1, id - 1));
    c.scenes[idx]++;
    const bad = opts.failScene?.(idx, c.scenes[idx]) ?? null;
    if (bad !== null) return bad;
    return bonneScene(idx);
  };
  return { ask, c };
}

describe("petits appels", () => {
  test("un appel de plan, puis un appel par scène", async () => {
    const { ask, c } = fauxModele();
    const script = await smallScript({
      topic: "Chaque mois, pendant 24 h, quelqu'un du quartier revient des morts.",
      lang: "fr",
      style,
      sceneCount: 18,
      targetSeconds: 90,
      budget: createBudget(150_000),
      ask,
      actions: ACTIONS,
      seed: 7,
    });
    expect(c.plan).toBe(1);
    expect(script.scenes.length).toBe(18);
    expect(c.total).toBe(1 + 18);
    expect((script as any).stats.calls).toBe(19);
    expect((script as any).stats.regenerated).toBe(0);
    expect(script.scenes.at(-1)?.fin).toBe(true);
  });

  test("une scène refusée est réécrite SEULE (pas les autres)", async () => {
    const { ask, c } = fauxModele({ failScene: (i, essai) => (i === 4 && essai === 1 ? "Trop court." : null) });
    const script = await smallScript({
      topic: "Chaque mois, pendant 24 h, quelqu'un du quartier revient des morts.",
      lang: "fr",
      style,
      sceneCount: 18,
      targetSeconds: 90,
      budget: createBudget(150_000),
      ask,
      actions: ACTIONS,
      seed: 7,
    });
    expect(c.scenes[4]).toBe(2);
    expect(c.total).toBe(1 + 18 + 1);
    expect((script as any).stats.regenerated).toBe(1);
    expect(script.scenes[4].fragile).toBeUndefined();
  });

  test("deux essais au maximum, une scène irrécupérable ne bloque pas les autres", async () => {
    const { ask, c } = fauxModele({ failScene: (i) => (i === 9 ? "Non." : null) });
    const script = await smallScript({
      topic: "Chaque mois, pendant 24 h, quelqu'un du quartier revient des morts.",
      lang: "fr",
      style,
      sceneCount: 18,
      targetSeconds: 90,
      budget: createBudget(150_000),
      ask,
      actions: ACTIONS,
      seed: 7,
    });
    expect(c.scenes[9]).toBe(2); // deux essais, pas plus
    expect(script.scenes.length).toBe(18); // les 17 autres sont écrites
    expect(script.scenes[9].fragile).toBe(true);
    expect(script.scenes[9].problems?.length).toBeGreaterThan(0);
  });

  test("lieux, actions et heures rendus sont ceux du moteur", async () => {
    const { ask } = fauxModele({ n: 12 });
    const script = await smallScript({
      topic: "Chaque mois, pendant 24 h, quelqu'un du quartier revient des morts.",
      lang: "fr",
      style,
      sceneCount: 12,
      targetSeconds: 90,
      budget: createBudget(150_000),
      ask,
      actions: ACTIONS,
      seed: 3,
    });
    for (const s of script.scenes) {
      expect(SET_IDS_SERVER).toContain(String(s.lieu));
      expect(ACTIONS).toContain(String(s.action));
      expect(["aube", "jour", "soir", "nuit"]).toContain(String(s.heure));
      expect(["a", "b", "c", "d", "e", "f"]).toContain(String(s.temps));
      expect(s.text.split(" ").length).toBeLessThanOrEqual(3);
    }
    // les six temps sont tous joués, et f ferme le film
    const temps = new Set(script.scenes.map((s) => s.temps));
    expect([...temps].sort().join("")).toBe("abcdef");
    expect(script.scenes.at(-1)?.temps).toBe("f");
  });

  test("le budget arrête la création : jamais un dépassement", async () => {
    const budget = createBudget(5_000);
    const slow = async () => {
      await Bun.sleep(2_400);
      return planJson(18);
    };
    let err: any = null;
    try {
      await smallScript({
        topic: "Sujet de test",
        lang: "fr",
        style,
        sceneCount: 18,
        targetSeconds: 90,
        budget,
        ask: slow,
        actions: ACTIONS,
        seed: 1,
      });
    } catch (e) {
      err = e;
    }
    expect(err).not.toBeNull();
    expect(err.code).toBe("BUDGET_EXCEEDED");
    expect(budget.remainingMs).toBeLessThan(5_000);
  });

  test("découpage des six temps : 18 scènes donnent aabbbbbcccdddddeef", () => {
    expect(Array.from({ length: 18 }, (_, i) => tempsFor(i, 18)).join("")).toBe("aabbbbbcccdddddeef");
  });
});
