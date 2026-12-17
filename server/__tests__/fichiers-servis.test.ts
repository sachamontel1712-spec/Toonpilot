import { describe, expect, test } from "bun:test";
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { dirname, join, resolve } from "node:path";

/**
 * Chaque script et chaque feuille de style référencé par une page sous
 * niches/ doit exister, et le générateur doit être servi par l'app avec
 * exactement les mêmes fichiers. Si une ligne manque dans FICHIERS_PREFILL,
 * ce test tombe avant même d'ouvrir un navigateur.
 */
const RACINE = join(import.meta.dir, "..", "..");
const GENERATEUR = join(RACINE, "niches", "generateur");

function htmlSous(dossier: string): string[] {
  const trouves: string[] = [];
  for (const nom of readdirSync(dossier)) {
    const chemin = join(dossier, nom);
    const st = statSync(chemin);
    if (st.isDirectory()) trouves.push(...htmlSous(chemin));
    else if (nom.toLowerCase().endsWith(".html")) trouves.push(chemin);
  }
  return trouves;
}

function refsLocales(html: string): string[] {
  const refs: string[] = [];
  for (const m of html.matchAll(/<script\b[^>]*\bsrc\s*=\s*["']([^"']+)["']/gi)) refs.push(m[1]);
  for (const m of html.matchAll(/<link\b[^>]*>/gi)) {
    const balise = m[0];
    if (!/rel\s*=\s*["'][^"']*stylesheet/i.test(balise)) continue;
    const href = balise.match(/\bhref\s*=\s*["']([^"']+)["']/i);
    if (href) refs.push(href[1]);
  }
  return refs.filter((r) => !/^(?:https?:|data:|\/\/|#)/i.test(r)).map((r) => r.split(/[?#]/)[0]);
}

const pages = htmlSous(join(RACINE, "niches"));
const manquants: string[] = [];
for (const page of pages) {
  for (const ref of refsLocales(readFileSync(page, "utf8"))) {
    const cible = resolve(dirname(page), ref);
    if (!existsSync(cible)) manquants.push(`${page.slice(RACINE.length + 1)} -> ${ref}`);
  }
}

describe("les scripts et feuilles servis", () => {
  test("chaque fichier référencé existe sous niches/", () => {
    expect(manquants).toEqual([]);
  });

  test("le générateur charge exactement les scripts servis par l'app", () => {
    const html = readFileSync(join(GENERATEUR, "index.html"), "utf8");
    const scripts = refsLocales(html);
    expect(scripts.length).toBeGreaterThanOrEqual(10);
    const sourceServeur = readFileSync(join(RACINE, "server", "index.ts"), "utf8");
    const bloc = sourceServeur.match(/const FICHIERS_PREFILL = new Set\(\[([\s\S]*?)\]\);/);
    expect(bloc).not.toBeNull();
    const servis = new Set([...(bloc![1].matchAll(/"([^"]+)"/g))].map((m) => m[1]));
    const oublies = scripts.filter((s) => !servis.has(s));
    expect(oublies).toEqual([]);
    const utilises = new Set(scripts);
    const enTrop = [...servis].filter((s) => !utilises.has(s));
    expect(enTrop).toEqual([]);
  });
});
