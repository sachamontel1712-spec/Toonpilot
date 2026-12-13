/**
 * Tests de la validation d'une scène : aucun réseau, aucune horloge.
 * Les deux scènes réelles viennent du script Marcel (écrit à la main) : elles
 * doivent passer, sinon la règle est trop dure et refuserait du bon texte.
 */

import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { validateScene, looksInvented } from "../sceneValidate";

const CTX = {
  lieux: ["street", "workshop", "shop", "bakery", "townhall"],
  actions: ["frapper", "appeler", "reparer", "rouler", "poser", "regarder", "barriere"],
  vocabulaire: ["marcel", "lila", "sami", "velo", "revenant"],
};

const SCENE_OK = {
  narration: "Marcel frappe à la porte de son atelier. La serrure neuve ne reconnaît plus sa vieille clé.",
  temps: "a",
  fait: "La serrure de l'atelier a changé",
  cause: "il revient, l'atelier a changé",
  lieu: "workshop",
  action: "frapper",
};

describe("validateScene — cas qui passent", () => {
  test("une scène correcte passe", () => {
    const r = validateScene(SCENE_OK, null, CTX);
    expect(r.ok).toBe(true);
    expect(r.problems).toEqual([]);
  });

  test("un lieu et une action de la liste passent", () => {
    const r = validateScene({ ...SCENE_OK, lieu: "street", action: "rouler" }, null, CTX);
    expect(r.ok).toBe(true);
  });

  test("sans lieu ni action, la scène reste valable (champs facultatifs)", () => {
    const r = validateScene({ narration: SCENE_OK.narration }, null, CTX);
    expect(r.ok).toBe(true);
  });
});

describe("validateScene — refus", () => {
  test("scène trop courte", () => {
    const r = validateScene({ narration: "Il frappe." }, null, CTX);
    expect(r.ok).toBe(false);
    expect(r.problems.join(" ")).toMatch(/trop courte/);
  });

  test("scène vide", () => {
    const r = validateScene({ narration: "   " }, null, CTX);
    expect(r.ok).toBe(false);
    expect(r.problems.join(" ")).toMatch(/vide/);
  });

  test("scène de 60 mots : trop longue", () => {
    const longue = Array.from({ length: 60 }, (_, i) => `mot${i}`).join(" ");
    const r = validateScene({ narration: longue }, null, CTX);
    expect(r.ok).toBe(false);
    expect(r.problems.join(" ")).toMatch(/trop longue/);
  });

  test("lieu inconnu du moteur", () => {
    const r = validateScene({ ...SCENE_OK, lieu: "chateau" }, null, CTX);
    expect(r.ok).toBe(false);
    expect(r.problems.join(" ")).toMatch(/Lieu inconnu/);
  });

  test("action inconnue du moteur", () => {
    const r = validateScene({ ...SCENE_OK, action: "jongler" }, null, CTX);
    expect(r.ok).toBe(false);
    expect(r.problems.join(" ")).toMatch(/Action inconnue/);
  });

  test("aucun lien avec la scène d'avant", () => {
    const prev = { narration: "Marcel frappe à la porte de son atelier. La serrure neuve ne reconnaît plus sa vieille clé." };
    const scene = { narration: "La pluie tombe sur le toit. La pendule avance lentement dans le couloir." };
    const r = validateScene(scene, prev, CTX);
    expect(r.ok).toBe(false);
    expect(r.problems.join(" ")).toMatch(/Pas de lien/);
  });

  test("la cause qui cite l'objet de la scène d'avant suffit à faire le lien", () => {
    const prev = { narration: "Marcel frappe à la porte de son atelier. La serrure neuve ne reconnaît plus sa vieille clé.", objet: "velo" };
    const scene = { narration: "La pluie tombe sur le toit. La pendule avance lentement dans le couloir.", cause: "le velo est resté dehors" };
    const r = validateScene(scene, prev, CTX);
    expect(r.ok).toBe(true);
  });

  test("mot inventé : suite de consonnes", () => {
    const r = validateScene({ narration: "Marcel attrape le schtrmpfl posé sur l'établi. Il le montre à Sami." }, null, CTX);
    expect(r.ok).toBe(false);
    expect(r.problems.join(" ")).toMatch(/Mot inventé/);
  });

  test("mot inventé : aucune voyelle", () => {
    const r = validateScene({ narration: "Marcel attrape le xkrttp posé sur l'établi. Il le montre à Sami." }, null, CTX);
    expect(r.ok).toBe(false);
    expect(r.problems.join(" ")).toMatch(/Mot inventé/);
  });

  test("limite connue : « blorfement » ressemble à du français et n'est pas signalé", () => {
    // Sans dictionnaire, une suite de lettres qui suit les règles du français
    // ne peut pas être reconnue comme inventée. On l'assume et on le teste,
    // plutôt que de refuser des mots rares mais vrais.
    expect(looksInvented("blorfement")).toBe(false);
  });

  test("mot interdit : la maladie", () => {
    const r = validateScene({ narration: "Marcel parle de sa maladie au boulanger. Il reste devant la porte de l'atelier." }, null, CTX);
    expect(r.ok).toBe(false);
    expect(r.problems.join(" ")).toMatch(/Sujet interdit/);
  });

  test("mot interdit ajouté par l'appelant", () => {
    const r = validateScene(
      { narration: "Marcel raconte la bagarre de la veille. Il reste devant la porte de l'atelier fermé." },
      null,
      { ...CTX, motsInterdits: ["bagarre"] },
    );
    expect(r.ok).toBe(false);
    expect(r.problems.join(" ")).toMatch(/Sujet interdit/);
  });

  test("formule creuse en fin de phrase", () => {
    const r = validateScene({ narration: "Marcel range ses outils dans la caisse et pour toujours il referme la porte." }, null, CTX);
    expect(r.ok).toBe(false);
    expect(r.problems.join(" ")).toMatch(/remplissage/);
  });
});

