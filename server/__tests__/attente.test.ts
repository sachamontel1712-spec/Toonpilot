/**
 * Quand aucun fournisseur ne répond, la création passe EN ATTENTE : l'erreur
 * remonte, aucun script hors-ligne n'est écrit. Le hors-ligne ne revient que par
 * le mode dépannage explicite. Aucun appel réseau ici : `__call` est injecté.
 */
import { describe, expect, test } from "bun:test";
import { generateScript } from "../llm";
import { createBudget } from "../budget";
import { getStyle } from "../styles";
import { withFallbackConfig } from "../db";

const style = getStyle("roblox");

function baseLlm(over: any = {}) {
  return {
    provider: "free",
    apiKey: "",
    model: "",
    ollamaUrl: "http://127.0.0.1:11434",
    fallback: { enabled: false, url: "", model: "" },
    compat: { enabled: false, baseUrl: "", model: "", apiKey: "" },
    depannage: false,
    budgetS: 150,
    ...over,
  } as any;
}

const muet = async () => {
  throw new Error("le modèle n'a pas répondu");
};

describe("attente — aucun fournisseur", () => {
  test("fournisseur muet, dépannage décoché : l'erreur remonte, pas de hors-ligne", async () => {
    let err: any = null;
    try {
      await generateScript({
        topic: "Chaque mois, pendant 24 h, quelqu'un du quartier revient des morts.",
        style,
        lang: "fr",
        llm: baseLlm({ __call: muet }),
        targetSeconds: 90,
      });
    } catch (e) {
      err = e;
    }
    expect(err).not.toBeNull();
    expect(err.code).toBe("PROVIDER_DOWN");
  });

  test("mode dépannage coché : script hors-ligne, source offline", async () => {
    const script = await generateScript({
      topic: "Chaque mois, pendant 24 h, quelqu'un du quartier revient des morts.",
      style,
      lang: "fr",
      llm: baseLlm({ depannage: true, __call: muet }),
      targetSeconds: 90,
    });
    expect(script.source).toBe("offline");
    expect(script.provider).toBe("offline");
    expect(script.scenes.length).toBeGreaterThanOrEqual(6);
  });

  test("fournisseur « offline » choisi explicitement : hors-ligne sans réseau", async () => {
    const script = await generateScript({
      topic: "Chaque mois, pendant 24 h, quelqu'un du quartier revient des morts.",
      style,
      lang: "fr",
      llm: baseLlm({ provider: "offline" }),
      targetSeconds: 90,
    });
    expect(script.source).toBe("offline");
  });

  test("budget dépassé : code BUDGET_EXCEEDED, rien n'est inventé", async () => {
    // 3,2 s de budget : le plan prend 1,5 s, la première scène n'a plus le
    // droit de partir (il faut 3 s minimum), donc la création s'arrête.
    const budget = createBudget(3_200);
    const lent = async () => {
      await Bun.sleep(1_500);
      return JSON.stringify({ objectif: "rendre le vélo", objetCle: "velo", scenes: [] });
    };
    let err: any = null;
    try {
      await generateScript({
        topic: "Chaque mois, pendant 24 h, quelqu'un du quartier revient des morts.",
        style,
        lang: "fr",
        llm: baseLlm({ __budget: budget, __call: lent }),
        targetSeconds: 90,
      });
    } catch (e) {
      err = e;
    }
    expect(err).not.toBeNull();
    expect(err.code).toBe("BUDGET_EXCEEDED");
    expect(String(err.message)).toContain("budget");
  });

  test("ancienne base sans mode dépannage : faux, et budget de 150 s", () => {
    const s: any = withFallbackConfig({ llm: { provider: "free" } });
    expect(s.llm.depannage).toBe(false);
    expect(s.llm.budgetS).toBe(150);
  });

  test("budget hors bornes ramené dans la plage utile", () => {
    expect((withFallbackConfig({ llm: { budgetS: 5 } }) as any).llm.budgetS).toBe(30);
    expect((withFallbackConfig({ llm: { budgetS: 5000 } }) as any).llm.budgetS).toBe(900);
    expect((withFallbackConfig({ llm: { budgetS: "abc" } }) as any).llm.budgetS).toBe(150);
  });
});
