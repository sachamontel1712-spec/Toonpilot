import { describe, expect, it } from "bun:test";
import { isQuotaError, keepStructureFields } from "../llm";
import { sceneForVideo } from "../scenePayload";

const scene = {
  narration: "À la mairie je demande un lit et le maire me prête une chaise.",
  text: "UN LIT",
  emoji: "🪑",
  mood: "think",
  temps: "d",
  ton: "sérieux",
  fait: "le maire prête une chaise",
  cause: "la file avance",
};

describe("structure d'une scène", () => {
  it("garde temps, ton, fait et cause à la création d'une vidéo", () => {
    const v = sceneForVideo(scene, { emoji: "🎬" });
    expect(v.temps).toBe("d");
    expect(v.ton).toBe("sérieux");
    expect(v.fait).toBe("le maire prête une chaise");
    expect(v.cause).toBe("la file avance");
    expect(v.narration).toBe(scene.narration);
    expect(v.emoji).toBe("🪑");
  });

  it("remplit l'emoji et l'humeur quand la scène les oublie", () => {
    const v = sceneForVideo({ narration: "  Le bus passe.  " }, { emoji: "🚌" });
    expect(v.narration).toBe("Le bus passe.");
    expect(v.emoji).toBe("🚌");
    expect(v.mood).toBe("neutral");
    expect(v.temps).toBeUndefined();
  });

  it("garde la structure quand la durée réécrit les scènes", () => {
    const rewritten = [{ narration: "Version rallongée de la scène.", text: "AUTRE", emoji: "🛏", mood: "happy" }];
    keepStructureFields(rewritten as any, [scene]);
    expect(rewritten[0].narration).toBe("Version rallongée de la scène.");
    expect((rewritten[0] as any).temps).toBe("d");
    expect((rewritten[0] as any).ton).toBe("sérieux");
    expect((rewritten[0] as any).fait).toBe("le maire prête une chaise");
    expect((rewritten[0] as any).cause).toBe("la file avance");
  });

  it("n'invente pas une structure absente du plan", () => {
    const rewritten = [{ narration: "Texte", text: "T", emoji: "🔑", mood: "neutral" }];
    keepStructureFields(rewritten as any, [{ narration: "x", text: "x", emoji: "x", mood: "x" } as any]);
    expect((rewritten[0] as any).temps).toBeUndefined();
    expect((rewritten[0] as any).cause).toBeUndefined();
  });

  it("laisse la scène sans plan telle quelle", () => {
    const rewritten = [{ narration: "Texte", text: "T", emoji: "🔑", mood: "neutral", temps: "b" }];
    keepStructureFields(rewritten as any, []);
    expect((rewritten[0] as any).temps).toBe("b");
  });
});

describe("quota du modèle gratuit", () => {
  it("reconnaît le refus du quota", () => {
    expect(isQuotaError(new Error("IA gratuite : une seule génération toutes les 45 s — réessaie dans un instant"))).toBe(true);
  });

  it("ne confond pas une panne réseau avec le quota", () => {
    expect(isQuotaError(new Error("ECONNRESET"))).toBe(false);
    expect(isQuotaError(undefined)).toBe(false);
  });
});
