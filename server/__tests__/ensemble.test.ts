/**
 * Point 1 : jamais de phrase-type dans un script final.
 * Pipeline B : un plan, un appel pour toutes les scènes, réécritures ciblées.
 * Fournisseur factice : aucun réseau.
 */
import { describe, expect, test } from "bun:test";
import { smallScript, tempsFor } from "../smallScript";
import { ensembleScript } from "../ensembleScript";
import { createBudget } from "../budget";
import { getStyle } from "../styles";
import { ACTION_IDS } from "../llm";
import { decorPhrase, SET_IDS_SERVER } from "../decors";

const style = getStyle("roblox");
const ACTIONS = [...ACTION_IDS];
const SUJET = "Dans cet immeuble, l'ascenseur ne monte que si on dit la vérité.";

const VERBES = ["pousse", "tire", "soulève", "cache", "lance", "attrape", "bloque", "fixe", "porte", "lâche", "reprend", "enroule", "pose", "serre", "suit", "évite", "garde", "rend"];
const OBJETS = ["ascenseur", "cabine", "bouton", "miroir", "seuil", "câble", "palier", "vitre", "grille", "levier", "bouton", "cadran", "carte", "badge", "porte", "chaîne", "lampe", "clé"];

function planJson(n: number): string {
  return JSON.stringify({
    objectif: "monter au dernier étage en disant la vérité",
    objetCle: "ascenseur",
    heros: "Sami, lunettes épaisses",
    secondaire: "Lila, manteau gris",
    central: "Luc, clé rouillée",
    scenes: Array.from({ length: n }, (_, i) => ({
      temps: tempsFor(i, n),
      lieu: SET_IDS_SERVER[i % SET_IDS_SERVER.length],
      heure: "soir",
      action: ACTIONS[i % ACTIONS.length],
      fait: `Sami ${VERBES[i % VERBES.length]} le ${OBJETS[i % OBJETS.length]} ${i + 1}`,
      obstacle: `L'ascenseur bloque ${i + 1}`,
      cause: `Le mensonge de ${i + 1}`,
      qui: "heros",
    })),
  });
}

/** Une scène valable : 2 phrases, 22-26 mots, héros nommé, pas de répétition. */
function bonneScene(i: number, n = 6): string {
  if (i === n - 1) return "Sami dit enfin la vérité. L'ascenseur monte vers le toit.";
  const v = VERBES[i % VERBES.length];
  const o = OBJETS[i % OBJETS.length];
  const lieu = decorPhrase(SET_IDS_SERVER[i % SET_IDS_SERVER.length]);
  const verbe = ["note", "compte", "écrit", "cache", "lit", "garde"][i % 6];
  // Un numéro écrit en toutes lettres : aucun groupe de quatre mots ne se répète.
  const numero = ["un", "deux", "trois", "quatre", "cinq", "six", "sept", "huit", "neuf", "dix", "onze", "douze", "treize", "quatorze", "quinze", "seize", "dix-sept", "dix-huit"][i % 18];
  return `Sami ${v} le ${o} ${numero} dans ${lieu}. Le témoin ${verbe} chaque aveu ${numero}. Numéro ${numero}, mur ${numero}, palier ${numero}.`;
}

const BONNE = (i: number, n = 6) => JSON.stringify({ narration: bonneScene(i, n) });

function relectureOk(n = 6): string {
  return JSON.stringify({
    regle: { ok: true, preuves: Array.from({ length: Math.min(6, n) }, (_, k) => Math.min(n, k + 1)), motif: "" },
    but: { ok: true, preuves: [1, Math.max(1, n - 1), n], motif: "" },
    chute: { ok: true, preuves: [n], motif: "" },
    noms: { ok: true, preuves: [1, 2], motif: "" },
  });
}

describe("A — aucun gabarit", () => {
  test("une scène refusée garde la phrase du modèle, pas « se heurte à un obstacle »", async () => {
    const ask = async (prompt: string) => {
      if (prompt.includes("DÉCORS (choisis")) return planJson(6);
      if (prompt.startsWith("Tu es le relecteur")) return relectureOk(6);
      if (prompt.includes("SCÈNE : 3 sur")) return JSON.stringify({ narration: "Sami monte le funeste escalier. Luc attend." });
      if (prompt.includes("SCÈNE : 6 sur")) return BONNE(5);
      const i = Number((prompt.match(/SCÈNE : (\d+) sur/) || [])[1] || 1);
      return prompt.startsWith("Tu écris UNE scène") ? BONNE(i - 1) : relectureOk(6);
    };
    const script: any = await smallScript({ topic: SUJET, lang: "fr", style, sceneCount: 6, targetSeconds: 90, budget: createBudget(300_000), ask, actions: ACTIONS, seed: 9 });
    const tout = script.scenes.map((s: any) => s.narration).join(" ");
    expect(tout).not.toContain("se heurte à un obstacle");
    expect(script.scenes[2].narration).toContain("funeste");
    expect(script.scenes[2].fragile).toBe(true);
  });

  test("sans aucune phrase, la création s'arrête avec une raison claire", async () => {
    const ask = async (prompt: string) => {
      if (prompt.includes("DÉCORS (choisis")) return planJson(6);
      return JSON.stringify({ narration: "" });
    };
    await expect(
      smallScript({ topic: SUJET, lang: "fr", style, sceneCount: 6, targetSeconds: 90, budget: createBudget(300_000), ask, actions: ACTIONS, seed: 9 }),
    ).rejects.toThrow(/SCENE_SANS_PHRASE/);
  });

  test("une scène sous 15 mots est relancée (règle bloquante), sans appel d'étoffement", async () => {
    const prompts: string[] = [];
    const ask = async (prompt: string) => {
      prompts.push(prompt);
      if (prompt.includes("DÉCORS (choisis")) return planJson(6);
      if (prompt.startsWith("Tu es le relecteur")) return relectureOk(6);
      if (prompt.startsWith("Tu étoffes")) throw new Error("appel d'étoffement inattendu");
      if (prompt.startsWith("Tu réécris UNE scène, sans changer son fait")) return JSON.stringify({ narration: BONNE(Number((prompt.match(/SCÈNE (\d+) sur/) || [])[1] || 1) - 1).narration });
      const i = Number((prompt.match(/SCÈNE : (\d+) sur/) || [])[1] || 1);
      if (i === 2) return JSON.stringify({ narration: "Sami monte. Luc attend." });
      return BONNE(i - 1);
    };
    const script: any = await smallScript({ topic: SUJET, lang: "fr", style, sceneCount: 6, targetSeconds: 90, budget: createBudget(300_000), ask, actions: ACTIONS, seed: 9 });
    expect(prompts.some((p) => p.startsWith("Tu étoffes"))).toBe(false);
    const retry = prompts.filter((p) => p.includes("SCÈNE : 2 sur"));
    expect(retry.length).toBe(2);
    expect(retry[1]).toContain("il en faut de 15 à 28");
    expect((script.scenes[1].problems || []).join(" ")).toMatch(/il en faut de 15 à 28/);
  });
});

