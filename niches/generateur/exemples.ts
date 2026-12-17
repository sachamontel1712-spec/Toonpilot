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

const sourceFiche = await Bun.file(join(ICI, "fiche.js")).text();
const sourcePalette = await Bun.file(join(ICI, "palette.js")).text();
const sourceMoteur = await Bun.file(join(ICI, "moteur.js")).text();
const sourceRegles = await Bun.file(join(ICI, "regles.js")).text();
const fabrique = new Function(
  `${sourcePalette}\n${sourceFiche}\n${sourceMoteur}\n${sourceRegles}\nreturn { site: globalThis.MontajVitrine, palette: globalThis.MontajPalette, fiche: globalThis.MontajFiche, regles: globalThis.MontajRegles };`
)() as {
  site: {
    construireSite: (f: unknown, o?: { inlineCss?: boolean }) => {
      html: string;
      css: string;
      legalHtml: string;
      js: string;
      entetes: string;
      robots: string;
      sitemap: string;
      notFound: string;
      produits?: string;
      confidentialite: string;
      cgv: string;
      bloquants: { id: string; message: string }[];
      miseEnLigne: { id: string; message: string }[];
      csp: string;
      apercu: Uint8Array;
    };
    normaliser: (f: unknown) => Record<string, unknown>;
    referencementRefuse: (f: Record<string, unknown>, ld?: string) => string[];
    phraseDescription: (f: Record<string, unknown>) => string;
    textesFaibles: (f: Record<string, unknown>) => string[];
  };
  fiche: {
    versFiche: (x: unknown) => {
      groupes: { questions: { id: string; valeur: unknown; etat: string }[] }[];
    };
    depuisFiche: (f: unknown) => unknown;
    GROUPES: { questions: { id: string; question: string }[] }[];
  };
  palette: {
    versHsl: (hex: string) => { h: number; s: number; l: number };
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
  { dossier: "epicerie", fiche: "donnees-epicerie.json" },
];

const demos: unknown[] = [];
let echecs = 0;
let controles = 0;

for (const ex of exemples) {
  const brute = JSON.parse(await Bun.file(join(ICI, ex.fiche)).text());
  /* La liste des démos garde le JSON pur : les octets des photos de test
     n'entrent que dans la copie qui construit le site et écrit images/. */
  demos.push(brute);
  const avecPhotos = { ...brute };
  if (Array.isArray(brute.photos)) {
    avecPhotos.photos = [];
    for (const p of brute.photos) {
      const copie = { ...p };
      if (p && p.fichier && !p.octets) {
        const f = Bun.file(join(ICI, "photos-test", p.fichier));
        if (await f.exists()) copie.octets = new Uint8Array(await f.arrayBuffer());
      }
      avecPhotos.photos.push(copie);
    }
  }
  const site = fabrique.site.construireSite(avecPhotos, { inlineCss: false });
  const sortie = join(RACINE, "exemples", ex.dossier);
  await mkdir(sortie, { recursive: true });
  await Bun.write(join(sortie, "index.html"), site.html);
  await Bun.write(join(sortie, "style.css"), site.css);
  await Bun.write(join(sortie, "mentions-legales.html"), site.legalHtml);
  await Bun.write(join(sortie, "confidentialite.html"), site.confidentialite);
  if (site.cgv) await Bun.write(join(sortie, "cgv.html"), site.cgv);
  if (site.produits) await Bun.write(join(sortie, "produits.html"), site.produits);
  await Bun.write(join(sortie, "mode.js"), site.jsMode);
  await Bun.write(join(sortie, "etat.js"), site.js);
  await Bun.write(join(sortie, "_headers"), site.entetes);
  await Bun.write(join(sortie, "robots.txt"), site.robots);
  await Bun.write(join(sortie, "404.html"), site.notFound);
  if (site.sitemap) await Bun.write(join(sortie, "sitemap.xml"), site.sitemap);
  await Bun.write(join(sortie, "apercu.png"), site.apercu);
  /* Les images du site : les motifs de démonstration sont des fichiers, plus
     des data URI dans la page. Sans ce dossier, la page montre des cadres vides. */
  if (site.images?.length) {
    await mkdir(join(sortie, "images"), { recursive: true });
    for (const image of site.images) await Bun.write(join(sortie, "images", image.nom), image.octets);
  }

  /* Chaque page du site, pas seulement l'accueil, reste légère. */
  {
    const noms = ["index.html", "mentions-legales.html", "confidentialite.html", "404.html"];
    if (await Bun.file(join(sortie, "cgv.html")).exists()) noms.push("cgv.html");
    if (await Bun.file(join(sortie, "produits.html")).exists()) noms.push("produits.html");
    const lourdes: string[] = [];
    let maxi = 0;
    /* L'accueil de la démo porte la bande de démonstration et trois images :
       16 Ko. Les autres pages, comme celles d'un site livré, restent sous 15 Ko. */
    const plafond = (nom: string) => (nom === "index.html" ? 16000 : 15000);
    for (const nom of noms) {
      const taille = (await Bun.file(join(sortie, nom)).text()).length;
      maxi = Math.max(maxi, taille);
      if (taille >= plafond(nom)) lourdes.push(nom + " " + taille + " o");
    }
    controles += 1;
    if (lourdes.length) echecs += 1;
    console.log(
      (lourdes.length ? "  RATÉ " : "  ok   ") +
        "chaque page reste sous son plafond (15 Ko, 16 Ko pour la démo) — " +
        (lourdes.length ? lourdes.join(", ") : noms.length + " pages, la plus lourde fait " + maxi + " o")
    );
  }

  /* Le mode est posé par mode.js : chaque script cité par la page doit exister. */
  const cites = [...site.html.matchAll(/<script src="([a-z.]+)"/g)].map((m) => m[1]);
  const manquants: string[] = [];
  for (const f of cites) if (!(await Bun.file(join(sortie, f)).exists())) manquants.push(f);
  controles += 1;
  if (manquants.length) {
    echecs += 1;
    console.log("  RATÉ chaque script de la page existe — " + manquants.join(", "));
  } else {
    console.log("  ok   chaque script de la page existe — " + cites.join(", "));
  }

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

  /* L'aperçu du générateur tient les pages légales dans le même document :
     les règles qui comptent les blocs de texte doivent passer aussi. */
  const apercu = fabrique.site.construireSite(avecPhotos, { inlineCss: true });
  const resApercu = fabrique.regles.verifier({
    html: apercu.html,
    css: apercu.css,
    legalHtml: apercu.legalHtml,
    fiche: fabrique.site.normaliser(brute),
    mode: "genere",
  });
  const ratesApercu = resApercu.filter((x) => x.statut === "rate");
  controles += 1;
  if (ratesApercu.length) echecs += 1;
  console.log(
    (ratesApercu.length ? "  RATÉ " : "  ok   ") +
      "aperçu une page : " +
      (ratesApercu.length ? ratesApercu.map((x) => x.id + " " + x.message).join(" ; ") : "toutes les règles vérifiables passent")
  );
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

/* Contrôles de forme, en plus des 20 règles : ce qui ne se voit pas dans une
   règle de contenu. Le premier écran et la section photos, sans photo client. */
const ficheBoulanger = JSON.parse(await Bun.file(join(ICI, "donnees-boulanger.json")).text());
const sansPhotos = fabrique.site.construireSite({ ...ficheBoulanger, demo: false, photos: [] }, { inlineCss: true }).html;
const cssForme = fabrique.site.construireSite({ ...ficheBoulanger, demo: false, photos: [] }, { inlineCss: false }).css;
const avecPhotos = fabrique.site.construireSite(ficheBoulanger, { inlineCss: true }).html;
const essais: [string, boolean, string][] = [
  ["pas de « Prêt. » affiché", !/Prêt\./.test(sansPhotos), "le message d'état reste vide tant que personne n'agit"],
  [
    "zone de message annoncée et vide",
    /role="status" aria-live="polite" data-etat><\/p>/.test(sansPhotos),
    "role=status + aria-live, contenu vide au départ",
  ],
  [
    "site livré sans photo : section masquée",
    !/id="photos"/.test(sansPhotos) && !/Vos photos arriveront ici/.test(sansPhotos) && !/href="#photos"/.test(sansPhotos),
    "ni section, ni lien, ni texte d'attente sur un site livré",
  ],
  ["photos au menu quand il y en a", /href="#photos"/.test(avecPhotos), "le lien mène à la section"],
  [
    "démos : trois cadres chargés tout de suite",
    (avecPhotos.match(/<img src="data:image\/svg\+xml/g) || []).length === 3 && !/loading="lazy"/.test(avecPhotos),
    "aucun cadre vide : les motifs ne sont pas différés, les vraies photos si",
  ],
  [
    "pas d'annonce quand les photos existent",
    !/Vos photos arriveront ici/.test(avecPhotos),
    "la démonstration garde ses motifs, sans texte d'attente",
  ],
  [
    "zones tactiles de 44 px",
    [".btn", ".menu a", ".tel-haut", ".marque"].every((s) =>
      new RegExp(s.replace(/\./g, "\\.") + "\\{[^}]*min-height:44px").test(cssForme)
    ),
    "boutons, menu, téléphone et lien de marque : 44 px au moins dans le CSS",
  ],
  [
    "100dvh : aucun 100vh dans le CSS livré",
    !/100vh/.test(cssForme) && !/100vh/.test(sansPhotos),
    "aucun 100vh : la barre d'adresse de Safari ne cache rien",
  ],
  [
    "rayons des cartes : 14 px et 10 px",
    /--r:14px;--r-s:10px/.test(cssForme) &&
      /\.fiche\{[^}]*border-radius:var\(--r\)/.test(cssForme) &&
      /\.carte\{[^}]*border-radius:var\(--r-s\)/.test(cssForme),
    "fiche 14 px, cartes 10 px, déclarés une fois",
  ],
];
controles += essais.length;
for (const [nom, ok, detail] of essais) {
  if (!ok) echecs++;
  console.log(`  ${ok ? "ok  " : "RATÉ"} ${nom} — ${detail}`);
}

/* Le contrôle des 20 règles attrape les trois écarts SEO : titre de plus de
   60 caractères, description de plus de 160, deux h1 sur la page. */
const ficheNorm = fabrique.site.normaliser(ficheBoulanger);
const controlerHtml = (html: string) =>
  fabrique.regles.verifier({ html, css: cssForme, fiche: ficheNorm, mode: "genere" });
const statutDe = (res: { id: string; statut: string }[], id: string) =>
  (res.find((r) => r.id === id) || { statut: "absent" }).statut;
const titreLong = controlerHtml(sansPhotos.replace(/<title>[\s\S]*?<\/title>/, "<title>" + "T".repeat(61) + "</title>"));
const descLongue = controlerHtml(
  sansPhotos.replace(/(<meta name="description" content=")[^"]*(")/, '$1' + "a".repeat(161) + '$2')
);
const deuxH1 = controlerHtml(sansPhotos.replace("<h1>", "<h1>Doublon</h1><h1>"));
const essaisRegles: [string, boolean, string][] = [
  ["règle A1 : titre de 61 caractères refusé", statutDe(titreLong, "A1") === "rate", statutDe(titreLong, "A1")],
  ["règle A2 : description de 161 caractères refusée", statutDe(descLongue, "A2") === "rate", statutDe(descLongue, "A2")],
  ["règle A3 : deux h1 refusés", statutDe(deuxH1, "A3") === "rate", statutDe(deuxH1, "A3")],
];
controles += essaisRegles.length;
for (const [nom, ok, detail] of essaisRegles) {
  if (!ok) echecs++;
  console.log(`  ${ok ? "ok  " : "RATÉ"} ${nom} — ${detail}`);
}

/* Sections ajoutées le 2026-12-13 : formules, étapes, bande d'appel, avis,
   questions fréquentes, qui je suis. Ce qui doit rester vrai les concerne. */
const htmlBase = fabrique.site.construireSite(ficheBoulanger, { inlineCss: false });
const sansAvis = fabrique.site.construireSite({ ...ficheBoulanger, avis: [] }, { inlineCss: false });
const avecAvis = fabrique.site.construireSite(
  { ...ficheBoulanger, avis: [{ texte: "Citation d'essai fournie par le commerce.", nom: "Essai, Tours" }] },
  { inlineCss: false }
);
const ordreAttendu = ["prestations", "formules", "etapes", "appel", "photos", "apropos", "avis", "questions", "horaires"];
const positions = ordreAttendu.map((id) => htmlBase.html.indexOf('id="' + id + '"'));
const pTrop = (htmlBase.html.match(/<p\b[^>]*>([\s\S]*?)<\/p>/gi) || []).filter(
  (p) => p.replace(/<[^>]+>/g, "").length > 120
);
const poidsPage = Buffer.byteLength(htmlBase.html) + Buffer.byteLength(htmlBase.css);
/* Le bloc CSS d'un sélecteur, pour lire sa couleur sans deviner. */
const blocCss = (sel: string) => {
  const m = cssForme.match(new RegExp(sel.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "\\{([^}]*)\\}"));
  return m ? m[1] : "";
};
const prixAccent = [".carte-p", ".prix-l b", ".formule .tarif"].some((s) => /color:var\(--accent\)/.test(blocCss(s)));
const essaisSections: [string, boolean, string][] = [
  [
    "ordre des sections",
    /* Les sections présentes gardent l'ordre : l'avis n'existe que si le
       commerce en a fourni un. */
    positions
      .filter((p) => p > 0)
      .every((p, i, garde) => i === 0 || p > garde[i - 1]),
    "prestations, formules, étapes, appel, photos, qui je suis, questions, horaires",
  ],
  ["un seul h1", (htmlBase.html.match(/<h1[\s>]/g) || []).length === 1, "le titre de page reste unique"],
  [
    "sans avis, pas de section",
    !/id="avis"/.test(sansAvis.html) && !/Texte d'exemple/.test(sansAvis.html),
    "sans avis : aucune section, aucun exemple d'avis sur la page",
  ],
  [
    "avis fournis non marqués exemple",
    !/À remplir par le commerce/.test(avecAvis.html) && !/class="badge">exemple/.test(avecAvis.html),
    "avec un avis du commerce : plus d'exemple, plus d'annonce à remplir",
  ],
  [
    "aucun avis certifié",
    !/avis vérifié|avis certifié|avis garanti|client vérifié/i.test(htmlBase.html),
    "la page ne prétend jamais qu'un avis est vérifié",
  ],
  [
    "trois formules, une seule mise en avant",
    ((n) => n >= 2 && n <= 3)((htmlBase.html.match(/<article class="formule/g) || []).length) &&
      (htmlBase.html.match(/class="formule elue"/g) || []).length === 1,
    "deux ou trois paliers, un seul mis en avant",
  ],
  [
    "questions fréquentes courtes",
    (htmlBase.html.match(/<details>/g) || []).length >= 3 &&
      (htmlBase.html.match(/<details>/g) || []).length <= 4,
    "trois ou quatre questions, réponses de moins de trois lignes",
  ],
  [
    "paragraphes de trois lignes",
    pTrop.length === 0,
    pTrop.length ? pTrop.length + " paragraphe(s) de plus de 120 caractères" : "tous les paragraphes font 120 caractères au plus",
  ],
  [
    "questions à 44 px",
    /\.faq summary\{[^}]*min-height:44px/.test(cssForme),
    "chaque question est une zone tactile de 44 px",
  ],
  [
    "prix jamais dans l'accent",
    !prixAccent,
    "les montants restent en texte foncé ; l'accent sert au bouton et aux petits détails",
  ],
  [
    "bloc du premier écran en ligne, sous 5 Ko",
    (function () {
      const b = (htmlBase.html.match(/<style>([\s\S]*?)<\/style>/) || ["", ""])[1];
      return b.length > 500 && Buffer.byteLength(b) < 5000 && b.indexOf(".barre{") > 0 && b.indexOf(".btn-principal{") > 0;
    })(),
    Buffer.byteLength((htmlBase.html.match(/<style>([\s\S]*?)<\/style>/) || ["", ""])[1]) + " o de styles en ligne (plafond 5 000)",
  ],
  [
    "le premier écran ne bouge pas quand la feuille arrive",
    (function () {
      const b = (htmlBase.html.match(/<style>([\s\S]*?)<\/style>/) || ["", ""])[1];
      /* La police du corps et la rangée de boutons décident de la hauteur du
         haut de page : sans elles, le titre et le bouton sautent à l'arrivée. */
      return b.indexOf("font:16px/1.55") > 0 && b.indexOf(".actions{") > 0;
    })(),
    "police du corps et rangée de boutons déjà dans le bloc",
  ],
  [
    "la feuille complète arrive sans bloquer",
    /<link rel="preload" as="style"/.test(htmlBase.html) &&
      /<link id="css-complet" rel="stylesheet"[^>]*media="print"/.test(htmlBase.html),
    "preload, puis feuille en media=print activée par le petit script",
  ],
  [
    "repli si la feuille manque",
    htmlBase.html.indexOf('<noscript><link rel="stylesheet" href="style.css"></noscript>') > 0,
    "sans script, la feuille se charge normalement",
  ],
  [
    "page lisible sans aucun CSS",
    (function () {
      const nu = htmlBase.html
        .replace(/<style>[\s\S]*?<\/style>/g, "")
        .replace(/src="data:[^"]*"/g, "")
        .replace(/<link[^>]*>/g, "");
      return nu.indexOf("<h1") > 0 && nu.indexOf('href="tel:') > 0 && nu.indexOf(" hidden") < 0 && Buffer.byteLength(nu) < 15000;
    })(),
    "titre, texte et téléphone restent dans la page",
  ],
  [
    "démo sous 21,5 Ko, images d'attente comprises",
    Buffer.byteLength(htmlBase.html) < 21500,
    Buffer.byteLength(htmlBase.html) + " o pour trois images d'attente",
  ],
  ["CSS commun sous 25 Ko", Buffer.byteLength(htmlBase.css) < 25000, `${Buffer.byteLength(htmlBase.css)} o de CSS (plafond 25 000)`],
  [
    "le CSS complet part dans son fichier",
    (htmlBase.html.match(/<style>/g) || []).length === 1 && htmlBase.html.indexOf('<link id="css-complet" rel="stylesheet" href="style.css"') > 0,
    "un seul bloc, celui du premier écran ; le reste dans la feuille",
  ],
  [
    "les photos arrivent en différé, la première tout de suite",
    (function () {
      const s2 = fabrique.site.construireSite(
        { ...ficheBoulanger, photos: [{ src: "/photos/a.jpg", alt: "Devanture du commerce" }, { src: "/photos/b.jpg", alt: "Le comptoir" }] },
        { inlineCss: false }
      ).html;
      const imgs = s2.match(/<img [^>]*>/g) || [];
      return imgs.length === 2 && !/loading="lazy"/.test(imgs[0]) && /loading="lazy"/.test(imgs[1]) && imgs.every((i) => /width="\d+" height="\d+"/.test(i));
    })(),
    "la première image est prioritaire, les suivantes en chargement différé, toutes avec leurs dimensions",
  ],
  ["aucune police téléchargée", !/@font-face/.test(htmlBase.css) && !/fonts\.googleapis/.test(htmlBase.html), "les polices du système suffisent"],
  [
    "aucun blocage du premier écran",
    (function () {
      const enLigne = [...htmlBase.html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => m[1]);
      const externes = [...htmlBase.html.matchAll(/<script [^>]*src="[^"]+"[^>]*>/g)].map((m) => m[0]);
      const bloquants = externes.filter((t) => !/defer|async/.test(t));
      return bloquants.length === 0 && enLigne.length <= 1 && enLigne.every((s) => s.length < 400);
    })(),
    "au plus un petit script de mode en ligne, aucun script externe qui retienne l'affichage",
  ],
  [
    "mentions toujours à compléter",
    /À COMPLÉTER/.test(fabrique.site.construireSite(ficheBoulanger, { inlineCss: false }).legalHtml),
    "les champs inconnus restent visibles, rien n'est inventé",
  ],
];

/* Mentions obligatoires (document UPSME 2023) et page des données. */
{
  const verifier = (nom: string, ok: boolean, detail: string) => {
    controles++;
    if (!ok) echecs++;
    console.log(`  ${ok ? "ok  " : "RATÉ"} ${nom} — ${detail}`);
  };
  const vide = fabrique.site.construireSite(fabrique.fiche.depuisFiche(fabrique.fiche.versFiche({})), { inlineCss: false });
  const legal = vide.legalHtml;
  const req = [
    ["hébergeur", /Hébergeur : nom/],
    ["responsable de publication", /Directeur de la publication/],
    ["RCS ou dispense", /RCS ou SIREN/],
    ["TVA ou non-assujetti", /TVA intracommunautaire/],
    ["exploitant", /Exploitant/],
  ] as const;
  for (const [nom, re] of req) {
    verifier("mentions : " + nom, re.test(legal), re.test(legal) ? "rubrique présente" : "rubrique absente");
  }
  const aCompleter = (legal.match(/<mark>/g) || []).length;
  verifier("mentions : rien d'inventé", aCompleter >= 6, aCompleter + " champs « À COMPLÉTER » quand la fiche est vide");
  verifier("mentions : CGV expliquées", /ne vend rien en ligne/.test(legal), "pas de CGV inventées");
  verifier("mentions : aucun témoin", /ne pose aucun témoin/.test(legal), "la page le dit noir sur blanc");

  const conf = vide.confidentialite;
  verifier("données : page générée", typeof conf === "string" && conf.length > 1200, conf.length + " o");
  for (const [nom, re] of [
    ["responsable", /responsable du traitement/],
    ["finalité", /répondre à un appel ou à un e-mail/],
    ["base légale", /Sur quelle base/],
    ["facultatif", /Rien ne vous oblige/],
    ["destinataires", /Qui reçoit quoi/],
    ["durée", /Durée de conservation/],
    ["droits", /faire corriger ou les faire effacer/],
    ["CNIL", /cnil\.fr/],
    ["transfert", /Transfert hors d/],
  ] as const) {
    verifier("données : " + nom, re.test(conf), re.test(conf) ? "présent" : "ABSENT");
  }
  verifier("données : aucun formulaire", !/<form\b/i.test(conf) && !/<form\b/i.test(legal), "ni ici ni dans les mentions");
  verifier("données : liée partout", /confidentialite\.html/.test(vide.html) && /confidentialite\.html/.test(legal) && /confidentialite\.html/.test(vide.notFound), "accueil, mentions, page 404");
  verifier("données : sous 30 Ko", Buffer.byteLength(conf) < 30000, Buffer.byteLength(conf) + " o");
}

/* Vente en ligne : une page CGV seulement si le commerce vend. */
{
  const verifier = (nom: string, ok: boolean, detail: string) => {
    controles++;
    if (!ok) echecs++;
    console.log(`  ${ok ? "ok  " : "RATÉ"} ${nom} — ${detail}`);
  };
  const sans = fabrique.site.construireSite(ficheBoulanger, { inlineCss: false });
  verifier("pas de CGV sans vente", sans.cgv === "" && !/href="cgv\.html"/.test(sans.html), "les trois exemples ne vendent pas en ligne");
  verifier("phrase sans vente affichée", /ne vend rien en ligne/.test(sans.legalHtml), "la mention le dit clairement");

  const vend = {
    ...ficheBoulanger,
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
  const avec = fabrique.site.construireSite(vend, { inlineCss: false });
  verifier("CGV quand le commerce vend", avec.cgv.length > 2000, `${Buffer.byteLength(avec.cgv)} o`);
  verifier("CGV liées", /href="cgv\.html"/.test(avec.html) && /href="cgv\.html"/.test(avec.legalHtml), "pied de page et mentions");
  verifier("CGV : 14 jours et formulaire", /14 jours/.test(avec.cgv) && /Je vous notifie par la présente/.test(avec.cgv), "rétractation décrite");
  verifier("CGV : médiateur de la fiche", /CM2C/.test(avec.cgv), "aucun médiateur inventé");
  verifier("CGV : mise en ligne possible", avec.bloquants.length === 0, "toutes les réponses sont là");
  verifier("phrase « ne vend rien » retirée", !/ne vend rien en ligne/.test(avec.html + avec.legalHtml + avec.confidentialite), "les pages disent la vérité");

  const muet = fabrique.site.construireSite({ ...vend, vente: { ...vend.vente, mediateur: "", retractation: false } }, { inlineCss: false });
  verifier("médiateur absent : page à compléter", /Médiateur de la consommation : <mark>À COMPLÉTER<\/mark>/.test(muet.cgv), "le manque reste visible");
  verifier("manque : mise en ligne bloquée", muet.bloquants.length === 2, muet.bloquants.map((b) => b.id).join(", ") || "aucun blocage");
}

/* Une fiche complète doit remplir les mentions, sans aucun « À COMPLÉTER ». */
{
  const verifier = (nom: string, ok: boolean, detail: string) => {
    controles++;
    if (!ok) echecs++;
    console.log(`  ${ok ? "ok  " : "RATÉ"} ${nom} — ${detail}`);
  };
  const pleine = fabrique.fiche.versFiche({});
  const remplir = (id: string, valeur: string) => {
    for (const g of pleine.groupes) for (const q of g.questions) if (q.id === id) { q.valeur = valeur; q.etat = "public_sur"; }
  };
  remplir("m_editeur", "Boulangerie des Quatre Coins");
  remplir("m_forme", "SARL au capital de 5 000 €");
  remplir("m_siret", "123 456 789 00012");
  remplir("m_rcs", "RCS Tours 123 456 789");
  remplir("m_tva", "FR 12 123456789");
  remplir("m_exploitantNom", "Durand");
  remplir("m_exploitantPrenom", "Claire");
  remplir("m_siege", "12 rue des Tanneurs, 37000 Tours");
  remplir("m_directeur", "Claire Durand");
  remplir("m_duree", "trois mois après le dernier échange");
  remplir("m_hebergeur", "Hébergeur Exemple");
  remplir("m_hebergeurAdresse", "1 rue de l'Exemple, 75000 Paris");
  remplir("m_hebergeurTel", "01 00 00 00 00");
  remplir("telephone", "01 23 45 67 89");
  remplir("email", "bonjour@exemple.fr");
  const s = fabrique.site.construireSite(fabrique.fiche.depuisFiche(pleine), { inlineCss: false });
  verifier("mentions complètes", !/À COMPLÉTER/.test(s.legalHtml), (s.legalHtml.match(/<mark>/g) || []).length + " champ(s) restant(s)");
  verifier("EI affiché", /entrepreneur individuel/.test(s.legalHtml) === false, "pas de mention EI quand la case est décochée");
  verifier("TVA remplie", /FR 12 123456789/.test(s.legalHtml), "numéro affiché");
}
controles += essaisSections.length;
for (const [nom, ok, detail] of essaisSections) {
  if (!ok) echecs++;
  console.log(`  ${ok ? "ok  " : "RATÉ"} ${nom} — ${detail}`);
}

/* Essai de la règle 2 : deux couleurs de marque très éloignées. Rien n'est écrit. */
const essai = fabrique.palette.construire({ couleur: "#1d4ed8", couleur2: "#c2410c", secteur: "artisan" });
console.log(
  `\nEssai palette écartée : écart ${essai.ecart}°, alerte ${essai.alerte}, ` +
    `une seule teinte gardée : ${essai.dominante} et sa version claire ${essai.secondaire}.`
);
for (const note of essai.notes) console.log(`  ${note}`);

/* L'accent : saturation bornée, teinte hors de la plage olive. Les bornes du
   contrôle sont un peu larges (0,44 et 0,61) parce que le hex arrondit. */
{
  const verifier = (nom: string, ok: boolean, detail: string) => {
    controles++;
    if (!ok) echecs++;
    console.log(`  ${ok ? "ok  " : "RATÉ"} ${nom} — ${detail}`);
  };
    const accents = demos.map((d) => {
    const p = (fabrique.site.normaliser(d) as { palette: { accent: string; dominante: string } }).palette;
    return { accent: p.accent, hsl: fabrique.palette.versHsl(p.accent), sAplat: fabrique.palette.versHsl(p.dominante).s };
  });
  /* L'accent suit la saturation de l'aplat (0,15 au plus) ; l'aplat plafonne à
     0,70. La borne 0,151 absorbe l'arrondi du hex. */
  verifier(
    "accent : saturation à 0,15 de l'aplat, aplat sous 0,70",
    accents.every((a) => Math.abs(a.hsl.s - a.sAplat) <= 0.151) && accents.every((a) => a.sAplat <= 0.705),
    accents.map((a) => `${a.accent} (S ${a.hsl.s.toFixed(2)} pour un aplat à ${a.sAplat.toFixed(2)})`).join(", ")
  );
  verifier(
    "accent : teinte hors de la plage olive 50-90°",
    accents.every((a) => !(a.hsl.h >= 50 && a.hsl.h <= 90)),
    accents.map((a) => `${a.accent} (${Math.round(a.hsl.h)}°)`).join(", ")
  );
}

/* ---------------- référencement, partage, aperçu ---------------- */
{
  const verifier = (nom: string, ok: boolean, detail: string) => {
    controles++;
    if (!ok) echecs++;
    console.log(`  ${ok ? "ok  " : "RATÉ"} ${nom} — ${detail}`);
  };
  const fiche = JSON.parse(await Bun.file(join(ICI, "donnees-boulanger.json")).text());
  const site = fabrique.site.construireSite(fiche, { inlineCss: false });
  const pages: [string, string][] = [
    ["accueil", site.html],
    ["mentions", site.legalHtml],
    ["données", site.confidentialite],
    ["404", site.notFound],
  ];
  const publiques = pages.filter(([n]) => n !== "404");
  const titre = (h: string) => ((h.match(/<title>([^<]*)<\/title>/) || ["", ""])[1] || "").trim();
  const description = (h: string) =>
    ((h.match(/<meta name="description" content="([^"]*)"/) || ["", ""])[1] || "").trim();

  const titres = publiques.map(([, h]) => titre(h));
  verifier(
    "un titre de page propre, différent par page",
    titres.every((t) => t.length > 10 && t.length <= 60) && new Set(titres).size === titres.length,
    titres.map((t) => t.length + " c").join(", "),
  );
  const descs = publiques.map(([, h]) => description(h));
  verifier(
    "une description par page, sous 160 caractères, en une phrase",
    descs.every((d) => d.length > 20 && d.length <= 160 && /\.$/.test(d)),
    descs.map((d) => d.length + " c").join(", "),
  );
  verifier(
    "un seul titre principal par page",
    pages.every(([, h]) => (h.match(/<h1[\s>]/g) || []).length === 1),
    pages.map(([n, h]) => n + " " + (h.match(/<h1[\s>]/g) || []).length).join(", "),
  );
  verifier(
    "sous-titres dans le bon ordre",
    pages.every(([, h]) => {
      let haut = 1;
      for (const m of h.matchAll(/<h([1-6])[\s>]/g)) {
        const n = Number(m[1]);
        if (n > haut + 1) return false;
        haut = Math.max(haut, n);
      }
      return true;
    }),
    "jamais de niveau sauté",
  );
  const imgs = [...site.html.matchAll(/<img\b[^>]*>/g)].map((m) => m[0]);
  /* Les motifs de démonstration sont un décor CSS : plus d'image dans le HTML,
     donc plus rien à décrire. Une vraie photo, elle, garde toujours son alt. */
  const cases = (site.html.match(/<div class="photos">(?:<div><\/div>)+<\/div>/g) || []).length;
  verifier(
    "chaque image a un texte alternatif",
    imgs.every((t) => /alt="/.test(t)) && cases === 1,
    imgs.length + " image(s) avec alt, 3 cases de motif en décor CSS",
  );
  verifier(
    "adresse canonique sur chaque page publique",
    publiques.every(([, h]) => /<link rel="canonical" href="https:\/\/[^"]+"/.test(h)) &&
      !/rel="canonical"/.test(site.notFound),
    "accueil, mentions, données ; pas la 404",
  );
  verifier(
    "langue déclarée",
    pages.every(([, h]) => h.includes('<html lang="fr">')),
    "fr sur les quatre pages",
  );

  const ldTexte = (site.html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/) || ["", ""])[1];
  let ld: Record<string, any> | null = null;
  try {
    ld = JSON.parse(ldTexte) as Record<string, any>;
  } catch {
    ld = null;
  }
  verifier(
    "données structurées valides",
    !!ld && ld["@context"] === "https://schema.org" && typeof ld["@type"] === "string",
    ld ? String(ld["@type"]) : "JSON illisible",
  );
  const joursFiche = Object.entries((fiche.horaires || {}) as Record<string, string>).filter(
    ([, v]) => String(v).trim() && !/ferm/i.test(String(v)),
  );
  /* Le lien téléphone porte l'indicatif : on compare les neuf derniers chiffres. */
  const telFiche = String(fiche.telephone || "").replace(/\D/g, "");
  verifier(
    "données structurées : seulement ce que dit la fiche",
    !!ld &&
      ld.name === fiche.nom &&
      ld.address?.addressLocality === fiche.ville &&
      String(ld.telephone || "").replace(/\D/g, "").slice(-9) === telFiche.slice(-9) &&
      /* Un jour peut être groupé avec ses semblables : on compte les jours. */
      [...new Set((ld.openingHoursSpecification || []).flatMap((x: any) => [].concat(x.dayOfWeek).map((d: any) => String(d).split("/").pop())))]
        .length === joursFiche.length,
    ld ? `${ld.name} · ${joursFiche.length} jour(s) d'horaires` : "sans objet",
  );
  verifier(
    "aucune note, aucun avis dans les données",
    !!ld && !/aggregateRating|ratingValue|reviewCount|"review"/.test(ldTexte),
    "rien d'inventé",
  );
  verifier(
    "balises d'aperçu sur chaque page publique",
    publiques.every(
      ([, h]) =>
        /property="og:title"/.test(h) && /property="og:description"/.test(h) && /property="og:image"/.test(h),
    ),
    "titre, phrase et image",
  );
  verifier(
    "aperçu avec une adresse absolue",
    /property="og:image" content="https:\/\/[^"]+"/.test(site.html),
    "le domaine du site sert d'adresse",
  );
  const png = site.apercu;
  const signature = [137, 80, 78, 71, 13, 10, 26, 10].every((v, i) => png[i] === v);
  const largeur = (png[16] << 24) | (png[17] << 16) | (png[18] << 8) | png[19];
  const hauteur = (png[20] << 24) | (png[21] << 16) | (png[22] << 8) | png[23];
  verifier(
    "carte d'aperçu en PNG, 1200 × 630",
    signature && largeur === 1200 && hauteur === 630,
    `${png.length} o, ${largeur} × ${hauteur}`,
  );
  verifier(
    "robots.txt ouvre le site et annonce le plan",
    /^User-agent: \*$/m.test(site.robots) && /^Allow: \/$/m.test(site.robots) && site.robots.includes("Sitemap: "),
    site.robots.trim().split("\n").join(" / "),
  );
  const locs = [...site.sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);
  verifier(
    "plan de site complet, sans page privée",
    locs.length === 3 &&
      locs.some((l) => /\/$/.test(l)) &&
      locs.some((l) => /mentions-legales\.html$/.test(l)) &&
      locs.some((l) => /confidentialite\.html$/.test(l)) &&
      !locs.some((l) => /404|apercu/.test(l)),
    locs.length + " adresse(s) publique(s)",
  );

  const n = fabrique.site.normaliser(fiche);
  const refuse = (mod: Record<string, unknown>, ldFaux?: string) =>
    fabrique.site.referencementRefuse({ ...n, ...mod }, ldFaux);
  verifier("garde-fou : titre de 61 caractères refusé", refuse({ titre: "T".repeat(61) }).length > 0, "refusé");
  verifier(
    "garde-fou : description de 161 caractères refusée",
    refuse({ description: "a".repeat(160) + "." }).length > 0,
    "refusée",
  );
  verifier(
    "garde-fou : mot-clé répété trois fois refusé",
    refuse({ description: "Vitrine vitrine vitrine, ouverte le matin." }).length > 0,
    "refusé",
  );
  verifier(
    "garde-fou : note ou avis dans les données refusé",
    refuse({}, '{"@type":"Bakery","aggregateRating":{"ratingValue":4.8}}').length > 0,
    "refusé",
  );
  verifier("garde-fou : la fiche d'exemple passe", refuse({}).length === 0, "aucune faute");
}

/* ---------------- la description faite de faits ---------------- */
{
  const verifier = (nom: string, ok: boolean, detail: string) => {
    controles++;
    if (!ok) echecs++;
    console.log(`  ${ok ? "ok  " : "RATÉ"} ${nom} — ${detail}`);
  };
  const interdits = /[!]|meilleur|n°\s?1|num[ée]ro un|incontournable|exceptionnel|leader/i;
  const ouvMin = (horaires: Record<string, string>) => {
    const fois: string[] = [];
    for (const v of Object.values(horaires || {})) {
      for (const m of String(v).matchAll(/(\d{1,2})\s*h\s*(\d{2})?/g)) {
        fois.push(String(Number(m[1])).padStart(2, "0") + ":" + (m[2] || "00"));
      }
    }
    fois.sort();
    if (!fois.length) return "";
    const [h, mn] = fois[0].split(":");
    return Number(h) + " h" + (Number(mn) ? " " + mn : "");
  };

  const descriptions: string[] = [];
  for (const nom of ["boulanger", "artisan", "coiffeur"]) {
    const fiche = JSON.parse(await Bun.file(join(ICI, `donnees-${nom}.json`)).text());
    const site = fabrique.site.construireSite(fiche, { inlineCss: false });
    const desc = ((site.html.match(/name="description" content="([^"]*)"/) || ["", ""])[1] || "").trim();
    const accroche = ((site.html.match(/<p class="accroche bloc">([^<]*)/) || ["", ""])[1] || "").trim();
    descriptions.push(desc);

    verifier(
      `${nom} : description courte, une phrase`,
      desc.length >= 60 && desc.length <= 160 && (desc.match(/\./g) || []).length === 1 && desc.endsWith("."),
      desc.length + " c",
    );
    verifier(
      `${nom} : description sans superlatif ni exclamation`,
      !interdits.test(desc),
      "aucun mot interdit",
    );
    verifier(
      `${nom} : la commune de la fiche est citée`,
      desc.includes(fiche.ville),
      fiche.ville,
    );
    verifier(
      `${nom} : l'activité de la fiche est citée`,
      desc.includes(fiche.activite),
      fiche.activite,
    );
    /* L'heure annoncée est la plus tôt de la fiche, recalculée ici. */
    const attendu = ouvMin(fiche.horaires);
    const annonce = /ouverture dès ([\d]+ h(?: \d\d)?)/.exec(desc);
    verifier(
      `${nom} : l'heure d'ouverture est celle de la fiche`,
      Number(attendu.slice(0, 2)) <= 9 ? !!annonce && annonce[1] === attendu : !annonce,
      (annonce ? annonce[1] : "pas d'heure") + " pour un minimum à " + attendu,
    );
    /* Chaque produit cité vient de la liste de la fiche. La spécialité, elle,
       est une phrase du commerçant : on la sort avant de compter. */
    const specTexte = String(fiche.specialite || "").replace(/\.$/, "");
    const specMin = specTexte.charAt(0).toLowerCase() + specTexte.slice(1);
    const apres = (desc.split(" : ")[1] || "").replace(specMin, "");
    const produitsFiche = (fiche.services || []).map((s: any) =>
      String(typeof s === "string" ? s : s.nom).toLowerCase(),
    );
    const cites = apres
      .replace(/\.$/, "")
      .split(", ")
      .filter((x) => x && !x.startsWith("ouverture dès") && !x.startsWith("fermé le"));
    verifier(
      `${nom} : chaque produit cité est dans la fiche`,
      cites.every((x) => produitsFiche.includes(x.toLowerCase())),
      cites.length ? cites.join(" | ") : "aucun produit",
    );
    verifier(
      `${nom} : l'accroche est la phrase du commerçant`,
      accroche === fiche.accroche,
      accroche.slice(0, 60),
    );
  }
  verifier(
    "les trois descriptions sont différentes",
    new Set(descriptions).size === descriptions.length,
    descriptions.length + " phrases",
  );

  /* Une fiche pauvre : la phrase reste vraie, et l'app doit le dire. */
  const pauvre = { nom: "Atelier Test", metier: "artisan", ville: "Tours" };
  const sitePauvre = fabrique.site.construireSite(pauvre, { inlineCss: false });
  const descPauvre = ((sitePauvre.html.match(/name="description" content="([^"]*)"/) || ["", ""])[1] || "").trim();
  const accrochePauvre = ((sitePauvre.html.match(/<p class="accroche bloc">([^<]*)/) || ["", ""])[1] || "").trim();
  const alertes = fabrique.site.textesFaibles(fabrique.site.normaliser(pauvre));
  verifier(
    "fiche pauvre : la phrase ne dépasse pas 160 et reste vraie",
    descPauvre.length <= 160 && descPauvre.includes("Tours") && descPauvre.endsWith("."),
    descPauvre,
  );
  verifier(
    "fiche pauvre : l'app est avertie (activité, produits, horaires)",
    alertes.some((a) => a.includes("activité")) &&
      alertes.some((a) => a.includes("produits")) &&
      alertes.some((a) => a.includes("horaires")),
    alertes.join(" / "),
  );
  verifier(
    "fiche pauvre : pas de slogan fabriqué pour l'accroche",
    accrochePauvre === descPauvre,
    accrochePauvre,
  );
  const riche = JSON.parse(await Bun.file(join(ICI, "donnees-boulanger.json")).text());
  verifier(
    "fiche complète : aucun avertissement de texte",
    fabrique.site.textesFaibles(fabrique.site.normaliser(riche)).length === 0,
    "rien à demander",
  );
  const n = fabrique.site.normaliser(riche);
  verifier(
    "garde-fou : description avec superlatif refusée",
    fabrique.site
      .referencementRefuse({ ...n, description: "Le meilleur pain de la ville, cuit ici." })
      .some((f) => f.includes("superlatif")),
    "refusée",
  );
  verifier(
    "garde-fou : description avec point d'exclamation refusée",
    fabrique.site
      .referencementRefuse({ ...n, description: "Du pain cuit ici chaque matin !" })
      .some((f) => f.includes("superlatif")),
    "refusée",
  );
}

/* ---------------- la spécialité, et une ouverture qui ne ment pas ---------------- */
{
  const verifier = (nom: string, ok: boolean, detail: string) => {
    controles++;
    if (!ok) echecs++;
    console.log(`  ${ok ? "ok  " : "RATÉ"} ${nom} — ${detail}`);
  };
  const modele = JSON.parse(await Bun.file(join(RACINE, "fiches", "modele.json")).text());
  const question = modele.groupes.flatMap((g: any) => g.questions).find((q: any) => q.id === "specialite");
  verifier(
    "la spécialité est une question de la fiche",
    !!question &&
      question.horsSite !== true &&
      question.feuille === false &&
      (question.max || 0) <= 120 &&
      /distingue/.test(question.question),
    question ? question.question : "ABSENTE",
  );

  const base = JSON.parse(await Bun.file(join(ICI, "donnees-boulanger.json")).text());
  const desc = (f: any) =>
    (((fabrique.site.construireSite(f, { inlineCss: false }).html.match(/name="description" content="([^"]*)"/) ||
      ["", ""])[1] || "") as string).trim();

  /* La spécialité passe avant les produits, et avant l'ouverture. */
  const d = desc(base);
  const placeSpec = d.toLowerCase().indexOf(base.specialite.toLowerCase().replace(/\.$/, ""));
  const premierProduit = d.toLowerCase().indexOf(base.services[0].nom.toLowerCase());
  verifier(
    "la spécialité passe avant les produits",
    placeSpec > 0 && (premierProduit < 0 || placeSpec < premierProduit),
    (placeSpec >= 0 ? "spécialité à " + placeSpec : "spécialité ABSENTE") +
      ", premier produit " + (premierProduit >= 0 ? premierProduit : "non cité"),
  );

  /* L'ouverture est celle de la majorité des jours, sinon elle se taît. */
  const avecException = {
    ...base,
    services: [],
    specialite: "",
    horaires: {
      lundi: "14h–18h",
      mardi: "7h–19h",
      mercredi: "7h–19h",
      jeudi: "7h–19h",
      vendredi: "7h–19h",
      samedi: "7h–19h",
      dimanche: "Fermé",
    },
  };
  const dEx = desc(avecException);
  verifier(
    "un jour qui ouvre plus tard est nommé",
    dEx.includes("ouverture dès 7 h") && dEx.includes("sauf le lundi à 14 h"),
    dEx,
  );

  const sansMajorite = {
    ...base,
    services: [],
    specialite: "",
    horaires: {
      lundi: "6h30–13h",
      mardi: "6h30–13h",
      mercredi: "10h–19h",
      jeudi: "10h–19h",
      vendredi: "10h–19h",
      samedi: "10h–19h",
      dimanche: "Fermé",
    },
  };
  const dSm = desc(sansMajorite);
  verifier(
    "pas de majorité : aucune heure n'est annoncée",
    !/ouverture dès/.test(dSm) && !dSm.includes("6 h 30"),
    dSm,
  );

  /* L'accroche tombe sur la spécialité quand le commerçant n'a pas de phrase. */
  const sansAccroche = { ...base, accroche: "" };
  const siteSa = fabrique.site.construireSite(sansAccroche, { inlineCss: false });
  const accrocheSa = ((siteSa.html.match(/<p class="accroche bloc">([\s\S]*?)<\/p>/) || ["", ""])[1] || "")
    .replace(/<[^>]+>/g, " ")
    .trim();
  verifier(
    "sans phrase du commerçant, l'accroche est la spécialité",
    accrocheSa.startsWith(sansAccroche.specialite),
    accrocheSa.slice(0, 70),
  );

  /* La ligne de spécialité s'affiche sous le titre, dans le premier écran. */
  const siteBase = fabrique.site.construireSite(base, { inlineCss: false });
  const hero = (siteBase.html.match(/<h1>[\s\S]*?<\/h1>([\s\S]*?)<\/div>/) || ["", ""])[1] || "";
  const descBase = ((siteBase.html.match(/name="description" content="([^"]*)"/) || ["", ""])[1] || "").trim();
  const specTexte = String(base.specialite || "").replace(/\.$/, "");
  const specDansLaPhrase = descBase.toLowerCase().includes(specTexte.toLowerCase());
  const ligneSousLeTitre = /<span class="spec">[^<]+<\/span>/.test(hero) && hero.includes(specTexte);
  verifier(
    "la spécialité se dit une fois dans le premier écran",
    specDansLaPhrase !== ligneSousLeTitre,
    specDansLaPhrase ? "dans la description" : "en ligne sous le titre",
  );
  verifier(
    "le style de cette ligne tient dans le bloc du premier écran",
    /* La règle n'est utile que si la ligne est sur la page. */
    !ligneSousLeTitre || (siteBase.html.match(/<style>([\s\S]*?)<\/style>/) || ["", ""])[1].includes(".spec{"),
    "pas de saut à l'arrivée de la feuille",
  );

  /* Les trois exemples restent sous 160 caractères, spécialité comprise. */
  const longues: string[] = [];
  for (const nom of ["boulanger", "artisan", "coiffeur"]) {
    const f = JSON.parse(await Bun.file(join(ICI, `donnees-${nom}.json`)).text());
    const t = desc(f);
    if (t.length > 160) longues.push(nom + " " + t.length);
    verifier(`${nom} : description sous 160 avec la spécialité`, t.length <= 160 && t.length >= 60, t.length + " c");
  }
  verifier("aucune description ne dépasse 160", longues.length === 0, longues.join(", ") || "trois phrases");
}

/* ---------------- la description qui parle du métier ---------------- */
{
  const verifier = (nom: string, ok: boolean, detail: string) => {
    controles++;
    if (!ok) echecs++;
    console.log(`  ${ok ? "ok  " : "RATÉ"} ${nom} — ${detail}`);
  };
  const moteur = fabrique.site as unknown as {
    familleDescription: (f: unknown) => string;
    specialitePorte: (s: string) => boolean;
    motsRepetes: (t: string) => string;
  };
  const description = (f: unknown) =>
    (((fabrique.site.construireSite(f, { inlineCss: false }).html.match(/name="description" content="([^"]*)"/) || [
      "",
      "",
    ])[1] || "") + "").trim();
  const accrocheDe = (f: unknown) =>
    (((fabrique.site.construireSite(f, { inlineCss: false }).html.match(/<p class="accroche bloc">([\s\S]*?)<\/p>/) || [
      "",
      "",
    ])[1] || "") + "").replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim();

  /* Les mots tolérés sans venir d'un champ : la colle de la phrase. */
  const COLLE = new Set([
    "ici", "on", "entre", "pour", "ferme", "fermé", "dès", "des", "le", "la", "les", "de", "du", "au", "aux",
    "et", "à", "a", "ouverture", "sauf",
  ]);
  const mots = (texte: string) => (String(texte || "").toLowerCase().match(/[a-zà-ÿ0-9]{4,}/g) || []);
  const provenance = (f: Record<string, unknown>) => {
    const champs = [
      f.activite, f.specialite, f.accroche, f.ville, f.h1, f.metierLong,
      (f.services || []).map((s: { nom?: string }) => (typeof s === "string" ? s : s.nom)).join(" "),
      Object.values((f.horaires || {}) as Record<string, string>).join(" ") +
        " " +
        Object.keys((f.horaires || {}) as Record<string, string>).join(" "),
    ]
      .map((v) => String(v || ""))
      .join(" ");
    const connus = new Set(mots(champs));
    return connus;
  };
  const interdits = /passion|depuis toujours|au c[oœ]ur de|ambiance|chaleureu|incontournable|exceptionnel|meilleur|num[ée]ro un|n°\s?1|leader|au top|!/i;

  const noms = ["boulanger", "artisan", "coiffeur"];
  const fiches: Record<string, Record<string, unknown>> = {};
  for (const n of noms) fiches[n] = JSON.parse(await Bun.file(join(ICI, `donnees-${n}.json`)).text());

  /* 1. Les trois exemples : bornes, vérité, pas de formule d'agence. */
  for (const n of noms) {
    const f = fiches[n];
    const d = description(f);
    verifier(`exemple ${n} : de 100 à 160 caractères`, d.length >= 100 && d.length <= 160, d.length + " caractères");
    const connus = provenance(f);
    const errants = mots(d).filter((m) => !connus.has(m) && !COLLE.has(m));
    verifier(`exemple ${n} : chaque mot vient d'un champ`, errants.length === 0, errants.length ? errants.join(", ") : "rien d'inventé");
    verifier(`exemple ${n} : aucune formule d'agence`, !interdits.test(d), d);
    const repete = moteur.motsRepetes(d);
    verifier(`exemple ${n} : aucun mot plus de deux fois`, repete === "", repete || "aucun");
    verifier(
      `exemple ${n} : la ligne sous le titre n'est pas recopiée`,
      !d.includes(accrocheDe(f)) && accrocheDe(f) !== d,
      accrocheDe(f).slice(0, 48),
    );
  }

  /* 2. Les deux familles, choisies par les faits. */
  const b = fiches.boulanger;
  verifier(
    "famille « matière » : spécialité précise + produits",
    moteur.familleDescription(fabrique.site.normaliser(b)) === "matiere",
    moteur.familleDescription(fabrique.site.normaliser(b)),
  );
  const vague = { ...b, specialite: "du bon pain" };
  verifier(
    "famille « usage » : la spécialité vague est écartée",
    moteur.familleDescription(fabrique.site.normaliser(vague)) === "usage",
    moteur.familleDescription(fabrique.site.normaliser(vague)),
  );
  const sansProduits = { ...b, services: [] };
  verifier(
    "famille « simple » : ni spécialité nette, ni produit",
    moteur.familleDescription(fabrique.site.normaliser(sansProduits)) === "simple",
    moteur.familleDescription(fabrique.site.normaliser(sansProduits)),
  );
  verifier(
    "la phrase d'usage commence par l'heure d'ouverture",
    /^(À [^,]+, )?on entre/.test(description(vague)) && description(vague).includes("6 h 30"),
    description(vague),
  );
  verifier(
    "la phrase « matière » commence par le métier et sa commune",
    /^Pain et viennoiseries cuits sur place à Exemple-sur-Loire/.test(description(b)),
    description(b).slice(0, 46),
  );

  /* 3. Une spécialité vague ne passe pas dans la description, mais reste dite. */
  const dv = description(vague);
  verifier("spécialité vague : « du bon pain » n'entre pas", !/bon pain/i.test(dv), dv);
  const alertesVague = fabrique.site.textesFaibles(fabrique.site.normaliser(vague));
  verifier(
    "spécialité vague : l'app le signale",
    alertesVague.some((a) => /trop vague, à préciser au téléphone/.test(a)),
    alertesVague.join(" / ") || "rien",
  );
  const sansAccroche = { ...vague, accroche: "" };
  verifier(
    "spécialité vague : l'accroche peut encore la dire",
    accrocheDe(sansAccroche).includes("du bon pain"),
    accrocheDe(sansAccroche),
  );
  verifier(
    "spécialité vague : un devis ou une matière reste retenu",
    moteur.specialitePorte("Devis écrit avant chaque intervention.") &&
      moteur.specialitePorte("Levain gardé huit ans") &&
      !moteur.specialitePorte("du bon pain") &&
      !moteur.specialitePorte("un accueil chaleureux"),
    "devis et levain oui, « du bon pain » non",
  );

  /* 4. La ligne sous le titre ne double pas la description. */
  const specB = fabrique.site.construireSite(b, { inlineCss: false }).html;
  verifier(
    "famille « matière » : la ligne de spécialité s'efface sous le titre",
    !/class="spec"/.test(specB),
    /class="spec"/.test(specB) ? "encore là" : "effacée",
  );
  const specV = fabrique.site.construireSite(vague, { inlineCss: false }).html;
  verifier(
    "famille « usage » : la spécialité reste sous le titre, pas dans la description",
    /class="spec"/.test(specV) && !description(vague).includes("du bon pain"),
    "sous le titre seulement",
  );
}

console.log(`\n${controles} contrôles, ${echecs} en échec.`);

if (echecs) {
  console.error(`\n${echecs} règle(s) vérifiable(s) en échec.`);
  process.exit(1);
}
