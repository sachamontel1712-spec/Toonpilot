/**
 * Règles de récit du matin (H1) : plancher de 20 mots par scène avec appel
 * d'étoffement dédié (action ou conséquence), liste noire de remplissage,
 * phrases répétées plus de deux fois, « immobile » une seule fois, pronoms
 * jamais comptés comme prénoms, fait du plan montré dans chaque scène.
 * Fournisseur factice : aucun réseau.
 */
import { describe, expect, test } from "bun:test";
import { motImmobileDejaDit, montreLeFait, repetitionDePhrase, smallScript } from "../smallScript";
import { validateScene } from "../sceneValidate";
import { nomsInconnus, prenomsCites } from "../distribution";
import { createBudget } from "../budget";
import { getStyle } from "../styles";
import { ACTION_IDS } from "../llm";
import { SET_IDS_SERVER } from "../decors";

const style = getStyle("roblox");
const SUJET = "Dans cet immeuble, l'ascenseur ne monte que si on dit la vérité.";
const CTX = { lieux: [...SET_IDS_SERVER], actions: [...ACTION_IDS], vocabulaire: [] as string[] };

const G = ["pousse", "frappe", "pose", "donne", "montre", "appelle"];
const A = ["pousser", "frapper", "poser", "donner", "montrer", "appeler"];
const V = ["raconte", "avoue", "explique", "répète", "signe", "promet"];
const NUM = ["un", "deux", "trois", "quatre", "cinq", "six"];
const ADJ = ["rouge", "noir", "vert", "jaune", "bleu", "gris"];
const DEBUT2 = ["Luc note", "Lila écrit", "Luc relit", "Lila range", "Luc signe", "Lila garde"];

function fait(i: number): string {
  return `Sami ${G[i % 6]} l'ascenseur ${NUM[i % 6]} et ${V[i % 6]} son aveu`;
}

/** Scène valable : 20 mots, deux phrases, le fait du plan, aucun mot de la liste noire. */
function bonneScene(i: number): string {
  if (i === 5) return "Sami dit toute la vérité. L'ascenseur monte avec la lumière.";
  const objetAveu = ["chaque aveu", "son aveu", "cet aveu", "un aveu", "tout aveu", "l'aveu"][i % 6];
  return `Sami ${G[i % 6]} l'ascenseur ${NUM[i % 6]} et enfin ${V[i % 6]} son aveu. ${DEBUT2[i % 6]} ${objetAveu} ${NUM[i % 6]} dans son carnet ${ADJ[i % 6]} usé aujourd'hui.`;
}
const BONNE = (i: number) => JSON.stringify({ narration: bonneScene(i), text: "ASCENSEUR" });

function plan6(): string {
  return JSON.stringify({
    objectif: "monter au dernier étage en disant la vérité",
    objetCle: "ascenseur",
    heros: "Sami, lunettes épaisses",
    secondaire: "Lila, manteau gris",
    central: "Luc, clé rouillée",
    scenes: Array.from({ length: 6 }, (_, i) => ({
      temps: ["a", "b", "c", "d", "e", "f"][i],
      lieu: SET_IDS_SERVER[i % SET_IDS_SERVER.length],
      heure: "soir",
      action: A[i % 6],
      fait: fait(i),
      obstacle: `L'ascenseur bloque ${NUM[i % 6]}`,
      qui: "heros",
    })),
  });
}

function relectureOk(): string {
  return JSON.stringify({
    regle: { ok: true, preuves: [1, 2, 3, 4, 5, 6], motif: "" },
    but: { ok: true, preuves: [1, 5, 6], motif: "" },
    chute: { ok: true, preuves: [6], motif: "" },
    noms: { ok: true, preuves: [1, 2], motif: "" },
  });
}

const nbMots = (t: string) => t.split(/\s+/).filter(Boolean).length;

