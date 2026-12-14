/**
 * Le contenu du site livré : aucun mot d'agence, aucun métier contredit, aucun
 * chiffre absent de la fiche, aucun texte d'exemple, aucune section vide.
 *
 * Les trois exemples sont construits par le vrai moteur, comme chez l'hébergeur.
 */
import { describe, expect, test } from "bun:test";
import { join } from "node:path";

const ICI = "C:/Montaj/niches/generateur";
const sourcePalette = await Bun.file(join(ICI, "palette.js")).text();
const sourcePalettes = await Bun.file(join(ICI, "palettes.js")).text();
const sourceMoteur = await Bun.file(join(ICI, "moteur.js")).text();
const fabrique = new Function(
  `${sourcePalette}\n${sourcePalettes}\n${sourceMoteur}\nreturn { site: globalThis.MontajVitrine };`,
)() as any;
const construire = fabrique.site.construireSite;

const EXEMPLES = ["boulanger", "artisan", "coiffeur"] as const;
type Nom = (typeof EXEMPLES)[number];

const fiches = new Map<Nom, any>();
const pages = new Map<Nom, any>();
for (const n of EXEMPLES) {
  const fiche = JSON.parse(await Bun.file(join(ICI, `donnees-${n}.json`)).text());
  fiches.set(n, fiche);
  pages.set(n, construire(fiche, { inlineCss: false }));
}

/** Le texte visible : balises retirées, entités courantes remises. */
const visible = (html: string) =>
  (html.match(/<body[^>]*>([\s\S]*?)<\/body>/) || ["", html])[1]
    .replace(/<script[\s\S]*?<\/script>/g, " ")
    .replace(/<style[\s\S]*?<\/style>/g, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&amp;/g, "&")
    .replace(/&nbsp;/g, " ")
    .replace(/\s+/g, " ")
    .trim();

const sections = (html: string) => (html.match(/<section[\s\S]*?<\/section>/g) || []).map((s) => s);

/* ---------------------------------------------------------------- listes noires */

/** Les phrases creuses d'agence, celles qui ne disent rien du commerce. */
const AGENCE = [
  "qualité et savoir-faire",
  "savoir-faire",
  "à votre écoute",
  "solutions sur mesure",
  "sur mesure",
  "au service de",
  "clé en main",
  "à taille humaine",
  "au cœur de",
  "partenaire de confiance",
  "votre partenaire",
  "expertise reconnue",
  "dans l'air du temps",
  "alliant",
  "sans surprise",
  "une expérience unique",
  "le meilleur",
  "n°1",
  "numero 1",
  "depuis toujours",
  "au fil des ans",
  "aujourd'hui plus que jamais",
];

/** Les mots d'un autre métier, interdits sur ce site. */
const AUTRE_METIER: Record<Nom, string[]> = {
  boulanger: ["plombier", "plomberie", "chaudière", "chauffagiste", "coiffeur", "coiffure", "esthétique", "salon de coiffure", "intervention"],
  artisan: ["boulangerie", "boulanger", "baguette", "croissant", "viennoiserie", "pâtisserie", "coiffeur", "coiffure", "esthétique"],
  coiffeur: ["boulangerie", "boulanger", "baguette", "croissant", "plombier", "plomberie", "chaudière", "chauffagiste", "intervention"],
};

/** Les textes d'exemple ou de chantier, jamais sur un site livré. */
const EXEMPLE = [
  "à remplacer",
  "a remplacer",
  "texte d'exemple",
  "texte d&rsquo;exemple",
  "lorem",
  "votre texte",
  "à compléter",
  "a completer",
  "mise en avant",
  "à remplir par le commerce",
  "aucun avis n'est inventé",
  "deuxième exemple",
];

const sansAccent = (t: string) =>
  t
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();

const present = (texte: string, mot: string) => sansAccent(texte).includes(sansAccent(mot));

/* ---------------------------------------------------------------- les contrôles */

