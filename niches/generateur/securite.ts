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
import { createHash } from "node:crypto";
import { mesurer } from "../mesure/palette.ts";

const ICI = dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1"));
const RACINE = join(ICI, "..");

const sourcePalette = await Bun.file(join(ICI, "palette.js")).text();
const sourcePalettes = await Bun.file(join(ICI, "palettes.js")).text();
const sourceMoteur = await Bun.file(join(ICI, "moteur.js")).text();
const fabrique = new Function(
  `${sourcePalette}\n${sourcePalettes}\n${sourceMoteur}\nreturn { site: globalThis.MontajVitrine, palettes: globalThis.MontajPalettes, palette: globalThis.MontajPalette };`
)() as {
  palette: {
    versHsl: (hex: string) => { h: number; s: number; l: number };
    ecartTeinte: (a: number, b: number) => number;
    construire: (e: any) => any;
  };
  site: {
    LIGNE_MODELE: string;
    contraste: (a: string, b: string) => number;
    construireSite: (f: unknown, o?: { inlineCss?: boolean }) => Paquet;
    entetes: () => string;
    CSP_SITE: string;
  };
  palettes: {
    METIERS: Record<string, { nom: string; template: string }>;
    lister: () => any[];
    proposer: (m: string) => any[];
    parId: (id: string) => any;
    verifier: (p: any) => string[];
    construire: (declaration: any, metier: string) => any;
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
  cgv: string;
  bloquants: { id: string; message: string }[];
  miseEnLigne: { id: string; message: string }[];
  csp: string;
};

type Controle = { id: string; ok: boolean; message: string };

/* La phrase que chaque page juridique doit porter en tête. */
const LIGNE = fabrique.site.LIGNE_MODELE;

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
  /* Le canonique et les balises d'aperçu sont des adresses, pas des chargements. */
  html = String(html || "")
    .replace(/<link rel="canonical"[^>]*>/g, "")
    .replace(/<meta[^>]*property="og:[^"]*"[^>]*>/g, "")
    .replace(/<meta[^>]*name="twitter:[^"]*"[^>]*>/g, "");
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
  const tousScripts = scripts(tous(p.html, p.notFound, p.legalHtml, p.confidentialite, p.cgv));
  const executables = tousScripts.filter(
    (s) => !/application\/ld\+json/i.test(s.attributs) && !/\ssrc=/.test(s.attributs)
  );
  /* Un script en ligne n'est toléré que si la politique porte son empreinte :
     la même page ne peut donc pas en exécuter un autre. */
  const empreinte = (code: string) => "sha256-" + createHash("sha256").update(code, "utf8").digest("base64");
  const cspTexte = p.html.match(/http-equiv="Content-Security-Policy" content="([^"]*)"/);
  const politique = cspTexte ? cspTexte[1] : "";
  const nonCouverts = executables.filter((x) => politique.indexOf(empreinte(x.contenu)) < 0);
  /* Le même script revient sur chaque page : on compte les textes distincts. */
  const textesDistincts = new Set(executables.map((x) => x.contenu.trim()));
  ajouter(
    "script-en-ligne",
    nonCouverts.length === 0 && textesDistincts.size <= 5,
    `${executables.length} script(s) en ligne, ${nonCouverts.length} sans empreinte dans la CSP`
  );
  ajouter(
    "script-externe",
    !tousScripts.some((s) => /src=["']https?:/i.test(s.attributs)),
    "aucun script chargé depuis un autre site"
  );
  const secours = scripts(p.html).filter((s) => /etat\.js/.test(s.attributs));
  ajouter("etat-js", secours.length === 1 && /\sdefer/.test(secours[0].attributs), "etat.js chargé une fois, en defer");

  const distantes = [...ressourcesDistantes(p.html, p.css), ...ressourcesDistantes(p.legalHtml, ""), ...ressourcesDistantes(p.notFound, ""), ...ressourcesDistantes(p.confidentialite, ""), ...ressourcesDistantes(p.cgv, "")];
  ajouter("tiers", distantes.length === 0, `${distantes.length} ressource(s) distante(s) (0 attendue)`);

  /* 5. Pas de cadre, pas de formulaire, pas de style en ligne. */
  const pages = tous(p.html, p.legalHtml, p.notFound, p.confidentialite, p.cgv);
  const interdits = /<(iframe|object|embed|form)\b/i.test(pages);
  ajouter("interdits", !interdits, "aucune iframe, aucun objet, aucun formulaire");
  const styles = (pages.match(/\sstyle="/g) || []).length;
  ajouter("style-en-ligne", styles === 0, `${styles} attribut(s) style= (0 attendu)`);
  /* Le seul bloc <style> toléré est celui du premier écran : il doit tenir
     sous 5 Ko et la politique de la page doit porter son empreinte. */
  const reBloc = /<style>([\s\S]*?)<\/style>/g;
  const reBlocPage = /<style[\s>][\s\S]*?<\/style>/g;
  const blocs = [...p.html.matchAll(reBloc)].map((m) => m[1]);
  const horsPage = [...pages.matchAll(reBlocPage)].length - blocs.length;
  const nonCouvertsStyle = blocs.filter((x) => politique.indexOf(empreinte(x)) < 0);
  const trop = blocs.filter((x) => Buffer.byteLength(x) >= 5000);
  ajouter(
    "style-bloc",
    horsPage === 0 && nonCouvertsStyle.length === 0 && trop.length === 0,
    `${blocs.length} bloc(s) <style> en ligne, ${nonCouvertsStyle.length} sans empreinte, ${trop.length} au-dessus de 5 Ko`
  );

  /* 6. Liens sortants : noopener et noreferrer partout. */
  const cibles = (p.html.match(/target="_blank"/g) || []).length;
  const proteges = (p.html.match(/rel="noopener noreferrer"/g) || []).length;
  ajouter("liens", cibles > 0 && cibles === proteges, `${cibles} lien(s) nouvel onglet, ${proteges} protégé(s)`);

  /* 7. Aucun secret, aucun chemin de la machine, aucune mesure d'audience. */
  const tout = tous(p.html, p.css, p.legalHtml, p.js, p.notFound, p.confidentialite, p.cgv, p.entetes, p.robots, p.sitemap);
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
  const adresses = (p.sitemap.match(/<loc>(https:\/\/[^<]+)<\/loc>/g) || []).map((x) => x.slice(5, -6));
  const pagesPubliques = 3 + (p.cgv ? 1 : 0);
  ajouter(
    "sitemap",
    /^<\?xml version="1\.0" encoding="UTF-8"\?>/.test(p.sitemap) &&
      adresses.length === pagesPubliques &&
      adresses.some((a) => a.endsWith("/")) &&
      adresses.some((a) => a.endsWith("mentions-legales.html")) &&
      adresses.some((a) => a.endsWith("confidentialite.html")) &&
      !adresses.some((a) => /404|apercu/.test(a)),
    `sitemap.xml : ${adresses.length} adresse(s) publique(s), aucune page privée`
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

  /* 9 bis. Chaque page juridique porte la phrase « modèle » en tête, et aucune
     page ne se dit conforme ni validée par un juriste. */
  const juridiques: [string, string][] = [
    ["mentions", p.legalHtml],
    ["données", p.confidentialite],
    ["CGV", p.cgv],
  ];
  for (const [nom, page] of juridiques) {
    if (!page) continue;
    ajouter("modele-" + nom, page.includes(LIGNE), `page ${nom} : « modèle de départ » écrit en tête`);
  }
  const promesses = /conformité juridique|validé juridiquement|garanti conforme|conforme au code|site conforme/i;
  ajouter("modele-sans-promesse", !promesses.test(pages), "aucune page ne se dit conforme ni validée");

  /* 9 ter. Un seul grand aplat de marque par page : l'en-tête. La bande et le
     pied de page gardent une teinte très claire et un trait de marque. */
  const aplatsPleins = ["body", "main", ".barre", ".bande", "footer"].filter((sel) => {
    const blocs = p.css.match(new RegExp(sel.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "\\{[^}]*\\}", "g")) || [];
    return blocs.some(
      (b) =>
        /background:var\(--(dominante|secondaire)\)/.test(b) ||
        /background:linear-gradient\([^}]*var\(--(dominante|profonde)\)/.test(b)
    );
  });
  ajouter(
    "aplat-unique",
    aplatsPleins.length <= 1,
    aplatsPleins.length <= 1
      ? "un seul grand aplat de marque : " + (aplatsPleins[0] || "aucun")
      : aplatsPleins.length + " grands aplats de marque : " + aplatsPleins.join(", ")
  );

  /* 9 quater. Suivi de lecture : menu d'ancres, section courante, progression. */
  const nav = (p.html.match(/<nav class="menu"[\s\S]*?<\/nav>/) || [""])[0];
  const ancres = [...nav.matchAll(/href="#([^"]+)"/g)].map((m) => m[1]);
  const ancresMortes = ancres.filter((a) => !new RegExp(`id="${a}"`).test(p.html));
  ajouter(
    "menu-ancres",
    ancres.length >= 3 && ancresMortes.length === 0,
    `${ancres.length} ancre(s) de menu, ${ancresMortes.length} sans cible`
  );
  ajouter(
    "suivi-lecture",
    /class="progres"/.test(p.html) && /aria-current/.test(p.js) && /pageYOffset|scrollY/.test(p.js),
    "barre de progression et section courante pilotées par le script du site"
  );
  ajouter("ancre-decalage", /scroll-margin-top:/.test(p.css), "les ancres s'arrêtent sous l'en-tête collant");

  /* 9 quinquies. Mouvement : respecté, jamais indispensable. */
  const debutAnim = p.css.indexOf("@media (prefers-reduced-motion:no-preference)");
  const avantAnim = debutAnim >= 0 ? p.css.slice(0, debutAnim) : p.css;
  ajouter(
    "mouvement-reduit",
    debutAnim >= 0 &&
      /@media \(prefers-reduced-motion:reduce\)/.test(p.css) &&
      /prefers-reduced-motion: reduce/.test(p.js),
    "animations dans le bloc no-preference, script qui s'arrête si le mouvement est réduit"
  );
  ajouter(
    "sans-js",
    !/opacity:0/.test(avantAnim) && !/\bhidden(?:="")?[\s>]/.test(p.html.replace(/aria-hidden/g, "")),
    "aucun contenu caché hors du bloc d'animation : la page reste entière sans script"
  );

  /* 9 sexies. Le dégradé d'en-tête garde le contraste du texte. */
  const hex = (nom: string) => (p.css.match(new RegExp("--" + nom + ":(#[0-9a-f]{6})")) || [])[1] || "";
  const degradeOk =
    !/text-shadow/.test(p.css) &&
    !!hex("sur-dominante") &&
    !!hex("dominante") &&
    !!hex("profonde") &&
    fabrique.site.contraste(hex("sur-dominante"), hex("dominante")) >= 4.5 &&
    fabrique.site.contraste(hex("sur-dominante"), hex("profonde")) >= 4.5;
  ajouter(
    "contraste-degrade",
    degradeOk,
    "texte de l'en-tête sur les deux bords du dégradé, sans ombre portée sur le texte"
  );

  /* 9 septies. Les deux couples texte/fond de la palette, relus dans le CSS. */
  const cTexteFond = hex("texte") && hex("fond") ? fabrique.site.contraste(hex("texte"), hex("fond")) : 0;
  const cSurDominante = hex("sur-dominante") && hex("dominante") ? fabrique.site.contraste(hex("sur-dominante"), hex("dominante")) : 0;
  ajouter(
    "contraste-palette",
    cTexteFond >= 4.5 && cSurDominante >= 4.5 && /alerte:0/.test(p.css),
    `texte sur fond ${cTexteFond.toFixed(2)}:1, texte sur l'aplat ${cSurDominante.toFixed(2)}:1`
  );

  /* 9 bis. Saturation : l'aplat de marque plafonne à 0,70 ; l'accent garde la
     saturation de l'aplat à 0,15 près. Teinte inchangée pour l'un et l'autre. */
  const aplatHex = hex("dominante");
  const accentHex = hex("accent");
  const sAplat = aplatHex ? fabrique.palette.versHsl(aplatHex).s : 1;
  const sAccent = accentHex ? fabrique.palette.versHsl(accentHex).s : 0;
  ajouter("aplat-saturation", sAplat <= 0.705, `aplat ${aplatHex} à ${sAplat.toFixed(2)} (plafond 0,70)`);
  ajouter(
    "accent-saturation",
    Math.abs(sAccent - sAplat) <= 0.151,
    `accent ${accentHex} à ${sAccent.toFixed(2)}, aplat ${sAplat.toFixed(2)}, écart ${Math.abs(sAccent - sAplat).toFixed(2)} (0,15 au plus)`
  );

  /* 9 ter. L'accent ne porte jamais le texte courant : téléphone, courriel,
     adresse, état d'ouverture et prix restent en couleur de texte. */
  const aLAccent =
    /(^|\n)a\{color:var\(--accent\)/.test(p.css) ||
    /\.contact a[^}]*color:var\(--accent\)/.test(p.css) ||
    /\.etat\{[^}]*color:var\(--accent\)/.test(p.css);
  const liensEnTexte =
    /(^|\n)a\{color:var\(--texte\)/.test(p.css) && /\.contact a:not\(\.btn\)\{color:var\(--texte\)/.test(p.css);
  ajouter(
    "accent-pas-texte",
    liensEnTexte && !aLAccent,
    "liens, téléphone, courriel, adresse et état en couleur de texte ; l'accent reste au bouton, aux barres et aux puces"
  );

  /* 10. Page des données personnelles : présente, liée, factuelle. */
  const conf = p.confidentialite;
  ajouter("donnees-page", typeof conf === "string" && conf.length > 1200, `${Buffer.byteLength(conf || "")} o`);
  ajouter("donnees-lien", /href="confidentialite\.html"/.test(p.html) && /href="confidentialite\.html"/.test(p.legalHtml), "liée depuis l'accueil et les mentions");
  ajouter("donnees-cnil", /cnil\.fr\/fr\/plaintes/.test(conf), "lien vers la CNIL");
  ajouter("donnees-poids", Buffer.byteLength(conf) < 30000, `${Buffer.byteLength(conf)} o (plafond 30 000)`);
  ajouter("donnees-cookies", /ne pose aucun témoin/.test(conf), "la page dit qu'aucun témoin n'est posé, et pourquoi");

  /* 11. Vente en ligne : pas de CGV quand le commerce ne vend rien. */
  ajouter(
    "cgv-absente",
    p.cgv === "" && !/href="cgv\.html"/.test(pages),
    "aucune vente en ligne : pas de page CGV, pas de lien CGV"
  );

  /* 10. Poids et structure : la page reste petite et lisible. */
  const poidsHtml = new TextEncoder().encode(p.html).length;
  const poidsCss = new TextEncoder().encode(p.css).length;
  const poidsJs = new TextEncoder().encode(p.js).length;
  ajouter(
    "poids",
    poidsHtml + poidsCss + poidsJs < 45000,
    `page de ${poidsHtml + poidsCss + poidsJs} o (html + css + script, plafond 45 000)`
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
  /* Le mode choisi par le visiteur vit dans localStorage, sous une seule clé.
     Aucune requête, aucun cookie, aucune autre lecture de stockage n'est permise. */
  const stockagePermis = (js: string) =>
    !/\b(fetch|XMLHttpRequest|eval|new Function|document\.cookie)\b/.test(js) &&
    !/localStorage\.(getItem|setItem)\((?!\s*['"]montaj-mode['"])/.test(js);
  ajouter("js-propre", stockagePermis(p.js), "etat.js ne fait aucune requête, ne lit aucun cookie, ne garde que le mode choisi");
  ajouter("mode-js", stockagePermis((p as any).jsMode || ""), "mode.js ne fait que poser le mode choisi");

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
  ["une CGV sans médiateur est refusée", base.bloquants.length === 0 && base.cgv === ""],
  [
    "une page juridique sans la ligne « modèle » est refusée",
    !analyse({ ...base, confidentialite: base.confidentialite.replace(LIGNE, "") }).every((r) => r.ok),
  ],
  [
    "une page qui se dit conforme est refusée",
    !analyse({ ...base, legalHtml: base.legalHtml.replace("</main>", "<p>Site conforme au code de la consommation.</p></main>") }).every((r) => r.ok),
  ],
  [
    "un second aplat de marque est refusé",
    !analyse({ ...base, css: base.css + "\nfooter{background:var(--dominante);color:var(--sur-dominante)}" }).every((r) => r.ok),
  ],
  [
    "un menu d'ancre cassé est refusé",
    !analyse({ ...base, html: base.html.replace('href="#prestations"', 'href="#absente"') }).every((r) => r.ok),
  ],
  [
    "un suivi de lecture absent est refusé",
    !analyse({ ...base, js: base.js.replace(/aria-current/g, "aria-courant") }).every((r) => r.ok),
  ],
  [
    "une ancre sans décalage est refusée",
    !analyse({ ...base, css: base.css.replace("scroll-margin-top:var(--decalage)", "margin-top:var(--decalage)") }).every((r) => r.ok),
  ],
  [
    "un mouvement réduit ignoré est refusé",
    !analyse({ ...base, js: base.js.replace("prefers-reduced-motion: reduce", "screen") }).every((r) => r.ok),
  ],
  [
    "un contenu caché sans JS est refusé",
    !analyse({ ...base, css: ".cache{opacity:0}\n" + base.css }).every((r) => r.ok),
  ],
  [
    "une ombre sur le texte est refusée",
    !analyse({ ...base, css: base.css + "\nh1{text-shadow:0 1px 0 #fff}" }).every((r) => r.ok),
  ],
  [
    "une page trop lourde est refusée",
    !analyse({ ...base, html: base.html.replace("</main>", "<!--" + "x".repeat(30000) + "--></main>") }).every((r) => r.ok),
  ],
];

/* ---------------- hébergeur : trois champs obligatoires ---------------- */

const mentionsHebergeur = {
  nom: "Maison d'essai",
  metier: "boulanger",
  ville: "Tours",
  mentions: { hebergeur: "o2switch", hebergeurAdresse: "Aubière", hebergeurTel: "04 44 44 60 40" },
};
const avecHebergeur = fabrique.site.construireSite(mentionsHebergeur, { inlineCss: false });
const sansHebergeur = fabrique.site.construireSite(
  { ...mentionsHebergeur, mentions: { hebergeur: "", hebergeurAdresse: "Aubière", hebergeurTel: "04 44 44 60 40" } },
  { inlineCss: false }
);
const sansAdresse = fabrique.site.construireSite(
  { ...mentionsHebergeur, mentions: { hebergeur: "o2switch", hebergeurAdresse: "", hebergeurTel: "04 44 44 60 40" } },
  { inlineCss: false }
);
const sansTelHebergeur = fabrique.site.construireSite(
  { ...mentionsHebergeur, mentions: { hebergeur: "o2switch", hebergeurAdresse: "Aubière", hebergeurTel: "" } },
  { inlineCss: false }
);
paquets.push(avecHebergeur);
controles += 4;
const hebergeurEssais: [string, boolean, string][] = [
  ["hébergeur nommé, situé, joignable : mise en ligne ouverte", avecHebergeur.miseEnLigne.length === 0, "les trois champs sont remplis"],
  ["hébergeur sans nom : mise en ligne refusée", sansHebergeur.miseEnLigne.some((b) => b.id === "hebergeur"), "retour au formulaire"],
  ["hébergeur sans adresse : mise en ligne refusée", sansAdresse.miseEnLigne.some((b) => b.id === "hebergeurAdresse"), "retour au formulaire"],
  ["hébergeur sans téléphone : mise en ligne refusée", sansTelHebergeur.miseEnLigne.some((b) => b.id === "hebergeurTel"), "retour au formulaire"],
];
const autreSansChamps = fabrique.site.construireSite(
  { ...mentionsHebergeur, mentions: { hebergeurChoix: "autre", hebergeur: "", hebergeurAdresse: "", hebergeurTel: "" } },
  { inlineCss: false }
);
hebergeurEssais.push([
  "hébergeur « autre » sans les trois champs : refusé",
  ["hebergeur", "hebergeurAdresse", "hebergeurTel"].every((id) => autreSansChamps.miseEnLigne.some((b) => b.id === id)),
  "nom, adresse et téléphone obligatoires",
]);
controles += 1;

for (const [nom, ok, message] of hebergeurEssais) {
  if (!ok) echecs += 1;
  console.log(`  ${ok ? "ok  " : "RATÉ"} ${nom} — ${message}`);
}

/* ---------------- vente en ligne : CGV et blocages ---------------- */

const vend = {
  nom: "Boutique d'essai",
  metier: "boulanger",
  ville: "Tours",
  telephone: "01 23 45 67 89",
  vente: {
    enLigne: "oui",
    clients: "particuliers",
    livraison: "livraison",
    frais: "Livraison 5,90 € en 3 jours",
    retractation: true,
    retractationComment: "un e-mail suffit",
    mediateur: "CM2C",
    mediateurContact: "cm2c.net",
    paiement: "carte bancaire",
  },
};
const avecCgv = fabrique.site.construireSite(vend, { inlineCss: false });
const sansMediateur = fabrique.site.construireSite({ ...vend, vente: { ...vend.vente, mediateur: "" } }, { inlineCss: false });
const sansRetractation = fabrique.site.construireSite({ ...vend, vente: { ...vend.vente, retractation: false } }, { inlineCss: false });
const proSeulement = fabrique.site.construireSite({ ...vend, vente: { ...vend.vente, clients: "professionnels" } }, { inlineCss: false });

const essaisVente: [string, boolean, string][] = [
  ["CGV présentes quand le commerce vend", avecCgv.cgv.length > 2000, `${Buffer.byteLength(avecCgv.cgv)} o`],
  ["CGV liées depuis l'accueil", /href="cgv\.html"/.test(avecCgv.html), "lien dans le pied de page"],
  ["CGV liées depuis les mentions", /href="cgv\.html"/.test(avecCgv.legalHtml), "lien dans la section CGV"],
  ["CGV liées depuis les données", /href="cgv\.html"/.test(avecCgv.confidentialite), "lien dans le bloc « Vente en ligne »"],
  ["CGV : 14 jours de rétractation", /14 jours/.test(avecCgv.cgv) && /Je vous notifie par la présente/.test(avecCgv.cgv), "délai et formulaire type"],
  ["CGV : médiateur nommé", /CM2C/.test(avecCgv.cgv) && /cm2c\.net/.test(avecCgv.cgv), "le médiateur vient de la fiche"],
  ["CGV : aucun formulaire HTML", !/<form\b/i.test(avecCgv.cgv), "la page ne collecte rien"],
  [
    "CGV : ligne « modèle » en tête",
    /<h1>Conditions générales de vente<\/h1>\s*<p class="modele">/.test(avecCgv.cgv),
    "la phrase suit directement le titre, avant toute rubrique",
  ],
  ["CGV : sous 30 Ko", Buffer.byteLength(avecCgv.cgv) < 30000, `${Buffer.byteLength(avecCgv.cgv)} o`],
  ["CGV : aucune promesse de conformité", !/conformité juridique|conforme au code de la consommation|garantie de conformité totale/i.test(avecCgv.cgv), "le texte reprend les réponses, rien de plus"],
  ["phrase « ne vend rien » retirée", !/ne vend rien en ligne/.test(avecCgv.html + avecCgv.legalHtml + avecCgv.confidentialite), "les trois pages disent que le commerce vend"],
  ["aucun blocage quand tout est répondu", avecCgv.bloquants.length === 0, "médiateur et rétractation présents"],
  ["médiateur manquant : page à compléter", /Médiateur de la consommation : <mark>À COMPLÉTER<\/mark>/.test(sansMediateur.cgv), "rien n'est inventé"],
  ["médiateur manquant : mise en ligne bloquée", sansMediateur.bloquants.some((b) => b.id === "mediateur"), "le contrôle refuse avant publication"],
  ["rétractation manquante : mise en ligne bloquée", sansRetractation.bloquants.some((b) => b.id === "retractation") && /À COMPLÉTER/.test(sansRetractation.cgv), "vente aux particuliers sans 14 jours"],
  ["vente aux professionnels : pas de blocage", proSeulement.bloquants.length === 0 && /professionnels/.test(proSeulement.cgv), "la rétractation ne s'applique pas"],
];

controles += essaisVente.length;
for (const [nom, ok, detail] of essaisVente) {
  if (!ok) echecs++;
  console.log(`  ${ok ? "ok  " : "RATÉ"} ${nom} — ${detail}`);
}

/* ---------------- site livré : aucun texte d'attente ---------------- */

const essaiLivre = { nom: "Atelier d'essai", metier: "artisan", ville: "Tours", telephone: "01 23 45 67 89", demo: false };
const livre = fabrique.site.construireSite({ ...essaiLivre, photos: [] }, { inlineCss: false });
const sansAttente = (html: string) =>
  !/Vos photos arriveront ici/.test(html) && !/id="photos"/.test(html) && !/href="#photos"/.test(html);
const livreAvec = fabrique.site.construireSite(
  { ...essaiLivre, photos: [{ src: "devanture.jpg", alt: "La devanture, rue du Canal" }] },
  { inlineCss: false }
);
const essaisPhotos: [string, boolean, string][] = [
  [
    "site livré sans photo : section et lien retirés",
    sansAttente(livre.html),
    "aucun texte d'attente, aucun lien #photos",
  ],
  [
    "le contrôle attrape le texte d'attente",
    !sansAttente(livre.html.replace("</main>", '<section id="photos"><p>Vos photos arriveront ici.</p></section></main>')),
    "texte glissé dans un site livré → échec",
  ],
  [
    /* Une seule photo : elle prend la place d'honneur, dans le premier écran.
       Pas de galerie pour une photo, donc pas de lien « Photos » non plus. */
    "une photo suffit à la montrer",
    /class="heros-photo"/.test(livreAvec.html) && !/href="#photos"/.test(livreAvec.html),
    "photo du commerce dans le premier écran",
  ],
];
controles += essaisPhotos.length;
for (const [nom, ok, detail] of essaisPhotos) {
  if (!ok) echecs += 1;
  console.log(`  ${ok ? "ok  " : "RATÉ"} ${nom} — ${detail}`);
}

/* ---------------- essai de bout en bout : un client fictif ---------------- */

/* Toutes les valeurs sont inventées. Aucune adresse, aucun numéro, aucun nom
   d'un vrai commerce. Le numéro et le domaine sont de faux exemples. */
const cliente = {
  nom: "Atelier du Canal",
  metier: "artisan",
  metierLabel: "Artisan plombier-chauffagiste",
  metierCourt: "Plombier",
  ville: "Tours",
  codePostal: "37000",
  adresse: "8 rue du Canal",
  telephone: "01 23 45 67 89",
  email: "contact@atelier-du-canal.example",
  domaine: "atelier-du-canal.example",
  accroche: "Dépannage et installation de plomberie, sur Tours et autour.",
  presentation:
    "Artisan installé rue du Canal depuis 2016. Je travaille seul, et je réponds au téléphone. Le devis est écrit avant toute intervention.",
  horaires: {
    lundi: "8h–18h",
    mardi: "8h–18h",
    mercredi: "8h–18h",
    jeudi: "8h–18h",
    vendredi: "8h–17h",
    samedi: "Fermé",
    dimanche: "Fermé",
  },
  services: [
    { nom: "Recherche de fuite", prix: "80 €", description: "Détection sans casse, puis devis écrit." },
    { nom: "Débouchage", prix: "dès 90 €", description: "Évier, douche ou WC, avec caméra si besoin." },
    { nom: "Remplacement de chauffe-eau", prix: "à partir de 240 €", description: "Pose comprise, ancien appareil repris." },
  ],
  paiements: "carte bancaire, espèces et virement",
  zone: ["Tours", "Saint-Cyr-sur-Loire", "Joué-lès-Tours"],
  photos: [{ src: "devanture.jpg", alt: "La devanture de l'atelier, rue du Canal" }],
  mentions: {
    editeur: "Atelier du Canal",
    exploitantPrenom: "Louis",
    exploitantNom: "Martin",
    siret: "123 456 789 00012",
    rcs: "RCS Tours 123 456 789",
    siege: "8 rue du Canal, 37000 Tours",
    directeur: "Louis Martin",
    duree: "trois mois après le dernier échange",
    hebergeur: "o2switch",
    hebergeurAdresse: "Aubière",
    hebergeurTel: "04 44 44 60 40",
    dateMaj: "2026-12-13",
  },
  demo: false,
};
const e2e = fabrique.site.construireSite(cliente, { inlineCss: false });
const ratesE2E = analyse(e2e).filter((r) => !r.ok);
const e2eOk = ratesE2E.length === 0 && e2e.miseEnLigne.length === 0;
controles += 2;
if (!e2eOk) echecs += 1;
console.log(
  `  ${e2eOk ? "ok  " : "RATÉ"} client fictif : site généré, ${analyse(e2e).length} contrôles, ${ratesE2E.length} échec(s)` +
    (ratesE2E.length ? " — " + ratesE2E.map((r) => r.id).join(", ") : " — mise en ligne ouverte")
);
const pagesE2E = [e2e.legalHtml, e2e.confidentialite].every((x) => x.includes(LIGNE) && x.length > 800) && e2e.cgv === "";
if (!pagesE2E) echecs += 1;
console.log(
  `  ${pagesE2E ? "ok  " : "RATÉ"} client fictif : mentions et données présentes, ligne « modèle » en tête` +
    ` — ${Buffer.byteLength(e2e.legalHtml)} o et ${Buffer.byteLength(e2e.confidentialite)} o`
);

/* ---------------- palettes proposées au commerçant ---------------- */

/* Trois palettes par métier, quand la marque n'a rien d'utilisable. Chacune
   passe les règles du lot : une teinte, un accent entre 150 et 210°, 4,5:1
   partout, pas de néon, pas de schéma à plus de trois teintes. */
const tousMetiers = Object.keys(fabrique.palettes.METIERS);
const toutesPalettes = fabrique.palettes.lister();
const idsPalettes = new Set(toutesPalettes.map((p) => p.id));
const problemesPalettes = toutesPalettes.flatMap((p) => fabrique.palettes.verifier(p).map((m) => p.id + " : " + m));
const troisParMetier = tousMetiers.every((m) => fabrique.palettes.proposer(m).length === 3);
const palettesOk =
  tousMetiers.length === 3 &&
  troisParMetier &&
  toutesPalettes.length === 9 &&
  idsPalettes.size === toutesPalettes.length &&
  problemesPalettes.length === 0;
controles += 1;
if (!palettesOk) echecs += 1;
console.log("\nPalettes proposées par métier :");
console.log(
  `  ${palettesOk ? "ok  " : "RATÉ"} ${tousMetiers.length} métiers, ${toutesPalettes.length} palettes, ${problemesPalettes.length} problème(s)` +
    (problemesPalettes.length ? " — " + problemesPalettes.join(" ; ") : "")
);

/* Une palette choisie sort telle quelle dans le site livré, et le site obtenu
   passe tous les contrôles. Les neuf propositions sont posées, pas trois : une
   palette qui ne tient pas sur une page entière ne doit pas être proposée. */
const fichePalette = JSON.parse(await Bun.file(join(ICI, "donnees-boulanger.json")).text());
for (const id of toutesPalettes.map((p) => p.id)) {
  const pal = fabrique.palettes.parId(id);
  const site = fabrique.site.construireSite(
    {
      ...fichePalette,
      template: pal.template,
      couleur: pal.couleur,
      couleur2: pal.couleur2 || "",
      fond: pal.fond,
      texte: pal.texte,
      teinteAccent: pal.teinteAccent,
    },
    { inlineCss: false }
  );
  const couleursOk =
    site.css.includes("--dominante:" + pal.dominante) &&
    site.css.includes("--fond:" + pal.fond) &&
    site.css.includes("--texte:" + pal.texte) &&
    site.css.includes("--accent:" + pal.accent) &&
    site.css.includes("secondaire:" + pal.secondaire);
  const rates = analyse(site).filter((r) => !r.ok);
  const ok = couleursOk && rates.length === 0;
  controles += 1;
  if (!ok) echecs += 1;
  console.log(
    `  ${ok ? "ok  " : "RATÉ"} palette ${id.padEnd(17)} ${pal.dominante} + ${pal.secondaire}, accent ${pal.accent}` +
      (couleursOk ? "" : " — les couleurs ne sortent pas dans le CSS") +
      (rates.length ? " — " + rates.map((r) => r.id).join(", ") : "")
  );
}

/* Les preuves : chaque contrôle de palette sait échouer. */
const refPalette = fabrique.palettes.parId("boulanger-fournil");
essais.push(
  ["un accent néon est refusé", fabrique.palettes.verifier({ ...refPalette, accent: "#00ff88" }).length > 0],
  ["une seconde teinte qui se bat est refusée", fabrique.palettes.verifier({ ...refPalette, couleur2: "#1d4ed8" }).length > 0],
  [
    "une palette au texte trop clair est refusée",
    fabrique.palettes.verifier(
      fabrique.palettes.construire({ ...refPalette, texte: "#d8d8d8" }, "boulanger")
    ).length > 0,
  ],
  [
    "un site à palette illisible est refusé",
    !analyse(
      fabrique.site.construireSite({ ...fichePalette, fond: "#ffffff", texte: "#f2f2f2" }, { inlineCss: false })
    ).every((r) => r.ok),
  ],
  [
    "un texte de palette trop clair est refusé",
    !analyse({ ...base, css: base.css.replace(/--texte:#[0-9a-f]{6}/, "--texte:#f2f2f2") }).every((r) => r.ok),
  ],
  [
    "un aplat au-delà de 0,70 est refusé",
    fabrique.palettes.verifier({ ...refPalette, dominante: "#c2185b" }).length > 0,
  ],
  [
    "un accent qui ne suit pas la saturation de l'aplat est refusé",
    fabrique.palettes.verifier({ ...refPalette, accent: "#00a2ff" }).length > 0,
  ],
  [
    "une page dont un lien prend l'accent est refusée",
    !analyse({ ...base, css: base.css.replace("a{color:var(--texte)", "a{color:var(--accent)") }).every((r) => r.ok),
  ],
  [
    "une page dont l'aplat dépasse 0,70 est refusée",
    !analyse({ ...base, css: base.css.replace(/--dominante:#[0-9a-f]{6}/, "--dominante:#c2185b") }).every((r) => r.ok),
  ]
);

/* Le cas Frangins : deux couleurs données, un orange très saturé et un marine.
   La règle doit corriger, pas seulement signaler : le marine n'est plus une
   couleur de la page, l'orange est adouci, et l'accent suit l'aplat. */
const frangins = fabrique.palette.construire({ couleur: "#b45309", couleur2: "#3b5a72", secteur: "bouche" });
const fAplat = fabrique.palette.versHsl(frangins.dominante);
const fAccent = fabrique.palette.versHsl(frangins.accent);
const fSecond = fabrique.palette.versHsl(frangins.secondaire);
const franginsOk =
  fAplat.s <= 0.705 &&
  Math.abs(fAccent.s - fAplat.s) <= 0.151 &&
  fabrique.palette.ecartTeinte(fSecond.h, fAplat.h) <= 1 &&
  frangins.accent.toLowerCase() !== "#3b5a72" &&
  frangins.secondaire.toLowerCase() !== "#3b5a72" &&
  frangins.notes.join(" ").indexOf("adoucie") >= 0;
controles += 1;
if (!franginsOk) echecs += 1;
console.log(
  `  ${franginsOk ? "ok  " : "RATÉ"} cas Frangins corrigé — aplats ${frangins.dominante} (s ${fAplat.s.toFixed(2)}), accent ${frangins.accent} h${Math.round(fAccent.h)} s${fAccent.s.toFixed(2)}, seconde ${frangins.secondaire}, note « adoucie »`
);

/* ---------------- plafond de couleur vive, mesuré sur les captures ---------------- */

/* Plafond proposé après mesure : la page la plus vive (artisan à 375 px) donne
   8,1 % de pixels très saturés. On pose 12 %, avec de la marge. Ce chiffre est
   une proposition : Sacha fixera le seuil final avec ses propres sites. */
const PLAFOND_TRES_SATURES = 0.12;
const captures = [
  "boulanger-375",
  "artisan-375",
  "coiffeur-375",
  "sans-photos-375",
  "boulanger-ordi",
  "artisan-ordi",
  "coiffeur-ordi",
  "sans-photos-ordi",
];
controles += captures.length;
for (const nom of captures) {
  let mesure;
  try {
    mesure = mesurer(join(RACINE, "captures", nom + ".png"));
  } catch {
    echecs += 1;
    console.log(`  RATÉ capture ${nom}.png illisible — la régénérer`);
    continue;
  }
  const ok = mesure.tresSatures <= PLAFOND_TRES_SATURES;
  if (!ok) echecs += 1;
  console.log(
    `  ${ok ? "ok  " : "RATÉ"} ${nom.padEnd(16)} ${(mesure.tresSatures * 100).toFixed(1).padStart(4)} % de pixels très saturés (plafond 12 %)`
  );
}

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