describe("H1 — liste noire de remplissage", () => {
  function controle(narration: string) {
    return validateScene({ narration, lieu: "street", heure: "jour", action: "marcher" } as any, null, CTX);
  }
  const BONNE2 = "Marc traverse la rue avec son vélo bleu. Il tient la lettre contre son manteau gris.";

  test("une scène propre passe", () => {
    const r = controle(BONNE2);
    expect(r.ok).toBe(true);
  });

  for (const [motif, phrase] of [
    ["sans succès", "Marc traverse la rue sans succès. Il tient la lettre contre son manteau gris."],
    ["sans aucun espoir", "Marc traverse la rue sans aucun espoir. Il tient la lettre contre son manteau gris."],
    ["la tension monte", "Marc traverse la rue et la tension monte. Il tient la lettre contre son manteau gris."],
    ["devient insupportable", "Marc traverse la rue, le bruit devient insupportable. Il tient la lettre contre son manteau gris."],
    ["le silence", "Marc traverse la rue dans le silence. Il tient la lettre contre son manteau gris."],
    ["nerveusement", "Marc traverse nerveusement la rue ce matin. Il tient la lettre contre son manteau gris."],
    ["fatal", "Marc traverse la rue d'un pas fatal ce matin. Il tient la lettre contre son manteau gris."],
  ] as const) {
    test(`« ${motif} » est refusé`, () => {
      const r = controle(phrase);
      expect(r.ok).toBe(false);
      expect(r.problems.join(" ")).toMatch(/remplissage/);
    });
  }

  test("« immobile » une fois passe, deux fois dans le film est refusé", () => {
    expect(motImmobileDejaDit("Marc reste immobile devant la porte.", "")).toBe(false);
    expect(motImmobileDejaDit("Marc reste immobile devant la porte.", "Hier Luc est resté immobile.")).toBe(true);
    expect(motImmobileDejaDit("Marc traverse la rue avec son vélo bleu.", "Hier Luc est resté immobile.")).toBe(false);
  });
});

describe("H1 — phrases répétées plus de deux fois", () => {
  const P = "Marc traverse la rue avec son vélo bleu.";
  test("la troisième fois est refusée", () => {
    expect(repetitionDePhrase(P, P + " " + P)).toContain("marc traverse la rue");
    expect(repetitionDePhrase(P, P)).toBe("");
  });
  test("un même début de trois mots revient au plus deux fois", () => {
    const a = "Le vieux chien dort sur le tapis du salon.";
    const b = "Le vieux chien mange sa gamelle ce soir.";
    expect(repetitionDePhrase(b, a + " " + a)).toBe("le vieux chien");
    expect(repetitionDePhrase(b, a)).toBe("");
  });
});

describe("H1 — pronoms jamais comptés comme prénoms", () => {
  test("Il, Elle, On ne sont pas des prénoms", () => {
    expect(prenomsCites("Elle monte dans l'ascenseur. Il attend. On écoute.")).toEqual([]);
    expect(prenomsCites("Marc attend. Elle monte. Il écoute.")).toEqual(["Marc"]);
  });
  test("nomsInconnus ignore les pronoms", () => {
    const dist = {
      heros: { nom: "Sami", trait: "", role: "heros" as const },
      secondaire: { nom: "Lila", trait: "", role: "secondaire" as const },
      central: { nom: "Luc", trait: "", role: "central" as const },
    };
    expect(nomsInconnus("Elle monte. Il attend. On reste.", dist)).toEqual([]);
  });
});

describe("H1 — fait du plan montré", () => {
  test("la scène qui montre le fait passe, celle qui l'ignore non", () => {
    expect(montreLeFait(bonneScene(0), fait(0))).toBe(true);
    expect(montreLeFait("Luc regarde la porte du palier ce matin.", fait(0))).toBe(false);
  });
});

