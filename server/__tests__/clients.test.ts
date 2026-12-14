import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdtempSync, readFileSync, rmSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

/**
 * Les fiches clients : le modèle de questions, la création d'un commerce, les
 * réponses, et le site qui sort de tout ça. Les essais travaillent dans un
 * dossier temporaire : ils ne touchent jamais aux fiches réelles.
 */
process.env.MONTAJ_CLIENTS_DIR = mkdtempSync(join(tmpdir(), "montaj-clients-"));
const DIR = process.env.MONTAJ_CLIENTS_DIR;
const MODELE = join(import.meta.dir, "..", "..", "niches", "fiches", "modele.json");

const {
  ajouterPhoto,
  creerClient,
  estHorsSite,
  fichePourEcran,
  lireClient,
  listeClients,
  modele,
  progression,
  regenerer,
  regenererMaintenant,
  repondre,
  siteDe,
  supprimerClient,
  supprimerPhoto,
  valeurDepuisTexte,
} = await import("../clients");

afterAll(() => {
  rmSync(DIR, { recursive: true, force: true });
});

const brutDuFichier = JSON.parse(readFileSync(MODELE, "utf8"));
const questionsDuFichier = brutDuFichier.groupes.flatMap((g: any) => g.questions);
/* Rien n'est écrit en dur : ajouter une question au modèle ne casse rien ici. */
const compteDuFichier = brutDuFichier._compte as { questions: number; feuille: number };
const notesDuFichier = questionsDuFichier
  .filter((q: any) => q.horsSite === true)
  .map((q: any) => q.id)
  .sort();
/* Ce que la feuille d'appel imprime : les questions des quatre blocs, comptées
   une fois. Un drapeau « feuille » n'est plus la source de ce compte. */
const feuilleDuFichier = new Set(
  ((brutDuFichier as any)._blocs || []).flatMap((b: any) => b.questions as string[])
).size;

describe("modèle de questions", () => {
  test("vient de niches/fiches/modele.json, pas d'une copie", () => {
    const m = modele();
    expect(m.groupes.length).toBeGreaterThan(6);
    expect(m.groupes.flatMap((g) => g.questions).length).toBe(questionsDuFichier.length);
    expect(m.groupes.map((g) => g.titre).join("|")).toBe(
      JSON.parse(readFileSync(MODELE, "utf8")).groupes.map((g: any) => g.titre).join("|")
    );
  });

  test("les identifiants sont uniques", () => {
    const ids = modele().groupes.flatMap((g) => g.questions.map((q) => q.id));
    expect(new Set(ids).size).toBe(ids.length);
  });

  test("les fiches d'exemple comptent comme le modèle", () => {
    const ids = questionsDuFichier.map((q: any) => q.id).sort();
    const dossiers = ["exemple-boulanger.json", "exemple-artisan.json", "exemple-coiffeur.json"];
    for (const nom of dossiers) {
      const j = JSON.parse(readFileSync(join(MODELE, "..", nom), "utf8"));
      const leurs = j.groupes.flatMap((g: any) => g.questions).map((q: any) => q.id).sort();
      expect(leurs).toEqual(ids);
      expect(leurs.length).toBe(compteDuFichier.questions);
      expect(j._compte?.questions ?? leurs.length).toBe(compteDuFichier.questions);
    }
  });

  test("le compte vient de _compte, pas d'un calcul local", () => {
    const m = modele();
    const ids = m.groupes.flatMap((g) => g.questions.map((q) => q.id));
    expect(m.compte.questions).toBe(ids.length);
    expect(m.compte.feuille).toBeGreaterThan(0);
    expect(m.compte.feuille).toBeLessThanOrEqual(m.compte.questions);
  });

  test("les cinq notes internes sont reconnues", () => {
    const svc = modele()
      .groupes.flatMap((g) => g.questions)
      .filter((q) => q.id.startsWith("svc_"));
    expect(svc.length).toBe(5);
    for (const q of svc) expect(estHorsSite(q)).toBe(true);
  });

  test("les listes portent les noms lisibles de leurs sous-champs", () => {
    const m = modele();
    const q = (id: string) => m.groupes.flatMap((g) => g.questions).find((x) => x.id === id)!;
    const noms = (id: string) => (q(id).champs || []).map((c: any) => c.nom).join("|");
    expect(noms("services")).toBe("Nom de la prestation|Prix|Détail");
    expect(noms("formules")).toBe("Nom de la formule|Prix|Ce qui est compris|Mise en avant");
    expect(noms("avis")).toBe("Citation|Prénom|Date");
    expect(noms("zone")).toBe("Commune");
    for (const c of q("services").champs || []) expect(c.cle).toBeTruthy();
  });

  test("chaque question dit son genre et sa saisie", () => {
    const qs = modele().groupes.flatMap((g) => g.questions);
    for (const q of qs) {
      expect(typeof q.genre).toBe("string");
      expect(typeof q.saisie).toBe("string");
    }
    expect(qs.find((q) => q.id === "photos")!.saisie).toBe("photos");
    expect(qs.find((q) => q.id === "zone")!.saisie).toBe("liste-simple");
    expect(qs.find((q) => q.id === "v_vente")!.saisie).toBe("choix");
  });

  test("les groupes disent quand et comment demander", () => {
    for (const g of modele().groupes) {
      expect(typeof g.quand).toBe("string");
      expect((g.quand || "").length).toBeGreaterThan(3);
    }
  });

  test("horsSite vient du fichier seul, jamais du nom de la question", () => {
    expect(estHorsSite({ id: "svc_reservation", etat: "a_demander" } as any)).toBe(false);
    expect(estHorsSite({ id: "nimporte", etat: "a_demander", horsSite: true } as any)).toBe(true);
    const duFichier = modele()
      .groupes.flatMap((g) => g.questions)
      .filter((q) => q.horsSite === true)
      .map((q) => q.id)
      .sort();
    expect(duFichier).toEqual(notesDuFichier);
    /* L'activité n'est pas une note interne : elle alimente la description. */
    expect(questionsDuFichier.find((q: any) => q.id === "activite")?.horsSite).not.toBe(true);
  });

  test("tout ce qui touche le commerce est « à demander » par défaut", () => {
    const m = modele();
    const etat = (id: string) => m.groupes.flatMap((g) => g.questions).find((q) => q.id === id)?.etat;
    expect(etat("telephone")).toBe("a_demander");
    expect(etat("adresse")).toBe("a_demander");
    expect(etat("hlundi")).toBe("a_demander");
  });
});

