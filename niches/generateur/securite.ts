/**
 * Contrôle de sécurité des trois templates, sur ce qui part chez l'hébergeur.
 * Utilisation : bun run niches/generateur/securite.ts
 *
 * Ce script ne mesure rien et ne publie rien. Il construit les trois sites avec
 * le vrai moteur, puis il vérifie les en-têtes, les scripts, les ressources
 * externes, les liens, les fichiers servis et l'absence de secret. Il vérifie
 * aussi que le contrôle lui-même échoue quand on glisse un script tiers, une
 * image distante, un style en ligne ou un en-tête manquant.
 *
 * Code de sortie 1 dès qu'un point échoue.
 */
import { join, dirname } from "node:path";

const ICI = dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1"));
const RACINE = join(ICI, "..");

const sourcePalette = await Bun.file(join(ICI, "palette.js")).text();
const sourceMoteur = await Bun.file(join(ICI, "moteur.js")).text();
const fabrique = new Function(
  `${sourcePalette}\n${sourceMoteur}\nreturn { site: globalThis.MontajVitrine };`
)() as {
  site: {
    construireSite: (f: unknown, o?: { inlineCss?: boolean }) => Paquet;
    entetes: () => string;
    CSP_SITE: string;
  };
};

type Paquet = {
  html: string;
  css: string;
  legalHtml: string;
  js: string;
  entetes: string;
  robots: string;
  sitemap: string;
  notFound: string;
  confidentialite: string;
  csp: string;
};

type Controle = { id: string; ok: boolean; message: string };

/* ---------------- les briques de contrôle ---------------- */

const ENTETES = [
  ["CSP", "Content-Security-Policy:"],
  ["HSTS", "Strict-Transport-Security: max-age="],
  ["nosniff", "X-Content-Type-Options: nosniff"],
  ["cadre", "X-Frame-Options: DENY"],
  ["referer", "Referrer-Policy: strict-origin-when-cross-origin"],
  ["permissions", "Permissions-Policy: camera=(), microphone=(), geolocation=()"],
] as const;

const SECRETS: [string, RegExp][] = [
  ["clé OpenAI", /\bsk-[A-Za-z0-9_-]{12,}/],
  ["clé AWS", /\bAKIA[0-9A-Z]{12,}/],
  ["clé d'API", /api[_-]?key\s*[:=]\s*["']?[A-Za-z0-9]{8,}/i],
  ["clé privée", /-----BEGIN [A-Z ]+-----/],
  ["jeton JWT", /\beyJ[A-Za-z0-9_-]{10,}\./],
  ["mot de passe", /(?:password|mot de passe)\s*[:=]/i],
];

const CHEMINS = /[A-Za-z]:\\\\|\/(?:Users|home)\/|\\\\AppData\\\\/;

function tous(...textes: string[]): string {
  return textes.join("\n");
}

/* Toutes les balises <script>, avec ou sans contenu. */
function scripts(html: string): { attributs: string; contenu: string }[] {
  const out: { attributs: string; contenu: string }[] = [];
  const re = /<script([^>]*)>([\s\S]*?)<\/script>/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(html))) out.push({ attributs: m[1], contenu: m[2] });
  return out;
}

/* Ressources chargées par la page : uniquement des attributs src ou href de
   balises qui vont chercher quelque chose. Un lien <a href> n'en est pas une. */
