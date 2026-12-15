import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { parseImportedScript } from "../importScript";
import { distributionDuTexte } from "../distribution";
import { avecGenres, sujetDeScene } from "../../web/js/casting.js";
import { plafondPrenoms } from "../relecture";
import { smallScript, tempsFor } from "../smallScript";
import { createBudget } from "../budget";
import { getStyle } from "../styles";
import { ACTION_IDS } from "../llm";
import { SET_IDS_SERVER } from "../decors";

describe("histoires 16 : prénoms et A5_v3", () => {
  const texte = readFileSync("C:/Montaj/livrables/test_ab/A5_v3.txt", "utf8");
  const script = parseImportedScript(texte);
  const dist: any = avecGenres(JSON.parse(JSON.stringify(distributionDuTexte(script.scenes) || {})), script.scenes);
  const mots = script.scenes.reduce((n: number, s: any) => n + String(s.narration || "").split(/\s+/).filter(Boolean).length, 0);

  test("A5_v3 : 18 scènes, 362–396 mots, genres Léo:m Zoé:f Marc:m", () => {
    expect(script.scenes.length).toBe(18);
    expect(mots).toBeGreaterThanOrEqual(362);
    expect(mots).toBeLessThanOrEqual(396);
    expect(dist.heros.nom).toBe("Léo");
    expect(dist.heros.genre).toBe("m");
    expect(dist.secondaire.nom).toBe("Zoé");
    expect(dist.secondaire.genre).toBe("f");
    expect(dist.central.nom).toBe("Marc");
    expect(dist.central.genre).toBe("m");
  });

  test("plafond des prénoms appliqué à A5_v3 (non bloquant)", () => {
    const pl = plafondPrenoms(script.scenes, dist);
    expect(pl.caps.heros).toBeLessThanOrEqual(8);
    expect(pl.counts.heros).toBeLessThanOrEqual(8);
    expect(pl.counts.secondaire).toBeLessThanOrEqual(5);
    expect(pl.counts.central).toBeLessThanOrEqual(3);
    expect(pl.ok).toBe(true);
  });

  test("dépassement : avertissement sans blocage", () => {
    const scenes = Array.from({ length: 18 }, () => ({ narration: "Léo regarde Zoé et Marc." }));
    const pl = plafondPrenoms(scenes, dist);
    expect(pl.ok).toBe(false);
    expect(pl.avertissements.length).toBeGreaterThan(0);
    expect(pl.scenesTropChargees.length).toBeLessThanOrEqual(4);
  });

  test("générateur fake provider : le plafond des prénoms est appliqué (non bloquant)", async () => {
    const style = getStyle("roblox");
    const actions = [...ACTION_IDS];
    const six = 6;
    const plan = JSON.stringify({
      objectif: "monter au dernier étage en disant la vérité",
      objetCle: "ascenseur",
      heros: "Sami, lunettes épaisses",
      secondaire: "Lila, manteau gris",
      central: "Luc, clé rouillée",
      scenes: Array.from({ length: six }, (_, i) => ({
        temps: tempsFor(i, six),
        lieu: SET_IDS_SERVER[i % SET_IDS_SERVER.length],
        heure: "soir",
        action: actions[i % actions.length],
        fait: "Sami avoue sa faute " + (i + 1) + " devant l'ascenseur",
        obstacle: "L'ascenseur refuse de monter malgré la vérité " + (i + 1),
        qui: "heros",
      })),
    });
    // sortie du faux fournisseur : les trois prénoms dans chaque scène
    const TROIS_NOMS = "Sami avoue sa faute devant l'ascenseur bloqué. Lila et Luc notent chaque aveu dans le carnet.";
    const SANS_NOM = "Il avoue sa faute devant l'ascenseur bloqué. Elle et le gardien notent chaque aveu dans le carnet.";
    const relecture = JSON.stringify({
      regle: { ok: true, preuves: [1, 2, 3, 4, 5, 6], motif: "" },
      but: { ok: true, preuves: [1, 4], motif: "" },
      chute: { ok: true, preuves: [6], motif: "" },
      noms: { ok: true, preuves: [1, 3], motif: "" },
    });
    const prompts: string[] = [];
    const ask = async (prompt: string) => {
      prompts.push(prompt);
      if (prompt.includes("DÉCORS (choisis")) return plan;
      if (prompt.startsWith("Réécris UNE scène sans changer son fait ni son lieu.")) return JSON.stringify({ narration: SANS_NOM });
      if (prompt.startsWith("Tu es le relecteur de sens")) return relecture;
      if (prompt.startsWith("Tu réécris UNE scène pour corriger")) return JSON.stringify({ narration: SANS_NOM });
      if (prompt.startsWith("Réécris la dernière scène")) return JSON.stringify({ narration: "Il dit vrai. L'ascenseur monte enfin vers le toit." });
      return JSON.stringify({ narration: TROIS_NOMS, text: "ASCENSEUR" });
    };
    const script: any = await smallScript({
      topic: "Dans cet immeuble, l'ascenseur ne monte que si on dit la vérité.",
      lang: "fr",
      style,
      sceneCount: six,
      targetSeconds: 90,
      budget: createBudget(300_000),
      ask,
      actions,
      seed: 7,
    });
    const rewrites = prompts.filter((p) => p.startsWith("Réécris UNE scène sans changer son fait ni son lieu."));
    expect(rewrites.length).toBeGreaterThan(0);
    expect(rewrites.length).toBeLessThanOrEqual(3);
    const dist6: any = avecGenres(JSON.parse(JSON.stringify(script.distribution || dist)), script.scenes);
    const pl = plafondPrenoms(script.scenes, dist6);
    const alerte = script.scenes.some((sc: any) => (sc.problems || []).some((p: string) => p.includes("Prénom trop répété")));
    // règle NON bloquante : soit les scènes ciblées sont réécrites, soit l'avertissement est posé ; le script reste produit.
    expect(pl.ok || alerte).toBe(true);
    expect(script.scenes.length).toBe(six);
  });

  test("A5_v3 : sujets des gestes corrects avec les pronoms", () => {
    // scène 9 : « Elle regarde le gâteau » -> Zoé (secondaire)
    expect(sujetDeScene(script.scenes[8], dist)).toBe("secondaire");
    // scène 12 : « Elle donne un livre à Léo » -> Zoé (secondaire)
    expect(sujetDeScene(script.scenes[11], dist)).toBe("secondaire");
    // scène 17 : « Elle pose le gâteau » -> Zoé (secondaire)
    expect(sujetDeScene(script.scenes[16], dist)).toBe("secondaire");
    // scène 1 : « Léo arrive » -> héros
    expect(sujetDeScene(script.scenes[0], dist)).toBe("heros");
  });
});