describe("création d'une fiche", () => {
  let id = "";

  beforeAll(() => {
    const c = creerClient({ nom: "Boulangerie Martin", commune: "Tours", metier: "boulanger" });
    id = c.id;
  });

  test("le nom et la commune sont retenus, le site est écrit tout de suite", () => {
    const c = lireClient(id)!;
    expect(c).not.toBeNull();
    expect(c.siteAt).toBeTruthy();
    const html = readFileSync(join(DIR, id, "site.html"), "utf8");
    expect(html).toContain("Boulangerie Martin");
    expect(html).toContain("Tours");
    // ce qui n'est pas répondu reste marqué
    expect(html.toLowerCase()).toContain("à compléter");
    // rien d'inventé, et pas de bandeau de démonstration
    expect(html).not.toContain("Exemple de démonstration");
  });

  test("la progression compte les réponses faites, sans les notes internes", () => {
    const p = progression(lireClient(id)!.fiche);
    expect(p.total).toBe(questionsDuFichier.length);
    expect(p.repondues).toBe(3); // nom, métier, commune
    expect(p.manquent.some((m) => m.id.startsWith("svc_"))).toBe(false);
    expect(p.notes.length).toBe(notesDuFichier.length);
    expect(p.repondues + p.manquent.length + p.notes.length).toBe(p.total);
  });

  test("le compte affiché suit le fichier, jamais un nombre écrit en dur", () => {
    const p = progression(lireClient(id)!.fiche);
    expect(p.total).toBe(compteDuFichier.questions);
    expect(p.feuille).toBe(compteDuFichier.feuille);
    /* Le _compte du modèle doit suivre ses propres questions. */
    expect(compteDuFichier.questions).toBe(questionsDuFichier.length);
    expect(compteDuFichier.feuille).toBe(feuilleDuFichier);
    expect(p.total).toBe(questionsDuFichier.length);
  });

  test("les notes internes viennent du drapeau horsSite du modèle", () => {
    const fiche = lireClient(id)!.fiche;
    const p = progression(fiche);
    const attendues = fiche.groupes
      .flatMap((g) => g.questions)
      .filter((q) => q.horsSite === true)
      .map((q) => q.id)
      .sort();
    expect(p.notes.map((n) => n.id).sort()).toEqual(attendues);
    expect(p.notes.length).toBe(notesDuFichier.length);
    /* Une fiche neuve et le modèle suivent les mêmes règles de comptage. */
    expect(p.total).toBe(compteDuFichier.questions);
    expect(p.feuille).toBe(compteDuFichier.feuille);
  });

  test("la liste des clients donne le nom, la commune et les manques", () => {
    const l = listeClients();
    const c = l.find((x) => x.id === id)!;
    expect(c.nom).toBe("Boulangerie Martin");
    expect(c.commune).toBe("Tours");
    expect(c.manquent).toBeGreaterThan(0);
    expect(c.siteUrl).toBe(`/sites/${id}`);
  });
});

