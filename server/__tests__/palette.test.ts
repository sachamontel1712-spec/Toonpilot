import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

/**
 * La palette de Montaj : cinq couleurs, deux modes, aucune autre couleur.
 * Ces essais lisent les fichiers de la page : ils empêchent un retour des
 * anciennes teintes (turquoise, bleu nuit, violet) sans qu'on le voie.
 */
const RACINE = join(import.meta.dir, "..", "..");
const CSS = readFileSync(join(RACINE, "web", "app.css"), "utf8");
const HTML = readFileSync(join(RACINE, "web", "index.html"), "utf8");

const CINQ = ["#F5F1E8", "#C8A96A", "#3A3A3A", "#1E1E1E", "#121212"];

describe("palette", () => {
  test("les cinq couleurs sont déclarées, une par jeton", () => {
    for (const c of CINQ) expect(CSS).toContain(c);
    expect(CSS).toContain("--c1:");
    expect(CSS).toContain("--c2:");
    expect(CSS).toContain("--c5:");
  });

  test("aucune couleur en dur ne sort de la palette", () => {
    // On tolère le doré foncé du texte clair et la carte plus claire.
    const permises = [...CINQ, "#856427", "#FFFDF8"].map((c) => c.toLowerCase());
    const trouves = (CSS.match(/#[0-9a-fA-F]{6}/g) || []).map((c) => c.toLowerCase());
    const intrus = [...new Set(trouves.filter((c) => !permises.includes(c)))];
    expect(intrus).toEqual([]);
  });

  test("les anciennes teintes ont disparu", () => {
    for (const vieille of ["#0f7c8a", "#182238", "#8b7dff", "#35d399", "#ff5d5d", "#05070f", "#0b1020"]) {
      expect(CSS.toLowerCase()).not.toContain(vieille);
    }
  });

  test("les deux modes existent, le clair par défaut", () => {
    expect(CSS).toContain(':root[data-theme="sombre"]');
    expect(HTML).toContain('data-theme="clair"');
    // les anciennes valeurs gardent un sens au redémarrage
    expect(HTML).toContain('t === "nuit"');
  });

  test("le doré écrit en version foncée sur le clair", () => {
    const blocClair = CSS.slice(0, CSS.indexOf('[data-theme="sombre"]'));
    expect(blocClair).toContain("--acc-text: var(--acc-deep)");
    const blocSombre = CSS.slice(CSS.indexOf('[data-theme="sombre"]'));
    expect(blocSombre).toContain("--acc-text: color-mix");
  });

  test("le titre et la barre disent ce que fait Montaj", () => {
    expect(HTML).toContain("les sites de tes commerces");
    expect(CSS).toContain(".rail-sous-titre");
  });
});
