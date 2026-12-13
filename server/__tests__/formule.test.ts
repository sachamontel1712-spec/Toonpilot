/**
 * La formule de décor et la chute, avec un fournisseur factice :
 *   - « dans cette ville » seulement dans l'accroche ;
 *   - un groupe de 4 mots déjà dit plus de deux fois est refusé ;
 *   - l'étiquette de l'écran vient du fait du plan ;
 *   - la chute reprend un mot du sujet, tient en 12 mots, et n'ouvre aucun lieu.
 */
import { describe, expect, test } from "bun:test";
import { smallScript, tempsFor } from "../smallScript";
import { createBudget } from "../budget";
import { getStyle } from "../styles";
import { ACTION_IDS } from "../llm";
import { SET_IDS_SERVER } from "../decors";
import { groupeTropRepete, etiquetteDepuisFait, motDuSujet, chuteProblemes } from "../distribution";

const style = getStyle("roblox");
const ACTIONS = [...ACTION_IDS];
const SUJET = "Dans cette ville, le soleil se gagne au tir à la corde";

function planJson(n: number, fait = "Marc serre la corde") {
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
      fait,
      qui: "heros",
    })),
  });
}

async function genere(reponse: (i: number, n: number) => string, n = 6, fait = "Marc serre la corde") {
  const ask = async (prompt: string) => {
    if (prompt.includes("DÉCORS (choisis")) return planJson(n, fait);
    const i = Number((prompt.match(/SCÈNE : (\d+) sur/) || [])[1] || 1);
    return reponse(i, n);
  };
  return smallScript({
    topic: SUJET,
    lang: "fr",
    style,
    sceneCount: n,
    targetSeconds: 90,
    budget: createBudget(120_000),
    ask,
    actions: ACTIONS,
    seed: 11,
  });
}

describe("la formule de décor", () => {
  test("« dans cette ville » est refusée après la scène 1", async () => {
    const script = await genere(() =>
      JSON.stringify({ narration: "Marc pousse la corde dans cette ville devant Léo, sans un regard pour le soleil.", text: "CORDE" }),
    );
    const fautives = script.scenes.filter((s: any) => (s.problems || []).some((p: string) => /ne s'écrit qu'à la scène 1/.test(p)));
    expect(fautives.length).toBeGreaterThan(0);
  });

  test("un groupe de 4 mots dit plus de deux fois est refusé", async () => {
    const phrase = "Marc serre la corde du soleil devant Léo, sa veste en cuir râpée sur l'épaule.";
    const script = await genere(() => JSON.stringify({ narration: phrase, text: "CORDE" }));
    const fautives = script.scenes.filter((s: any) => (s.problems || []).some((p: string) => /déjà dit plus de deux fois/.test(p)));
    expect(fautives.length).toBeGreaterThan(0);
  });

  test("le contrôle des groupes compte vraiment", () => {
    const avant = "veste en cuir râpée sur le dos veste en cuir râpée sur l'épaule veste en cuir râpée sur la corde";
    expect(groupeTropRepete("il porte sa veste en cuir râpée", avant)).toBe("veste en cuir rapee");
    expect(groupeTropRepete("il porte sa veste bleue", avant)).toBe(null);
  });

  test("l'étiquette ne vient jamais du texte du modèle", async () => {
    const script = await genere((i) => JSON.stringify({ narration: `Marc serre la corde, la scène ${i} avance vers le soleil devant Léo.`, text: "INVENTÉ PAR LE MODÈLE" }), 6, "Marc serre la corde du soleil devant la foule");
    expect(script.scenes[0].text).not.toContain("INVENTÉ");
    expect(script.scenes[0].text.split(" ").length).toBeLessThanOrEqual(3);
  });

  test("l'étiquette ne garde jamais plus de quatre mots", () => {
    expect(etiquetteDepuisFait("le guichet ferme ses volets ce soir")).toBe("GUICHET FERME SES");
    expect(etiquetteDepuisFait("un deux trois quatre cinq six").split(" ").length).toBeLessThanOrEqual(3);
  });
});

describe("la chute", () => {
  test("une chute de plus de 12 mots est refusée", async () => {
    const longue = "Marc tire la corde du soleil et gagne enfin devant Léo sous les applaudissements de toute la ville entière ce soir";
    const script = await genere((i, n) =>
      JSON.stringify({
        narration: i === n ? longue : `Marc pousse la corde, la scène ${i} avance vers le soleil devant Léo.`,
        text: "FIN",
      }),
    );
    const derniere: any = script.scenes[script.scenes.length - 1];
    expect((derniere.problems || []).join(" ")).toMatch(/12 mots au maximum/);
  });

  test("une chute qui ne reprend aucun mot du sujet est refusée", async () => {
    const script = await genere((i, n) =>
      JSON.stringify({
        narration: i === n ? "Marc pose son fardeau et s'en va lentement vers la sortie du village voisin." : `Marc pousse la corde, la scène ${i} avance vers le soleil devant Léo.`,
        text: "FIN",
      }),
    );
    const derniere: any = script.scenes[script.scenes.length - 1];
    expect((derniere.problems || []).join(" ")).toMatch(/reprendre un mot du sujet/);
  });

  test("une chute qui ouvre un lieu absent du plan est refusée", async () => {
    const script = await genere((i, n) =>
      JSON.stringify({
        narration: i === n ? "Marc gagne le soleil dans la piscine du quartier avant la fermeture." : `Marc pousse la corde, la scène ${i} avance vers le soleil devant Léo.`,
        text: "FIN",
      }),
    );
    const derniere: any = script.scenes[script.scenes.length - 1];
    const texte = (derniere.problems || []).join(" ");
    expect(texte).toMatch(/mot absent du plan|reprendre un mot du sujet/);
  });

  test("un mot nouveau dans la chute est refusé (cas du guichet)", () => {
    const connu = SUJET + " Marc tire la corde devant Léo, le soleil monte dans le ciel.";
    const p = chuteProblemes("Marc gagne le soleil, le guichet ferme enfin ses volets.", SUJET, ["la rue"], connu);
    expect(p.join(" ")).toMatch(/mot absent du plan.*guichet/);
  });

  test("une chute qui reste dans le plan passe les contrôles", () => {
    const connu = SUJET + " Marc tire la corde devant Léo, le soleil monte dans le ciel.";
    expect(chuteProblemes("Marc gagne le soleil devant Léo, la corde tombe enfin au sol.", SUJET, ["la rue"], connu)).toEqual([]);
  });

  test("le mot du sujet se retrouve dans une chute juste", () => {
    expect(motDuSujet("Marc gagne enfin le soleil.", SUJET)).toBe("soleil");
    expect(motDuSujet("Marc pose la corde et s'en va.", "un vélo revenu seul")).toBe(null);
  });
});