describe("une réponse met le site à jour", () => {
  const c = creerClient({ nom: "Coiffeur Léa", commune: "Blois" });
  const id = c.id;

  test("le téléphone tapé passe « public et sûr » et sort dans la page", () => {
    repondre(id, "telephone", { valeur: "02 47 00 00 00", etat: "public_sur" });
    const html = siteDe(id)!;
    expect(html).toContain("02 47 00 00 00");
    expect(hit(html, "horaires")).toBeTruthy();
  });

  test("repasser en « à demander » retire la valeur de la page", () => {
    repondre(id, "telephone", { etat: "a_demander" });
    const html = siteDe(id)!;
    expect(html).not.toContain("02 47 00 00 00");
    // la valeur reste dans la fiche, pour ne pas la perdre
    const q = lireClient(id)!.fiche.groupes.flatMap((g) => g.questions).find((x) => x.id === "telephone")!;
    expect(String(q.valeur)).toContain("02 47 00 00 00");
  });

  test("une liste de prestations sort en une ligne par prestation", () => {
    repondre(id, "services", { valeur: "Coupe femme | 25 €\nBarbe | 12 €", etat: "public_sur" });
    const html = siteDe(id)!;
    expect(html).toContain("Coupe femme");
    expect(html).toContain("25 €");
    expect(html).toContain("Barbe");
  });

  test("une réponse est enregistrée tout de suite, sans réécrire la page", () => {
    const avant = lireClient(id)!.siteAt;
    repondre(id, "accroche", { valeur: "Coupe et barbe au centre-ville.", etat: "public_sur" });
    /* La valeur de la fiche est déjà là... */
    expect(JSON.stringify(lireClient(id)!.fiche)).toContain("Coupe et barbe au centre-ville.");
    /* ...mais la page attend son lot : rien n'est réécrit pour chaque frappe. */
    expect(lireClient(id)!.siteAt).toBe(avant);
  });

  test("le site suit dans les 400 ms", async () => {
    await Bun.sleep(600);
    expect(lireClient(id)!.siteAt).toBeTruthy();
    expect(siteDe(id)!).toContain("Coupe et barbe au centre-ville.");
  });

  test("une réécriture demandée part sans attendre le lot", () => {
    const avant = lireClient(id)!.siteAt;
    regenererMaintenant(id);
    expect(lireClient(id)!.siteAt).not.toBe(avant);
  });

  test("une question inconnue est refusée", () => {
    expect(() => repondre(id, "champ_qui_n_existe_pas", { valeur: "x" })).toThrow();
  });

  test("la progression suit les réponses", () => {
    const p = progression(lireClient(id)!.fiche);
    expect(p.repondues).toBeGreaterThan(2);
    expect(p.repondues + p.manquent.length + p.notes.length).toBe(p.total);
  });

  test("l'écran suit le modèle : il montre toutes les questions", () => {
    const ecran = fichePourEcran(lireClient(id)!);
    expect(ecran.groupes.flatMap((g) => g.questions).length).toBe(questionsDuFichier.length);
    expect(ecran.repondues).toBeGreaterThan(0);
  });

  test("la page ne contient aucune donnée d'une autre fiche", () => {
    const html = siteDe(id)!;
    expect(html).not.toContain("Boulangerie Martin");
  });
});