describe("validateScene — scènes réelles du script Marcel", () => {
  const marcel = JSON.parse(readFileSync(new URL("../../scratch/script_marcel.json", import.meta.url), "utf8"));
  const scenes = marcel.scenes as { narration: string; temps?: string; fait?: string; cause?: string }[];

  test("le texte d'hier, d'une seule phrase, est refusé pour le découpage", () => {
    const r = validateScene(scenes[0], null, CTX);
    expect(r.ok).toBe(false);
    expect(r.problems.join(" ")).toMatch(/2 ou 3/);
  });

  test("la scène 1 découpée en deux phrases passe", () => {
    const narration =
      "Chaque mois, quelqu'un du quartier revient des morts. Ce mois-ci, c'est Marcel, le réparateur de vélos de la rue.";
    const r = validateScene({ ...scenes[0], narration }, null, CTX);
    expect(r.problems).toEqual([]);
    expect(r.ok).toBe(true);
  });

  test("la scène 2 découpée garde le lien avec la scène 1 par le mot « vélo »", () => {
    const narration =
      "Il veut finir le vélo rouge promis à Lila. Le rideau de fer est baissé. Sa vieille clé ne rentre plus dans la serrure neuve.";
    const prev = {
      ...scenes[0],
      narration: "Chaque mois, quelqu'un du quartier revient des morts. Ce mois-ci, c'est Marcel, le réparateur de vélos de la rue.",
    };
    const r = validateScene({ ...scenes[1], narration }, prev, CTX);
    expect(r.problems).toEqual([]);
    expect(r.ok).toBe(true);
  });

  test("la même scène 2 vidée de son lien ne passe plus", () => {
    const sansLien = { ...scenes[1], narration: "Le vent pousse la porte cochère. La pendule avance sans bruit." };
    const r = validateScene(sansLien, scenes[0], CTX);
    expect(r.ok).toBe(false);
    expect(r.problems.join(" ")).toMatch(/Pas de lien/);
  });
});
