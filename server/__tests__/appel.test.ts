import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

/**
 * La feuille d'appel : l'ordre des quatre blocs, ce qui ne se repose pas, la
 * jauge, les deux marques, et les photos par métier.
 *
 * Les essais travaillent dans un dossier temporaire : aucune fiche réelle.
 */
process.env.MONTAJ_CLIENTS_DIR = mkdtempSync(join(tmpdir(), "montaj-appel-"));
const DIR = process.env.MONTAJ_CLIENTS_DIR as string;
const RACINE = join(import.meta.dir, "..", "..");

const { fichePourEcran, creerClient, lireClient, repondre } = await import("../clients");
const { feuilleDeFiche } = await import("../feuille");

afterAll(() => {
  rmSync(DIR, { recursive: true, force: true });
});

const modele = JSON.parse(readFileSync(join(RACINE, "niches", "fiches", "modele.json"), "utf8"));
const blocs = modele._blocs as {
  id: string;
  titre: string;
  questions: string[];
  photos: boolean;
  dit: string[];
}[];
const photos = modele._photosMetier as Record<string, { phrase: string; photos: string[] }>;
const feuilleHtml = readFileSync(join(RACINE, "niches", "rendez-vous", "questions.html"), "utf8");

let id = "";
const fiche = () => lireClient(id)!.fiche;
const appel = () => fichePourEcran(lireClient(id)!).appel;

beforeAll(async () => {
  const client = creerClient({
    nom: "Boulangerie de l'Essai",
    metier: "boulanger",
    ville: "Clisson",
    activite: "Pain et viennoiseries cuits sur place",
  });
  id = client.id;
});

describe("l'ordre de l'appel", () => {
  test("quatre blocs, dans l'ordre : ouverture, site, absent, rendez-vous", () => {
    expect(blocs.map((b) => b.titre)).toEqual([
      "Ouverture",
      "Ce qu'il faut pour le site",
      "Ce qu'il n'a pas",
      "Pour le rendez-vous",
    ]);
    const positions = blocs.map((b) => feuilleHtml.indexOf(`<h2>${b.titre}</h2>`));
    expect(positions.every((p) => p > 0)).toBe(true);
    expect(positions).toEqual([...positions].sort((a, b) => a - b));
  });

  test("chaque bloc porte les bonnes questions", () => {
    const de = (titre: string) => blocs.find((b) => b.titre === titre)!.questions;
    expect(de("Ouverture")).toContain("interlocuteur");
    expect(de("Ce qu'il faut pour le site")).toEqual(
      expect.arrayContaining(["hlundi", "services", "specialite", "etape1", "photos", "m_siret"])
    );
    expect(de("Ce qu'il n'a pas")).toEqual(
      expect.arrayContaining(["svc_reservation", "svc_click", "svc_fidelite", "v_livraison"])
    );
    expect(de("Pour le rendez-vous")).toEqual(expect.arrayContaining(["rdv_jour", "rdv_heure", "email"]));
  });

  test("aucune question déjà connue n'est posée", () => {
    const ids = [...blocs.flatMap((b) => b.questions)];
    for (const connu of ["nom", "activite", "presentation", "metier"]) expect(ids).not.toContain(connu);
    /* Et la feuille ne les imprime pas non plus. */
    for (const mot of ["Nom exact du commerce", "Activité principale", "En une phrase, que fait le commerce ?"]) {
      expect(feuilleHtml).not.toContain(mot);
    }
  });
});

describe("ce qui est déjà répondu", () => {
  test("une réponse sort de la feuille, la jauge la compte", () => {
    const avant = appel();
    const total = avant.total;
    const faites = avant.repondues;
    repondre(id, "interlocuteur", { valeur: "Sacha", etat: "public_sur" });
    const apres = appel();
    expect(apres.total).toBe(total);
    expect(apres.repondues).toBe(faites + 1);
    expect(apres.blocs[0].posees.map((q) => q.id)).not.toContain("interlocuteur");
  });

  test("la ligne de progression tient dans une phrase", () => {
    const a = appel();
    expect(a.ligne).toMatch(/^\d+ \/ \d+ répondu · \d+ (essentielle manquante|essentielles manquantes)$/);
    expect(a.ligne.startsWith(`${a.repondues} / ${a.total} répondu`)).toBe(true);
  });

  test("les essentielles manquantes sont nommées, avec leur groupe", () => {
    const a = appel();
    expect(a.essentielles.length).toBeGreaterThan(0);
    for (const e of a.essentielles) {
      expect(e.court.length).toBeGreaterThan(2);
      expect(e.groupe.length).toBeGreaterThan(2);
    }
    /* Une essentielle répondue quitte la liste. */
    const avant = a.essentielles.map((e) => e.id);
    expect(avant).toContain("specialite");
    repondre(id, "specialite", { valeur: "Levain gardé huit ans", etat: "public_sur" });
    expect(appel().essentielles.map((e) => e.id)).not.toContain("specialite");
  });
});

