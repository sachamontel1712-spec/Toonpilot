/**
 * La durée et le bouton « Tester le fournisseur », sans réseau :
 *   - le budget de mots vise 86-94 s ;
 *   - une durée hors cible réécrit quelques scènes, jamais tout le film ;
 *   - une panne de fournisseur se dit en une phrase claire.
 */
import { describe, expect, test } from "bun:test";
import { smallScript, tempsFor } from "../smallScript";
import { MAX_MOTS, MIN_MOTS } from "../agents";
import { createBudget } from "../budget";
import { getStyle } from "../styles";
import { ACTION_IDS, phraseFournisseur, testerFournisseur } from "../llm";
import { SET_IDS_SERVER } from "../decors";

const style = getStyle("roblox");
const ACTIONS = [...ACTION_IDS];

function planJson(n: number): string {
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
      fait: `le fait ${i + 1}`,
      qui: "heros",
    })),
  });
}

const COURT = "Marc tire la corde devant Léo. Le soleil monte dans le ciel bleu.";
const LONG = "Marc tire la corde devant Léo. Le soleil monte dans le ciel. La place se remplit de voisins qui comptent chaque seconde.";

describe("le budget de mots", () => {
  test("une durée trop courte réécrit quelques scènes, sans refaire le film", async () => {
    let plans = 0;
    let ajustements = 0;
    const ask = async (prompt: string) => {
      if (prompt.includes("DÉCORS (choisis")) {
        plans += 1;
        return planJson(6);
      }
      if (prompt.includes("Tu réécris UNE scène")) {
        ajustements += 1;
        return JSON.stringify({ narration: LONG });
      }
      return JSON.stringify({ narration: COURT });
    };
    const script: any = await smallScript({
      topic: "Dans cette ville, le soleil se gagne au tir à la corde",
      lang: "fr",
      style,
      sceneCount: 6,
      targetSeconds: 90,
      budget: createBudget(200_000),
      ask,
      actions: ACTIONS,
      seed: 3,
    });
    expect(plans).toBe(1); // un seul plan : aucune génération complète refaite
    expect(ajustements).toBeGreaterThan(0);
    expect(script.stats.ajustees).toBeGreaterThan(0);
    expect(script.stats.secondes).toBeGreaterThan(0);
  });

  test("la consigne de longueur est 15 à 28 mots par scène (générateur simplifié)", async () => {
    let consigne = "";
    const ask = async (prompt: string) => {
      if (prompt.includes("DÉCORS (choisis")) return planJson(18);
      if (!consigne && /SCÈNE : 1 sur 18/.test(prompt)) consigne = prompt;
      return JSON.stringify({ narration: COURT });
    };
    await smallScript({
      topic: "Dans cette ville, le soleil se gagne au tir à la corde",
      lang: "fr",
      style,
      sceneCount: 18,
      targetSeconds: 90,
      budget: createBudget(200_000),
      ask,
      actions: ACTIONS,
      seed: 5,
    });
    expect(consigne).toContain("15 à 28 mots au total");
    expect(consigne).not.toMatch(/plancher/i);
    expect(consigne).toContain("EXEMPLE D'UN AUTRE SUJET");
  });
});