describe("le contenu des trois exemples", () => {
  test.each(EXEMPLES.map((n) => [n] as const))("%s : aucune phrase d'agence", (n) => {
    const texte = visible(pages.get(n).html);
    const trouvees = AGENCE.filter((p) => present(texte, p));
    expect(trouvees).toEqual([]);
  });

  test.each(EXEMPLES.map((n) => [n] as const))("%s : le métier n'est pas contredit", (n) => {
    const texte = visible(pages.get(n).html);
    const fautifs = AUTRE_METIER[n].filter((m) => present(texte, m));
    expect(fautifs).toEqual([]);
    /* Et le métier du commerce est bien dit, dans le titre et dans le h1. */
    const MOTS: Record<Nom, RegExp> = {
      boulanger: /boulanger|boulangerie/i,
      artisan: /plombier|chauffagiste/i,
      coiffeur: /coiffeur|coiffure/i,
    };
    const h1 = (pages.get(n).html.match(/<h1>([^<]*)<\/h1>/) || ["", ""])[1];
    expect(MOTS[n].test(h1)).toBe(true);
  });

  test.each(EXEMPLES.map((n) => [n] as const))("%s : aucun texte d'exemple ne reste", (n) => {
    const texte = visible(pages.get(n).html);
    const restes = EXEMPLE.filter((p) => present(texte, p));
    expect(restes).toEqual([]);
    /* Un avis ne s'invente pas : sans avis fourni, pas de section du tout. */
    expect(fiches.get(n).avis).toBeUndefined();
    expect(pages.get(n).html).not.toContain('id="avis"');
  });

  test.each(EXEMPLES.map((n) => [n] as const))("%s : aucun prix inventé", (n) => {
    const texte = visible(pages.get(n).html);
    const fiche = sansAccent(JSON.stringify(fiches.get(n)));
    const prix = [...texte.matchAll(/(\d+(?:[.,]\d+)?)\s*€/g)].map((m) => m[1]);
    expect(prix.length).toBeGreaterThan(0);
    const inconnus = prix.filter((p) => !fiche.includes(sansAccent(p)) && !fiche.includes(sansAccent(p.replace(".", ","))));
    expect(inconnus).toEqual([]);
  });

  test.each(EXEMPLES.map((n) => [n] as const))("%s : aucune preuve sociale inventée", (n) => {
    const texte = visible(pages.get(n).html);
    const fiche = sansAccent(JSON.stringify(fiches.get(n)));
    /* Une note, un nombre d'avis, un nombre de clients, une ancienneté. */
    const motifs = [
      /\d+\s*(?:avis|étoiles?)/gi,
      /\d+\s*clients?/gi,
      /\d+\s*ans?\s*(?:d'expérience|de métier|d'activité)/gi,
      /noté\s+[\d,.]+\s*\/\s*5/gi,
    ];
    for (const motif of motifs) {
      for (const m of texte.matchAll(motif)) {
        expect(fiche.includes(sansAccent(m[0]))).toBe(true);
      }
    }
  });

  test.each(EXEMPLES.map((n) => [n] as const))("%s : les sections ont un titre et du texte", (n) => {
    const html = pages.get(n).html;
    const liste = sections(html);
    expect(liste.length).toBeGreaterThan(4);
    for (const s of liste) {
      const titre = (s.match(/<h2[^>]*>([\s\S]*?)<\/h2>/) || ["", ""])[1].replace(/<[^>]+>/g, "").trim();
      expect(titre.length).toBeGreaterThan(3);
      const texte = visible(s);
      /* Une galerie vit de ses cases : une image, ou une case de motif en CSS. */
      const photos = (s.match(/<img |<div><\/div>/g) || []).length;
      /* Une galerie vit de ses images ; une section de texte vit de son texte. */
      if (photos < 2) expect(texte.replace(titre, "").trim().length).toBeGreaterThan(80);
    }
  });

  test.each(EXEMPLES.map((n) => [n] as const))("%s : aucune section ne répète une autre", (n) => {
    const html = pages.get(n).html;
    /* Deux titres identiques, ou deux paragraphes identiques, sont un doublon. */
    const titres = [...html.matchAll(/<h2[^>]*>([\s\S]*?)<\/h2>/g)].map((m) => m[1].replace(/<[^>]+>/g, "").trim());
    expect(new Set(titres).size).toBe(titres.length);
    const paras = [...html.matchAll(/<p[^>]*>([\s\S]*?)<\/p>/g)]
      .map((m) => m[1].replace(/<[^>]+>/g, "").replace(/\s+/g, " ").trim())
      .filter((t) => t.length > 40);
    const doubles = paras.filter((t, i) => paras.indexOf(t) !== i);
    expect(doubles).toEqual([]);
  });

  test.each(EXEMPLES.map((n) => [n] as const))("%s : le premier écran ne répète pas le nom", (n) => {
    const html = pages.get(n).html;
    const haut = html.slice(html.indexOf("<body"), html.indexOf('id="prestations"'));
    const nom = fiches.get(n).nom as string;
    const occurrences = haut.split(nom).length - 1;
    /* Le nom une fois dans la barre, une fois dans le pied de page. */
    expect(occurrences).toBe(1);
  });

  test("un horaire du jour absent ne laisse pas « à compléter »", async () => {
    const fiche = structuredClone(fiches.get("boulanger"));
    /* Aucun horaire du tout : la ligne du jour disparaît, rien n'est inventé. */
    fiche.horaires = {};
    const p = construire(fiche, { inlineCss: false });
    const texte = visible(p.html);
    /* Aucun horaire du jour n'est inventé. */
    expect(p.html).not.toContain('class="fiche-jour"');
    /* Et le fait manquant est nommé, sans valeur plausible à la place. */
    expect(texte).toContain("les horaires d'ouverture");
    expect(p.html).toContain('id="a-completer"');
    /* Sans prix, pas de tableau vide : la phrase de repli prend la place. */
    expect(texte.length).toBeGreaterThan(400);
  });

  test("un avis fourni par le commerce s'affiche tel quel", async () => {
    const fiche = structuredClone(fiches.get("coiffeur"));
    fiche.avis = [{ texte: "Coupe nette et accueil simple, je reviens.", nom: "Une cliente" }];
    const p = construire(fiche, { inlineCss: false });
    expect(p.html).toContain('id="avis"');
    expect(visible(p.html)).toContain("Coupe nette et accueil simple, je reviens.");
    expect(visible(p.html)).toContain("Une cliente");
  });

  test("une formule qui répète une prestation n'est pas montrée deux fois", async () => {
    const fiche = structuredClone(fiches.get("coiffeur"));
    /* La fiche recopie ses prestations en formule : la section n'apprend rien. */
    fiche.formules = fiche.services.map((s: any) => ({
      nom: s.nom,
      prix: s.prix,
      detail: s.description,
    }));
    const p = construire(fiche, { inlineCss: false });
    expect(p.html).not.toContain('id="formules"');
    expect(visible(p.html)).toContain("Prestations et tarifs");
  });

  test.each(EXEMPLES.map((n) => [n] as const))("%s : le titre de page garde la ville", (n) => {
    const html = pages.get(n).html;
    const titre = (html.match(/<title>([\s\S]*?)<\/title>/) || ["", ""])[1];
    const fiche = fiches.get(n);
    expect(titre.length).toBeLessThanOrEqual(60);
    expect(present(titre, fiche.ville)).toBe(true);
    expect(present(titre, fiche.nom)).toBe(true);
  });

  test("un métier inconnu ne s'appelle pas « Professionnel »", async () => {
    const fiche = structuredClone(fiches.get("boulanger"));
    fiche.metier = "professionnel";
    fiche.metierCourt = "";
    fiche.metierLong = "";
    const p = construire(fiche, { inlineCss: false });
    const texte = visible(p.html);
    expect(present(texte, "professionnel")).toBe(false);
    expect((p.html.match(/<h1>([^<]*)<\/h1>/) || ["", ""])[1]).toContain("Commerce");
  });
});