describe("H1 — pipeline : fournisseur factice", () => {
  function modele(opts: { surScene?: (i: number, essai: number) => string | null; etoffe?: (prompt: string) => string }) {
    const prompts: string[] = [];
    const essais: number[] = [0, 0, 0, 0, 0, 0];
    const ask = async (prompt: string) => {
      prompts.push(prompt);
      if (prompt.includes("DÉCORS (choisis")) return plan6();
      if (prompt.startsWith("Tu es le relecteur")) return relectureOk();
      if (prompt.startsWith("Tu étoffes")) return opts.etoffe ? opts.etoffe(prompt) : JSON.stringify({ narration: bonneScene(1) });
      if (prompt.startsWith("Tu réécris UNE scène, sans changer son fait")) {
        const k = Number((prompt.match(/SCÈNE (\d+) sur/) || [])[1] || 1);
        return JSON.stringify({ narration: bonneScene(k - 1) });
      }
      const i = Number((prompt.match(/SCÈNE : (\d+) sur/) || [])[1] || 1) - 1;
      essais[i] += 1;
      const bad = opts.surScene?.(i, essais[i]) ?? null;
      if (bad !== null) return bad;
      return BONNE(i);
    };
    return { ask, prompts, essais };
  }
  const lancer = (ask: (p: string) => Promise<string>) =>
    smallScript({ topic: SUJET, lang: "fr", style, sceneCount: 6, targetSeconds: 90, budget: createBudget(300_000), ask, actions: [...ACTION_IDS], seed: 9 }) as any;

  test("une scène sous 20 mots est étoffée par un appel dédié (action ou conséquence)", async () => {
    let etoffe = "";
    const { ask, prompts } = modele({
      surScene: (i) => (i === 2 ? JSON.stringify({ narration: "Sami pousse l'ascenseur. Luc attend." }) : null),
      etoffe: (p) => {
        etoffe = p;
        return JSON.stringify({ narration: bonneScene(2) });
      },
    });
    const script = await lancer(ask);
    expect(etoffe).toContain("ACTION");
    expect(etoffe).toContain("CONSÉQUENCE");
    expect(etoffe).toContain("22 à 26 mots");
    expect(etoffe).toContain("elle fait 5 mots");
    expect(prompts.some((p) => p.startsWith("Tu étoffes"))).toBe(true);
    expect(nbMots(script.scenes[2].narration)).toBeGreaterThanOrEqual(20);
    expect(script.scenes[2].fragile).toBeFalsy();
  });

  test("une formule de la liste noire est refusée puis réécrite", async () => {
    const { ask, prompts } = modele({
      surScene: (i, essai) =>
        i === 1 && essai === 1
          ? JSON.stringify({ narration: "Sami frappe l'ascenseur deux et avoue son aveu. Lila écrit chaque aveu deux dans son carnet sans succès." })
          : null,
    });
    const script = await lancer(ask);
    const retry = prompts.find((p) => p.includes("Corrige ces défauts"));
    expect(retry).toBeDefined();
    expect(retry!).toMatch(/Formule de remplissage/);
    expect(script.scenes[1].narration).toBe(bonneScene(1));
    expect(script.scenes[1].fragile).toBeFalsy();
  });

  test("« immobile » déjà dit dans le film est refusé", async () => {
    const { ask, prompts } = modele({
      surScene: (i, essai) =>
        i === 0 && essai === 1
          ? JSON.stringify({ narration: "Sami pousse l'ascenseur un et reste immobile. Luc note son aveu un dans son carnet rouge usé." })
          : i === 1
            ? JSON.stringify({ narration: "Sami frappe l'ascenseur deux et reste immobile. Lila écrit son aveu deux dans son carnet gris usé." })
            : null,
      etoffe: () => JSON.stringify({ narration: bonneScene(1) }),
    });
    await lancer(ask);
    const retry = prompts.find((p) => p.includes("immobile » a déjà servi"));
    expect(retry).toBeDefined();
  });

  test("une scène qui ignore le fait du plan est relancée avec le fait", async () => {
    const { ask, prompts } = modele({
      surScene: (i, essai) =>
        i === 3 && essai === 1
          ? JSON.stringify({ narration: "Luc regarde la porte du palier ce matin. Lila range chaque papier dans son carnet jaune usé." })
          : null,
    });
    const script = await lancer(ask);
    const retry = prompts.find((p) => p.includes("ne montre pas le fait du plan"));
    expect(retry).toBeDefined();
    expect(retry!).toContain(fait(3));
    expect(script.scenes[3].narration).toBe(bonneScene(3));
  });
});
