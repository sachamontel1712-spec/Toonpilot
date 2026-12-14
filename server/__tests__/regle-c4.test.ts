/**
 * Règle C4 — « Apparitions douces (bonus) ».
 *
 * Elle exige : si un élément apparaît avec une animation, la durée est de 150 à
 * 250 ms, sans rebond. Le contrôle lit les durées `animation` et
 * `animation-duration` de la feuille de style.
 *
 * Deux constats, vérifiés ici :
 *  - le contrôle attrape une durée hors plage (400 ms) et accepte 200 ms ;
 *  - nos pages n'ont aucune animation d'apparition (que des transitions) : la
 *    règle n'a donc rien à mesurer et reste « non vérifiée », ce qui est juste.
 */
import { describe, expect, test } from "bun:test";
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const require = createRequire(import.meta.url);
/* Le module est un fichier CJS : il s'exporte sur module.exports. */
const regles = require("../../niches/generateur/regles.js");

const page = (css: string) => ({ html: '<div class="x">a</div>', css, fiche: {} });
const c4 = (css: string) => regles.verifier(page(css)).find((r: { id: string }) => r.id === "C4");

describe("la règle C4 mesure vraiment les durées", () => {
  test("400 ms est hors plage : le contrôle refuse", () => {
    const r = c4(".x{animation:apparait .4s ease-out}");
    expect(r.statut).not.toBe("reussi");
    expect(r.message).toContain("0.4");
  });

  test("200 ms est dans la plage : le contrôle accepte", () => {
    const r = c4(".x{animation:apparait 200ms ease-out}");
    expect(r.statut).toBe("reussi");
    expect(r.message).toContain("200 ms");
  });

  test("sans animation, la règle le dit au lieu d'inventer", () => {
    const r = c4(".x{transition:opacity .3s ease}");
    expect(r.statut).toBe("non_verifie");
    expect(r.message).toContain("Aucune apparition animée");
  });

  test("les sites livrés n'ont aucune animation d'apparition", () => {
    const css = readFileSync(join(import.meta.dir, "..", "..", "niches", "exemples", "boulanger", "style.css"), "utf8");
    expect(css).not.toMatch(/@keyframes/);
    expect(css).not.toMatch(/[^-]animation\s*:/);
  });
});
