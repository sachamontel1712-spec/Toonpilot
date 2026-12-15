/**
 * Audit histoires 14 : les six défauts signalés par Sacha.
 * Genre (il ⇒ homme, elle ⇒ femme), sujet unique du verbe, objet porté
 * persistant, caméra bornée, décors ascenseur/palier, accessoires sans mur.
 */
import { describe, expect, test } from "bun:test";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { parseImportedScript } from "../importScript";
import { distributionDuTexte, genreDePersonnage, lireDistribution, type Distribution } from "../distribution";
import {
  acteursDuGeste,
  aspectDe,
  avecGenres,
  genreDe,
  objetsPortesParScene,
  sujetDeScene,
} from "../../web/js/casting.js";
import {
  SET_IDS,
  bornesPiece,
  cameraDansPiece,
  etagesParScene,
  isIndoorSet,
  namedSet,
  porteCabineOuverte,
  sceneProp,
} from "../../web/js/sets.js";

const RACINE = join(import.meta.dir, "..", "..");
const lire = (f: string) => readFileSync(join(RACINE, "livrables", "test_ab", f), "utf8");
const scenesDe = (f: string) => parseImportedScript(lire(f)).scenes as any[];

function csv(f: string) {
  const chemin = join(RACINE, "livrables", f);
  if (!existsSync(chemin)) return null;
  const lignes = readFileSync(chemin, "utf8").trim().split(/\r?\n/);
  const head = lignes.shift()!.split(";");
  return lignes.map((l) => {
    const c = l.split(";");
    const o: Record<string, string> = {};
    head.forEach((h, i) => (o[h] = c[i] ?? ""));
    return o;
  });
}

describe("genre : il ⇒ homme, elle ⇒ femme", () => {
  test("le pronom et les accords du script décident du genre", () => {
    expect(genreDe({ nom: "Léo", trait: "", role: "heros" }, "Léo monte dans l'ascenseur. Il tient un gâteau.")).toBe("m");
    expect(genreDe({ nom: "Zoé", trait: "", role: "secondaire" }, "Zoé monte dans l'ascenseur. Elle tient un gâteau.")).toBe("f");
    expect(genreDePersonnage("Léo", "", "Léo monte. Il tient un gâteau.", ["Zoé"])).toBe("m");
    expect(genreDePersonnage("Zoé", "", "Zoé monte. Elle tient un gâteau.", ["Léo"])).toBe("f");
    expect(genreDePersonnage("Camille", "", "", [], "")).toBe("neutre");
  });

  test("le choix explicite de la distribution gagne toujours", () => {
    expect(genreDe({ nom: "Léo", trait: "", genre: "f" }, "Léo monte. Il tient un gâteau.")).toBe("f");
    expect(aspectDe({ nom: "Léo", trait: "", genre: "f" }).sex).toBe("f");
    expect(aspectDe({ nom: "Léo", trait: "", genre: "m" }).sex).toBe("m");
    expect(aspectDe({ nom: "Léo", trait: "", genre: "m" }).cut).not.toBe(aspectDe({ nom: "Léo", trait: "", genre: "f" }).cut);
  });

  test("A5_main et A1_court : genres lus dans les deux scripts", () => {
    const dA5 = distributionDuTexte(scenesDe("A5_main.txt"))!;
    const dA1 = distributionDuTexte(scenesDe("A1.txt"))!;
    expect([dA5.heros, dA5.secondaire, dA5.central].map((p) => `${p.nom}:${p.genre}`)).toEqual(["Léo:m", "Zoé:f", "Marc:m"]);
    expect([dA1.heros, dA1.secondaire, dA1.central].map((p) => `${p.nom}:${p.genre}`)).toEqual(["Léo:m", "Sara:f", "Marc:m"]);
    const avec = lireDistribution({
      heros: { nom: "Léo", trait: "", genre: "f" },
      secondaire: { nom: "Sara", trait: "", genre: "f" },
      central: { nom: "Marc", trait: "", genre: "m" },
    })!;
    expect(avec.heros.genre).toBe("f");
  });

  test("l'écran de distribution a un sélecteur de genre par personnage", () => {
    const create = readFileSync(join(RACINE, "web", "js", "views", "create.js"), "utf8");
    expect(create).toContain("panelDistribution");
    expect(create).toContain("data-genre-role");
    expect(create).toContain("distributionCourante()");
    expect(create).toContain("avecGenres");
  });
});