describe("photos", () => {
  const client = creerClient({ nom: "Fleuriste Jolie", commune: "Amboise" });
  const id = client.id;
  const image = new Uint8Array(2048).fill(7);

  test("sans photo, la page ne montre ni section ni texte d'attente", () => {
    // Le générateur ne livre jamais une section photos vide (choix de 70206ea).
    const html = siteDe(id)!;
    expect(html).not.toContain('id="photos"');
    expect(html).not.toContain("Vos photos arriveront ici");
    expect(html.includes("<img")).toBe(false);
  });

  test("une photo sans description est refusée", () => {
    expect(() => ajouterPhoto(id, { octets: image, type: "image/png", alt: "  " })).toThrow();
  });

  test("un fichier vide est refusé", () => {
    expect(() => ajouterPhoto(id, { octets: new Uint8Array(10), type: "image/png", alt: "Vitrine" })).toThrow();
  });

  test("une autre sorte de fichier est refusée", () => {
    expect(() => ajouterPhoto(id, { octets: image, type: "application/pdf", alt: "Vitrine" })).toThrow();
  });

  test("une photo complète entre dans la page", () => {
    const maj = ajouterPhoto(id, { octets: image, type: "image/png", alt: "Vitrine fleurie le matin", metier: "fleuriste" });
    const photos = maj.fiche.groupes.flatMap((g) => g.questions).find((q) => q.id === "photos")!;
    expect(Array.isArray(photos.valeur)).toBe(true);
    expect((photos.valeur as any[]).length).toBe(1);
    expect(photos.etat).toBe("public_sur");
    const html = siteDe(id)!;
    expect(html).toContain("Vitrine fleurie le matin");
    expect(html).toContain("/photos/p_");
    expect(html).not.toContain("Vos photos arriveront ici");
  });

  test("le fichier est rangé dans le dossier de la fiche, jamais ailleurs", () => {
    const photos = lireClient(id)!.fiche.groupes.flatMap((g) => g.questions).find((q) => q.id === "photos")!;
    const src = (photos.valeur as any[])[0].src as string;
    expect(src.startsWith(`/sites/${id}/photos/p_`)).toBe(true);
    const nom = src.split("/").pop()!;
    expect(existsSync(join(DIR, id, "photos", nom))).toBe(true);
  });

  test("une photo retirée sort de la page", () => {
    const photos = lireClient(id)!.fiche.groupes.flatMap((g) => g.questions).find((q) => q.id === "photos")!;
    const src = (photos.valeur as any[])[0].src as string;
    supprimerPhoto(id, src);
    expect(siteDe(id)!).not.toContain('id="photos"');
  });

  test("une adresse de photo douteuse ne sort pas du dossier", () => {
    expect(() => supprimerPhoto(id, "/sites/x/../../etc/passwd")).toThrow();
  });
});

describe("conversion des réponses", () => {
  test("une prestation garde son nom et son prix", () => {
    expect(valeurDepuisTexte("services", "Pain au levain 3,90 €\nBaguette 1,10 €")).toEqual([
      { nom: "Pain au levain", prix: "3,90 €", description: "" },
      { nom: "Baguette", prix: "1,10 €", description: "" },
    ]);
    expect(valeurDepuisTexte("services", "Coupe | 25 € | cheveux courts")).toEqual([
      { nom: "Coupe", prix: "25 €", description: "cheveux courts" },
    ]);
    expect(valeurDepuisTexte("services", "Sur commande")).toEqual([{ nom: "Sur commande", prix: "", description: "" }]);
  });

  test("les avis et la zone restent une ligne par élément", () => {
    expect(valeurDepuisTexte("avis", "Très bon pain\n\nAccueil aimable")).toEqual(["Très bon pain", "Accueil aimable"]);
  });

  test("les formules gardent nom, prix et détail", () => {
    expect(valeurDepuisTexte("formules", "Duo | 40 € | coupe + barbe")).toEqual([
      { nom: "Duo", prix: "40 €", detail: "coupe + barbe" },
    ]);
  });

  test("un texte simple reste un texte", () => {
    expect(valeurDepuisTexte("presentation", "  Trois phrases.  ")).toBe("Trois phrases.");
  });
});

describe("nettoyage", () => {
  test("une fiche peut être effacée avec son site", () => {
    const c = creerClient({ nom: "Commerce temporaire" });
    expect(existsSync(join(DIR, c.id))).toBe(true);
    expect(supprimerClient(c.id)).toBe(true);
    expect(existsSync(join(DIR, c.id))).toBe(false);
    expect(lireClient(c.id)).toBeNull();
  });

  test("un identifiant douteux ne sort pas du dossier", () => {
    expect(lireClient("../../etc/passwd")).toBeNull();
    expect(supprimerClient("../db")).toBe(false);
  });
});

function hit(html: string, mot: string): boolean {
  return html.toLowerCase().includes(mot.toLowerCase());
}
/* ------------------------------------------------------------------ tout confirmer */

const { confirmerPropositions, annulerConfirmation, exporterSite, domaineValide } = await import("../clients");

