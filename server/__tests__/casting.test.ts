import { describe, expect, test } from "bun:test";
import {
  aspectDe,
  cadreDe,
  castDeScene,
  estRevenant,
  figurantsDe,
  nomCite,
} from "../../web/js/casting.js";
import { objectForSet, sceneProp } from "../../web/js/sets.js";

/**
 * La distribution écrite devient la distribution à l'écran. Ces tests tiennent
 * le pont : quels personnages entrent dans une scène, à quoi ils ressemblent,
 * et combien de figurants restent discrets.
 */

const distribution = {
  heros: { nom: "Léo", trait: "vingt ans, veste de cuir noir", role: "heros" },
  secondaire: { nom: "Sara", trait: "jeune femme, foulard rouge", role: "secondaire" },
  central: { nom: "Marc", trait: "revenant en costume gris", role: "central" },
};

describe("qui entre dans la scène", () => {
  test("la scène nomme Sara : elle seule est là", () => {
    const cast = castDeScene({ narration: "Sara tend l'enveloppe à la main." }, distribution);
    expect(cast.secondaire?.nom).toBe("Sara");
    expect(cast.heros).toBeNull();
    expect(cast.central).toBeNull();
    expect(cast.aucun).toBe(false);
  });

  test("le prénom s'écrit avec ou sans accent", () => {
    expect(nomCite("LEO court sous la pluie.", "Léo")).toBe(true);
    expect(nomCite("Léo court sous la pluie.", "Léo")).toBe(true);
    expect(nomCite("Le lion court.", "Léo")).toBe(false);
  });

  test("les trois noms réunis : les trois personnages sont là", () => {
    const cast = castDeScene({ narration: "Léo voit Marc. Sara recule." }, distribution);
    expect([cast.heros, cast.secondaire, cast.central].filter(Boolean).length).toBe(3);
  });

  test("aucun nom : personne à l'écran", () => {
    const cast = castDeScene({ narration: "La pluie tombe sur le trottoir." }, distribution);
    expect(cast.aucun).toBe(true);
    expect([cast.heros, cast.secondaire, cast.central].filter(Boolean).length).toBe(0);
  });

  test("la scène déclare « revenant » : il est là même sans son prénom", () => {
    const cast = castDeScene({ narration: "Une ombre passe.", qui: "revenant" }, distribution);
    expect(cast.central?.nom).toBe("Marc");
    expect(cast.revenant).toBe(true);
  });

  test("la scène déclare « tous » : les trois entrent", () => {
    const cast = castDeScene({ narration: "La rue se vide.", qui: "tous" }, distribution);
    expect([cast.heros, cast.secondaire, cast.central].filter(Boolean).length).toBe(3);
  });

  test("sans distribution, rien n'est inventé", () => {
    const cast = castDeScene({ narration: "Léo court." }, null);
    expect(cast.aucun).toBe(true);
  });
});

describe("à quoi ils ressemblent", () => {
  test("Marc, revenant en costume gris : veste et pantalon gris", () => {
    const look = aspectDe(distribution.central);
    expect(look.coat).toBe("#6c7078");
    expect(look.shirt).toBe("#eef1f4");
    expect(estRevenant(distribution.central)).toBe(true);
  });

  test("Léo en veste de cuir : une veste noire, pas un pull orange", () => {
    const look = aspectDe(distribution.heros);
    expect(look.vest).toBe("#24252b");
    expect(look.shirt).not.toBe("#ff6a12");
  });

  test("Sara et son foulard rouge : le foulard est rouge", () => {
    const look = aspectDe(distribution.secondaire);
    expect(look.scarf).toBe("#c0392b");
    expect(look.sex).toBe("f");
  });

  test("deux personnes différentes ne se ressemblent pas", () => {
    const a = aspectDe(distribution.heros);
    const b = aspectDe(distribution.secondaire);
    expect(a.shirt === b.shirt && a.cut === b.cut && a.skin === b.skin).toBe(false);
  });

  test("chaque aspect est stable : deux appels donnent le même personnage", () => {
    expect(aspectDe(distribution.heros)).toEqual(aspectDe(distribution.heros));
  });

  test("un objet central n'est pas un revenant", () => {
    expect(estRevenant({ nom: "la lettre", trait: "une lettre jaunie", role: "central" })).toBe(false);
  });

  test("une personne vivante n'est pas bleuie", () => {
    expect(estRevenant({ nom: "Lila", trait: "la petite voisine de neuf ans", role: "central" })).toBe(false);
  });
});

describe("les figurants", () => {
  test("aucun en intérieur", () => {
    expect(figurantsDe({ interieur: true, heure: "jour", presents: 1 })).toBe(0);
  });

  test("deux au plus", () => {
    expect(figurantsDe({ interieur: false, heure: "jour", presents: 0 })).toBeLessThanOrEqual(2);
  });

  test("plus rares la nuit", () => {
    const nuit = figurantsDe({ interieur: false, heure: "nuit", presents: 0 });
    const jour = figurantsDe({ interieur: false, heure: "jour", presents: 0 });
    expect(nuit).toBeLessThan(jour);
  });

  test("aucun quand deux personnages du script occupent déjà le cadre", () => {
    expect(figurantsDe({ interieur: false, heure: "jour", presents: 2 })).toBe(0);
  });
});

describe("la part dans le cadre", () => {
  test("un personnage entier dans le cadre donne 1", () => {
    const pts = [[300, 300], [800, 300], [800, 1500], [300, 1500]];
    expect(cadreDe(pts, 1080, 1920).ratio).toBeCloseTo(1, 5);
  });

  test("un personnage à moitié hors champ donne moins de 0,6", () => {
    const pts = [[-400, 300], [400, 300], [400, 1500], [-400, 1500]];
    const r = cadreDe(pts, 1080, 1920).ratio;
    expect(r).toBeLessThan(0.6);
    expect(r).toBeGreaterThan(0.3);
  });

  test("un personnage entièrement hors champ donne 0", () => {
    const pts = [[-800, 300], [-400, 300], [-400, 1500], [-800, 1500]];
    expect(cadreDe(pts, 1080, 1920).ratio).toBe(0);
  });
});

describe("l'objet de la scène", () => {
  test("une lettre reste une lettre", () => {
    expect(sceneProp({ narration: "Léo glisse la lettre sous la porte." })).toBe("\u2709\uFE0F");
  });

  test("la rue n'a plus de clé par défaut", () => {
    expect(objectForSet("street")).toBe("");
    expect(objectForSet("shopfront")).toBe("");
    expect(objectForSet("landing")).toBe("");
  });

  test("la scène sans objet nommé n'en montre pas un autre", () => {
    const narration = "Le vent pousse les feuilles sur le trottoir.";
    expect(sceneProp({ narration })).toBe("");
    expect(objectForSet("street")).toBe("");
  });
});