describe("sujet du verbe : un seul personnage fait le geste", () => {
  test("seul le sujet agit, l'autre réagit ; le destinataire reçoit", () => {
    const d = distributionDuTexte(scenesDe("A5_main.txt"))!;
    const sc = { narration: "Zoé donne le gâteau à Léo.", action: "donner" };
    expect(sujetDeScene(sc, d)).toBe("secondaire");
    expect(acteursDuGeste(sc, d)).toEqual(["secondaire"]);
    const rec = { narration: "Léo et Zoé s'embrassent.", action: "embrasser" };
    expect(acteursDuGeste(rec, d).length).toBeGreaterThan(1);
  });

  test("au plus un personnage fait le geste sur les 18 scènes des deux films", () => {
    for (const f of ["A5_main.txt", "A1.txt"]) {
      const scenes = scenesDe(f);
      const d = distributionDuTexte(scenes)!;
      let n = 0;
      for (const sc of scenes) {
        if (sc.action) n++;
        const acteurs = acteursDuGeste(sc, d);
        if (!/s'embrassent|se serrent la main|s'etreignent/.test(sc.narration || "")) {
          expect(acteurs.length).toBeLessThanOrEqual(1);
        }
      }
      expect(n).toBeGreaterThan(10);
    }
  });
});

describe("objet porté persistant", () => {
  test("A5 : le gâteau reste à Léo puis passe à Zoé quand elle le pose", () => {
    const scenes = scenesDe("A5_main.txt");
    const d = distributionDuTexte(scenes)!;
    const portes = objetsPortesParScene(scenes, d);
    expect(portes.length).toBe(18);
    expect(portes.some((p: any) => p.emoji === "🎂" && p.nomPorteur === "Léo" && !p.pose)).toBe(true);
    const fin = portes[portes.length - 1];
    expect(fin.nomPorteur).toBe("Zoé");
    expect(fin.pose).toBe(true);
  });

  test("A1 : la lettre reste à Marc puis Léo, la photo à Marc", () => {
    const scenes = scenesDe("A1.txt");
    const d = distributionDuTexte(scenes)!;
    const portes = objetsPortesParScene(scenes, d);
    expect(portes.length).toBe(18);
    expect(portes.some((p: any) => p && p.emoji === "✉️" && p.nomPorteur === "Marc")).toBe(true);
    expect(portes.some((p: any) => p && p.emoji === "✉️" && p.nomPorteur === "Léo")).toBe(true);
  });
});

describe("caméra bornée dans la pièce et décors ascenseur", () => {
  test("tous les décors fermés ont des bornes, la caméra est testée dedans", () => {
    for (const id of SET_IDS) {
      const b = bornesPiece(id);
      if (isIndoorSet(id) && id !== "bus") expect(b.ferme).toBe(true);
      else expect(b.ferme).toBe(false);
    }
    const e = bornesPiece("elevator");
    expect(cameraDansPiece("elevator", [0, 2.35, 3.0], 0.1)).toBe(true);
    expect(cameraDansPiece("elevator", [0, 2.35, 4.5], 0.1)).toBe(true);
    expect(cameraDansPiece("elevator", [0, 2.35, 7.0], 0.1)).toBe(false);
    expect(cameraDansPiece("elevator", [3.5, 2.35, 0], 0.1)).toBe(false);
  });

  test("les mots ascenseur, cabine, palier, couloir pilotent le décor", () => {
    expect(namedSet({ narration: "L'ascenseur monte." })).toBe("elevator");
    expect(namedSet({ narration: "Dans la cabine, Léo attend." })).toBe("elevator");
    expect(namedSet({ narration: "Il arrive sur le palier." })).toBe("landing");
    expect(namedSet({ narration: "Le couloir est long." })).toBe("hallway");
    const scenes = scenesDe("A5_main.txt");
    expect(scenes.filter((s) => namedSet(s) === "elevator").length).toBeGreaterThanOrEqual(12);
    const etages = etagesParScene(scenes);
    expect(etages.length).toBe(18);
    expect(Math.max(...etages)).toBeGreaterThanOrEqual(3);
    expect(porteCabineOuverte({ narration: "La porte s'ouvre sur le palier." })).toBe(true);
    expect(porteCabineOuverte({ narration: "Léo regarde le gâteau." })).toBe(false);
    const src = readFileSync(join(RACINE, "web", "js", "scene3d.js"), "utf8");
    expect(src).toContain("function buildElevator");
    expect(src).toContain("porteGauche");
    expect(src).toContain("porteDroite");
    expect(src).toContain("afficheur");
    expect(src).toContain('if (id === "elevator" || id === "hallway") return;');
    expect(src).not.toContain("lastScene?.fin === true");
  });

  test("le vélo n'est pas un accessoire de fin sans raison du script", () => {
    const scenes = scenesDe("A5_main.txt");
    expect(sceneProp(scenes[scenes.length - 1])).not.toBe("🚲");
    expect(sceneProp(scenes[scenes.length - 2])).not.toBe("🚲");
  });
});

