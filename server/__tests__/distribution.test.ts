import { prenomsCites } from "../distribution";
/**
 * La distribution fixe : trois noms, trois rôles, aucun prénom inventé en
 * route, et le héros qui tient le film. Fournisseur factice : aucun réseau.
 */
import { describe, expect, test } from "bun:test";
import { smallScript, tempsFor } from "../smallScript";
import { createBudget } from "../budget";
import { getStyle } from "../styles";
import { ACTION_IDS } from "../llm";
import { SET_IDS_SERVER } from "../decors";
import { lireDistribution, nomsInconnus, nommeHeros, partHeros, roleChange, type Distribution } from "../distribution";

const style = getStyle("roblox");
const ACTIONS = [...ACTION_IDS];

const DIST = lireDistribution({
  heros: "Marc, une cicatrice au sourcil",
  secondaire: "Léo, une veste usée",
  central: "le soleil, une corde tendue",
})!;

function planJson(n = 6): string {
  return JSON.stringify({
    objectif: "gagner le tir à la corde",
    objetCle: "corde",
    heros: "Marc, une cicatrice au sourcil",
    secondaire: "Léo, une veste usée",
    central: "le soleil, une corde tendue",
    scenes: Array.from({ length: n }, (_, i) => ({
      temps: tempsFor(i, n),
      lieu: SET_IDS_SERVER[i % SET_IDS_SERVER.length],
      heure: "jour",
      action: ACTIONS[i % ACTIONS.length],
      fait: `le fait ${i + 1} de la scène`,
      qui: "heros",
    })),
  });
}

function modele(scene: (i: number) => string, n = 6) {
  let plan = 0;
  const ask = async (prompt: string) => {
    if (prompt.includes("DÉCORS (choisis")) {
      plan += 1;
      return planJson(n);
    }
    return scene(Number((prompt.match(/SCÈNE : (\d+) sur/) || [])[1] || 1));
  };
  return { ask, appelsPlan: () => plan };
}

async function genere(scene: (i: number) => string, n = 6) {
  const { ask } = modele(scene, n);
  return smallScript({
    topic: "Dans cette ville, le soleil se gagne au tir à la corde",
    lang: "fr",
    style,
    sceneCount: n,
    targetSeconds: 90,
    budget: createBudget(120_000),
    ask,
    actions: ACTIONS,
    seed: 7,
  });
}

describe("la distribution lue dans le plan", () => {
  test("trois noms et trois rôles", () => {
    expect(DIST.heros.nom).toBe("Marc");
    expect(DIST.secondaire.nom).toBe("Léo");
    expect(DIST.central.nom).toBe("le");
  });

  test("un rôle manquant ou deux fois le même nom : refus", () => {
    expect(lireDistribution({ heros: "Marc", secondaire: "Léo" })).toBe(null);
    expect(lireDistribution({ heros: "Marc", secondaire: "Marc", central: "le soleil" })).toBe(null);
  });

  test("un prénom hors distribution est vu", () => {
    expect(nomsInconnus("Kevin pousse la corde avec Marc.", DIST)).toContain("Kevin");
    expect(nomsInconnus("Marc pousse la corde avec Léo.", DIST)).toEqual([]);
  });

  test("le héros nommé, et sa part dans le film", () => {
    expect(nommeHeros("Marc pousse la corde.", DIST)).toBe(true);
    expect(nommeHeros("Léo pousse la corde.", DIST)).toBe(false);
    expect(partHeros(["Marc pousse.", "Marc tire.", "Léo tire."], DIST)).toBeCloseTo(2 / 3, 5);
  });

  test("un rôle joué par un autre prénom est signalé", () => {
    expect(roleChange("Léo pousse la corde.", "heros", DIST)).toContain("Marc");
    expect(roleChange("Marc pousse la corde.", "heros", DIST)).toBe(null);
  });
});

describe("la distribution dans les scènes", () => {
  test("un prénom inconnu fait refuser la scène et elle reste fragile", async () => {
    const script = await genere(() => JSON.stringify({ narration: "Kevin pousse la corde devant Marc, un sourire aux lèvres.", text: "KEVIN" }));
    const fautives = script.scenes.filter((s: any) => (s.problems || []).some((p: string) => /absent de la distribution/i.test(p)));
    expect(fautives.length).toBeGreaterThan(0);
  });

  test("une scène qui ne nomme pas le héros est relancée, puis signalée", async () => {
    const script = await genere((i) =>
      JSON.stringify({ narration: i === 1 ? "Marc pousse la corde sur la place du marché." : "Léo pousse la corde sur la place du marché.", text: "CORDE" }),
    );
    const sansHeros = script.scenes.filter((s: any) => (s.problems || []).some((p: string) => /Nomme le héros/.test(p)));
    expect(sansHeros.length).toBeGreaterThan(0);
    const derniere = script.scenes[script.scenes.length - 1] as any;
    expect((derniere.problems || []).join(" ")).toMatch(/70 %/);
  });

  test("un film qui nomme le héros partout ne porte pas ce défaut", async () => {
    const script = await genere(() => JSON.stringify({ narration: "Marc pousse la corde devant Léo, sans un regard pour le soleil.", text: "CORDE" }));
    const problemes = script.scenes.flatMap((s: any) => s.problems || []);
    expect(problemes.filter((p: string) => /Nomme le héros|70 %/.test(p))).toEqual([]);
  });

  test("le script garde sa distribution", async () => {
    const script = await genere(() => JSON.stringify({ narration: "Marc pousse la corde devant Léo, sans un regard pour le soleil.", text: "CORDE" }));
    expect((script as any).distribution?.heros?.nom).toBe("Marc");
  });

describe("H3 : prenomsCites limité à la distribution", () => {
  test("Sa, Aucun, Il, Elle et un mot en tête de phrase hors distribution ne comptent jamais", () => {
    expect(prenomsCites("Sa part sans bruit. Aucun ne bouge. Il monte. Elle rit. Soudain tout change.", ["Sami", "Lila"])).toEqual([]);
    expect(prenomsCites("Sa part sans bruit. Aucun ne bouge. Marc attend. Il écoute. Elle monte.", ["Marc"])).toEqual(["Marc"]);
    expect(prenomsCites("Marc attend. Lila monte. Un chien court.", ["Marc", "Lila"])).toEqual(["Marc", "Lila"]);
  });
});
});