describe("les deux marques", () => {
  test("« il ne sait pas » se garde avec la fiche et sort de la feuille", () => {
    repondre(id, "hlundi", { etat: "ne_sait_pas" });
    const lu = lireClient(id)!.fiche;
    const q = lu.groupes.flatMap((g) => g.questions).find((x) => x.id === "hlundi")!;
    expect(q.etat).toBe("ne_sait_pas");
    const a = appel();
    expect(a.blocs[1].posees.map((x) => x.id)).not.toContain("hlundi");
    expect(a.marquees).toBeGreaterThan(0);
    /* Elle reste une essentielle : le site l'attend toujours. */
    expect(a.essentielles.map((e) => e.id)).toContain("hlundi");
  });

  test("« à rappeler » se garde aussi, et se distingue", () => {
    repondre(id, "hmardi", { etat: "a_rappeler" });
    const q = fiche()
      .groupes.flatMap((g) => g.questions)
      .find((x) => x.id === "hmardi")!;
    expect(q.etat).toBe("a_rappeler");
    expect(appel().blocs[1].posees.map((x) => x.id)).not.toContain("hmardi");
  });

  test("une question marquée ne compte pas comme répondue", () => {
    const a = appel();
    const marquees = a.blocs.reduce((n, b) => n + b.marquees, 0);
    expect(marquees).toBeGreaterThan(1);
    expect(a.repondues + marquees).toBeLessThan(a.total);
  });

  test("une marque se retire : la question revient à poser", () => {
    repondre(id, "hlundi", { etat: "a_demander" });
    expect(appel().blocs[1].posees.map((x) => x.id)).toContain("hlundi");
  });
});

describe("les photos, par métier", () => {
  test("trois à cinq photos pour les trois métiers", () => {
    for (const cle of ["boulanger", "coiffeur", "artisan"]) {
      const p = photos[cle];
      expect(p).toBeTruthy();
      expect(p.photos.length).toBeGreaterThanOrEqual(3);
      expect(p.photos.length).toBeLessThanOrEqual(5);
      for (const ph of p.photos) expect(ph.length).toBeGreaterThan(8);
    }
  });

  test("la phrase à dire parle du téléphone", () => {
    for (const cle of ["boulanger", "coiffeur", "artisan"]) {
      expect(photos[cle].phrase).toMatch(/téléphone/);
    }
  });

  test("la feuille du métier imprime ses photos, pas celles d'un autre", () => {
    const b = readFileSync(join(RACINE, "niches", "rendez-vous", "questions-boulanger.html"), "utf8");
    const c = readFileSync(join(RACINE, "niches", "rendez-vous", "questions-coiffeur.html"), "utf8");
    for (const ph of photos.boulanger.photos) expect(b).toContain(ph);
    expect(c).not.toContain(photos.boulanger.photos[0]);
    for (const ph of photos.coiffeur.photos) expect(c).toContain(ph);
  });
});

