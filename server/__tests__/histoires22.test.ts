/**
 * Série 22 — généralisation :
 *   1. rythme par voix (Edge 4,21 mots/s ; ElevenLabs George 2,65 mots/s) avec
 *      fournisseur factice (aucun réseau, aucune clé) ;
 *   2. titre [TITRE] par scène, validé par le générateur et l'import ;
 *   3. estimation de durée + alerte quota (> 3 000 caractères) avant la voix.
 */
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { generateScript } from "../llm";
import { createBudget } from "../budget";
import { getStyle } from "../styles";
import { rythmeDepuisVoix, secondesDeMots } from "../agents";
import { smallScript, tempsFor } from "../smallScript";
import { ACTION_IDS } from "../llm";
import { SET_IDS_SERVER } from "../decors";
import { garantirTitre, titreDepuisVerbeLieu, validerTitre } from "../titreScene";
import { checkImportedScript, parseImportedScript } from "../importScript";
import { sceneForVideo } from "../scenePayload";
import { estimationDepuisScenes, messageEstimation } from "../../web/js/estimation.js";

const style = getStyle("roblox");
const ACTIONS = [...ACTION_IDS];

function baseLlm(__call: (prompt: string, timeoutMs: number) => Promise<string>) {
  return {
    provider: "free",
    apiKey: "",
    model: "",
    ollamaUrl: "http://127.0.0.1:11434",
    fallback: { enabled: false, url: "", model: "" },
    compat: { enabled: false, baseUrl: "", model: "", apiKey: "" },
    depannage: false,
    budgetS: 150,
    __call,
    __budget: createBudget(200_000),
  } as any;
}

function planJson(n = 18): string {
  return JSON.stringify({
    objectif: "rapporter le colis rouge",
    objetCle: "colis",
    heros: "Sami, veste rouge",
    secondaire: "Lino, casquette bleue",
    central: "Marcel, veste grise",
    scenes: Array.from({ length: n }, (_, i) => ({
      temps: tempsFor(i, n),
      lieu: SET_IDS_SERVER[i % SET_IDS_SERVER.length],
      heure: "jour",
      action: "marcher",
      fait: `Sami traverse la rue avec le colis rouge ${i + 1}`,
      obstacle: "Marcel attend",
      qui: "heros",
    })),
  });
}

const PHRASE_EDGE =
  "Sami traverse la rue avec le colis rouge. Marcel attend près du mur, puis il regarde encore la porte très loin.";
const PHRASE_ELEVEN = "Sami traverse la rue avec le colis rouge. Marcel attend près du mur.";

function mots(t: string) {
  return t.split(/\s+/).filter(Boolean).length;
}

