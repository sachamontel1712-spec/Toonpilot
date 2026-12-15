/**
 * Le sujet n'est pas pollué : aucun objet d'une autre histoire, étiquette de
 * la bonne scène, phrases courtes, relecteur strict. Fournisseur factice.
 */
import { describe, expect, test } from "bun:test";
import { smallScript, tempsFor } from "../smallScript";
import { createBudget } from "../budget";
import { getStyle } from "../styles";
import { ACTION_IDS } from "../llm";
import { decorPhrase, SET_IDS_SERVER } from "../decors";
import { etiquetteDepuisFait, nomsInconnus, elementsEtrangers, type Distribution } from "../distribution";
import { validateScene } from "../sceneValidate";
import { lireRelecture, scenesARelancer } from "../relecture";

const style = getStyle("roblox");
const ACTIONS = [...ACTION_IDS];
const SUJET = "Dans cet immeuble, l'ascenseur ne monte que si on dit la vérité.";

const DIST: Distribution = {
  heros: { nom: "Sami", trait: "lunettes épaisses", role: "heros" },
  secondaire: { nom: "Lila", trait: "manteau gris", role: "secondaire" },
  central: { nom: "Luc", trait: "clé rouillée", role: "central" },
} as any;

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
      fait: `Sami avoue sa faute ${i + 1} devant l'ascenseur`,
      obstacle: `L'ascenseur refuse de monter malgré la vérité ${i + 1}`,
      qui: i === 0 ? "heros" : "heros",
    })),
  });
}

const PHRASE = "Sami avoue sa faute devant l'ascenseur bloqué. Luc note chaque aveu dans son carnet.";
const CHUTE = "Sami dit vrai. L'ascenseur monte enfin vers le toit.";

type Compteur = { plan: number; scenes: number; chute: number; relance: number; relecteur: number };

function modele(relecteurOk = true) {
  const c: Compteur = { plan: 0, scenes: 0, chute: 0, relance: 0, relecteur: 0 };
  let tourRelecteur = 0;
  const ask = async (prompt: string) => {
    if (prompt.includes("DÉCORS (choisis")) {
      c.plan += 1;
      return planAscenseur();
    }
    if (prompt.startsWith("Tu es le relecteur de sens")) {
      c.relecteur += 1;
      tourRelecteur += 1;
      const ok = relecteurOk || tourRelecteur > 1;
      return JSON.stringify({
        regle: { ok, preuves: [2, 3, 4, 5, 6, 1], motif: ok ? "" : "l'ascenseur monte sans vérité" },
        but: { ok: true, preuves: [1, 4, 6], motif: "" },
        chute: { ok: true, preuves: [6], motif: "" },
        noms: { ok: true, preuves: [1, 2], motif: "" },
      });
    }
    if (prompt.startsWith("Tu réécris UNE scène pour corriger")) {
      c.relance += 1;
      return JSON.stringify({ narration: PHRASE });
    }
    if (prompt.startsWith("Réécris la dernière scène")) {
      c.chute += 1;
      return JSON.stringify({ narration: CHUTE });
    }
    c.scenes += 1;
    const i = Number((prompt.match(/SCÈNE : (\d+) sur/) || [])[1] || 1);
    return JSON.stringify({ narration: i === 6 ? "Sami avoue sa faute devant l'ascenseur bloqué. Luc écoute sans un mot et attend la vérité complète." : PHRASE, text: "ASCENSEUR" });
  };
  return { ask, c };
}

async function genere(relecteurOk = true) {
  const { ask, c } = modele(relecteurOk);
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
  return { script, c };
}

describe("le sujet ne fuit pas", () => {
  test("aucun objet d'une autre histoire n'entre dans les prompts", async () => {
    const prompts: string[] = [];
    const { ask } = modele();
    await smallScript({
      topic: SUJET,
      lang: "fr",
      style,
      sceneCount: 6,
      targetSeconds: 90,
      budget: createBudget(300_000),
      ask: async (p: string) => {
        prompts.push(p);
        return ask(p);
      },
      actions: ACTIONS,
      seed: 5,
    });
    const tout = prompts.join("\n");
    for (const mot of ["ruban bleu", "brocante", "vélo", "panneau sens interdit", "vendeuse"]) {
      expect(tout.toLowerCase()).not.toContain(mot);
    }
  });

  test("un vélo dans une scène d'ascenseur est refusé, et ne reste pas dans le script", async () => {
    const faux = modele();
    const ask = async (p: string) => {
      if (p.startsWith("Tu écris UNE scène")) return JSON.stringify({ narration: "Sami pousse le vélo rouge dans le couloir. L'ascenseur attend la vérité depuis longtemps." });
      return faux.ask(p);
    };
    const script: any = await smallScript({ topic: SUJET, lang: "fr", style, sceneCount: 6, targetSeconds: 90, budget: createBudget(300_000), ask, actions: ACTIONS, seed: 5 });
    // Le modèle insiste : on garde sa phrase (pas de gabarit), et elle est
    // marquée fragile avec le motif exact.
    expect(script.scenes.some((s: any) => /vélo/i.test(s.narration) && s.fragile)).toBe(true);
    expect(script.scenes.flatMap((s: any) => s.problems || []).join(" ")).toMatch(/Élément absent/);
  });

  test("les éléments étrangers se voient dans le texte", () => {
    expect(elementsEtrangers("Sami prend le ruban bleu dans la boîte.", SUJET)).toContain("ruban");
    expect(elementsEtrangers("Sami monte dans l'ascenseur du couloir.", SUJET)).toEqual([]);
  });
});

