/**
 * Le plafond du HTML livré, contrôlé page par page.
 * Utilisation : bun run niches/generateur/essais-poids.ts
 *
 * Quatre règles, et rien d'autre :
 *   1. aucune page livrée ne dépasse 15 000 octets de HTML ;
 *   2. aucun commentaire de génération ne part chez le visiteur ;
 *   3. l'empreinte du bloc de styles dans _headers est celle de la page servie
 *      (sinon la politique de sécurité refuse le bloc) ;
 *   4. la feuille complète tient sous 25 000 octets, le bloc critique du
 *      premier écran sous 5 000.
 *
 * Les pages des exemples gardent, en plus, la bande de démonstration : leur
 * accueil a le même plafond que les autres, à 15 000 (les motifs de démonstration
 * sont un décor CSS, hors du HTML). Code de sortie 1 dès qu'une règle échoue.
 */
import { createHash } from "node:crypto";
import { join, dirname } from "node:path";

const ICI = dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1"));

const sourcePalette = await Bun.file(join(ICI, "palette.js")).text();
const sourcePalettes = await Bun.file(join(ICI, "palettes.js")).text();
const sourceMoteur = await Bun.file(join(ICI, "moteur.js")).text();
const site = new Function(
  `${sourcePalette}\n${sourcePalettes}\n${sourceMoteur}\nreturn globalThis.MontajVitrine;`,
)() as {
  construireSite: (f: unknown, o?: { inlineCss?: boolean }) => {
    html: string;
    css: string;
    legalHtml: string;
    confidentialite: string;
    cgv: string;
    notFound: string;
    entetes: string;
  };
};

const PLAFOND_HTML = 15_000;
const PLAFOND_DEMO = 15_000;
const PLAFOND_CSS = 25_000;
const PLAFOND_CRITIQUE = 5_000;

const exemples = [
  { nom: "boulanger", fiche: "donnees-boulanger.json" },
  { nom: "artisan", fiche: "donnees-artisan.json" },
  { nom: "coiffeur", fiche: "donnees-coiffeur.json" },
];

const octets = (t: string) => Buffer.byteLength(t, "utf8");
let controles = 0;
let echecs = 0;
function verifier(id: string, ok: boolean, preuve = "") {
  controles += 1;
  if (!ok) echecs += 1;
  console.log(`  ${ok ? "ok  " : "RATÉ"} ${id}${preuve ? " — " + preuve : ""}`);
}

const blocStyle = (html: string) =>
  (html.match(/<style>([\s\S]*?)<\/style>/) || ["", ""])[1] || "";

for (const exemple of exemples) {
  const brute = JSON.parse(await Bun.file(join(ICI, exemple.fiche)).text());
  const livre = site.construireSite({ ...brute, demo: false }, { inlineCss: false });
  const demo = site.construireSite({ ...brute, demo: true }, { inlineCss: false });

  /* La CGV n'existe que si le commerce vend en ligne. */
  const pages: [string, string, boolean][] = [
    ["accueil", livre.html, false],
    ["mentions", livre.legalHtml, false],
    ["confidentialite", livre.confidentialite, false],
    ["cgv", livre.cgv, true],
    ["404", livre.notFound, false],
  ];

  /* 1. Le plafond, page par page. */
  for (const [nom, html, facultative] of pages) {
    const poids = octets(html);
    if (facultative && !poids) {
      verifier(`${exemple.nom} · ${nom} absente faute de vente`, true, "page non produite");
      continue;
    }
    verifier(
      `${exemple.nom} · ${nom} sous ${PLAFOND_HTML} octets`,
      poids < PLAFOND_HTML,
      poids + " o",
    );
  }

  /* 2. Aucun commentaire de génération ne part chez le visiteur. */
  const commentaires = pages.filter(([, html]) => html.includes("<!--")).map(([nom]) => nom);
  verifier(
    `${exemple.nom} · aucun commentaire dans le HTML livré`,
    commentaires.length === 0,
    commentaires.length ? commentaires.join(", ") : "cinq pages propres",
  );

  /* 3. L'empreinte de _headers est celle du bloc de styles de la page. */
  const empreinte = createHash("sha256").update(blocStyle(livre.html)).digest("base64");
  verifier(
    `${exemple.nom} · _headers autorise le bloc de styles servi`,
    livre.entetes.includes("sha256-" + empreinte),
    "sha256-" + empreinte.slice(0, 12) + "…",
  );

  /* 4. La feuille et le bloc du premier écran. */
  verifier(
    `${exemple.nom} · feuille complète sous ${PLAFOND_CSS} octets`,
    octets(livre.css) < PLAFOND_CSS,
    octets(livre.css) + " o",
  );
  const critique = octets(blocStyle(livre.html));
  verifier(
    `${exemple.nom} · bloc du premier écran sous ${PLAFOND_CRITIQUE} octets`,
    critique > 0 && critique < PLAFOND_CRITIQUE,
    critique + " o",
  );
  /* Les pages légales n'embarquent aucun bloc critique : elles chargent la
     feuille entière. Le contrôle le dit au lieu de le supposer. */
  const sansBloc = [livre.legalHtml, livre.confidentialite, livre.cgv, livre.notFound].filter(
    (html) => blocStyle(html),
  );
  verifier(
    `${exemple.nom} · pages légales sans bloc critique embarqué`,
    sansBloc.length === 0,
    "quatre pages",
  );

  /* L'accueil d'exemple : la bande de démonstration en plus, et rien d'autre. */
  const poidsDemo = octets(demo.html);
  verifier(
    `${exemple.nom} · accueil d'exemple sous ${PLAFOND_DEMO} octets`,
    poidsDemo < PLAFOND_DEMO,
    poidsDemo + " o",
  );
}

console.log(`\n${controles} contrôles, ${echecs} en échec.`);
if (echecs) process.exit(1);