describe("mesures du rendu v15 : les preuves des images", () => {
  const fichiers = [
    ["A5", "mesures_rendu_a5_main_v15.csv", "A5_main.txt", "Léo:m|Zoé:f|Marc:m"],
    ["A1", "mesures_rendu_a1_court_v15.csv", "A1.txt", "Léo:m|Sara:f|Marc:m"],
  ] as const;
  for (const [nom, fichier, script, genres] of fichiers) {
    test(`${nom} : caméra dans la pièce, 0 pixel hors décor, 0 accessoire dans un mur`, () => {
      const rows = csv(fichier);
      expect(rows).not.toBeNull();
      expect(rows!.length).toBeGreaterThan(100);
      expect(rows!.every((r) => r.camera_dans_piece === "oui")).toBe(true);
      expect(Math.max(...rows!.map((r) => Number(r.pct_hors_decor) || 0))).toBe(0);
      expect(Math.max(...rows!.map((r) => Number(r.prop_dans_mur) || 0))).toBe(0);
      for (const r of rows!) {
        if (!r.accessoires) continue;
        for (const a of r.accessoires.split("|")) {
          const [n, v] = a.split(":");
          expect(`${n}:${v}`).toBe(`${n}:0`);
        }
      }
    });

    test(`${nom} : objet tenu visible (> 0,6), porteur stable par scène, genres dans le CSV`, () => {
      const rows = csv(fichier)!;
      const scenes = scenesDe(script);
      const d: Distribution = distributionDuTexte(scenes)!;
      const distG: any = avecGenres(JSON.parse(JSON.stringify(d)), scenes);
      const portes: any[] = objetsPortesParScene(scenes, distG);
      expect(portes.length).toBe(18);
      expect(rows.every((r) => r.genre_persos === genres)).toBe(true);
      const tenus = rows.filter((r) => {
        const i = Number(r.scene_idx);
        return r.objet_porte_visible !== "" && portes[i] && !portes[i].pose;
      });
      expect(tenus.length).toBeGreaterThan(0);
      expect(Math.min(...tenus.map((r) => Number(r.objet_porte_visible)))).toBeGreaterThan(0.6);
      for (const r of rows) {
        const i = Number(r.scene_idx);
        if (i < 0 || !r.objet_porte_visible) continue;
        expect(r.porteur_scene).toBe(portes[i].nomPorteur);
        if (r.porteur) expect(r.porteur).toBe(r.porteur_scene);
      }
    });

    test(`${nom} : au plus 1 personnage fait le geste (sauf réciproque)`, () => {
      const rows = csv(fichier)!;
      for (const r of rows) {
        if (r.nb_persos_geste === "") continue;
        if (r.geste_reciproque === "1") continue;
        expect(Number(r.nb_persos_geste)).toBeLessThanOrEqual(1);
      }
    });
  }
});
