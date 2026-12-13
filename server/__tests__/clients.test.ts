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
  creerClient,
  fichePourEcran,
  listeClients,
  lireClient,
  modele,
  progression,
  regenerer,
  repondre,
  siteDe,
  supprimerClient,
  valeurDepuisTexte,
} = await import("../clients");

afterAll(() => {
  rmSync(DIR, { recursive: true, force: true });
});

const questionsDuFichier = (() => {
  const brut = JSON.parse(readFileSync(MODELE, "utf8"));
  return brut.groupes.flatMap((g: any) => g.questions);
})();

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

  test("la progression compte les réponses faites", () => {
    const p = progression(lireClient(id)!.fiche);
    expect(p.total).toBe(questionsDuFichier.length);
    expect(p.repondues).toBe(3); // nom, métier, commune
    expect(p.manquent.length).toBe(p.total - 3);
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

  test("chaque réponse réécrit la page et horodate le site", async () => {
    const avant = lireClient(id)!.siteAt;
    await Bun.sleep(5);
    repondre(id, "accroche", { valeur: "Coupe et barbe au centre-ville.", etat: "public_sur" });
    const apres = lireClient(id)!.siteAt;
    expect(apres).not.toBe(avant);
    expect(siteDe(id)!).toContain("Coupe et barbe au centre-ville.");
  });

  test("une question inconnue est refusée", () => {
    expect(() => repondre(id, "champ_qui_n_existe_pas", { valeur: "x" })).toThrow();
  });

  test("la progression suit les réponses", () => {
    const p = progression(lireClient(id)!.fiche);
    expect(p.repondues).toBeGreaterThan(2);
    expect(p.repondues + p.manquent.length).toBe(p.total);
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

describe("conversion des réponses", () => {
  test("une ligne par élément pour les listes", () => {
    expect(valeurDepuisTexte("services", "A | 10 €\n\nB | 20 €")).toEqual(["A | 10 €", "B | 20 €"]);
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
