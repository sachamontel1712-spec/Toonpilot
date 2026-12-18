/**
 * Série 28 — bibliothèque d'actions V1, beats/plans, R1, mode essai de style,
 * narrateur à la première personne. Aucun appel réel : fournisseur factice.
 */
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { ACTIONS_V1, ACTIONS_V1_IDS, resoudreAction, actionsSansAnimation, actionsPrompt } from "../actions";
import { parseImportedScript, checkImportedScript } from "../importScript";
import { analyserBeat, beatsDuFilm } from "../beats";
import { ACTION_IDS } from "../llm";
import { smallScript } from "../smallScript";
import { createBudget } from "../budget";
import { getStyle } from "../styles";
import { rythmeDepuisVoix } from "../agents";

const R1 = "livrables/test_ab/R1_bonjour.txt";

describe("bibliothèque d'actions V1", () => {
  test("25 animations demandées + anciennes actions, toutes avec une animation", () => {
    expect(ACTIONS_V1.length).toBeGreaterThanOrEqual(25);
    for (const id of [
      "marcher", "courir", "courir_reculer", "arreter", "manger", "boire", "couper_cheveux",
      "donner", "frapper", "serrer_main", "embrasser", "tomber", "ramasser", "ranger",
      "ouvrir", "fermer", "sonner", "asseoir", "dormir", "pleurer", "sourire", "applaudir",
      "crier", "pointer", "parler", "regarder",
    ]) {
      const a = ACTIONS_V1.find((x) => x.id === id);
      expect(a).toBeTruthy();
      expect(a!.animation.length).toBeGreaterThan(0);
    }
    expect(actionsSansAnimation()).toEqual([]);
    expect(ACTION_IDS).toContain("serrer_main");
    expect(actionsPrompt()).toContain("applaudir");
  });

  test("verbe → animation, synonymes, et repli marcher + geste de bras avec avertissement", () => {
    expect(resoudreAction("serrer").id).toBe("serrer_main");
    expect(resoudreAction("applaudir").id).toBe("applaudir");
    expect(resoudreAction("Elle est tombée").id).toBe("tomber");
    expect(resoudreAction("ramasser").id).toBe("ramasser");
    expect(resoudreAction("crier").id).toBe("crier");
    const inconnu = resoudreAction("slalomer");
    expect(inconnu.id).toBe("marcher");
    expect(inconnu.repli).toBe(true);
    expect(inconnu.animation).toBe("marcher + geste de bras");
    expect(inconnu.avertissement).toContain("slalomer");
    expect(ACTIONS_V1_IDS).toContain("boire");
  });
});

describe("R1_bonjour : import et mode essai de style", () => {
  test("R1 s'importe : 18 scènes, verbes du catalogue, aucun repli, beats typés", () => {
    const s: any = parseImportedScript(readFileSync(R1, "utf8"));
    expect(s.scenes.length).toBe(18);
    const mots = s.scenes.reduce((n: number, x: any) => n + String(x.narration).split(/\s+/).filter(Boolean).length, 0);
    expect(mots).toBeGreaterThanOrEqual(245);
    expect(mots).toBeLessThanOrEqual(265);
    expect(s.actionsRepli || []).toEqual([]);
    for (const sc of s.scenes) {
      expect(ACTIONS_V1_IDS).toContain(sc.action);
      expect(["action", "foule", "insert", "reaction", "face"]).toContain(sc.planType);
    }
    const types = s.scenes.map((x: any) => x.planType);
    expect(types).toContain("foule");
    expect(types).toContain("insert");
    expect(types).toContain("reaction");
    expect(types).toContain("face");
    expect(s.scenes.filter((x: any) => x.planType === "foule").every((x: any) => x.figurants >= 5 && x.figurants <= 12)).toBe(true);
  });

  test("sans le mode essai : refusé avec message clair sur la durée", () => {
    const s = parseImportedScript(readFileSync(R1, "utf8"));
    const c = checkImportedScript(s, 1.05, "fr-homme");
    expect(c.ok).toBe(false);
    expect(c.problems.length).toBe(1);
    expect(c.problems[0]).toContain("Durée estimée");
    expect(c.problems[0]).toContain("86 à 94 s");
  });

  test("avec le mode essai de style : OK, avertissement visible, vitesse Edge", () => {
    const s = parseImportedScript(readFileSync(R1, "utf8"));
    const c = checkImportedScript(s, 1.05, "fr-homme", { essaiStyle: true });
    expect(c.ok).toBe(true);
    expect(c.essaiStyle).toBe(true);
    expect(c.problems).toEqual([]);
    expect(c.avertissements!.join(" ")).toContain("Essai de style");
    expect(c.voiceId).toBe("fr-homme");
    expect(c.durationS).toBeLessThan(62);
  });

  test("fenêtre de mots par voix : ElevenLabs 225–250 mots, Edge 362–396 mots", () => {
    const r = rythmeDepuisVoix("eleven-npcz");
    expect(r.provider).toBe("eleven");
    expect([r.minMots, r.maxMots]).toEqual([225, 250]);
    const rEdge = rythmeDepuisVoix("fr-homme");
    expect([rEdge.minMots, rEdge.maxMots]).toEqual([362, 396]);
    const scenes = (mots: number) => Array.from({ length: 18 }, (_, i) => ({
      narration: Array.from({ length: Math.floor(mots / 18) + (i < mots % 18 ? 1 : 0) }, () => "mot").join(" "),
      temps: "aabbbbbcccdddddeef"[i],
      titre: "LE MOT",
    }));
    const ok = checkImportedScript({ plan: { temps: [] }, scenes: scenes(240) } as any, 1.05, "eleven-npcz");
    expect(ok.words).toBeGreaterThanOrEqual(225);
    expect(ok.words).toBeLessThanOrEqual(250);
    expect(ok.problems.some((p) => p.includes("Durée"))).toBe(false);
    const trop = checkImportedScript({ plan: { temps: [] }, scenes: scenes(280) } as any, 1.05, "eleven-npcz");
    expect(trop.ok).toBe(false);
    expect(trop.problems.join(" ")).toContain("225 à 250 mots");
    const essai = checkImportedScript({ plan: { temps: [] }, scenes: scenes(280) } as any, 1.05, "eleven-npcz", { essaiStyle: true });
    expect(essai.ok).toBe(true);
    expect(essai.avertissements!.join(" ")).toContain("225-250");
  });
});