describe("rythme par voix", () => {
  test("Edge 4,21 mots/s → 362-396 mots ; ElevenLabs George 2,65 mots/s → 225-250 mots", () => {
    const edge = rythmeDepuisVoix("fr-homme");
    expect(edge.motsParSeconde).toBe(4.21);
    expect([edge.minMots, edge.maxMots]).toEqual([362, 396]);
    expect(edge.cibleMots).toBeGreaterThanOrEqual(362);
    expect(edge.cibleMots).toBeLessThanOrEqual(396);
    expect(secondesDeMots(379, edge)).toBe(90);

    const eleven = rythmeDepuisVoix("eleven-npcz");
    expect(eleven.motsParSeconde).toBe(2.65);
    expect([eleven.minMots, eleven.maxMots]).toEqual([225, 250]);
    expect(eleven.cibleMots).toBeGreaterThanOrEqual(225);
    expect(eleven.cibleMots).toBeLessThanOrEqual(250);
    expect(secondesDeMots(239, eleven)).toBe(90);
  });

  test("fournisseur factice, voix Edge : fenêtre 362-396 donnée au modèle, scènes de 21 mots", async () => {
    const prompts: string[] = [];
    const ask = async (prompt: string) => {
      prompts.push(prompt);
      if (prompt.includes("DÉCORS (choisis")) return planJson(18);
      if (prompt.startsWith("Tu réécris UNE scène")) return JSON.stringify({ narration: PHRASE_EDGE });
      return JSON.stringify({ narration: PHRASE_EDGE, titre: "TRAVERSE LA RUE" });
    };
    const script: any = await generateScript({
      topic: "Chaque mois, quelqu'un du quartier revient des morts.",
      style,
      lang: "fr",
      llm: baseLlm(ask),
      targetSeconds: 90,
      voiceId: "fr-homme",
    });
    expect(mots(PHRASE_EDGE)).toBe(21);
    expect(prompts[0]).toContain("362–396 mots");
    expect(prompts[0]).toContain("4.21 mots/s");
    expect(prompts.some((p) => p.includes("FENÊTRE DU FILM : 362–396 mots"))).toBe(true);
    expect(script.scenes.length).toBe(18);
    expect(script.scenes.every((s: any) => validerTitre(s.titre).ok)).toBe(true);
    expect(script.stats.voiceId).toBe("fr-homme");
    expect(script.stats.motsParSeconde).toBe(4.21);
    expect(script.estimatedSeconds).toBe(90);
  });

  test("fournisseur factice, voix ElevenLabs : fenêtre 225-250, scènes de 13 mots, durée 88 s", async () => {
    const prompts: string[] = [];
    const ask = async (prompt: string) => {
      prompts.push(prompt);
      if (prompt.includes("DÉCORS (choisis")) return planJson(18);
      if (prompt.startsWith("Tu réécris UNE scène")) return JSON.stringify({ narration: PHRASE_ELEVEN });
      return JSON.stringify({ narration: PHRASE_ELEVEN, titre: "TRAVERSE LA RUE" });
    };
    const total = mots(PHRASE_ELEVEN) * 18;
    expect(total).toBeGreaterThanOrEqual(225);
    expect(total).toBeLessThanOrEqual(250);
    const script: any = await generateScript({
      topic: "Chaque mois, quelqu'un du quartier revient des morts.",
      style,
      lang: "fr",
      llm: baseLlm(ask),
      targetSeconds: 90,
      voiceId: "eleven-npcz",
    });
    expect(prompts[0]).toContain("225–250 mots");
    expect(prompts[0]).toContain("2.65 mots/s");
    expect(prompts.some((p) => p.includes("9 à 18 mots au total"))).toBe(true);
    expect(script.scenes.length).toBe(18);
    expect(script.scenes.every((s: any) => validerTitre(s.titre).ok)).toBe(true);
    expect(script.stats.voiceId).toBe("eleven-npcz");
    expect(script.stats.motsParSeconde).toBe(2.65);
    expect(script.estimatedSeconds).toBe(Math.round(total / 2.65));
    expect(script.estimatedSeconds).toBeGreaterThanOrEqual(85);
    expect(script.estimatedSeconds).toBeLessThanOrEqual(94);
  });

  test("ElevenLabs hors fenêtre : réécriture ciblée de 3 scènes avec la fenêtre de la voix", async () => {
    const long = "Sami traverse la rue rouge avec Marcel près du vieux mur gris et regarde.";
    expect(mots(long)).toBe(14); // 18 × 14 = 252 mots > 250 : hors fenêtre ElevenLabs
    let reecrit = 0;
    const asks: string[] = [];
    const ask = async (prompt: string) => {
      asks.push(prompt);
      if (prompt.includes("DÉCORS (choisis")) return planJson(18);
      if (prompt.startsWith("Tu réécris UNE scène")) {
        reecrit += 1;
        const m = prompt.match(/SCÈNE (\d+) sur/);
        const variantes = [
          "Sami traverse la rue rouge. Marcel attend le colis rouge.",
          "Lino pousse le colis rouge. Marcel regarde le mur gris.",
          "Marcel ouvre la porte grise. Lino montre le colis rouge.",
        ];
        return JSON.stringify({ narration: variantes[((m ? Number(m[1]) : 1) - 1) % 3] });
      }
      return JSON.stringify({ narration: long, titre: "TRAVERSE LA RUE" });
    };
    const script: any = await smallScript({
      topic: "Chaque mois, quelqu'un du quartier revient des morts.",
      lang: "fr",
      style,
      sceneCount: 18,
      targetSeconds: 90,
      voiceId: "eleven-npcz",
      budget: createBudget(200_000),
      ask,
      actions: ACTIONS,
      seed: 3,
      maxAppels: 40,
    });
    expect(reecrit).toBe(3);
    expect(asks.filter((p) => p.startsWith("Tu réécris UNE scène")).every((p) => p.includes("FENÊTRE : 225–250 mots"))).toBe(true);
    const total = script.scenes.reduce((a: number, s: any) => a + mots(s.narration), 0);
    expect(total).toBeLessThanOrEqual(250);
    expect(script.stats.ajustees).toBe(3);
  });
});

