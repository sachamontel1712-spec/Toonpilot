/**
 * Essais de la mesure et de la lecture d'un logo — Montaj / outil « Niches ».
 *
 * Utilisation : bun run niches/mesure/essais.ts
 *
 * Ce que ces essais vérifient, sans navigateur :
 *  1. un logo PNG fictif à deux couleurs, fabriqué ici, est relu par la même
 *     fonction que le formulaire (MontajPalette.lireLogo) : deux hex, chacune
 *     proche de la couleur posée ;
 *  2. une marque fictive à deux teintes éloignées (bleu + orange) n'en garde
 *     qu'une : la seconde devient sa version claire, sans alerte ;
 *  3. une marque grise garde ses neutres et prend son accent dans le secteur.
 *
 * Aucun fichier d'un vrai site n'est lu. Le PNG d'essai est fabriqué ici.
 * Code de sortie 1 dès qu'un essai échoue.
 */
import { join, dirname } from "node:path";
import { ecrirePng, lirePng } from "./png.ts";

const ICI = dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1"));
const LOGO = join(ICI, "logo-fictif.png");

/* Le module est le même que dans le formulaire : on l'évalue, on ne le copie pas. */
const sourcePalette = await Bun.file(join(ICI, "..", "generateur", "palette.js")).text();
const palette = new Function(`${sourcePalette}\nreturn globalThis.MontajPalette;`)() as {
  lireLogo: (d: Uint8Array | number[], l: number, h: number) => { saturants: number; couleurs: string[] };
  construire: (e: Record<string, unknown>) => {
    dominante: string;
    marque: string;
    secondaire: string;
    accent: string;
    ecart: number;
    source: string;
    alerte: number;
    notes: string[];
  };
  versHsl: (hex: string) => { h: number };
  ecartTeinte: (a: number, b: number) => number;
};

let echecs = 0;
function essai(nom: string, ok: boolean, detail: string) {
  console.log(`${ok ? "ok  " : "RATÉ"} ${nom} — ${detail}`);
  if (!ok) echecs++;
}

/* ---------- 1. logo PNG à deux couleurs ---------- */

const LARGEUR = 120;
const HAUTEUR = 60;
const BLEU = [29, 78, 216]; // #1d4ed8
const ROSE = [225, 29, 72]; // #e11d48
const rgba = new Uint8Array(LARGEUR * HAUTEUR * 4);
for (let y = 0; y < HAUTEUR; y++) {
  for (let x = 0; x < LARGEUR; x++) {
    const i = (y * LARGEUR + x) * 4;
    const c = x < LARGEUR / 2 ? BLEU : ROSE;
    rgba[i] = c[0];
    rgba[i + 1] = c[1];
    rgba[i + 2] = c[2];
    rgba[i + 3] = 255;
  }
}
ecrirePng(LOGO, LARGEUR, HAUTEUR, rgba);

/* Le formulaire dessine le logo dans un canvas 40 × 40, puis lit 40 × 40 pixels.
   Ici : même réduction, au plus proche voisin. */
const TAILLE = 40;
const source = lirePng(LOGO);
const reduit = new Uint8Array(TAILLE * TAILLE * 4);
for (let y = 0; y < TAILLE; y++) {
  for (let x = 0; x < TAILLE; x++) {
    const sx = Math.min(source.largeur - 1, Math.floor((x * source.largeur) / TAILLE));
    const sy = Math.min(source.hauteur - 1, Math.floor((y * source.hauteur) / TAILLE));
    const s = (sy * source.largeur + sx) * 4;
    const d = (y * TAILLE + x) * 4;
    for (let k = 0; k < 4; k++) reduit[d + k] = source.rgba[s + k];
  }
}

const lues = palette.lireLogo(reduit, TAILLE, TAILLE);
const hLues = lues.couleurs.map((c) => palette.versHsl(c).h);
essai(
  "logo fictif à deux couleurs",
  lues.couleurs.length === 2 &&
    hLues.length === 2 &&
    Math.min(palette.ecartTeinte(hLues[0], 225), palette.ecartTeinte(hLues[0], 345)) <= 20 &&
    Math.min(palette.ecartTeinte(hLues[1], 225), palette.ecartTeinte(hLues[1], 345)) <= 20 &&
    palette.ecartTeinte(hLues[0], hLues[1]) >= 90,
  lues.couleurs.length + " couleur(s) : " + lues.couleurs.join(" + ") + " (" + lues.saturants + " pixels vifs lus)"
);

/* ---------- 2. marque à deux teintes éloignées ---------- */

const ecartee = palette.construire({ couleur: "#1d4ed8", couleur2: "#c2410c", secteur: "artisan" });
const noteEcart = ecartee.notes.some((n) => /se battent/.test(n));
const hDomEcartee = palette.versHsl(ecartee.dominante).h;
const hSecEcartee = palette.versHsl(ecartee.secondaire).h;
/* La marque reste la référence (#1d4ed8) ; l'aplat est sa version adoucie, même
   teinte, saturation plafonnée à 0,70. */
essai(
  "marque à deux teintes éloignées",
  ecartee.alerte === 0 &&
    ecartee.ecart > 60 &&
    ecartee.marque === "#1d4ed8" &&
    ecartee.dominante !== "#1d4ed8" &&
    palette.versHsl(ecartee.dominante).s <= 0.705 &&
    palette.ecartTeinte(hDomEcartee, palette.versHsl("#1d4ed8").h) <= 1 &&
    ecartee.secondaire !== "#c2410c" &&
    palette.ecartTeinte(hDomEcartee, hSecEcartee) < 5 &&
    noteEcart,
  "écart " +
    ecartee.ecart +
    "°, une seule teinte gardée : " +
    ecartee.dominante +
    " + " +
    ecartee.secondaire +
    " (même teinte), marque " +
    ecartee.marque +
    " adoucie"
);

/* ---------- 3. marque grise ---------- */

const grise = palette.construire({ couleur: "#6b6b6b", secteur: "bouche" });
const accentGris = palette.versHsl(grise.accent).h;
essai(
  "marque grise",
  grise.source === "neutres-marque" && grise.alerte === 0 && grise.dominante === "#6b6b6b" && accentGris > 10 && accentGris < 45,
  "source " + grise.source + ", accent " + grise.accent + " (teinte " + Math.round(accentGris) + "°, orange du secteur)"
);

console.log(`\n${echecs ? echecs + " essai(s) en échec." : "3 essais, 0 en échec."}`);
if (echecs) process.exit(1);
