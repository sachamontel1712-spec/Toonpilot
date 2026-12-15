/**
 * Relecteur « deux prénoms au plus » : quatrième question du relecteur de
 * sens, relance ciblée des scènes qui citent trois prénoms. Fournisseur factice.
 */
import { describe, expect, test } from "bun:test";
import { smallScript, tempsFor } from "../smallScript";
import { createBudget } from "../budget";
import { getStyle } from "../styles";
import { ACTION_IDS } from "../llm";
import { SET_IDS_SERVER } from "../decors";
import { lireRelecture, promptRelance, promptRelecture, scenesARelancer } from "../relecture";

const style = getStyle("roblox");
const ACTIONS = [...ACTION_IDS];
const SUJET = "Dans cet immeuble, l'ascenseur ne monte que si on dit la vérité.";
const PHRASE = "Sami avoue sa faute devant l'ascenseur bloqué. Luc note chaque aveu dans son carnet.";
// Trois prénoms (Sami, Lila, Luc) : la scène doit être relancée.
const TROIS = "Sami avoue sa faute devant l'ascenseur bloqué. Lila et Luc notent chaque aveu dans le carnet.";
const CHUTE = "Sami dit vrai. L'ascenseur monte enfin vers le toit.";
// Même scène sans le troisième prénom : deux noms (Sami, Luc).
const DEUX = "Devant l'ascenseur bloqué, Sami avoue sa faute. Elle et Luc notent chaque aveu dans le carnet.";

function planAscenseur(n = 6): string {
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
      fait: "Sami avoue sa faute " + (i + 1) + " devant l'ascenseur",
      obstacle: "L'ascenseur refuse de monter malgré la vérité " + (i + 1),
      qui: "heros",
    })),
  });
}

function reponse(ok: boolean) {
  return {
    regle: { ok: true, preuves: [1, 2, 3, 4, 5, 6], motif: "" },
    but: { ok: true, preuves: [1, 4], motif: "" },
    chute: { ok: true, preuves: [6], motif: "" },
    noms: { ok, preuves: ok ? [1, 3] : [2], motif: ok ? "" : "la scène 2 cite trois prénoms" },
  };
}

describe("le relecteur demande au plus deux prénoms par scène", () => {
  test("le prompt pose la quatrième question « noms »", () => {
    const p = promptRelecture([{ narration: PHRASE }], SUJET, "monter");
    expect(p).toContain("noms");
    expect(p).toContain("DEUX prénoms");
  });

  test("un non avec scène citée : verdict faux, scène 2 relancée, consigne des 2 personnages", () => {
    const rel = lireRelecture(JSON.stringify(reponse(false)), 6)!;
    expect(rel.ok).toBe(false);
    expect(rel.questions.find((q) => q.id === "noms")!.ok).toBe(false);
    expect(scenesARelancer(rel, 6)).toEqual([2]);
    const pr = promptRelance([{ narration: PHRASE }], [1], rel);
    expect(pr).toContain("Garde 2 personnages");
    expect(pr).toContain("SCÈNE 2 ACTUELLE");
  });

  test("un oui sans preuve ne vaut pas un oui", () => {
    const r = reponse(true);
    r.noms.preuves = [];
    expect(lireRelecture(JSON.stringify(r), 6)).toBe(null);
  });

  test("une réponse à trois questions (sans « noms ») reste lisible", () => {
    const r: any = reponse(true);
    delete r.noms;
    const rel = lireRelecture(JSON.stringify(r), 6)!;
    expect(rel.ok).toBe(true);
    expect(rel.questions.length).toBe(3);
  });

  test("fournisseur factice : la scène 2 à trois prénoms est relancée et corrigée", async () => {
    const prompts: string[] = [];
    const ask = async (prompt: string) => {
      prompts.push(prompt);
      if (prompt.includes("DÉCORS (choisis")) return planAscenseur();
      if (prompt.startsWith("Tu es le relecteur de sens")) return JSON.stringify(reponse(false));
      if (prompt.startsWith("Tu réécris UNE scène pour corriger")) return JSON.stringify({ narration: DEUX });
      if (prompt.startsWith("Réécris la dernière scène")) return JSON.stringify({ narration: CHUTE });
      const i = Number((prompt.match(/SCÈNE : (\d+) sur/) || [])[1] || 1);
      return JSON.stringify({ narration: i === 2 ? TROIS : PHRASE, text: "ASCENSEUR" });
    };
    const script: any = await smallScript({
      topic: SUJET,
      lang: "fr",
      style,
      sceneCount: 6,
      targetSeconds: 90,
      budget: createBudget(300_000),
      ask,
      actions: ACTIONS,
      seed: 5,
    });
    const noms = script.relecture.questions.find((q: any) => q.id === "noms");
    expect(noms.ok).toBe(false);
    expect(prompts.some((p) => p.startsWith("Tu réécris UNE scène pour corriger") && p.includes("Garde 2 personnages") && p.includes("SCÈNE 2 ACTUELLE"))).toBe(true);
    // La scène relancée est bien la scène 2 (et pas la scène 3).
    expect(script.scenes[1].narration).toBe(DEUX);
  });
});