describe("un beat = un plan", () => {
  test("les types de plan se lisent dans la phrase", () => {
    expect(analyserBeat(0, "Le matin, tout le monde se croise en fixant ses chaussures, même le chien.", "marcher").type).toBe("foule");
    expect(analyserBeat(1, "Celui qui parle trop tôt reçoit une baguette sur la tête, offerte par la boulangère.", "frapper").type).toBe("insert");
    expect(analyserBeat(2, "J'ai ramassé chaque orange en silence. Elle me regardait, bouche ouverte.", "ramasser").type).toBe("reaction");
    expect(analyserBeat(3, "Alors toi, tu dis bonjour à onze heures cinquante-neuf, ou tu attends ?", "regarder").type).toBe("face");
    expect(analyserBeat(4, "Moi, chaque soir, je m'entraîne devant mon miroir à ne rien dire avant l'heure.", "regarder").type).toBe("action");
  });

  test("un plan foule a 5 à 12 figurants, un plan action montre le geste", () => {
    const b = beatsDuFilm([
      { narration: "Tout le monde applaudit.", action: "applaudir" },
      { narration: "Je marche vers le banc.", action: "marcher" },
    ]);
    expect(b[0].type).toBe("foule");
    expect(b[0].figurants).toBeGreaterThanOrEqual(5);
    expect(b[0].figurants).toBeLessThanOrEqual(12);
    expect(b[0].actionVisible).toBe(true);
    expect(b[1].type).toBe("action");
    expect(b[1].actionVisible).toBe(true);
  });
});

describe("générateur : narrateur à la première personne par défaut", () => {
  test("le prompt du plan et des scènes impose le mode narrateur", async () => {
    const style = getStyle("roblox");
    const PHRASE = "Sami traverse la cour avec le ballon rouge. Il regarde le mur gris encore.";
    const plan = JSON.stringify({
      objectif: "rapporter le ballon",
      objetCle: "ballon",
      heros: "Sami, veste rouge",
      secondaire: "Lina, casquette bleue",
      central: "Marcel, veste grise",
      scenes: Array.from({ length: 6 }, (_, i) => ({
        temps: i === 0 ? "a" : i === 5 ? "f" : "b",
        lieu: "street",
        heure: "jour",
        action: "marcher",
        obstacle: "Marcel attend",
        fait: `Sami traverse la rue avec le ballon ${i + 1}`,
        qui: "heros",
      })),
    });
    const prompts: string[] = [];
    const ask = async (p: string) => {
      prompts.push(p);
      if (p.startsWith("Tu prépares un film")) return plan;
      if (p.startsWith("Tu es le relecteur de sens")) {
        return JSON.stringify({
          regle: { ok: true, preuves: [1, 2, 3, 4, 5, 6], motif: "" },
          but: { ok: true, preuves: [1, 2], motif: "" },
          chute: { ok: true, preuves: [6], motif: "" },
          noms: { ok: true, preuves: [1, 2], motif: "" },
          sens: {
            regle: { phrase: "Sami traverse la cour avec le ballon rouge.", scenes: [1, 2] },
            but: { phrase: "Sami veut rapporter le ballon dans la cour.", scenes: [3] },
            chute: { phrase: "Sami rapporte le ballon à Lina dans la cour.", scenes: [6] },
          },
        });
      }
      if (p.startsWith("Tu réécris UNE scène")) return JSON.stringify({ narration: PHRASE });
      return JSON.stringify({ narration: PHRASE, titre: "TRAVERSE LA COUR" });
    };
    await smallScript({
      topic: "Dans ma cour, on n'a pas le droit de courir avant midi. Moi, c'est Sami.",
      lang: "fr",
      style,
      sceneCount: 6,
      targetSeconds: 90,
      voiceId: "fr-homme",
      budget: createBudget(200_000),
      ask,
      actions: [...ACTION_IDS],
      seed: 3,
    });
    expect(prompts[0]).toContain("MODE NARRATEUR À LA PREMIÈRE PERSONNE");
    expect(prompts[0]).toContain("Moi, c'est [prénom]");
    expect(prompts[0]).toContain("règle absurde");
    expect(prompts[0]).toContain("question finale");
    expect(prompts.some((p) => p.includes("Tu écris UNE scène") && p.includes("MODE NARRATEUR"))).toBe(true);
  });
});
