/**
 * Génère les deux exemples de site vitrine depuis les fiches JSON.
 * Utilisation : bun run niches/generateur/exemples.ts
 *
 * Le moteur (moteur.js) est le même que celui du formulaire : le fichier est
 * lu, évalué, puis appelé. Rien n'est dupliqué.
 */
import { mkdir } from "node:fs/promises";
import { join, dirname } from "node:path";

const ICI = dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1"));
const RACINE = join(ICI, "..");

const source = await Bun.file(join(ICI, "moteur.js")).text();
const fabrique = new Function(`${source}\nreturn globalThis.MontajVitrine;`)() as {
  construireSite: (f: unknown, o?: { inlineCss?: boolean }) => { html: string; css: string };
};

const exemples = [
  { dossier: "boulanger", fiche: "donnees-boulanger.json" },
  { dossier: "artisan", fiche: "donnees-artisan.json" },
];

const echapper = (v: string) =>
  String(v).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");

let erreurs = 0;
const demos: unknown[] = [];

for (const ex of exemples) {
  const fiche = JSON.parse(await Bun.file(join(ICI, ex.fiche)).text());
  demos.push(fiche);
  const site = fabrique.construireSite(fiche, { inlineCss: false });
  const sortie = join(RACINE, "exemples", ex.dossier);
  await mkdir(sortie, { recursive: true });
  await Bun.write(join(sortie, "index.html"), site.html);
  await Bun.write(join(sortie, "style.css"), site.css);

  const html = site.html;
  const controles: [string, boolean][] = [
    ["doctype", html.startsWith("<!doctype html>")],
    ["langue fr", html.includes('<html lang="fr">')],
    ["nom présent", html.includes(echapper(fiche.nom))],
    ["aucun undefined", !/undefined|\[object Object\]|NaN/.test(html)],
    ["feuille liée", html.includes('href="style.css"')],
    ["horaires rendus", (html.match(/class="hours-row/g) || []).length === 7],
    ["services rendus", (html.match(/class="svc"/g) || []).length === fiche.services.length],
    ["téléphone cliquable", html.includes("tel:" + fiche.telephone.replace(/[^\d+]/g, ""))],
    ["taille < 40 Ko", Buffer.byteLength(html) < 40_000],
  ];
  const rates = controles.filter(([, ok]) => !ok).map(([nom]) => nom);
  erreurs += rates.length;
  console.log(
    `${ex.dossier.padEnd(10)} ${String(Buffer.byteLength(html)).padStart(6)} o html · ` +
      `${String(Buffer.byteLength(site.css)).padStart(5)} o css · ` +
      (rates.length ? `ÉCHEC : ${rates.join(", ")}` : "tous les contrôles passent")
  );
}

if (erreurs) {
  console.error(`\n${erreurs} contrôle(s) en échec.`);
  process.exit(1);
}

// Même source de vérité pour le formulaire : le navigateur ne peut pas lire un
// .json en file://, donc on écrit les fiches dans un script classique.
await Bun.write(
  join(ICI, "donnees-demo.js"),
  "/* FICHIER GENERE — NE PAS MODIFIER A LA MAIN.\n" +
    " * Ecrit par niches/generateur/exemples.ts a chaque execution.\n" +
    " * Pour changer les exemples : editez donnees-boulanger.json ou\n" +
    " * donnees-artisan.json, puis lancez : bun run niches/generateur/exemples.ts\n" +
    " * Toute modification faite dans ce fichier est perdue au prochain lancement.\n" +
    " */\n" +
    "window.DEMOS = " +
    JSON.stringify(demos, null, 2) +
    ";\n"
);

console.log("Exemples écrits dans niches/exemples/ et donnees-demo.js")
