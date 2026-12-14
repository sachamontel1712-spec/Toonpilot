/**
 * L'accessibilité qu'on peut vérifier sans vrai iPhone : la structure des pages
 * livrées, et le contraste des couples de couleurs réellement employés.
 *
 * Ce qui n'est pas vérifié ici est écrit dans niches/ACCESSIBILITE.md : lecteur
 * d'écran réel, Safari, Firefox, vrai téléphone.
 */
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

const RACINE = join(import.meta.dir, "..");
const EXEMPLES = join(RACINE, "exemples");
const PAGES = ["index.html", "produits.html", "mentions-legales.html", "confidentialite.html", "cgv.html", "404.html"];

let total = 0;
let echecs = 0;
const lignes: string[] = [];
function verifier(nom: string, ok: boolean, detail: string) {
  total++;
  if (!ok) echecs++;
  lignes.push("  " + (ok ? "ok  " : "RATÉ") + " " + nom + " — " + detail);
}

/* --- Couleurs : hexadécimal, mélange, luminance, contraste WCAG --------------- */
const hex = (c: string) => {
  const m = /^#([0-9a-f]{6})$/i.exec(c.trim());
  if (!m) return null;
  const v = parseInt(m[1], 16);
  return [(v >> 16) & 255, (v >> 8) & 255, v & 255] as [number, number, number];
};
const melange = (a: [number, number, number], b: [number, number, number], part: number) =>
  a.map((x, i) => Math.round(x * part + b[i] * (1 - part))) as [number, number, number];
