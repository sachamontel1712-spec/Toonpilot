/**
 * La marge de contraste des neuf palettes proposées.
 *
 * Le seuil d'accessibilité est 4,5:1. Une palette proposée vise 4,8:1, soit
 * 0,3 de marge, en mode clair et en mode sombre. On règle la clarté de
 * l'accent, jamais sa teinte. Ce script imprime le tableau, vérifie la marge,
 * et montre que le contrôle échoue quand une marge passe sous 0,3.
 */
const P = require("./palette.js");
const PAL = require("./palettes.js");

let total = 0;
let echecs = 0;
const verifier = (nom: string, ok: boolean, detail: string) => {
  total++;
  if (!ok) echecs++;
  console.log("  " + (ok ? "ok  " : "RATÉ") + " " + nom + " — " + detail);
};

const SEUIL = 4.5;
const MARGE = 0.3;
const CIBLE = SEUIL + MARGE;

const palettes = PAL.lister();
console.log("\nNeuf palettes proposées — couples réels (texte/fond, accent/fond, bouton/texte du bouton) :\n");
console.log("palette  | accent clair | texte/fond | accent/fond | bouton | accent sombre | texte/fond | accent/fond | bouton | marge mini");
const marges: number[] = [];
for (const p of palettes) {
  const s = P.sombre(p);
  const r = p.ratios || {};
  const rs = s ? s.ratios || {} : {};
  const mini = Math.min(r.texteFond, r.accentFond, r.accent, rs.texteFond, rs.accentFond, rs.accent) - SEUIL;
  marges.push(mini);
  console.log(
    [
      p.nom.padEnd(8),
      p.accent,
      String(r.texteFond).padStart(10),
      String(r.accentFond).padStart(11),
      String(r.accent).padStart(6),
      (s ? s.accent : "—").padStart(13),
      String(rs.texteFond).padStart(10),
      String(rs.accentFond).padStart(11),
      String(rs.accent).padStart(6),
      mini.toFixed(2).padStart(10),
    ].join(" | "),
  );
}
console.log("");

verifier("neuf palettes", palettes.length === 9, String(palettes.length));
for (const p of palettes) {
  const s = P.sombre(p);
  const r = p.ratios || {};
  const rs = s ? s.ratios || {} : {};
  const couples: [string, number][] = [
    ["texte/fond clair", r.texteFond],
    ["accent/fond clair", r.accentFond],
    ["bouton clair", r.accent],
    ["texte/fond sombre", rs.texteFond],
    ["accent/fond sombre", rs.accentFond],
    ["bouton sombre", rs.accent],
  ];
  const faible = couples.filter(([, v]) => !(v >= CIBLE));
  verifier(
    p.nom + " · marge ≥ 0,3",
    faible.length === 0,
    faible.length ? faible.map(([n, v]) => n + " " + v + ":1").join(", ") : "mini " + Math.min(...couples.map(([, v]) => v)).toFixed(2) + ":1",
  );
  /* La teinte de l'accent ne bouge pas : on ne change que sa clarté. */
  const h = P.versHsl(p.accent).h;
  const hs = s ? P.versHsl(s.accent).h : h;
  const hd = P.versHsl(p.dominante).h;
  const ecart = (a: number, b: number) => P.ecartTeinte(a, b);
  verifier(
    p.nom + " · teinte de l'accent tenue",
    ecart(h, hd) >= 150 && ecart(h, hd) <= 210 && ecart(hs, h) <= 4,
    "accent " + Math.round(h) + "°, à " + Math.round(ecart(h, hd)) + "° de l'aplat, sombre à " + Math.round(ecart(hs, h)) + "° près",
  );
  /* Saturation : plafonnée à 0,57 pour l'accent, 0,70 pour l'aplat. */
  const sa = P.versHsl(p.accent).s;
  const sd = P.versHsl(p.dominante).s;
  verifier(p.nom + " · saturation sous le plafond", sa <= 0.571 && sd <= 0.701, "accent " + sa.toFixed(2) + ", aplat " + sd.toFixed(2));
  verifier(p.nom + " · règles du lot", PAL.verifier(p).length === 0, PAL.verifier(p).join(" ; ") || "aucun problème");
}

/* Preuve d'échec : un accent dont le contraste sur le fond tombe à 4,7:1
   (marge 0,2) doit faire échouer la règle du lot. */
const temoin = palettes[0];
const fond = temoin.fond;
let fauxAccent = temoin.accent;
let fauxRatio = 0;
{
  const hsl = P.versHsl(temoin.accent);
  for (let l = 0.2; l <= 0.95; l += 0.002) {
    const c = P.versHex({ h: hsl.h, s: hsl.s, l });
    const r = P.contraste(c, fond);
    if (r >= 4.6 && r < CIBLE) {
      fauxAccent = c;
      fauxRatio = r;
      break;
    }
  }
}
const faux = {
  ...temoin,
  accent: fauxAccent,
  ratios: { ...(temoin.ratios || {}), accentFond: Math.round(fauxRatio * 100) / 100 },
};
const pbFaux = PAL.verifier(faux);
verifier(
  "preuve d'échec · marge sous 0,3 refusée",
  pbFaux.some((x: string) => x.includes("accent sur le fond")),
  "accent " + fauxAccent + " à " + (Math.round(fauxRatio * 100) / 100) + ":1 → " + (pbFaux.join(" ; ") || "aucun problème"),
);
/* La même palette avec son vrai accent passe. */
verifier("témoin · la vraie palette passe", PAL.verifier(temoin).length === 0, PAL.verifier(temoin).join(" ; ") || "aucun problème");

const margeMini = Math.min(...marges);
console.log("\nmarge la plus faible : " + margeMini.toFixed(2) + " (" + (SEUIL + margeMini).toFixed(2) + ":1)");
console.log(total + " contrôles de contraste, " + echecs + " en échec.");
if (echecs) process.exit(1);