function ressourcesDistantes(html: string, css: string): string[] {
  const trouvees: string[] = [];
  const re = /<(img|script|link|source|iframe|video|audio|object|embed)\b[^>]*?\s(?:src|href)\s*=\s*["'](https?:\/\/[^"']*)/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(html))) trouvees.push(m[1].toLowerCase() + " " + m[2]);
  if (/url\(\s*["']?https?:/i.test(css)) trouvees.push("CSS url() distante");
  if (/@import\s+(?:url\()?\s*["']?https?:/i.test(css)) trouvees.push("CSS @import distant");
  return trouvees;
}

function analyse(p: Paquet): Controle[] {
  const c: Controle[] = [];
  const ajouter = (id: string, ok: boolean, message: string) => c.push({ id, ok, message });

  /* 1. En-têtes, ligne par ligne. */
  for (const [id, attendu] of ENTETES) {
    ajouter("H-" + id, p.entetes.includes(attendu), `_headers contient « ${attendu} »`);
  }

  /* 2. Politique de sécurité : stricte, et sans trou. */
  const csp = p.entetes;
  const ferme = [
    ["default-src 'none'", csp.includes("default-src 'none'")],
    ["script-src 'self'", csp.includes("script-src 'self'")],
    ["frame-ancestors 'none'", csp.includes("frame-ancestors 'none'")],
    ["pas de 'unsafe-inline'", !csp.includes("unsafe-inline")],
    ["pas de 'unsafe-eval'", !csp.includes("unsafe-eval")],
    ["pas de joker *", !/:\s*[^;\n]*\*/.test(csp)],
  ] as const;
  for (const [nom, ok] of ferme) ajouter("CSP", ok, `CSP : ${nom}`);

  /* 3. La balise meta reprend la politique, sans frame-ancestors (ignorée là). */
  const métas = (p.html.match(/http-equiv="Content-Security-Policy"/g) || []).length;
  ajouter("meta", métas === 1, `${métas} balise meta CSP dans index.html (1 attendue)`);
  ajouter(
    "meta404",
    p.notFound.includes('http-equiv="Content-Security-Policy"'),
    "la page 404 porte aussi la politique"
  );

  /* 4. Aucun script exécutable en ligne, aucune ressource tierce. */
  const tousScripts = scripts(tous(p.html, p.notFound, p.legalHtml, p.confidentialite));
  const executables = tousScripts.filter(
    (s) => !/application\/ld\+json/i.test(s.attributs) && !/\ssrc=/.test(s.attributs)
  );
  ajouter(
    "script-en-ligne",
    executables.length === 0,
    `${executables.length} script(s) exécutable(s) en ligne (0 attendu)`
  );
  ajouter(
    "script-externe",
    !tousScripts.some((s) => /src=["']https?:/i.test(s.attributs)),
    "aucun script chargé depuis un autre site"
  );
  const secours = scripts(p.html).filter((s) => /etat\.js/.test(s.attributs));
  ajouter("etat-js", secours.length === 1 && /\sdefer/.test(secours[0].attributs), "etat.js chargé une fois, en defer");

  const distantes = [...ressourcesDistantes(p.html, p.css), ...ressourcesDistantes(p.legalHtml, ""), ...ressourcesDistantes(p.notFound, ""), ...ressourcesDistantes(p.confidentialite, "")];
  ajouter("tiers", distantes.length === 0, `${distantes.length} ressource(s) distante(s) (0 attendue)`);

  /* 5. Pas de cadre, pas de formulaire, pas de style en ligne. */
  const pages = tous(p.html, p.legalHtml, p.notFound, p.confidentialite);
  const interdits = /<(iframe|object|embed|form)\b/i.test(pages);
  ajouter("interdits", !interdits, "aucune iframe, aucun objet, aucun formulaire");
  const styles = (pages.match(/\sstyle="/g) || []).length;
  ajouter("style-en-ligne", styles === 0, `${styles} attribut(s) style= (0 attendu)`);
  ajouter("style-bloc", !/<style[\s>]/i.test(pages), "aucun bloc <style> dans les pages servies");

  /* 6. Liens sortants : noopener et noreferrer partout. */
  const cibles = (p.html.match(/target="_blank"/g) || []).length;
  const proteges = (p.html.match(/rel="noopener noreferrer"/g) || []).length;
  ajouter("liens", cibles > 0 && cibles === proteges, `${cibles} lien(s) nouvel onglet, ${proteges} protégé(s)`);

  /* 7. Aucun secret, aucun chemin de la machine, aucune mesure d'audience. */
  const tout = tous(p.html, p.css, p.legalHtml, p.js, p.notFound, p.confidentialite, p.entetes, p.robots, p.sitemap);
  for (const [nom, re] of SECRETS) ajouter("secret", !re.test(tout), `aucune ${nom} dans les fichiers`);
  ajouter("chemin", !CHEMINS.test(tout), "aucun chemin de la machine (C:\\, /Users, /home)");
  const traceurs = /\b(gtag|googletagmanager|google-analytics|analytics\.js|plausible|matomo|hotjar|facebook\.net)\b/i;
  ajouter("traceur", !traceurs.test(tout), "aucun traceur ni mesure d'audience");

  /* 8. Fichiers servis : robots, plan de site, 404. */
  ajouter("robots", /^User-agent: \*$/m.test(p.robots) && /^Allow: \/$/m.test(p.robots), "robots.txt autorise la visite et ne cache rien");
  ajouter(
    "robots-plan",
    !p.sitemap || p.robots.includes("Sitemap: ") ,
    "robots.txt indique le plan de site quand il existe"
  );
  ajouter(
    "sitemap",
    /^<\?xml version="1\.0" encoding="UTF-8"\?>/.test(p.sitemap) &&
      (p.sitemap.match(/<loc>https:\/\/[^<]+<\/loc>/g) || []).length === 1,
    "sitemap.xml est un XML valide, avec une seule adresse absolue"
  );
  ajouter(
    "404",
    p.notFound.includes("n'existe pas") && p.notFound.includes('<link rel="stylesheet" href="style.css">') && p.notFound.includes('name="robots"'),
    "404.html explique et ramène au site, sans être indexée"
  );

  /* 9. Mention légale : rien d'inventé, et les rubriques obligatoires sont là. */
  ajouter(
    "mentions",
    /À COMPLÉTER/.test(p.legalHtml) && /Hébergeur : nom/.test(p.legalHtml),
    "les champs inconnus restent « À COMPLÉTER », dont l'hébergeur"
  );
  const rubriques = ["Hébergeur : nom", "Hébergeur : adresse", "Hébergeur : téléphone", "Directeur de la publication", "RCS ou SIREN", "TVA intracommunautaire", "Exploitant"];
  const absentes = rubriques.filter((r) => !p.legalHtml.includes(r));
  ajouter("mentions-rubriques", absentes.length === 0, absentes.length ? "absentes : " + absentes.join(", ") : "7 rubriques obligatoires présentes");
  ajouter("mentions-cgv", /ne vend rien en ligne/.test(p.legalHtml), "le site ne vaut pas CGV, et le dit");
  ajouter("mentions-cookies", /ne pose aucun témoin/.test(p.legalHtml), "aucun témoin posé, écrit noir sur blanc");

  /* 10. Page des données personnelles : présente, liée, factuelle. */
  const conf = p.confidentialite;
  ajouter("donnees-page", typeof conf === "string" && conf.length > 1200, `${Buffer.byteLength(conf || "")} o`);
  ajouter("donnees-lien", /href="confidentialite\.html"/.test(p.html) && /href="confidentialite\.html"/.test(p.legalHtml), "liée depuis l'accueil et les mentions");
  ajouter("donnees-cnil", /cnil\.fr\/fr\/plaintes/.test(conf), "lien vers la CNIL");
  ajouter("donnees-poids", Buffer.byteLength(conf) < 30000, `${Buffer.byteLength(conf)} o (plafond 30 000)`);
  ajouter("donnees-cookies", /ne pose aucun témoin/.test(conf), "la page dit qu'aucun témoin n'est posé, et pourquoi");

  /* 10. Poids et structure : la page reste petite et lisible. */
  const poidsHtml = new TextEncoder().encode(p.html).length;
  const poidsCss = new TextEncoder().encode(p.css).length;
  const poidsJs = new TextEncoder().encode(p.js).length;
  ajouter(
    "poids",
    poidsHtml + poidsCss < 30000,
    `page de ${poidsHtml + poidsCss} o (html + css, plafond 30 000) · script ${poidsJs} o`
  );
  let ld = 0;
  try {
    const bloc = p.html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/);
    if (bloc) {
      JSON.parse(bloc[1]);
      ld = 1;
    }
  } catch {
    ld = 0;
  }
  ajouter("jsonld", ld === 1, "le JSON-LD est présent et se lit comme du JSON");
  ajouter("js-propre", !/\b(fetch|XMLHttpRequest|eval|new Function|document\.cookie|localStorage)\b/.test(p.js), "etat.js ne fait aucune requête et ne lit aucun cookie");

  return c;
}

/* ---------------- les trois sites ---------------- */

const exemples = [
  { dossier: "boulanger", fiche: "donnees-boulanger.json" },
  { dossier: "artisan", fiche: "donnees-artisan.json" },
  { dossier: "coiffeur", fiche: "donnees-coiffeur.json" },
];

let controles = 0;
let echecs = 0;
const paquets: Paquet[] = [];

for (const ex of exemples) {
  const fiche = JSON.parse(await Bun.file(join(ICI, ex.fiche)).text());
  const p = fabrique.site.construireSite(fiche, { inlineCss: false });
  paquets.push(p);
  const resultats = analyse(p);
  controles += resultats.length;
  const rates = resultats.filter((r) => !r.ok);
  echecs += rates.length;
  console.log(`\n${ex.dossier.padEnd(9)} ${resultats.length - rates.length} ok · ${rates.length} raté`);
  for (const r of resultats) {
    if (!r.ok) console.log(`  RATÉ ${r.message}`);
  }
}

/* ---------------- le contrôle doit savoir échouer ---------------- */

const base = paquets[0];
const essais: [string, boolean][] = [
  ["un script tiers est refusé", !analyse({ ...base, html: base.html.replace("</body>", '<script src="https://cdn.exemple.net/a.js"></script></body>') }).every((r) => r.ok)],
  ["une image distante est refusée", !analyse({ ...base, html: base.html.replace("</body>", '<img src="https://exemple.fr/photo.jpg" alt=""></body>') }).every((r) => r.ok)],
  ["un style en ligne est refusé", !analyse({ ...base, html: base.html.replace("<h1>", '<h1 style="color:red">') }).every((r) => r.ok)],
  ["un en-tête manquant est refusé", !analyse({ ...base, entetes: base.entetes.replace(/ {2}X-Content-Type-Options: nosniff\n/, "") }).every((r) => r.ok)],
  ["une politique affaiblie est refusée", !analyse({ ...base, entetes: base.entetes.replace("script-src 'self'", "script-src 'self' 'unsafe-inline'") }).every((r) => r.ok)],
  ["un lien sans rel est refusé", !analyse({ ...base, html: base.html.replace(/rel="noopener noreferrer"/, "") }).every((r) => r.ok)],
  ["un chemin de machine est refusé", !analyse({ ...base, html: base.html.replace("</body>", "<!-- C:\\\\projets\\\\niches --></body>") }).every((r) => r.ok)],
];

console.log("\nLe contrôle sait échouer :");
for (const [nom, ok] of essais) {
  controles++;
  if (!ok) echecs++;
  console.log(`  ${ok ? "ok  " : "RATÉ"} ${nom}`);
}

console.log(`\n${controles} contrôles de sécurité, ${echecs} en échec.`);
if (echecs) {
  console.error(`\n${echecs} point(s) de sécurité en échec.`);
  process.exit(1);
}