describe("la feuille d'une fiche", () => {
  test("sans identifiant, le papier montre le modèle complet", () => {
    expect(feuilleHtml).toContain("Qui décroche");
    expect(feuilleHtml).toContain("Lundi");
    expect(feuilleHtml).toContain("Prend-il des réservations ?");
    expect(feuilleHtml).not.toContain("data-feuille-vide");
  });

  test("avec une fiche, seules les questions sans réponse s'impriment", () => {
    repondre(id, "interlocuteur", { valeur: "Sacha", etat: "public_sur" });
    repondre(id, "hmardi", { etat: "a_demander" });
    repondre(id, "hlundi", { valeur: "6h30-13h", etat: "public_sur" });
    const f = feuilleDeFiche(lireClient(id)!);
    expect(f.html).not.toContain("<label>Qui décroche</label>");
    expect(f.html).not.toContain("<label>Lundi</label>");
    expect(f.html).toContain("<label>Mardi</label>");
    const titres = [...f.html.matchAll(/<h2>([^<]+)<\/h2>/g)].map((m) => m[1]);
    const quatre = titres.filter((x) =>
      ["Ouverture", "Ce qu'il faut pour le site", "Ce qu'il n'a pas", "Pour le rendez-vous"].includes(x)
    );
    expect(quatre).toEqual(["Ouverture", "Ce qu'il faut pour le site", "Ce qu'il n'a pas", "Pour le rendez-vous"]);
  });

  test("la ligne de compte dit les réponses, les essentielles et les marques", () => {
    const f = feuilleDeFiche(lireClient(id)!);
    expect(f.ligne).toMatch(/^\d+ \/ \d+ répondu · \d+ essentielles? manquantes?( · \d+ marquées?)?$/);
  });

  test("une fiche complète donne une phrase, pas une page de lignes", () => {
    const toutes = lireClient(id)!.fiche.groupes.flatMap((g) => g.questions);
    for (const q of toutes) {
      repondre(id, q.id, { valeur: q.genre === "liste" ? [{ nom: "Une ligne" }] : "Répondu", etat: "public_sur" });
    }
    const f = feuilleDeFiche(lireClient(id)!);
    expect(f.reste).toBe(0);
    expect(f.html).toContain("Tout est répondu");
    expect(f.html).toContain('data-feuille-vide="1"');
    expect(f.html).not.toContain('<section class="bloc"');
  }, 30_000);

  test("l'encadré des notes fait six lignes, et la page garde son rendez-vous", () => {
    const f = feuilleDeFiche(lireClient(id)!);
    expect((f.html.match(/<li><b>[1-6]<\/b>/g) || []).length).toBe(6);
    expect(f.html).toContain("Prochain rendez-vous");
    expect(f.html).toMatch(/<i class="jour"><\/i> \/ <i class="mois"><\/i> à <i class="heure"><\/i> h/);
  });

  test("chaque bloc est une seule section, jamais coupée", () => {
    repondre(id, "hlundi", { etat: "a_demander" });
    const f = feuilleDeFiche(lireClient(id)!);
    const sections = [...f.html.matchAll(/<section class="bloc" data-bloc="([a-z]+)">/g)].map((m) => m[1]);
    expect(sections.length).toBeGreaterThan(0);
    for (const m of f.html.matchAll(/<section class="bloc" data-bloc="([a-z]+)">/g)) {
      const debut = m.index || 0;
      const fin = f.html.indexOf("</section>", debut);
      expect(fin).toBeGreaterThan(debut);
      expect(f.html.slice(debut, fin)).toContain("<h2>");
    }
  });
});

describe("la feuille imprimée", () => {
  test("deux colonnes, A4, et des lignes visibles", () => {
    expect(feuilleHtml).toMatch(/column-count:2/);
    expect(feuilleHtml).toMatch(/@page\{size:A4/);
    /* Une ligne d'écriture par question, en trait plein, pas en gris clair. */
    expect(feuilleHtml).toMatch(/\.ligne\{height:1[0-9]px;border-bottom:1px solid #3a3a3a\}/);
    expect(feuilleHtml).toMatch(/\.q,h2,\.sousbloc,\.bloc,\.notes\{break-inside:avoid\}/);
    /* Un titre ne reste jamais seul en bas, et un bloc ne commence pas à cheval. */
    expect(feuilleHtml).toMatch(/h2\{break-after:avoid\}/);
  });

  test("une ligne par question, et les cases des trois marques", () => {
    const cases = (feuilleHtml.match(/☐ répondu/g) || []).length;
    const lignes = (feuilleHtml.match(/class="ligne/g) || []).length;
    expect(cases).toBeGreaterThan(20);
    expect(lignes).toBeGreaterThan(cases);
  });

  test("noir sur blanc", () => {
    const style = feuilleHtml.slice(feuilleHtml.indexOf("<style>"), feuilleHtml.indexOf("</style>"));
    expect(style).toMatch(/background:#fff/);
    /* Le papier reste blanc : aucun fond sombre, aucune couleur de l'app. */
    expect(style).not.toMatch(/background:#(0|1|2)[0-9a-f]{5}/i);
    expect(style).toMatch(/color:#15181d|color:var\(--ink\)/);
  });
});