describe("tout confirmer", () => {
  test("confirme le nombre annoncé, et l'annulation le remet", () => {
    const c = creerClient({
      nom: "Commerce du registre",
      commune: "Tours",
      adresse: "1 rue des Essais",
      codePostal: "37000",
      siret: "12345678900012",
      siren: "123456789",
    });
    const avant = fichePourEcran(lireClient(c.id)!).proposees;
    expect(avant.length).toBeGreaterThanOrEqual(4);
    /* Le nom et la commune sont déjà sûrs : seules les valeurs du registre attendent. */
    expect(avant.map((p: any) => p.id).sort()).toEqual(["adresse", "codePostal", "m_rcs", "m_siret"]);

    const r = confirmerPropositions(c.id);
    expect(r.confirmees).toBe(avant.length);
    expect(r.ids.sort()).toEqual(avant.map((p: any) => p.id).sort());
    expect(fichePourEcran(lireClient(c.id)!).proposees).toEqual([]);
    /* La valeur confirmée part dans la page. */
    expect(siteDe(c.id)!).toContain("1 rue des Essais");

    const a = annulerConfirmation(c.id, r.ids);
    expect(a.remises).toBe(avant.length);
    expect(fichePourEcran(lireClient(c.id)!).proposees.length).toBe(avant.length);
    expect(siteDe(c.id)!).not.toContain("1 rue des Essais");
  });

  test("une valeur confirmée reste modifiable à la main", () => {
    const c = creerClient({ nom: "Commerce modifiable", adresse: "2 rue A", codePostal: "37000" });
    confirmerPropositions(c.id);
    repondre(c.id, "adresse", { valeur: "3 rue B", etat: "public_sur" });
    expect(siteDe(c.id)!).toContain("3 rue B");
    expect(siteDe(c.id)!).not.toContain("2 rue A");
  });
});

/* ------------------------------------------------------------------ les lots */

describe("le site se réécrit par lots", () => {
  test("le site par lots est identique au site réécrit tout de suite", async () => {
    const c = creerClient({ nom: "Commerce par lots", metier: "boulanger" });
    const reponses: [string, string][] = [
      ["telephone", "02 40 00 00 00"],
      ["adresse", "12 rue des Tanneurs"],
      ["codePostal", "44190"],
      ["accroche", "Le pain au levain, cuit au feu de bois"],
      ["services", "Pain 3,90 €"],
    ];
    for (const [id, valeur] of reponses) repondre(c.id, id, { valeur, etat: "public_sur" });
    await Bun.sleep(550);
    const parLots = siteDe(c.id)!;
    const immediat = regenererMaintenant(c.id).html;
    expect(parLots).toBe(immediat);
    expect(parLots).toContain("12 rue des Tanneurs");
  });
});

/* ------------------------------------------------------------------ l'export */

describe("l'export du site", () => {
  test("sans domaine, le sitemap n'est pas livré, et l'export le dit", async () => {
    const c = creerClient({ nom: "Commerce export" });
    const res = await exporterSite(c.id);
    expect(res.domaine).toBeNull();
    expect(res.fichiers.some((f) => f.nom === "sitemap.xml")).toBe(false);
    expect(res.avertissement).toContain("sitemap");
    expect(res.avertissement).toContain("non donné");
  });

  test("avec un domaine, les adresses du sitemap et de la page sont réelles", async () => {
    const c = creerClient({ nom: "Commerce export 2" });
    const res = await exporterSite(c.id, "https://boulangerie-essai.fr/");
    expect(res.domaine).toBe("boulangerie-essai.fr");
    expect(res.fichiers.some((f) => f.nom === "sitemap.xml")).toBe(true);
    expect(res.avertissement).toContain("boulangerie-essai.fr");
    const xml = readFileSync(join(DIR, c.id, "livraison", "sitemap.xml"), "utf8");
    expect(xml).toContain("https://boulangerie-essai.fr/");
    expect(xml).not.toContain("/sites/");
    const index = readFileSync(join(DIR, c.id, "livraison", "index.html"), "utf8");
    expect(index).not.toContain("/sites/");
    expect(index).toContain("boulangerie-essai.fr");
  });

  test("une adresse qui n'est pas un domaine est refusée", () => {
    expect(domaineValide("pas un domaine")).toBeNull();
    expect(domaineValide("http://exemple.fr/chemin")).toBe("exemple.fr");
    expect(domaineValide("Exemple.FR")).toBe("exemple.fr");
    expect(domaineValide("")).toBeNull();
  });
});
