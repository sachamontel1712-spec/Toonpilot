/**
 * Règles de récit : H1 (liste noire, répétitions, « immobile », pronoms, fait du
 * plan), H2 (aucun trait ni nom d'un autre script), H3 (générateur simplifié :
 * bloquants 2 prénoms / fait montré / 15-28 mots, le reste en avertissement).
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

describe("H3 — générateur simplifié : bloquants et avertissements", () => {
  function modele(opts: { surScene?: (i: number, essai: number) => string | null } = {}) {
    const prompts: string[] = [];
    const essais: number[] = [0, 0, 0, 0, 0, 0];
    const ask = async (prompt: string) => {
      prompts.push(prompt);
      if (prompt.includes("DÉCORS (choisis")) return plan6();
      if (prompt.startsWith("Tu es le relecteur")) return relectureOk();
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
  const lancer = (ask: (p: string) => Promise<string>, sujet = SUJET) =>
    smallScript({ topic: sujet, lang: "fr", style, sceneCount: 6, targetSeconds: 90, budget: createBudget(300_000), ask, actions: [...ACTION_IDS], seed: 9 }) as any;
  const nb = (p: string, re: RegExp) => p.match(re)?.length || 0;

  test("BLOQUANT : une scène sous 15 mots est relancée (pas d'appel d'étoffement)", async () => {
    const { ask, prompts } = modele({
      surScene: (i, essai) => (i === 2 && essai === 1 ? JSON.stringify({ narration: "Sami pousse l'ascenseur. Luc attend." }) : null),
    });
    const script = await lancer(ask);
    const retry = prompts.find((p) => p.includes("Corrige ces défauts") && p.includes("SCÈNE : 3 sur"));
    expect(retry).toBeDefined();
    expect(retry!).toContain("il en faut de 15 à 28");
    expect(prompts.some((p) => p.startsWith("Tu étoffes"))).toBe(false);
    expect(script.scenes[2].narration).toBe(bonneScene(2));
  });

  test("BLOQUANT : une scène de plus de 28 mots est relancée", async () => {
    const long = `${bonneScene(0)} Le carnet reste ouvert sur la table du palier pendant que la minuterie compte.`;
    const { ask, prompts } = modele({ surScene: (i, essai) => (i === 0 && essai === 1 ? JSON.stringify({ narration: long }) : null) });
    await lancer(ask);
    const retry = prompts.find((p) => p.includes("Corrige ces défauts") && p.includes("SCÈNE : 1 sur"));
    expect(retry).toBeDefined();
    expect(retry!).toContain("il en faut de 15 à 28");
  });

  test("BLOQUANT : trois prénoms dans la scène la font relancer", async () => {
    const trois = "Sami donne l'ascenseur un et enfin raconte son aveu. Lila et Luc notent chaque aveu un dans leur carnet rouge usé.";
    const { ask, prompts } = modele({ surScene: (i, essai) => (i === 0 && essai === 1 ? JSON.stringify({ narration: trois }) : null) });
    await lancer(ask);
    const retry = prompts.find((p) => p.includes("Corrige ces défauts") && p.includes("SCÈNE : 1 sur"));
    expect(retry).toBeDefined();
    expect(retry!).toContain("Garde 2 personnages");
  });

  test("AVERTISSEMENT : une formule de la liste noire est notée dans la scène, sans relance", async () => {
    const avec = "Sami frappe l'ascenseur deux et avoue sans succès son aveu. Lila écrit son aveu deux dans son carnet gris usé aujourd'hui.";
    const { ask, prompts } = modele({ surScene: (i) => (i === 1 ? JSON.stringify({ narration: avec }) : null) });
    const script = await lancer(ask);
    expect(nb(prompts.join("\n"), /SCÈNE : 2 sur/g)).toBe(1);
    expect(script.scenes[1].narration).toBe(avec);
    expect((script.scenes[1].problems || []).join(" ")).toMatch(/Formule de remplissage/);
  });

  test("AVERTISSEMENT : « immobile » déjà dit est noté, sans relance", async () => {
    const avecImmo = "Sami pousse l'ascenseur un, immobile, et raconte son aveu. Luc note son aveu un dans son carnet rouge usé aujourd'hui.";
    const autreImmo = "Sami frappe l'ascenseur deux, immobile, et avoue son aveu. Lila écrit son aveu deux dans son carnet gris usé aujourd'hui.";
    const { ask, prompts } = modele({ surScene: (i) => (i === 0 ? JSON.stringify({ narration: avecImmo }) : i === 1 ? JSON.stringify({ narration: autreImmo }) : null) });
    const script = await lancer(ask);
    expect(nb(prompts.join("\n"), /SCÈNE : 2 sur/g)).toBe(1);
    expect((script.scenes[1].problems || []).join(" ")).toMatch(/immobile » a déjà servi/);
  });

  test("AVERTISSEMENT : un geste du plan non lu est noté, sans relance", async () => {
    const sansGeste = "Sami regarde l'ascenseur un et enfin raconte son aveu. Lila note cet aveu un dans son carnet rouge usé.";
    const { ask, prompts } = modele({ surScene: (i) => (i === 0 ? JSON.stringify({ narration: sansGeste }) : null) });
    const script = await lancer(ask);
    expect(nb(prompts.join("\n"), /SCÈNE : 1 sur/g)).toBe(1);
    expect((script.scenes[0].problems || []).join(" ")).toMatch(/Le geste du plan \(pousser\)/);
  });

  test("BLOQUANT : une scène qui ignore le fait du plan est relancée avec le fait", async () => {
    const { ask, prompts } = modele({
      surScene: (i, essai) =>
        i === 3 && essai === 1 ? JSON.stringify({ narration: "Luc regarde la porte du palier ce matin. Lila range chaque papier dans son carnet jaune usé." }) : null,
    });
    const script = await lancer(ask);
    const retry = prompts.find((p) => p.includes("ne montre pas le fait du plan"));
    expect(retry).toBeDefined();
    expect(retry!).toContain(fait(3));
    expect(script.scenes[3].narration).toBe(bonneScene(3));
  });

  test("EXEMPLE : le prompt porte A5_main comme exemple d'un autre sujet, et ses noms n'entrent pas dans le script", async () => {
    const { ask, prompts } = modele();
    const script = await lancer(ask);
    const p1 = prompts.find((p) => p.includes("SCÈNE : 1 sur"))!;
    expect(p1).toContain("EXEMPLE D'UN AUTRE SUJET (ne rien en reprendre : ni noms, ni objets, ni décors)");
    expect(p1).toContain("Léo montre le gâteau à Marc, le gardien.");
    const texte = script.scenes.map((s: any) => s.narration).join(" ") + " " + JSON.stringify(script.distribution);
    expect(texte).not.toMatch(/Léo|Marc|Zoé|gâteau/);
  });
});

describe("H2 — fuite entre scripts", () => {
  /** Sujet + distribution donnés : chaque scène est valable pour CE sujet. */
  function modeleDe(topic: string) {
    const nom = (raw: string) => raw.split(/[\s,]+/)[0];
    const plan = (heros: string, secondaire: string, central: string) => {
      const H = nom(heros);
      const S = nom(secondaire);
      return JSON.stringify({
        objectif: `finir la chose de ${topic.slice(0, 40)}`,
        objetCle: "colis",
        heros,
        secondaire,
        central,
        scenes: Array.from({ length: 6 }, (_, i) => ({
          temps: ["a", "b", "c", "d", "e", "f"][i],
          lieu: SET_IDS_SERVER[i % SET_IDS_SERVER.length],
          heure: "soir",
          action: A[i % 6],
          fait: `${H} ${G[i % 6]} le colis ${NUM[i % 6]} et ${V[i % 6]} son aveu`,
          obstacle: `Le colis bloque ${NUM[i % 6]}`,
          qui: "heros",
        })),
      });
    };
    const prompts: string[] = [];
    const ask = async (prompt: string) => {
      prompts.push(prompt);
      if (prompt.includes("DÉCORS (choisis")) return plan(deux[0], deux[1], deux[2]);
      if (prompt.startsWith("Tu es le relecteur")) {
        return JSON.stringify({ regle: { ok: true, preuves: [1, 2], motif: "" }, but: { ok: true, preuves: [1, 6], motif: "" }, chute: { ok: true, preuves: [6], motif: "" }, noms: { ok: true, preuves: [1, 2], motif: "" } });
      }
      if (prompt.startsWith("Tu réécris UNE scène, sans changer son fait")) {
        const k = Number((prompt.match(/SCÈNE (\d+) sur/) || [])[1] || 1);
        return JSON.stringify({ narration: narr(k - 1) });
      }
      const i = Number((prompt.match(/SCÈNE : (\d+) sur/) || [])[1] || 1) - 1;
      return JSON.stringify({ narration: narr(i), text: "COLIS" });
    };
    const deux = ["", "", ""];
    const narr = (i: number) => {
      const H = nom(deux[0]), S = nom(deux[1]);
      if (i === 5) return `${H} dit toute la vérité. Le colis monte avec la lumière.`;
      return `${H} ${G[i % 6]} le colis ${NUM[i % 6]} et enfin ${V[i % 6]} son aveu. ${S} note le colis ${NUM[i % 6]} dans son carnet ${ADJ[i % 6]} usé.`;
    };
    const lancer = (d: string[]) => {
      deux[0] = d[0]; deux[1] = d[1]; deux[2] = d[2];
      return smallScript({ topic, lang: "fr", style, sceneCount: 6, targetSeconds: 90, budget: createBudget(300_000), ask, actions: [...ACTION_IDS], seed: 9 }) as any;
    };
    return { lancer, prompts };
  }

  test("un trait que le sujet ne dit pas est retiré (cicatrice au front)", async () => {
    const m = modeleDe(SUJET);
    const script = await m.lancer(["Sami, cicatrice au front", "Lila, manteau gris", "Luc, clé rouillée"]);
    expect(script.distribution.heros.trait).toBe("");
    const texte = m.prompts.join("\n") + " " + script.scenes.map((s: any) => s.narration).join(" ");
    expect(texte).not.toMatch(/cicatrice/i);
    expect(texte).not.toMatch(/\bfront\b/i);
  });

  test("un trait que le sujet dit reste (le gâteau du sujet de l'ascenseur)", async () => {
    const m = modeleDe("Dans cet immeuble, l'ascenseur ne monte que si on dit la vérité devant le gâteau.");
    const script = await m.lancer(["Sami, gâteau rouge", "Lila, manteau gris", "Luc, clé rouillée"]);
    expect(script.distribution.heros.trait).toContain("gâteau");
  });

  test("deux scripts de sujets différents : aucun nom ni trait du premier dans le second", async () => {
    const m1 = modeleDe("Dans cet immeuble, l'ascenseur ne monte que si on dit la vérité.");
    const s1 = await m1.lancer(["Sami, cicatrice au front", "Lila, manteau gris", "Luc, clé rouillée"]);
    const m2 = modeleDe("Dans cette ville, il est interdit de dire bonjour avant midi.");
    const s2 = await m2.lancer(["Nora, écharpe verte", "Paul, bonnet bleu", "Inès, panier rouge"]);
    const texte2 = m2.prompts.join("\n") + " " + s2.scenes.map((s: any) => s.narration).join(" ") + " " + JSON.stringify(s2.distribution);
    for (const interdit of ["Sami", "Lila", "Luc", "cicatrice"]) {
      expect(texte2).not.toMatch(new RegExp(interdit, "i"));
    }
    expect(texte2).not.toMatch(/front/i);
    expect(s1.distribution.heros.nom).toBe("Sami");
    expect(s2.distribution.heros.nom).toBe("Nora");
  });
});