describe("titres par scène", () => {
  test("validerTitre : 4 mots max, majuscules, pas de prénom répété trois fois", () => {
    expect(validerTitre("TRAVERSE LA RUE").ok).toBe(true);
    expect(validerTitre("MARC APPARAÎT ICI").ok).toBe(true);
    expect(validerTitre("TRAVERSE LA GRANDE RUE ROUGE").ok).toBe(false); // 5 mots
    expect(validerTitre("traverse la rue").ok).toBe(false); // minuscules
    const rep = validerTitre("LÉO LÉO LÉO");
    expect(rep.ok).toBe(false);
    expect(rep.problemes.join(" ")).toContain("répété trois fois");
  });

  test("titre manquant : créé depuis le verbe + lieu, non bloquant", () => {
    expect(titreDepuisVerbeLieu("marcher", "street")).toBe("MARCHE DANS LA RUE");
    expect(titreDepuisVerbeLieu("poser", "kitchen")).toBe("POSE DANS LA CUISINE");
    const g = garantirTitre({ action: "frapper", lieu: "hallway" });
    expect(g.cree).toBe(true);
    expect(validerTitre(g.titre).ok).toBe(true);
  });

  test("générateur : un titre fourni invalide est refusé puis corrigé (deux essais)", async () => {
    let retries = 0;
    let vuBlocage = false;
    const ask = async (prompt: string) => {
      if (prompt.includes("DÉCORS (choisis")) return planJson(6);
      if (prompt.startsWith("Tu réécris UNE scène")) return JSON.stringify({ narration: PHRASE_EDGE });
      if (/SCÈNE : 1 sur 6/.test(prompt) && !prompt.includes("Corrige ces défauts")) {
        return JSON.stringify({ narration: PHRASE_EDGE, titre: "marc apparaît" });
      }
      if (/SCÈNE : 1 sur 6/.test(prompt) && prompt.includes("Corrige ces défauts")) {
        retries += 1;
        vuBlocage = prompt.includes("Titre de scène invalide");
        return JSON.stringify({ narration: PHRASE_EDGE, titre: "MARC APPARAÎT" });
      }
      return JSON.stringify({ narration: PHRASE_EDGE, titre: "MARCHE DANS LA RUE" });
    };
    const script: any = await smallScript({
      topic: "Chaque mois, quelqu'un du quartier revient des morts.",
      lang: "fr",
      style,
      sceneCount: 6,
      targetSeconds: 90,
      budget: createBudget(200_000),
      ask,
      actions: ACTIONS,
      seed: 2,
    });
    expect(retries).toBe(1);
    expect(vuBlocage).toBe(true);
    expect(script.scenes[0].titre).toBe("MARC APPARAÎT");
  });

  test("générateur : titre manquant créé depuis verbe + lieu, compté", async () => {
    const ask = async (prompt: string) => {
      if (prompt.includes("DÉCORS (choisis")) return planJson(6);
      if (prompt.startsWith("Tu réécris UNE scène")) return JSON.stringify({ narration: PHRASE_EDGE });
      return JSON.stringify({ narration: PHRASE_EDGE });
    };
    const script: any = await smallScript({
      topic: "Chaque mois, quelqu'un du quartier revient des morts.",
      lang: "fr",
      style,
      sceneCount: 6,
      targetSeconds: 90,
      budget: createBudget(200_000),
      ask,
      actions: ACTIONS,
      seed: 2,
    });
    expect(script.stats.titresCrees).toBe(6);
    expect(script.scenes.every((s: any) => validerTitre(s.titre).ok && s.titre.length > 0)).toBe(true);
  });

  test("import : titres manquants créés, titres invalides normalisés ou recréés, contrôlés", () => {
    const phrase = "Sami traverse la rue rouge avec Marcel près du vieux mur gris et il regarde la porte.";
    expect(mots(phrase)).toBe(17);
    const lignes: string[] = ["SUJET : test", "VOIX : eleven-npcz"];
    for (let i = 0; i < 18; i++) {
      const t = i === 0 ? "" : i === 1 ? " [marc apparaît]" : i === 2 ? " [TROP DE MOTS DANS CE TITRE]" : " [TRAVERSE LA RUE]";
      lignes.push(`${i + 1}. ${phrase}${t} street/nuit marcher`);
    }
    const s = parseImportedScript(lignes.join("\n"));
    expect(s.scenes.length).toBe(18);
    expect(s.voiceId).toBe("eleven-npcz");
    expect(s.scenes.every((sc) => validerTitre(sc.titre).ok)).toBe(true);
    expect(s.titresCrees).toBeGreaterThanOrEqual(2);
    expect(s.titresCorriges).toBeGreaterThanOrEqual(1);
    // 18 × 17 = 306 mots : trop pour ElevenLabs (225-250) et pour Edge.
    const cEleven = checkImportedScript(s, 1);
    expect(cEleven.voiceId).toBe("eleven-npcz");
    expect(cEleven.ok).toBe(false);
    expect(cEleven.problems.some((p) => p.includes("ElevenLabs"))).toBe(true);

    // Script court au bon volume ElevenLabs : accepté avec la voix de l'en-tête.
    const phrase11 = "Sami traverse la rue avec le colis rouge. Marcel attend près du mur.";
    const bon: string[] = ["SUJET : test", "VOIX : eleven-npcz"];
    for (let i = 0; i < 18; i++) bon.push(`${i + 1}. ${phrase11} [TRAVERSE LA RUE] street/nuit marcher`);
    const s2 = parseImportedScript(bon.join("\n"));
    const c2 = checkImportedScript(s2, 1);
    expect(c2.voiceId).toBe("eleven-npcz");
    expect(c2.ok).toBe(true);
    expect(c2.problems).toEqual([]);
    // Le même script contrôlé en Edge est refusé (trop court pour 362-396 mots).
    const cEdge = checkImportedScript(s2, 1, "fr-homme");
    expect(cEdge.ok).toBe(false);
    expect(cEdge.problems.some((p) => p.includes("Durée estimée"))).toBe(true);
  });

  test("import : un titre invalide fourni dans un JSON est bloqué par le contrôle", () => {
    const s = parseImportedScript({
      title: "test",
      scenes: Array.from({ length: 18 }, () => ({
        narration: PHRASE_EDGE,
        temps: "b",
        titre: "OK",
      })),
    });
    // finit normalise/crée : aucun titre vide ne reste.
    expect(s.scenes.every((x) => validerTitre(x.titre).ok)).toBe(true);
    // Le contrôle refuse un titre invalide s'il arrive malgré tout (objet forcé).
    const copie: any = { ...s, scenes: s.scenes.map((x, i) => (i === 0 ? { ...x, titre: "trop de mots dans ce titre" } : x)) };
    const c = checkImportedScript(copie, 1);
    expect(c.ok).toBe(false);
    expect(c.problems.some((p) => p.includes("titre invalide"))).toBe(true);
  });

  test("scenePayload conserve le titre jusqu'à la vidéo", () => {
    const v = sceneForVideo({ narration: "Sami marche.", text: "RUE", titre: "MARCHE DANS LA RUE", action: "marcher" }, style as any);
    expect((v as any).titre).toBe("MARCHE DANS LA RUE");
  });
});

