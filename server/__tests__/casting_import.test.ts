/**
 * Casting d'un script importé (audit be6422a) :
 * noms, traits, costumes, colonnes du CSV et rendu viennent UNIQUEMENT de la
 * distribution du script importé. Deux imports qui se suivent (A1 puis A5_main,
 * et l'inverse) restent deux castings séparés : aucun nom ni trait du premier
 * ne passe dans le second.
 */
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { parseImportedScript } from "../importScript";
import { distributionDuTexte, noms, nomsRendu } from "../distribution";

const RACINE = join(import.meta.dir, "..", "..");
const lire = (f: string) => readFileSync(join(RACINE, "livrables", "test_ab", f), "utf8");
const script = (f: string) => parseImportedScript(lire(f));

describe("casting : chaque script importé a sa propre distribution", () => {
  test("A5_main importé APRÈS A1 : Léo, Zoé, Marc — aucun nom ni trait de A1", () => {
    const dA1 = distributionDuTexte(script("A1.txt").scenes)!;
    expect(noms(dA1)).toEqual(["Léo", "Sara", "Marc"]);
    // import suivant : A5_main
    const dA5 = distributionDuTexte(script("A5_main.txt").scenes)!;
    expect(noms(dA5)).toEqual(["Léo", "Zoé", "Marc"]);
    const txtA5 = JSON.stringify(dA5).toLowerCase();
    for (const traitA1 of ["sara", "veste", "cuir", "costume", "foulard", "rouge", "revenant", "gris"]) {
      expect(txtA5).not.toContain(traitA1);
    }
  });

  test("A1 importé APRÈS A5_main : Léo, Sara, Marc — aucun nom ni trait de A5_main", () => {
    const dA5 = distributionDuTexte(script("A5_main.txt").scenes)!;
    expect(noms(dA5)).toEqual(["Léo", "Zoé", "Marc"]);
    const dA1 = distributionDuTexte(script("A1.txt").scenes)!;
    expect(noms(dA1)).toEqual(["Léo", "Sara", "Marc"]);
    const txtA1 = JSON.stringify(dA1).toLowerCase();
    for (const motA5 of ["zoé", "zoe", "gâteau", "gateau", "ascenseur"]) {
      expect(txtA1).not.toContain(motA5);
    }
    // les traits de A1 sont restés ceux de A1
    expect(dA1.heros.trait).toContain("veste");
    expect(dA1.secondaire.trait).toContain("foulard");
  });

  test("les colonnes du CSV et du rendu sont les noms de la distribution de la vidéo", () => {
    const dA5 = distributionDuTexte(script("A5_main.txt").scenes)!;
    const dA1 = distributionDuTexte(script("A1.txt").scenes)!;
    expect(nomsRendu({ distribution: dA5 })).toEqual(["Léo", "Zoé", "Marc"]);
    expect(nomsRendu({ distribution: dA1 })).toEqual(["Léo", "Sara", "Marc"]);
    expect(nomsRendu({})).toEqual([]);
    expect(nomsRendu({ distribution: null })).toEqual([]);
    // le CSV de mesures tire ses colonnes de nomsRendu (plus de liste figée)
    const mesure = readFileSync(join(RACINE, "scratch", "mesure_rendu_v12.ts"), "utf8");
    expect(mesure).toContain("dist0?.secondaire?.nom");
    expect(mesure).not.toContain('["Léo", "Sara", "Marc"]');
    // le rendu nomme et habille les personnages depuis video.distribution
    const scene3d = readFileSync(join(RACINE, "web", "js", "scene3d.js"), "utf8");
    expect(scene3d).toContain("const distribution = video?.distribution || null;");
    expect(scene3d).toContain('hero.root.name = distribution ? (distribution.heros?.nom || "héros") : "héros";');
    expect(scene3d).toContain('partner.root.name = distribution ? (distribution.secondaire?.nom || "ami") : "ami";');
    expect(scene3d).toContain("aspectDe(distribution.heros)");
    expect(scene3d).toContain("aspectDe(distribution.secondaire)");
  });
});