describe("B — un plan, un lot de scènes", () => {
  test("deux appels suffisent quand le lot est propre", async () => {
    const appels: string[] = [];
    const ask = async (prompt: string) => {
      if (prompt.includes("DÉCORS (choisis")) {
        appels.push("plan");
        return planJson(6);
      }
      if (prompt.includes("Tu écris TOUTES les scènes")) {
        appels.push("lot");
        return JSON.stringify({ scenes: Array.from({ length: 6 }, (_, i) => ({ narration: bonneScene(i) })) });
      }
      if (prompt.startsWith("Tu es le relecteur")) {
        appels.push("relecteur");
        return relectureOk(6);
      }
      appels.push("autre:" + prompt.split("\n")[0].slice(0, 20));
      return BONNE(0);
    };
    const script: any = await ensembleScript({ topic: SUJET, lang: "fr", style, sceneCount: 6, targetSeconds: 90, budget: createBudget(300_000), ask, actions: ACTIONS, seed: 4 });
    expect(script.scenes.length).toBe(6);
    expect(appels.filter((a) => a === "plan").length).toBe(1);
    expect(appels.filter((a) => a === "lot").length).toBe(1);
    expect(script.stats.calls).toBe(2);
    expect(script.stats.regenerated).toBe(0);
    expect(script.scenes.filter((s: any) => s.fragile).length).toBe(0);
  });

  test("une seule scène fautive est réécrite", async () => {
    let reecrites = 0;
    const ask = async (prompt: string) => {
      if (prompt.includes("DÉCORS (choisis")) return planJson(6);
      if (prompt.includes("Tu écris TOUTES les scènes")) {
        return JSON.stringify({
          scenes: Array.from({ length: 6 }, (_, i) => ({ narration: i === 2 ? "Sami monte l'ascenseur." : bonneScene(i) })),
        });
      }
      if (prompt.startsWith("Tu es le relecteur")) return relectureOk(6);
      if (prompt.startsWith("Tu réécris UNE scène pour corriger")) {
        reecrites += 1;
        return JSON.stringify({ narration: bonneScene(2) });
      }
      if (prompt.startsWith("Tu étoffes")) {
        const k = Number((prompt.match(/SCÈNE (\d+) :/) || [])[1] || 1);
        return JSON.stringify({ narration: bonneScene(k - 1) });
      }
      return BONNE(0);
    };
    const script: any = await ensembleScript({ topic: SUJET, lang: "fr", style, sceneCount: 6, targetSeconds: 90, budget: createBudget(300_000), ask, actions: ACTIONS, seed: 4 });
    expect(reecrites).toBe(1);
    expect(script.scenes[2].narration).toBe(bonneScene(2));
    expect(script.stats.regenerated).toBe(1);
  });

  test("la règle du sujet se montre : le relecteur peut refuser, et sa preuve est gardée", async () => {
    let tour = 0;
    const ask = async (prompt: string) => {
      if (prompt.includes("DÉCORS (choisis")) return planJson(6);
      if (prompt.includes("Tu écris TOUTES les scènes")) {
        return JSON.stringify({ scenes: Array.from({ length: 6 }, (_, i) => ({ narration: bonneScene(i) })) });
      }
      if (prompt.startsWith("Tu es le relecteur")) {
        tour += 1;
        return tour === 1
          ? JSON.stringify({
              regle: { ok: false, preuves: [2, 3], motif: "l'ascenseur monte sans vérité" },
              but: { ok: true, preuves: [1, 5], motif: "" },
              chute: { ok: true, preuves: [6], motif: "" },
              noms: { ok: true, preuves: [1, 2], motif: "" },
            })
          : relectureOk(6);
      }
      if (prompt.startsWith("Tu réécris UNE scène pour corriger")) return JSON.stringify({ narration: bonneScene(1) });
      return BONNE(0);
    };
    const script: any = await ensembleScript({ topic: SUJET, lang: "fr", style, sceneCount: 6, targetSeconds: 90, budget: createBudget(300_000), ask, actions: ACTIONS, seed: 4 });
    expect(tour).toBe(2);
    expect(script.relecture.questions[0].preuves.length).toBeGreaterThanOrEqual(6);
  });
});
