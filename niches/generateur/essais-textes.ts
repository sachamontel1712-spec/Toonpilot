/**
 * Les mots interdits dans tout ce que le générateur écrit : accueil, page
 * produits, CGV modèle, mentions, données personnelles, page 404, feuille
 * d'appel, feuille d'entretien, offre.
 *
 * Un site ne se dit jamais conforme, garanti, validé, certifié, meilleur ni
 * numéro un : il décrit ce que fait le commerce, rien de plus.
 */
import { readFileSync, existsSync } from "node:fs";
import { join } from "node:path";

const RACINE = join(import.meta.dir, "..");
const MOTEUR = readFileSync(join(RACINE, "generateur", "moteur.js"), "utf8");
const PALETTE = readFileSync(join(RACINE, "generateur", "palette.js"), "utf8");
const PALETTES = readFileSync(join(RACINE, "generateur", "palettes.js"), "utf8");
const fabrique = new Function(
  `${PALETTE}\n${PALETTES}\n${MOTEUR}\nreturn { site: globalThis.MontajVitrine };`,
)() as any;

/* Les formes exactes : « garantie » et « conformité » restent permis dans les
   termes légaux (garantie légale de conformité, garantie commerciale). */
/* `\b` ne s'applique pas après une lettre accentuée (é n'est pas un caractère
   de mot en JavaScript) : chaque fin de mot utilise donc « pas une lettre ». */
const FIN = "(?![a-zéèêëàâäîïôöûüùç])";
const INTERDITS: [string, RegExp][] = [
  ["conforme", new RegExp("\\bconformes?" + FIN, "i")],
  ["conformément", /\bconform[ée]ment\b/i],
  ["garanti", new RegExp("\\bgarantis?" + FIN, "i")],
  ["validé", new RegExp("\\bvalid[ée]e?s?" + FIN, "i")],
  ["certifié", new RegExp("\\bcertifi[ée]e?s?" + FIN, "i")],
  ["meilleur", new RegExp("\\bmeilleur(?:e|s|es)?" + FIN, "i")],
  ["n°1", /n°\s?1\b|\bnum[ée]ro\s*(?:un|1)\b/i],
  ["promesse de résultat", /\b(?:r[ée]sultats?\s+garantis?|clients?\s+garantis?|place\s+en\s+t[êe]te)\b/i],
];

const enTexte = (html: string) =>
  html
    .replace(/<(style|script)[\s\S]*?<\/\1>/g, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&amp;/g, "&")
    .replace(/&nbsp;/g, " ")
    .replace(/\s+/g, " ")
    .trim();

function controle(texte: string): string[] {
  const out: string[] = [];
  for (const [nom, motif] of INTERDITS) {
    const m = texte.match(motif);
    if (m) out.push(nom + " (« " + m[0] + " »)");
  }
  return out;
}

let total = 0;
let echecs = 0;
const verifier = (nom: string, ok: boolean, detail: string) => {
  total++;
  if (!ok) echecs++;
  console.log("  " + (ok ? "ok  " : "RATÉ") + " " + nom + " — " + detail);
};

/* --- Les textes générés pour les quatre exemples --------------------------- */
const exemples = ["boulanger", "artisan", "coiffeur", "epicerie"];
for (const ex of exemples) {
  const fiche = JSON.parse(readFileSync(join(RACINE, "generateur", "donnees-" + ex + ".json"), "utf8"));
  const site = fabrique.site.construireSite(fiche, { inlineCss: false });
  const pages: [string, string][] = [
    ["accueil", site.html],
    ["produits", site.produits || ""],
    ["CGV", site.cgv || ""],
    ["mentions", site.legalHtml],
    ["confidentialité", site.confidentialite],
    ["404", site.notFound],
  ];
  for (const [nom, html] of pages) {
    if (!html) continue;
    const t = enTexte(html);
    const pb = controle(t);
    verifier(ex + " · " + nom + " sans mot interdit", pb.length === 0, pb.join(", ") || t.length + " caractères relus");
  }
  /* La page données personnelles dit noir sur blanc qu'aucun traceur n'est posé. */
  const conf = enTexte(site.confidentialite || "");
  verifier(
    ex + " · données personnelles : « ce site n'utilise aucun traceur »",
    /ce site n'utilise aucun traceur/i.test(conf),
    "phrase présente dans la page données personnelles",
  );
}

/* --- Les documents de travail -------------------------------------------- */
for (const [nom, chemin] of [
  ["feuille d'appel", join(RACINE, "rendez-vous", "questions.html")],
  ["feuille d'entretien", join(RACINE, "rendez-vous", "entretien.html")],
  ["offre", join(RACINE, "OFFRE.md")],
  ["entretien 1 page", join(RACINE, "ENTRETIEN_1PAGE.md")],
] as [string, string][]) {
  if (!existsSync(chemin)) {
    verifier(nom + " présent", false, "fichier introuvable : " + chemin);
    continue;
  }
  let t = readFileSync(chemin, "utf8");
  if (/\.html$/.test(chemin)) t = enTexte(t);
  const pb = controle(t);
  verifier(nom + " sans mot interdit", pb.length === 0, pb.join(", ") || "relu");
}

/* --- Preuve d'échec : chaque mot interdit est bien attrapé ----------------- */
for (const mot of ["Site conforme au code", "Résultat garanti", "Devis validé par un juriste", "Artisan certifié", "Le meilleur boulanger", "Numéro 1 de la ville", "N°1 sur Google", "Des clients garantis"]) {
  const pb = controle(mot);
  verifier("preuve · « " + mot + " » refusé", pb.length > 0, pb.join(", ") || "AUCUN PROBLÈME DÉTECTÉ");
}
/* Et une phrase honnête passe. */
verifier("témoin · une phrase honnête passe", controle("Le pain est cuit sur place, chaque matin.").length === 0, "aucun mot interdit");

console.log("\n" + total + " contrôles de textes, " + echecs + " en échec.");
if (echecs) process.exit(1);
