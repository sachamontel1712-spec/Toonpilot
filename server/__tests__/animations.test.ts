/**
 * Les animations du site livré : discrètes, utiles, et jamais une mise en page
 * qui bouge. Le contrôle lit le CSS et le script que le moteur produit pour les
 * trois templates, comme le ferait l'hébergeur.
 */
import { describe, expect, test } from "bun:test";
import { join } from "node:path";

const ICI = "C:/Montaj/niches/generateur";
const sourcePalette = await Bun.file(join(ICI, "palette.js")).text();
const sourcePalettes = await Bun.file(join(ICI, "palettes.js")).text();
const sourceMoteur = await Bun.file(join(ICI, "moteur.js")).text();
const fabrique = new Function(
  `${sourcePalette}\n${sourcePalettes}\n${sourceMoteur}\nreturn { site: globalThis.MontajVitrine };`,
)() as any;

const FICHIERS = ["donnees-boulanger.json", "donnees-artisan.json", "donnees-coiffeur.json"];
const sites = [] as { nom: string; html: string; css: string; js: string }[];
for (const f of FICHIERS) {
  const fiche = JSON.parse(await Bun.file(join(ICI, f)).text());
  const p = fabrique.site.construireSite(fiche, { inlineCss: false });
  sites.push({ nom: f.replace("donnees-", "").replace(".json", ""), html: p.html, css: p.css, js: p.js });
}

/** Ce qui est animé, déclaration par déclaration. */
function declarations(css: string, propriete: "transition" | "animation") {
  return [...css.matchAll(new RegExp(propriete + "\\s*:\\s*([^;}]+)", "g"))].map((m) => m[1].trim());
}

/** Les durées d'une déclaration, en millisecondes. */
function durees(valeur: string) {
  return [...valeur.matchAll(/([\d.]+)\s*(ms|s)\b/g)].map((m) => parseFloat(m[1]) * (m[2] === "ms" ? 1 : 1000));
}

describe("les animations du site livré", () => {
  test.each(sites.map((s) => [s.nom, s] as const))("%s : seul le mouvement accepté anime", (_, s) => {
    const debut = s.css.indexOf("@media (prefers-reduced-motion:no-preference)");
    const fin = s.css.indexOf("@media (prefers-reduced-motion:reduce)");
    expect(debut).toBeGreaterThan(0);
    expect(fin).toBeGreaterThan(debut);
    const avant = s.css.slice(0, debut);
    const dedans = s.css.slice(debut, fin);
    /* Aucune transition ni animation en dehors du bloc « mouvement accepté ». */
    expect(declarations(avant, "transition").length).toBe(0);
    expect(declarations(avant, "animation").length).toBe(0);
    expect(declarations(dedans, "transition").length).toBeGreaterThan(0);
    /* Aucun contenu caché hors du bloc : sans script, tout est visible. */
    expect(avant).not.toContain("opacity:0");
    expect(avant).not.toContain("visibility:hidden");
  });

  test.each(sites.map((s) => [s.nom, s] as const))("%s : uniquement opacity et transform", (_, s) => {
    const animees: string[] = [];
    /* Les propriétés animées : on découpe sur les virgules hors parenthèses,
       puis on prend le mot qui précède la durée. */
    for (const valeur of declarations(s.css, "transition")) {
      const parties: string[] = [];
      let profondeur = 0;
      let courant = "";
      for (const c of valeur) {
        if (c === "(") profondeur += 1;
        if (c === ")") profondeur -= 1;
        if (c === "," && profondeur === 0) {
          parties.push(courant);
          courant = "";
          continue;
        }
        courant += c;
      }
      parties.push(courant);
      for (const partie of parties) {
        const mots = partie.trim().split(" ").filter(Boolean);
        const i = mots.findIndex((m) => parseFloat(m) > 0 && /^[0-9.]+m?s$/.test(m));
        if (i > 0) animees.push(mots[i - 1]);
      }
    }
    const interdites = animees.filter((p) => !["opacity", "transform"].includes(p));
    expect(interdites).toEqual([]);
    /* Rien de ce qui déplace la page ne peut être animé. */
    for (const p of ["width", "height", "top", "left", "margin", "padding", "box-shadow", "filter"]) {
      expect(animees).not.toContain(p);
    }
  });

  test.each(sites.map((s) => [s.nom, s] as const))("%s : durées entre 150 et 400 ms, sans boucle", (_, s) => {
    const toutes = [...declarations(s.css, "transition"), ...declarations(s.css, "animation")];
    for (const d of toutes) {
      for (const ms of durees(d)) {
        expect(ms).toBeGreaterThanOrEqual(150);
        expect(ms).toBeLessThanOrEqual(400);
      }
    }
    /* Aucune animation infinie, aucune animation du tout : que des transitions. */
    expect(s.css).not.toContain("infinite");
    expect(s.css).not.toContain("@keyframes");
    expect(declarations(s.css, "animation")).toEqual([]);
  });

  test.each(sites.map((s) => [s.nom, s] as const))("%s : les quatre gestes sont là", (_, s) => {
    /* 1. Les sections arrivent quand elles entrent à l'écran. */
    expect(s.css).toContain("main section,main .carte,main .formule,main .avis{transition:opacity .3s");
    expect(s.css).toContain(".attente{opacity:0;transform:translateY(10px)}");
    /* 2. Le survol d'un bouton, sous une souris seulement. */
    expect(s.css).toContain("@media (hover:hover)");
    expect(s.css).toContain(".btn:hover{transform:translateY(-1px)}");
    /* 3. Le survol des cartes. */
    expect(s.css).toContain(".carte:hover,.formule:hover,.avis:hover{transform:translateY(-2px)}");
    /* 4. La barre collante qui se détache, et la lecture qui avance. */
    expect(s.css).toContain(".barre[data-defile]::after{opacity:1}");
    expect(s.css).toContain(".progres span{transition:transform .15s linear}");
    expect(s.js).toContain('toggleAttribute("data-defile"');
    expect(s.js).toContain('barre.style.transform="scaleX(');
  });

  test.each(sites.map((s) => [s.nom, s] as const))("%s : le script respecte le mouvement réduit", (_, s) => {
    expect(s.js).toContain("prefers-reduced-motion: reduce");
    /* L'attente n'est posée que si le mouvement est accepté… */
    expect(s.js).toMatch(/if\(!calme&&"IntersectionObserver" in window\)/);
    /* …et seulement sur ce qui est sous le premier écran. */
    expect(s.js).toContain("getBoundingClientRect().top>innerHeight+40");
    expect(s.js).toContain('b.classList.add("attente")');
    /* La même règle en CSS, si le réglage change en cours de route. */
    expect(s.css).toContain(".attente{opacity:1;transform:none}");
  });

  test.each(sites.map((s) => [s.nom, s] as const))("%s : aucune mise en page animée, poids tenu", (_, s) => {
    const poids = (t: string) => new TextEncoder().encode(t).length;
    const critique = (s.html.match(/<style[^>]*>([\s\S]*?)<\/style>/) || ["", ""])[1];
    expect(poids(critique)).toBeLessThan(5000);
    expect(poids(s.html) + poids(s.css) + poids(s.js)).toBeLessThan(45000);
    /* Le script du site reste petit : il n'y a pas de bibliothèque. */
    expect(poids(s.js)).toBeLessThan(5000);
    /* Aucun style d'animation en ligne dans la page. */
    expect(s.html).not.toContain("style=\"transition");
    expect(s.html).not.toContain("style=\"animation");
  });
});
