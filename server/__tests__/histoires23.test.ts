/**
 * Série 23 — catalogue fermé décors/objets :
 *   - le prompt du plan ne propose que des identifiants réels ;
 *   - un lieu ou un objet hors catalogue est refusé (avertissement + réécriture
 *     ciblée) avec un fournisseur factice, sans réseau ni clé ;
 *   - le validateur de scène refuse aussi un objet hors catalogue.
 */
import { describe, expect, test } from "bun:test";
import { SET_IDS_SERVER } from "../decors";
import {
  OBJETS_CATALOGUE,
  OBJET_IDS_SERVER,
  corrigerCataloguePlan,
  estDecorCatalogue,
  estObjetCatalogue,
  objetsPrompt,
  resoudreDecorCatalogue,
  resoudreObjetCatalogue,
} from "../catalogue";
import { validateScene } from "../sceneValidate";
import { smallScript } from "../smallScript";
import { createBudget } from "../budget";
import { getStyle } from "../styles";
import { ACTION_IDS } from "../llm";
import { decorPourScene, resolveLieu } from "../../web/js/sets.js";
import { aspectDe, costumeRevenantDefini } from "../../web/js/casting.js";

const style = getStyle("roblox");
const ACTIONS = [...ACTION_IDS];

const PHRASE =
  "Sami traverse la classe avec le ballon rouge. Marcel attend près du mur gris et il regarde encore.";
const MOTS_PHRASE = PHRASE.split(/\s+/).filter(Boolean).length;

function planAvecHorsCatalogue(n = 6): string {
  return JSON.stringify({
    objectif: "rapporter le ballon",
    objetCle: "parapluie magique",
    heros: "Sami, veste rouge",
    secondaire: "Lino, casquette bleue",
    central: "Marcel, veste grise",
    scenes: Array.from({ length: n }, (_, i) => ({
      temps: i === 0 ? "a" : i === n - 1 ? "f" : "b",
      lieu: i === 0 ? "cour de la lune" : "street",
      heure: "jour",
      action: "marcher",
      obstacle: "Marcel attend",
      fait: i === 0 ? "Sami traverse la classe avec le ballon" : `Sami traverse la rue avec le ballon ${i + 1}`,
      cause: "la règle du quartier",
      qui: "heros",
    })),
  });
}

