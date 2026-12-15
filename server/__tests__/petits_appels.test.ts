/**
 * Les petits appels : un plan court, puis une scène à la fois, contrôlée en
 * code. Seule la scène fautive est réécrite, deux essais au maximum, et une
 * scène irrécupérable ne bloque pas les autres. Aucun réseau : `ask` est injecté.
 */
import { describe, expect, test } from "bun:test";
import { MAX_APPELS, smallScript, tempsFor } from "../smallScript";
import { createBudget } from "../budget";
import { getStyle } from "../styles";
import { ACTION_IDS } from "../llm";
import { decorPhrase, SET_IDS_SERVER } from "../decors";

const style = getStyle("roblox");
const ACTIONS = [...ACTION_IDS];
/** Le geste écrit, par verbe du moteur : le plan et la phrase disent la même chose. */
const GESTES: Record<string, string> = {
  reparer: "répare",
  pousser: "pousse",
  frapper: "frappe",
  rouler: "roule sur",
  courir: "court vers",
  barriere: "lève la barrière de",
  poser: "pose",
  donner: "donne",
  appeler: "appelle",
  parler: "parle de",
  montrer: "montre",
  emmener: "emmène",
  regarder: "regarde",
  marcher: "traverse",
};
const OBJETS = ["vélo", "roue", "caisse", "corde", "seau", "panier", "carton", "pneu", "chiffon", "bidon", "crochet", "maillet", "thermos", "carnet", "coussin", "tabouret", "bocal", "paquet"];
/** Débuts de deuxième phrase tous différents (règle : pas plus de deux fois). */
const VERBES2 = ["clignote", "grince", "tremble", "résonne", "craque", "vibre", "tinte", "sonne", "glisse", "bascule", "penche", "brille", "scintille", "tourne", "recule", "avance", "s'ouvre", "se ferme"];
/** Adjectifs tous différents en fin de deuxième phrase (aucun groupe répété). */
const ADJ2 = ["sèches", "vertes", "rondes", "plates", "carrées", "trouées", "peintes", "usées", "neuves", "anciennes", "froides", "chaudes", "larges", "fines", "nombreuses", "serrées", "lisses", "rugueuses"];
/** Nombres en toutes lettres : un chiffre disparaît au contrôle des 4 mots. */
const NUM2 = ["un", "deux", "trois", "quatre", "cinq", "six", "sept", "huit", "neuf", "dix", "onze", "douze", "treize", "quatorze", "quinze", "seize", "dix-sept", "dix-huit"];

/** Le plan que rendrait un petit modèle : 18 scènes, décors et verbes réels. */
function planJson(n = 18): string {
  const scenes = Array.from({ length: n }, (_, i) => ({
    temps: tempsFor(i, n),
    lieu: SET_IDS_SERVER[i % SET_IDS_SERVER.length],
    heure: i < 10 ? "jour" : "nuit",
    action: ACTIONS[i % ACTIONS.length],
    // Le plan écrit lui-même le geste et l'obstacle : aucun objet étranger.
    fait: `Sami ${GESTES[ACTIONS[i % ACTIONS.length]]} le ${OBJETS[i % OBJETS.length]} ${i + 1}`,
    obstacle: `Marcel regarde ${decorPhrase(SET_IDS_SERVER[i % SET_IDS_SERVER.length])} pendant ${i + 3} minutes`,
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
// Seuls les noms de la distribution parlent : un prénom hors liste serait
// refusé, et le héros (Sami) comme le revenant (Marcel) doivent être nommés.
// Chaque scène a son verbe et son objet : aucun groupe de quatre mots ne
// revient plus de deux fois, donc le contrôle des répétitions ne relance rien.
const bonneScene = (i: number, n = 18) =>
  i === n - 1
    ? // La chute : 12 mots au plus, un mot du sujet, aucun nom nouveau.
      JSON.stringify({ narration: "Sami roule sur le vélo du quartier. Les morts restent chez eux.", text: "VÉLO RENDU" })
    : JSON.stringify({
        narration: `Sami ${GESTES[ACTIONS[i % ACTIONS.length]]} le ${OBJETS[i % OBJETS.length]} ${NUM2[(i + 1) % NUM2.length]} devant ${decorPhrase(SET_IDS_SERVER[i % SET_IDS_SERVER.length])} aujourd'hui. Le numéro ${NUM2[(i + 1) % NUM2.length]} ${VERBES2[i % VERBES2.length]} près du mur ${NUM2[(i + 1) % NUM2.length]} pendant ${NUM2[(i + 4) % NUM2.length]} minutes ${ADJ2[i % ADJ2.length]}.`,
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
    return bonneScene(idx, n);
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
    // 18 scènes ; en plus, au plus 6 appels de durée, 18 d'étoffement, la chute
    // dédiée et 3 appels de relecture.
    expect(c.total).toBeGreaterThanOrEqual(1 + 18);
    expect(c.total).toBeLessThanOrEqual(MAX_APPELS);
    expect((script as any).stats.calls).toBe(c.total);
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
    expect(c.total).toBeGreaterThanOrEqual(1 + 18 + 1);
    expect(c.total).toBeLessThanOrEqual(MAX_APPELS);
    expect((script as any).stats.regenerated).toBe(1);
    expect(script.scenes[4].fragile).toBeUndefined();
  });

  test("deux essais au maximum, puis arrêt clair : jamais de phrase-type", async () => {
    const { ask, c } = fauxModele({ failScene: (i) => (i === 9 ? "Non." : null) });
    await expect(
      smallScript({
        topic: "Chaque mois, pendant 24 h, quelqu'un du quartier revient des morts.",
        lang: "fr",
        style,
        sceneCount: 18,
        targetSeconds: 90,
        budget: createBudget(150_000),
        ask,
        actions: ACTIONS,
        seed: 7,
      }),
    ).rejects.toThrow(/SCENE_SANS_PHRASE/);
    expect(c.scenes[9]).toBe(2); // deux essais, pas plus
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