describe("estimation avant voix et alerte quota", () => {
  test("Edge et ElevenLabs : durées estimées différentes pour le même texte", () => {
    const scenes = Array.from({ length: 18 }, () => ({ narration: PHRASE_ELEVEN }));
    const eEl = estimationDepuisScenes(scenes, "eleven-npcz", [], 90);
    const eEd = estimationDepuisScenes(scenes, "fr-homme", [], 90);
    expect(eEl.provider).toBe("eleven");
    expect(eEl.motsParSeconde).toBe(2.65);
    expect(eEd.provider).toBe("edge");
    expect(eEd.motsParSeconde).toBe(4.21);
    expect(eEl.secondes).toBeGreaterThan(eEd.secondes);
    expect(eEl.horsFenetre).toBe(false);
    expect(eEd.horsFenetre).toBe(true);
    expect(messageEstimation(eEl)).toContain("234");
    expect(messageEstimation(eEl)).not.toContain("ALERTE QUOTA");
  });

  test("alerte quota au-delà de 3 000 caractères, avant tout appel de voix", () => {
    const long = "phrase ".repeat(600).trim(); // 4199 caractères
    const e = estimationDepuisScenes([{ narration: long }], "eleven-npcz", [], 90);
    expect(e.caracteres).toBeGreaterThan(3000);
    expect(e.alerteQuota).toBe(true);
    expect(messageEstimation(e)).toContain("ALERTE QUOTA");
    expect(messageEstimation(e)).toContain("3 000");
    // L'écran de création affiche l'estimation et bloque l'alerte avant genVoice.
    const src = readFileSync("C:/Montaj/web/js/views/create.js", "utf8");
    expect(src).toContain("estimationDepuisScenes");
    expect(src).toContain("id=\"estimation-voix\"");
    expect(src).toContain("alerteQuota");
    expect(src).toContain("voiceId: voiceNow()");
  });
});

