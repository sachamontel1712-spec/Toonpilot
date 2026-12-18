/**
 * Série 24 — préparation de l'essai de bout en bout :
 *   - le prompt du générateur contient le catalogue décors/objets, la fenêtre
 *     de mots de la voix, les titres [TITRE], le plafond 8/5/3 et le genre déduit ;
 *   - le plafond de prénoms est mesuré et signalé ;
 *   - le genre est déduit du prénom / des pronoms du sujet, sans invention.
 * Fournisseur factice uniquement : aucun réseau, aucune clé.
 */
import { describe, expect, test } from "bun:test";
import { createBudget } from "../budget";
import { getStyle } from "../styles";
import { ACTION_IDS } from "../llm";
import { smallScript, MAX_APPELS } from "../smallScript";
import { plafondPrenoms, plafondsPrenoms } from "../relecture";
import { genreDePersonnage } from "../distribution";

const style = getStyle("roblox");
const ACTIONS = [...ACTION_IDS];

const PHRASE =
  "Sami traverse la classe avec le ballon rouge. Marcel attend près du mur gris et il regarde encore.";
const MOTS_PHRASE = PHRASE.split(/\s+/).filter(Boolean).length;

function planJson(n = 6): string {
  return JSON.stringify({
    objectif: "rapporter le ballon",
    objetCle: "ballon",
    heros: "Sami, veste rouge",
    secondaire: "Lina, casquette bleue",
    central: "Marcel, veste grise",
    scenes: Array.from({ length: n }, (_, i) => ({
      temps: i === 0 ? "a" : i === n - 1 ? "f" : "b",
      lieu: "street",
      heure: "jour",
      action: "marcher",
      obstacle: "Marcel attend",
      fait: i === 0 ? "Sami traverse la classe avec le ballon" : `Sami traverse la rue avec le ballon ${i + 1}`,
      cause: "la règle du quartier",
      qui: "heros",
    })),
  });
}

describe("essai de bout en bout — prompt et contrôles", () => {
  test("plafond des prénoms : 10 / 6 / 4 pour 18 scènes, au prorata sinon", () => {
    expect(plafondsPrenoms(18)).toEqual({ heros: 10, secondaire: 6, central: 4 });
    expect(plafondsPrenoms(6)).toEqual({ heros: 3, secondaire: 2, central: 1 });
    const dist = {
      heros: { nom: "Sami" },
      secondaire: { nom: "Lina" },
      central: { nom: "Marcel" },
    };
    const scenes = Array.from({ length: 18 }, () => ({ narration: "Sami regarde le ballon rouge." }));
    const pl = plafondPrenoms(scenes, dist);
    expect(pl.counts.heros).toBe(18);
    expect(pl.caps.heros).toBe(10);
    expect(pl.ok).toBe(false);
    expect(pl.avertissements.some((a) => a.includes("Sami") && a.includes("plafond 10"))).toBe(true);
  });

  test("le prompt contient catalogue, fenêtre de mots, [TITRE], plafond et genre déduit", async () => {
    const prompts: string[] = [];
    const ask = async (prompt: string) => {
      prompts.push(prompt);
      if (prompt.startsWith("Tu prépares un film")) return planJson(6);
      if (prompt.startsWith("Tu réécris UNE scène")) return JSON.stringify({ narration: PHRASE });
      return JSON.stringify({ narration: PHRASE, titre: "TRAVERSE LA CLASSE" });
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
      actions: ACTIONS,
      seed: 2,
    });
    expect(MOTS_PHRASE).toBeGreaterThanOrEqual(15);
    expect(MAX_APPELS).toBe(34);
    const plan = prompts.find((p) => p.startsWith("Tu prépares un film")) || "";
    expect(plan).toContain("DÉCORS (choisis un identifiant, rien d'autre)");
    expect(plan).toContain("OBJETS DESSINABLES (choisis un identifiant de la liste, rien d'autre)");
    expect(plan).toContain("ballon");
    expect(plan).toContain("FENÊTRE DE MOTS : 6 scènes, 362–396 mots");
    expect(plan).toContain("PLAFOND DES PRÉNOMS (tout le film) : héros ≤ 3, secondaire ≤ 2, central ≤ 1 mentions");
    expect(plan).toContain("GENRE DÉDUIT : déduis le genre de chaque personnage");
    const scene = prompts.find((p) => p.startsWith("Tu écris UNE scène")) || "";
    expect(scene).toContain("FENÊTRE DU FILM : 362–396 mots");
    expect(scene).toContain("PLAFOND DES PRÉNOMS : héros ≤ 3, secondaire ≤ 2, central ≤ 1 mentions");
    expect(scene).toContain("GENRE DÉDUIT : respecte le genre indiqué dans la DISTRIBUTION FIXE");
    expect(scene).toContain("[TITRE]");
    expect(scene).toContain("MAJUSCULES");
    expect(script.scenes.length).toBe(6);
  });

  test("genre déduit du prénom, des pronoms et des accords du sujet", () => {
    expect(genreDePersonnage("Sami", "", "Sami traverse la cour.", ["Lina", "Marcel"])).toBe("m");
    expect(genreDePersonnage("Lina", "", "Lina attend son frère.", ["Sami", "Marcel"])).toBe("f");
    expect(genreDePersonnage("Marcel", "", "Marcel arrive et il regarde le mur.", ["Sami", "Lina"])).toBe("m");
    expect(genreDePersonnage("Camille", "", "Camille arrive.", [])).toBe("neutre");
  });
});