describe("le bouton « Tester le fournisseur »", () => {
  test("un modèle refusé se dit simplement", () => {
    expect(phraseFournisseur("Fournisseur compatible 404 This model is no longer available")).toContain("n'existe plus");
    expect(phraseFournisseur("429 Too Many Requests")).toContain("limite");
    expect(phraseFournisseur("401 Unauthorized")).toContain("clé");
    expect(phraseFournisseur("The operation timed out.")).toContain("20 s");
  });

  test("le test rend la liste des modèles et une phrase claire", async () => {
    const vrai = globalThis.fetch;
    const reponse = (corps: any, status = 200) =>
      new Response(JSON.stringify(corps), { status, headers: { "Content-Type": "application/json" } });
    try {
      globalThis.fetch = (async (entree: any) => {
        const url = String(entree?.url || entree);
        if (url.endsWith("/models")) return reponse({ data: [{ id: "gemini-3.1-flash-lite" }, { id: "gemini-flash-latest" }] });
        return reponse({ choices: [{ message: { content: "ok" } }] });
      }) as any;
      const bon = await testerFournisseur(
        { provider: "compat", apiKey: "", model: "", ollamaUrl: "", compat: { enabled: true, baseUrl: "https://exemple/v1", apiKey: "k", model: "gemini-3.1-flash-lite" } } as any,
        "gemini-3.1-flash-lite",
      );
      expect(bon.ok).toBe(true);
      expect(bon.modeles).toContain("gemini-3.1-flash-lite");

      globalThis.fetch = (async (entree: any) => {
        const url = String(entree?.url || entree);
        if (url.endsWith("/models")) return reponse({ data: [] });
        return reponse({ error: { message: "This model is no longer available" } }, 404);
      }) as any;
      const mauvais = await testerFournisseur(
        { provider: "compat", apiKey: "", model: "", ollamaUrl: "", compat: { enabled: true, baseUrl: "https://exemple/v1", apiKey: "k", model: "gemini-2.5-flash" } } as any,
        "gemini-2.5-flash",
      );
      expect(mauvais.ok).toBe(false);
      expect(mauvais.erreur).toContain("n'existe plus");
    } finally {
      globalThis.fetch = vrai;
    }
  });

  test("sans clé, le test le dit au lieu d'appeler", async () => {
    const r = await testerFournisseur({ provider: "compat", apiKey: "", model: "", ollamaUrl: "", compat: { enabled: true, baseUrl: "", apiKey: "" } } as any);
    expect(r.ok).toBe(false);
    expect(r.erreur).toContain("adresse");
  });

describe("H4 : fenêtre de durée 362-396 mots", () => {
  const MOTS = "sami pousse le colis rouge vers luc qui note chaque parole sur son carnet bleu puis regarde la porte et attend encore un peu".split(" ");
  function phrase(n: number): string {
    const coupe = (a: number, b: number) => {
      const w = Array.from({ length: b - a }, (_, k) => MOTS[(a + k) % MOTS.length]);
      let t = w.join(" ");
      return t.charAt(0).toUpperCase() + t.slice(1) + ".";
    };
    const parts = n <= 14 ? [coupe(0, n)] : n <= 23 ? [coupe(0, 9), coupe(9, n)] : [coupe(0, 9), coupe(9, 23), coupe(23, n)];
    return parts.join(" ");
  }
  test("H4 : 424 mots → les 3 scènes les plus longues sont réécrites, total ≤ 396, 3 appels ciblés", async () => {
    let reecrit = 0;
    const cibles: number[] = [];
    const ask = async (prompt: string) => {
      if (prompt.includes("DÉCORS (choisis")) return planJson(18);
      if (prompt.startsWith("Tu réécris UNE scène")) {
        reecrit += 1;
        const m = prompt.match(/SCÈNE (\d+) sur/);
        if (m) cibles.push(Number(m[1]));
        const variantes = [
          "Sami pousse le colis numero un devant Luc. Luc note tout cela dans son carnet bleu.",
          "Lila monte l escalier rouge avec Sami. Le colis glisse sur les marches grises et tombe.",
          "Luc ouvre la porte bleue du couloir. Sami pose le colis sur le sol et sourit.",
        ];
        return JSON.stringify({ narration: variantes[((m ? Number(m[1]) : 1) - 1) % 3] });
      }
      const m = prompt.match(/SCÈNE : (\d+) sur/);
      const k = m ? Number(m[1]) : 1;
      return JSON.stringify({ narration: phrase(k <= 2 ? 28 : 23) });
    };
    const script: any = await smallScript({
      topic: "Dans cette ville, le colis se gagne au tir à la corde",
      lang: "fr",
      style,
      sceneCount: 18,
      targetSeconds: 90,
      budget: createBudget(400_000),
      ask,
      actions: ACTIONS,
      seed: 5,
      maxAppels: 60,
    });
    const mots = script.scenes.reduce((a: number, s: any) => a + String(s.narration).split(/\s+/).filter(Boolean).length, 0);
    expect(reecrit).toBe(3);
    expect(reecrit).toBeLessThanOrEqual(4);
    expect(cibles.sort((a, b) => a - b)).toEqual([1, 2, 3]);
    expect(mots).toBeLessThanOrEqual(396);
    expect(script.scenes[0].narration).toContain("Sami pousse le colis");
  });
});
});
