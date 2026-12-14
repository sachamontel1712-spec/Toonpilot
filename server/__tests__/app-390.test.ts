import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

/**
 * L'application sur un téléphone : 390 px de large.
 *
 * Les contrôles qui mesurent une page vivent dans
 * niches/generateur/essais-ecran.ts (Chrome sans fenêtre, fiche fictive).
 * Ici, on garde les règles qui rendent ces mesures vraies : si quelqu'un les
 * retire, l'essai d'écran retombe, mais ce test le dit tout de suite.
 */

const RACINE = join(import.meta.dir, "..", "..");
const css = readFileSync(join(RACINE, "web", "app.css"), "utf8").replace(/\r\n/g, "\n");
const clients = readFileSync(join(RACINE, "web", "js", "views", "clients.js"), "utf8").replace(/\r\n/g, "\n");
const registre = readFileSync(join(RACINE, "niches", "generateur", "index.html"), "utf8").replace(/\r\n/g, "\n");

/** Le bloc du téléphone : du dernier média de 640 px à la fin du fichier. */
function blocTelephone(source: string): string {
  const trouves = [...source.matchAll(/@media\s*\(max-width:\s*640px\)/g)];
  if (!trouves.length) return "";
  return source.slice(trouves[trouves.length - 1].index);
}

const telephone = blocTelephone(css);
const registreTelephone = blocTelephone(registre);

describe("l'application à 390 px", () => {
  test("le bloc du téléphone existe, et il est le dernier", () => {
    expect(telephone.length).toBeGreaterThan(1000);
    /* Rien après lui ne doit défaire ces règles. */
    expect(css.trimEnd().endsWith(telephone.trimEnd()), true).toBe(true);
  });

  test("le texte courant fait 16 px", () => {
    expect(telephone).toContain(".label { font-size: 16px; }");
    expect(telephone).toContain(".card-title { font-size: 17px; }");
  });

  test("les champs font 16 px : l'iPhone ne zoome pas dessus", () => {
    expect(telephone).toContain(".input, .select, .textarea, .etat-sel { font-size: 16px; }");
    expect(telephone).toMatch(/input:not\(\[type="checkbox"\]\)[^{]*\{[\s\S]*?font-size: 16px/);
    expect(registreTelephone).toMatch(/input:not\(\[type=checkbox\]\)[^{]*\{[^}]*font-size:16px/);
    /* Le menu d'état ne reprend pas sa taille de 12 px par un style en ligne. */
    expect(clients).not.toContain('style="width:auto;padding:2px 6px;font-size:12px"');
    expect(clients).toContain('<select class="input etat-sel"');
  });

  test("les boutons font 44 px de haut", () => {
    expect(css).toContain(".btn { height: 44px; padding: 0 16px; }");
    expect(telephone).toContain(".chip { min-height: 44px;");
    expect(registreTelephone).toContain(".btn{min-height:44px}");
  });

  test("la barre de navigation tient sur une bande, sans barre de défilement", () => {
    expect(telephone).toContain(".rail-item { width: 44px; height: 44px;");
    expect(telephone).toContain(".rail::-webkit-scrollbar { display: none; }");
    /* Elle ne recouvre plus le haut du contenu quand la page défile. */
    expect(telephone).toContain("position: static");
  });

  test("un tableau large défile dans sa boîte, pas la page", () => {
    expect(telephone).toContain(".table { display: block; overflow-x: auto;");
  });

  test("la fiche montre les questions avant les réglages", () => {
    const ordre = [
      '[data-resume] { order: 1; }',
      '[data-questions] { order: 2; }',
      "details[data-groupe] { order: 3; }",
      '[data-reglages] { order: 5; }',
      "#colonne-apercu { order: 7;",
    ];
    for (const regle of ordre) expect(telephone).toContain(regle);
    expect(telephone).toContain(".fiche-grid > .fiche-col, .fiche-grid > .fiche-apercu { display: contents; }");
  });

  test("la barre du bas est fixe, et s'efface pendant la saisie", () => {
    expect(telephone).toContain("position: fixed");
    expect(telephone).toContain(".main:has(input:focus, textarea:focus, select:focus) .barre-fiche { display: none !important; }");
    expect(clients).toContain('id="barre-fiche"');
    expect(clients).toContain('id="barre-num"');
  });

  test("les groupes de questions se replient, un seul à la fois", () => {
    expect(clients).toContain('<details class="card groupe"');
    expect(clients).toContain('data-groupe="${esc(g.id)}"');
    /* Le repli n'agit que sur un écran étroit : sur un grand, tout reste ouvert. */
    expect(clients).toContain("if (d.open && etroit()) for (const x of groupes) if (x !== d) x.open = false;");
    /* Le suivant est à un geste. */
    expect(clients).toContain("data-suivant=");
    expect(clients).toContain("Groupe suivant : ");
  });

  test("un clic sur une règle ouvre le groupe qui la contient", () => {
    expect(clients).toContain('const det = cible.closest("details[data-groupe]");');
    expect(clients).toContain("if (det && !det.open) {");
  });

  test("le résumé des 20 règles a une écriture courte au téléphone", () => {
    expect(clients).toContain('class="resume-court"');
    expect(telephone).toContain("#reg-etat .resume-court { display: block; }");
    expect(telephone).toContain("#reg-etat { white-space: nowrap;");
    expect(clients).toContain("#reg-regles");
    expect(telephone).toContain("#reg-regles { max-height: 55vh; overflow-y: auto;");
  });
});