describe("banc de généralisation — 4 scripts main", () => {
  const banc = [
    ["C1_cafe.txt", /tasse/i, /restaurant/],
    ["C2_cour_ecole.txt", /ballon/i, /cour_ecole/],
    ["C3_parc_revenant.txt", /revenant|Hugo/i, /park/],
    ["C4_cuisine_gateau.txt", /gâteau/i, /kitchen/],
  ] as const;
  for (const [f, objet, lieu] of banc) {
    test(f + " : 18 scènes, 225-250 mots, titres valides, aucun ascenseur", () => {
      const txt = readFileSync("C:/Montaj/livrables/test_ab/" + f, "utf8");
      const s = parseImportedScript(txt);
      const total = s.scenes.reduce((a, x) => a + mots(x.narration), 0);
      expect(s.scenes.length).toBe(18);
      expect(total).toBeGreaterThanOrEqual(225);
      expect(total).toBeLessThanOrEqual(250);
      expect(s.scenes.every((x) => validerTitre(x.titre).ok)).toBe(true);
      expect(s.scenes.some((x) => x.lieu === "elevator")).toBe(false);
      expect(s.scenes.every((x) => x.lieu && lieu.test(x.lieu || ""))).toBe(true);
      expect(objet.test(s.scenes.map((x) => x.narration).join(" "))).toBe(true);
      expect(checkImportedScript(s, 1).ok).toBe(true);
    });
  }
});
