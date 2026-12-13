/**
 * Génère les trois exemples de site vitrine (un par template), puis contrôle
 * les 20 règles et la palette de chacun.
 * Utilisation : bun run niches/generateur/exemples.ts
 *
 * Le moteur (palette.js, moteur.js) et le contrôle (regles.js) sont les mêmes
 * que dans le navigateur : les fichiers sont lus, évalués, puis appelés. Rien
 * n'est dupliqué. Code de sortie 1 dès qu'une règle vérifiable échoue.
 */
import { mkdir } from "node:fs/promises";
import { join, dirname } from "node:path";

const ICI = dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1"));
const RACINE = join(ICI, "..");

const sourcePalette = await Bun.file(join(ICI, "palette.js")).text();
const sourceMoteur = await Bun.file(join(ICI, "moteur.js")).text();
const sourceRegles = await Bun.file(join(ICI, "regles.js")).text();
const fabrique = new Function(
  `${sourcePalette}\n${sourceMoteur}\n${sourceRegles}\nreturn { site: globalThis.MontajVitrine, palette: globalThis.MontajPalette, regles: globalThis.MontajRegles };`
)() as {
  site: {
    construireSite: (f: unknown, o?: { inlineCss?: boolean }) => { html: string; css: string; legalHtml: string };
    normaliser: (f: unknown) => Record<string, unknown>;
  };
  palette: {
    construire: (e: Record<string, unknown>) => {
      dominante: string;
      secondaire: string;
      accent: string;
      ecart: number;
      source: string;
      alerte: number;
      notes: string[];
      ratios: Record<string, number>;
    };
  };
  regles: {
    verifier: (c: Record<string, unknown>) => { id: string; statut: string; message: string; bonus?: boolean }[];
    resume: (r: { statut: string }[]) => { total: number; reussi: number; rate: number; non_verifie: number };
  };
};

const exemples = [
  { dossier: "boulanger", fiche: "donnees-boulanger.json" },
  { dossier: "artisan", fiche: "donnees-artisan.json" },
  { dossier: "coiffeur", fiche: "donnees-coiffeur.json" },
];

const demos: unknown[] = [];
let echecs = 0;
let controles = 0;

for (const ex of exemples) {
  const brute = JSON.parse(await Bun.file(join(ICI, ex.fiche)).text());
  demos.push(brute);
  const site = fabrique.site.construireSite(brute, { inlineCss: false });
  const sortie = join(RACINE, "exemples", ex.dossier);
  await mkdir(sortie, { recursive: true });
  await Bun.write(join(sortie, "index.html"), site.html);
  await Bun.write(join(sortie, "style.css"), site.css);
  await Bun.write(join(sortie, "mentions-legales.html"), site.legalHtml);

  const resultats = fabrique.regles.verifier({
    html: site.html,
    css: site.css,
    legalHtml: site.legalHtml,
    fiche: fabrique.site.normaliser(brute),
    mode: "genere",
  });
  const r = fabrique.regles.resume(resultats);
  controles += r.total;
  const rates = resultats.filter((x) => x.statut === "rate");
  echecs += rates.length;

  console.log(
    `\n${ex.dossier.padEnd(9)} ${String(Buffer.byteLength(site.html)).padStart(6)} o html · ` +
      `${String(Buffer.byteLength(site.css)).padStart(5)} o css · ` +
      `${r.reussi} réussi · ${r.rate} raté · ${r.non_verifie} non vérifié`
  );
  const n = fabrique.site.normaliser(brute) as { palette: { dominante: string; secondaire: string; accent: string; ecart: number; source: string; alerte: number; notes: string[]; ratios: Record<string, number> } };
  const p = n.palette;
  console.log(
    `  palette  ${p.dominante} + ${p.secondaire} (écart ${p.ecart}°, ${p.source}) · accent ${p.accent} · ` +
      `contrastes ${Object.entries(p.ratios).map(([k, v]) => k + " " + v).join(", ")}`
  );
  for (const note of p.notes) console.log(`  note     ${note}`);
  for (const x of resultats) {
    const marque = x.statut === "reussi" ? "ok  " : x.statut === "rate" ? "RATÉ" : "àmv.";
    if (x.statut !== "non_verifie" || rates.length) console.log(`  ${marque} ${x.id.padEnd(3)} ${x.message}`);
  }
  if (!rates.length) console.log(`  toutes les règles vérifiables passent.`);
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

console.log(`\nExemples écrits dans niches/exemples/ et donnees-demo.js`);

/* Essai de la règle 2 : deux couleurs de marque très éloignées. Rien n'est écrit. */
const essai = fabrique.palette.construire({ couleur: "#1d4ed8", couleur2: "#c2410c", secteur: "artisan" });
console.log(
  `\nEssai palette écartée : écart ${essai.ecart}°, alerte ${essai.alerte}, ` +
    `${essai.dominante} et ${essai.secondaire} gardées telles quelles.`
);
for (const note of essai.notes) console.log(`  ${note}`);

console.log(`${controles} contrôles, ${echecs} en échec.`);

if (echecs) {
  console.error(`\n${echecs} règle(s) vérifiable(s) en échec.`);
  process.exit(1);
}