const lum = (c: [number, number, number]) => {
  const f = (x: number) => {
    const s = x / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * f(c[0]) + 0.7152 * f(c[1]) + 0.0722 * f(c[2]);
};
const contraste = (a: [number, number, number], b: [number, number, number]) => {
  const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
};
const variables = (css: string) => {
  const out: Record<string, string> = {};
  for (const m of css.matchAll(/--([a-z-]+)\s*:\s*(#[0-9a-f]{6})/gi)) out[m[1]] = m[2];
  return out;
};

/* --- Structure d'une page --------------------------------------------------- */
function structure(html: string) {
  const h1 = (html.match(/<h1[\s>]/g) || []).length;
  const niveaux = [...html.matchAll(/<h([1-6])[\s>]/g)].map((m) => Number(m[1]));
  let saut = "";
  for (let i = 1; i < niveaux.length; i++) if (niveaux[i] > niveaux[i - 1] + 1) saut = "h" + niveaux[i - 1] + " → h" + niveaux[i];
  const liens = [...html.matchAll(/<a\b([^>]*)>([\s\S]*?)<\/a>/g)];
  const sansNom = liens.filter(([, attrs, dedans]) => {
    const texte = dedans.replace(/<[^>]+>/g, "").replace(/&nbsp;/g, " ").trim();
    return !texte && !/aria-label="[^"]+"/.test(attrs) && !/title="[^"]+"/.test(attrs);
  }).length;
  const boutons = [...html.matchAll(/<button\b([^>]*)>([\s\S]*?)<\/button>/g)];
  const boutonsSansNom = boutons.filter(([, attrs, dedans]) => {
    const texte = dedans.replace(/<[^>]+>/g, "").trim();
    return !texte && !/aria-label="[^"]+"/.test(attrs);
  }).length;
  const images = [...html.matchAll(/<img\b([^>]*)>/g)];
  const sansAlt = images.filter(([, attrs]) => !/\balt=/.test(attrs)).length;
  const altVides = images.filter(([, attrs]) => /\balt=""/.test(attrs)).length;
  const tabindexPositif = [...html.matchAll(/tabindex="(\d+)"/g)].filter((m) => Number(m[1]) > 0).length;
  const lang = /<html[^>]+lang="fr"/.test(html);
  return { h1, saut, sansNom, boutonsSansNom, images: images.length, sansAlt, altVides, tabindexPositif, lang };
}

/* --- Les pages livrées ------------------------------------------------------ */
const dossiers = readdirSync(EXEMPLES).filter((d) => !d.startsWith("."));
const table: string[] = [];
for (const dossier of dossiers) {
  const dir = join(EXEMPLES, dossier);
  const css = readFileSync(join(dir, "style.css"), "utf8");
  const v = variables(css);
  const paires: [string, string, number][] = [];
  const ajouter = (nom: string, a?: string, b?: string, mini = 4.5) => {
    if (!a || !b) return;
    const ca = hex(a);
    const cb = hex(b);
    if (ca && cb) paires.push([nom, contraste(ca, cb).toFixed(2), mini]);
  };
  ajouter("texte/fond", v.texte, v.fond);
  ajouter("sur-dominante/dominante", v["sur-dominante"], v.dominante);
  ajouter("sur-accent/accent", v["sur-accent"], v.accent);
  ajouter("accent/fond", v.accent, v.fond);
  if (v.texte && v.fond) {
    const doux = melange(hex(v.texte)!, hex(v.fond)!, 0.68);
    paires.push(["doux/fond", contraste(doux, hex(v.fond)!).toFixed(2), 4.5]);
  }
  const faibles = paires.filter(([, r]) => Number(r) < 4.5);
  verifier(dossier + " · contraste", faibles.length === 0, paires.map(([n, r]) => n + " " + r + ":1").join(", "));

  /* Le mode sombre a ses propres variables : mêmes couples, même seuil. */
  const iSombre = css.indexOf('data-mode="sombre"');
  const blocSombre = iSombre >= 0 ? css.slice(iSombre, css.indexOf("}", iSombre)) : "";
  const s = variables(blocSombre);
  const pairesSombre: [string, string, number][] = [];
  const ajouterSombre = (nom: string, a?: string, b?: string) => {
    if (!a || !b) return;
    const ca = hex(a);
    const cb = hex(b);
    if (ca && cb) pairesSombre.push([nom, contraste(ca, cb).toFixed(2), 4.5]);
  };
  ajouterSombre("texte/fond", s.texte, s.fond);
  ajouterSombre("sur-dominante/dominante", s["sur-dominante"], s.dominante);
  ajouterSombre("sur-accent/accent", s["sur-accent"], s.accent);
  ajouterSombre("accent/fond", s.accent, s.fond);
  const faiblesSombre = pairesSombre.filter(([, r]) => Number(r) < 4.5);
  verifier(
    dossier + " · contraste sombre",
    pairesSombre.length >= 3 && faiblesSombre.length === 0,
    pairesSombre.length ? pairesSombre.map(([n, r]) => n + " " + r + ":1").join(", ") : "bloc sombre introuvable",
  );

  for (const page of PAGES) {
    let html = "";
    try {
      html = readFileSync(join(dir, page), "utf8");
    } catch {
      continue;
    }
    const s = structure(html);
    const nom = dossier + "/" + page;
    verifier(nom + " · un seul h1", s.h1 === 1, s.h1 + " h1");
    verifier(nom + " · titres sans saut", s.saut === "", s.saut || "hiérarchie continue");
    verifier(nom + " · liens nommés", s.sansNom === 0, s.sansNom + " lien(s) sans nom");
    verifier(nom + " · boutons nommés", s.boutonsSansNom === 0, s.boutonsSansNom + " bouton(s) sans nom");
    verifier(nom + " · alt sur les images", s.sansAlt === 0, s.images + " image(s), " + s.altVides + " alt vide(s)");
    verifier(nom + " · langue", s.lang, s.lang ? 'lang="fr"' : "lang absent");
    verifier(nom + " · tabulation", s.tabindexPositif === 0, s.tabindexPositif + " tabindex positif");
    table.push([nom, s.h1, s.saut || "—", s.sansNom, s.boutonsSansNom, s.sansAlt, s.altVides, s.tabindexPositif].join(" | "));
  }
}

/* --- La page fautive : chaque règle doit échouer pour de vrai ---------------- */
const FAUTIVE = `<!doctype html><html><head><title>fautive</title></head><body>
<h2>Titre sans h1</h2>
<h4>Saut de niveau</h4>
<a href="x.html"><img src="a.png"></a>
<button></button>
<img src="b.png">
<div tabindex="3">ordre imposé</div>
</body></html>`;
const f = structure(FAUTIVE);
verifier("fautive · deux h1 ou plus", f.h1 !== 1, f.h1 + " h1");
verifier("fautive · saut de titre", f.saut !== "", f.saut);
verifier("fautive · lien sans nom", f.sansNom > 0, f.sansNom + " lien(s) sans nom");
verifier("fautive · bouton sans nom", f.boutonsSansNom > 0, f.boutonsSansNom + " bouton(s) sans nom");
verifier("fautive · image sans alt", f.sansAlt > 0, f.sansAlt + " image(s) sans alt");
verifier("fautive · langue absente", !f.lang, "lang absent");
verifier("fautive · tabindex positif", f.tabindexPositif > 0, f.tabindexPositif + " tabindex positif");
/* La même règle, sur une page correcte : elle doit passer. */
const BONNE = `<!doctype html><html lang="fr"><head><title>bonne</title></head><body>
<h1>Titre</h1><h2>Sous-titre</h2>
<a href="x.html">Un lien nommé</a>
<button>Un bouton nommé</button>
<img src="a.png" alt="La façade du commerce">
<img src="b.png" alt="">
</body></html>`;
const b = structure(BONNE);
verifier("bonne page · un seul h1", b.h1 === 1, b.h1 + " h1");
verifier("bonne page · titres sans saut", b.saut === "", b.saut || "hiérarchie continue");
verifier("bonne page · liens et boutons nommés", b.sansNom === 0 && b.boutonsSansNom === 0, "aucun sans nom");
verifier("bonne page · alt présent, vide pour le motif", b.sansAlt === 0 && b.altVides === 1, b.images + " image(s), " + b.altVides + " alt vide");
verifier("bonne page · langue", b.lang, 'lang="fr"');
const gris = contraste([0x99, 0x99, 0x99], [0xff, 0xff, 0xff]);
verifier("fautive · contraste faible", gris < 4.5, "gris sur blanc " + gris.toFixed(2) + ":1");

console.log(lignes.join("\n"));
console.log("\n" + total + " contrôles d'accessibilité, " + echecs + " en échec.");
if (echecs) process.exit(1);
