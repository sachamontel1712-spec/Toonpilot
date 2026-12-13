import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { ROOT } from "../db";
import { parseImportedScript } from "../importScript";
import { distributionDuTexte, simple } from "../distribution";
import { decorPourScene, SET_IDS } from "../../web/js/sets.js";

/**
 * A1 = livrables/test_ab/A1.txt : Marc (revenant, costume gris), Léo (veste en
 * cuir), Sara (foulard rouge). La distribution se lit dans CE fichier, et le
 * décor rendu est le lieu déclaré par chaque scène.
 */

const A1 = readFileSync(join(ROOT, "livrables", "test_ab", "A1.txt"), "utf8");
const scenes = parseImportedScript(A1).scenes;

describe("la distribution de A1 vient de son texte", () => {
  const dist = distributionDuTexte(scenes)!;

  test("les trois noms sont ceux du fichier", () => {
    expect([dist.heros.nom, dist.secondaire.nom, dist.central.nom].sort()).toEqual(["Léo", "Marc", "Sara"]);
  });

  test("Marc est le revenant, central, en costume gris", () => {
    expect(dist.central.nom).toBe("Marc");
    expect(simple(dist.central.trait)).toContain("revenant");
    expect(simple(dist.central.trait)).toContain("gris");
  });

  test("Léo est le héros, veste en cuir ; Sara est la seconde, foulard rouge", () => {
    expect(dist.heros.nom).toBe("Léo");
    expect(simple(dist.heros.trait)).toContain("cuir");
    expect(dist.secondaire.nom).toBe("Sara");
    expect(simple(dist.secondaire.trait)).toContain("rouge");
  });

  test("un second script importé juste après ne reprend aucun nom ni trait", () => {
    const autre = parseImportedScript(
      [
        "1. Nora pousse la porte du garage. Tom, combinaison bleue, la suit. Zoé attend dehors, écharpe verte.",
        "2. Tom lit la lettre de Nora. Zoé frappe à la vitre. Le garage sent l'huile et la poussière.",
        "3. Nora range l'outil. Zoé appelle Tom. La pluie tombe sur le toit.",
      ].join("\n"),
    ).scenes;
    const d2 = distributionDuTexte(autre);
    expect(d2).not.toBeNull();
    const noms1 = [dist.heros.nom, dist.secondaire.nom, dist.central.nom].map(simple);
    const noms2 = [d2!.heros.nom, d2!.secondaire.nom, d2!.central.nom].map(simple);
    expect(noms2.some((n) => noms1.includes(n))).toBe(false);
    expect(simple(d2!.heros.trait)).not.toContain("cuir");
  });
});

describe("le décor rendu est le lieu déclaré", () => {
  test("les 18 scènes de A1 déclarent un lieu connu : le décor est exactement celui-là", () => {
    expect(scenes.length).toBe(18);
    const rendus = scenes.map((s) => decorPourScene(s));
    scenes.forEach((s, i) => {
      expect(SET_IDS).toContain(String(s.lieu));
      expect(rendus[i].id).toBe(String(s.lieu));
      expect(rendus[i].repli).toBe(false);
      expect(rendus[i].avertissement).toBe("");
    });
  });

  test("un lieu inconnu prend un décor de la même famille, avec un avertissement", () => {
    const dehors = decorPourScene({ lieu: "hangar" });
    expect(dehors.repli).toBe(true);
    expect(dehors.id).toBe("street");
    expect(dehors.avertissement).toContain("hangar");
    const dedans = decorPourScene({ lieu: "crypte" });
    expect(dedans.id).toBe("hallway");
    expect(dedans.repli).toBe(true);
  });

  test("sans lieu déclaré, aucune consigne n'est imposée", () => {
    expect(decorPourScene({ narration: "Il pleut." }).id).toBe("");
  });
});