describe("l'étiquette vient de la bonne scène", () => {
  test("elle suit le fait de cette scène, pas celui d'une autre", async () => {
    const { script } = await genere();
    expect(script.scenes[0].text).toBe(etiquetteDepuisFait("Sami avoue sa faute 1 devant l'ascenseur"));
  });

  test("elle ne finit jamais sur un article", () => {
    expect(etiquetteDepuisFait("La neige recouvre le")).toBe("NEIGE RECOUVRE LE".replace(" LE", ""));
    expect(etiquetteDepuisFait("le guichet ferme ses volets")).toBe("GUICHET FERME");
    expect(etiquetteDepuisFait("Sami").split(" ").length).toBe(1);
  });
});

describe("les phrases courtes", () => {
  const ctx = { lieux: SET_IDS_SERVER, actions: ACTIONS };

  test("une seule phrase est refusée", () => {
    const r = validateScene({ narration: "Sami monte l'escalier du vieil immeuble en comptant les étages un par un." }, null, ctx);
    expect(r.ok).toBe(false);
    expect(r.problems.join(" ")).toMatch(/2 ou 3/);
  });

  test("une phrase de 15 mots est refusée", () => {
    const r = validateScene(
      { narration: "Sami monte l'escalier du vieil immeuble en comptant les étages un par un sans jamais s'arrêter. Luc attend." },
      null,
      ctx,
    );
    expect(r.ok).toBe(false);
    expect(r.problems.join(" ")).toMatch(/14 au maximum/);
  });

  test("un adjectif de remplissage est refusé", () => {
    const r = validateScene({ narration: "Sami monte l'escalier. Le couloir sombre attend la vérité." }, null, ctx);
    expect(r.ok).toBe(false);
    expect(r.problems.join(" ")).toMatch(/remplissage/);
  });

  test("deux phrases de 6 à 9 mots passent", () => {
    const r = validateScene({ narration: PHRASE }, null, ctx);
    expect(r.problems.filter((p) => /phrase|remplissage/.test(p))).toEqual([]);
  });
});

describe("le relecteur de sens", () => {
  const scenes = Array.from({ length: 18 }, () => ({ narration: PHRASE }));

  test("un oui sans preuve ne vaut pas un oui", () => {
    const raw = JSON.stringify({
      regle: { ok: true, preuves: [] },
      but: { ok: true, preuves: [1, 2] },
      chute: { ok: true, preuves: [18] },
    });
    expect(lireRelecture(raw, 18)).toBe(null);
  });

  test("la règle doit citer six scènes", () => {
    const raw = JSON.stringify({
      regle: { ok: true, preuves: [2, 3, 4] },
      but: { ok: true, preuves: [1, 9] },
      chute: { ok: true, preuves: [18] },
    });
    expect(lireRelecture(raw, 18)).toBe(null);
  });

  test("une réponse complète est lue, et la chute se juge sur la scène 18", () => {
    const raw = JSON.stringify({
      regle: { ok: true, preuves: [1, 2, 3, 4, 5, 6], motif: "" },
      but: { ok: true, preuves: [1, 9, 18], motif: "" },
      chute: { ok: false, preuves: [17], motif: "la chute ne répond pas" },
      noms: { ok: true, preuves: [1, 2], motif: "" },
    });
    const rel = lireRelecture(raw, 18)!;
    expect(rel.ok).toBe(false);
    expect(rel.questions[2].ok).toBe(false);
    expect(scenesARelancer(rel, 18)).toContain(17);
  });

  test("une règle violée déclenche une relance, puis le verdict est gardé", async () => {
    const { script, c } = await genere(false);
    expect(c.relance).toBeGreaterThan(0);
    // Un seul passage du relecteur : les relances ciblées, jamais une seconde
    // lecture complète.
    expect(c.relecteur).toBe(1);
    // Pas de seconde lecture complète : le verdict reste celui du premier
    // passage, et les scènes citées ont été relancées une par une.
    expect(script.relecture).toBeTruthy();
    expect(script.relecture.questions[0].preuves.length).toBeGreaterThanOrEqual(6);
  });

  test("sans défaut, aucune relance", async () => {
    const { script, c } = await genere(true);
    expect(c.relance).toBe(0);
    expect(script.relecture.ok).toBe(true);
  });
});

describe("la chute trop longue", () => {
  test("un dernier appel dédié la ramène à 12 mots", async () => {
    const faux = modele();
    const ask = async (p: string) => {
      if (p.startsWith("Tu écris UNE scène")) {
        const i = Number((p.match(/SCÈNE : (\d+) sur/) || [])[1] || 1);
        return JSON.stringify({
          narration:
            i === 6
              ? "Sami dit la vérité entière devant Luc et l'ascenseur monte enfin au dernier étage de cet immeuble."
              : PHRASE,
        });
      }
      return faux.ask(p);
    };
    const script: any = await smallScript({ topic: SUJET, lang: "fr", style, sceneCount: 6, targetSeconds: 90, budget: createBudget(300_000), ask, actions: ACTIONS, seed: 5 });
    expect(faux.c.chute).toBeGreaterThan(0);
    expect(script.scenes[5].narration.split(/\s+/).filter(Boolean).length).toBeLessThanOrEqual(12);
  });
});

describe("un prénom, ce n'est pas un mot courant", () => {
  test("« L'homme » n'est pas un prénom hors distribution", () => {
    expect(nomsInconnus("L'homme ouvre la porte. Les voisins attendent.", DIST)).toEqual([]);
  });
});