describe("catalogue décors et objets", () => {
  test("tous les décors du moteur sont reconnus, aucun décor inventé", () => {
    for (const id of SET_IDS_SERVER) expect(estDecorCatalogue(id)).toBe(true);
    expect(estDecorCatalogue("cour d'ecole")).toBe(true);
    expect(resoudreDecorCatalogue("cour d'ecole")).toBe("cour_ecole");
    expect(estDecorCatalogue("café")).toBe(true);
    expect(resoudreDecorCatalogue("café")).toBe("restaurant");
    expect(resoudreDecorCatalogue("lieu inventé")).toBe("");
  });

  test("revenant en costume gris : le costume du script est conservé", () => {
    const hugo = { nom: "Hugo", trait: "revenant en costume gris" };
    const look = aspectDe(hugo);
    expect(look.coat).toBe("#6c7078");
    expect(look.shirt).toBe("#eef1f4");
    expect(costumeRevenantDefini(hugo)).toBe(true);
    expect(costumeRevenantDefini({ nom: "Hugo", trait: "revenant" })).toBe(false);
  });

  test("le décor déclaré cour_ecole n'est pas remplacé par la rue", () => {
    expect(resolveLieu("cour_ecole")).toBe("cour_ecole");
    expect(resolveLieu("cour d'école")).toBe("cour_ecole");
    expect(resolveLieu("cour")).toBe("street");
    expect(decorPourScene({ lieu: "cour_ecole" }).id).toBe("cour_ecole");
    expect(decorPourScene({ lieu: "cour d'école" }).id).toBe("cour_ecole");
  });

  test("objets du catalogue : gâteau, lettre, sac, tasse, ballon, clé, appareil photo", () => {
    for (const id of ["gateau", "lettre", "sac", "tasse", "ballon", "cle", "appareil_photo"]) {
      expect(OBJET_IDS_SERVER).toContain(id);
    }
    expect(resoudreObjetCatalogue("gâteau")).toBe("gateau");
    expect(resoudreObjetCatalogue("appareil photo")).toBe("appareil_photo");
    expect(resoudreObjetCatalogue("tasse")).toBe("tasse");
    expect(resoudreObjetCatalogue("parapluie magique")).toBe("");
    expect(estObjetCatalogue("licorne")).toBe(false);
    expect(OBJETS_CATALOGUE.every((o) => o.emoji && o.rendu && Array.isArray(o.etats))).toBe(true);
    const prompt = objetsPrompt();
    for (const id of ["gateau", "lettre", "sac", "tasse", "ballon", "cle", "appareil_photo"]) {
      expect(prompt).toContain(id);
    }
  });

  test("validateScene refuse un objet hors catalogue", () => {
    const res = validateScene(
      {
        narration: "Sami range la licorne rouge dans le grand sac bleu. Marcel attend près du mur gris.",
        temps: "a",
        lieu: "street",
        heure: "jour",
        action: "marcher",
        objet: "licorne",
      },
      null,
      { lieux: SET_IDS_SERVER, actions: ACTIONS, objets: OBJET_IDS_SERVER, vocabulaire: ["licorne", "Sami", "Marcel"] },
    );
    expect(res.problems.some((p) => p.includes("Objet hors catalogue"))).toBe(true);
  });

  test("fournisseur factice : lieu et objet hors catalogue → avertissement + réécriture ciblée", async () => {
    const prompts: string[] = [];
    let planVu = false;
    const ask = async (prompt: string) => {
      prompts.push(prompt);
      if (prompt.startsWith("Tu prépares un film")) {
        planVu = prompt.includes("OBJETS DESSINABLES") && prompt.includes("tasse") && prompt.includes("appareil_photo");
        return planAvecHorsCatalogue(6);
      }
      if (prompt.includes("corriges UNIQUEMENT l'objet clé")) {
        return JSON.stringify({ objetCle: "ballon" });
      }
      if (prompt.includes("corriges UNIQUEMENT les lieux")) {
        return JSON.stringify({ scenes: [{ scene: 1, lieu: "classroom" }] });
      }
      if (prompt.startsWith("Tu réécris UNE scène")) {
        return JSON.stringify({ narration: PHRASE });
      }
      return JSON.stringify({ narration: PHRASE, titre: "TRAVERSE LA CLASSE" });
    };
    const script: any = await smallScript({
      topic: "Chaque mois, quelqu'un du quartier revient des morts.",
      lang: "fr",
      style,
      sceneCount: 6,
      targetSeconds: 90,
      budget: createBudget(200_000),
      ask,
      actions: ACTIONS,
      seed: 2,
    });
    expect(MOTS_PHRASE).toBeGreaterThanOrEqual(15);
    expect(planVu).toBe(true);
    const pObj = prompts.find((p) => p.includes("corriges UNIQUEMENT l'objet clé"));
    expect(pObj).toContain("HORS CATALOGUE");
    expect(pObj).toContain("parapluie magique");
    const pLieux = prompts.find((p) => p.includes("corriges UNIQUEMENT les lieux"));
    expect(pLieux).toContain("cour de la lune");
    expect(script.scenes[0].lieu).toBe("classroom");
    expect(script.scenes.every((s: any) => s.objet === "ballon")).toBe(true);
    const avert = script.scenes.flatMap((s: any) => s.problems || []);
    expect(avert.some((p: string) => p.includes("Objet clé hors catalogue") && p.includes("ballon"))).toBe(true);
    expect(avert.some((p: string) => p.includes("Lieu hors catalogue") && p.includes("classroom"))).toBe(true);
  });

  test("réécriture muette ou toujours hors catalogue : repli sûr, aucun objet promis", async () => {
    let appels = 0;
    const res = await corrigerCataloguePlan({
      sujet: "test",
      objetBrut: "parapluie magique",
      cellules: [{ lieu: "cour de la lune" }, { lieu: "street" }],
      ask: async () => {
        appels += 1;
        return JSON.stringify({ objetCle: "licorne", scenes: [{ scene: 1, lieu: "cour de la lune" }] });
      },
    });
    expect(appels).toBe(2);
    expect(res.objetCle).toBe("");
    expect(estDecorCatalogue(res.lieux[0])).toBe(true);
    expect(res.lieux[0]).not.toBe("cour de la lune");
    expect(res.lieux[1]).toBe("street");
    expect(res.messagesPlan.some((m) => m.includes("retiré"))).toBe(true);
    expect(res.parScene[0].message.includes("repli")).toBe(true);
  });
});
