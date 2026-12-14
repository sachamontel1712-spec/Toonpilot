/**
 * Le parcours complet, dans la suite : chercher, créer, répondre aux 27
 * questions, générer, vérifier les 20 règles, exporter, ouvrir.
 *
 * Le registre est simulé sur 127.0.0.1 : aucun appel réseau réel, aucune donnée
 * de client. Les fiches vont dans un dossier temporaire.
 */
import { afterAll, expect, test } from "bun:test";
import type { Resultat } from "../../niches/generateur/parcours";
import { demarrer, parcours, rapport } from "../../niches/generateur/parcours";

let app: Awaited<ReturnType<typeof demarrer>> | null = null;

afterAll(() => {
  app?.arreter();
  app = null;
});

test(
  "le parcours de Sacha va jusqu'au site livré, deux fois de suite",
  async () => {
    app = await demarrer();
    const r: Resultat = await parcours({ base: app.base, dossier: app.dossier });
    rapport(r);

    /* Rien ne casse, et chaque étape a laissé une trace. */
    expect(r.problemes).toEqual([]);
    expect(r.etapes.length).toBe(11);
    expect(r.requetes).toBeLessThan(200);

    /* La feuille d'appel a bien posé ses 27 questions. */
    expect(r.etapes.find((e) => e.etape === "répondre aux 27 questions")?.note).toContain("27 réponses");

    /* Les 20 règles sont jugées, aucune ne reste à corriger. */
    expect(r.regles.total).toBe(20);
    expect(r.regles.aCorriger).toBe(0);
    expect(r.regles.reussi + r.regles.attente + r.regles.sansObjet).toBe(20);
    expect(r.regles.reussi).toBeGreaterThanOrEqual(17);

    /* Le site est complet, et rien n'est resté « à compléter ». */
    expect(r.marqueurs).toBe(0);

    /* L'export tient debout tout seul : des fichiers, des liens, une image. */
    expect(r.fichiers.length).toBeGreaterThanOrEqual(6);
    expect(r.octetsSite).toBeGreaterThan(20_000);
    expect(r.fichiers.some((f) => f.nom === "index.html")).toBe(true);
    expect(r.fichiers.some((f) => /^style-[a-f0-9]{10}\.css$/.test(f.nom))).toBe(true);
    expect(r.liens).toBeGreaterThan(0);
    expect(r.images).toBeGreaterThan(0);

    /* Deux parcours, le même site au caractère près. */
    expect(r.differents).toEqual([]);
  },
  240_000,
);
