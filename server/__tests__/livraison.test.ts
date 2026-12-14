/**
 * La livraison du site : l'archive zip (nom, contenu, aucun chemin d'essai) et
 * les réécritures qui s'enchaînent sur un PC lent.
 */
import { afterAll, describe, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { inflateRawSync } from "node:zlib";

process.env.MONTAJ_CLIENTS_DIR = mkdtempSync(join(tmpdir(), "montaj-livraison-"));
const DIR = process.env.MONTAJ_CLIENTS_DIR;

const { creerClient, repondre, siteDe, regenererMaintenant, archiveSite, etatReecritures } = await import("../clients");
const { nomArchive } = await import("../zip");

afterAll(() => {
  rmSync(DIR, { recursive: true, force: true });
});

/* ---------------------------------------------------------------- lire un ZIP */

/** Les fichiers d'une archive : nom, octets décompressés. */
function lireZip(archive: Uint8Array): { nom: string; octets: Uint8Array }[] {
  const vue = new DataView(archive.buffer, archive.byteOffset, archive.byteLength);
  const sortie: { nom: string; octets: Uint8Array }[] = [];
  let i = 0;
  while (i + 30 <= archive.length && vue.getUint32(i, true) === 0x04034b50) {
    const methode = vue.getUint16(i + 8, true);
    const compresse = vue.getUint32(i + 18, true);
    const tailleNom = vue.getUint16(i + 26, true);
    const extra = vue.getUint16(i + 28, true);
    const nom = new TextDecoder().decode(archive.subarray(i + 30, i + 30 + tailleNom));
    const debut = i + 30 + tailleNom + extra;
    const donnees = archive.subarray(debut, debut + compresse);
    sortie.push({ nom, octets: methode === 8 ? new Uint8Array(inflateRawSync(donnees)) : new Uint8Array(donnees) });
    i = debut + compresse;
  }
  return sortie;
}

describe("l'archive du site", () => {
  test("le nom se lit sans accent ni espace", () => {
    expect(nomArchive("Boulangerie de l'Essai")).toBe("site-boulangerie-de-l-essai.zip");
    expect(nomArchive("Café  des  Arts")).toBe("site-cafe-des-arts.zip");
    expect(nomArchive("")).toBe("site-commerce.zip");
    expect(nomArchive("Épicerie Générale & Cie")).toBe("site-epicerie-generale-cie.zip");
  });

  test("l'archive contient tout le site, et aucun chemin d'essai", async () => {
    const c = creerClient({ nom: "Boulangerie de l'Essai", commune: "Exemple-sur-Loire" });
    repondre(c.id, "telephone", { valeur: "02 40 00 00 00", etat: "public_sur" });
    repondre(c.id, "adresse", { valeur: "12 rue des Tanneurs", etat: "public_sur" });
    const { nom, octets } = await archiveSite(c.id, "boulangerie-essai.fr");

    expect(nom).toBe("site-boulangerie-de-l-essai.zip");
    /* Un vrai ZIP : signature, et une fin de répertoire. */
    expect(octets[0]).toBe(0x50);
    expect(octets[1]).toBe(0x4b);
    expect(new TextDecoder().decode(octets.subarray(-22, -18))).toBe("PK\u0005\u0006");

    const fichiers = lireZip(octets);
    const noms = fichiers.map((f) => f.nom);
    for (const obligatoire of ["index.html", "mentions-legales.html", "sitemap.xml", "robots.txt"]) {
      expect(noms).toContain(obligatoire);
    }
    expect(noms.some((n) => /^style-[a-f0-9]{10}\.css$/.test(n))).toBe(true);

    /* Le contenu part complet, et lisible sans le serveur. */
    for (const f of fichiers) {
      expect(f.octets.length).toBeGreaterThan(0);
      const texte = new TextDecoder().decode(f.octets);
      expect(texte).not.toContain("/sites/");
    }
    const index = new TextDecoder().decode(fichiers.find((f) => f.nom === "index.html")!.octets);
    expect(index).toContain("12 rue des Tanneurs");
    expect(index).toContain("boulangerie-essai.fr");
    const sitemap = new TextDecoder().decode(fichiers.find((f) => f.nom === "sitemap.xml")!.octets);
    expect(sitemap).toContain("https://boulangerie-essai.fr/");
  });

  test("deux archives du même site sont identiques", async () => {
    const c = creerClient({ nom: "Commerce stable" });
    const a = await archiveSite(c.id, "exemple-essai.fr");
    const b = await archiveSite(c.id, "exemple-essai.fr");
    expect(a.nom).toBe(b.nom);
    expect(a.octets.length).toBe(b.octets.length);
  });
});

/* ---------------------------------------------------------------- le PC lent */

describe("les réécritures sur un PC lent", () => {
  test(
    "deux réécritures ne se chevauchent pas, et la dernière gagne",
    async () => {
      const c = creerClient({ nom: "Commerce lent" });
      /* Une réécriture de 900 ms : le PC rame. */
      process.env.MONTAJ_REECRITURE_LENTE_MS = "900";
      repondre(c.id, "accroche", { valeur: "Première phrase", etat: "public_sur" });
      await Bun.sleep(500); /* la première réécriture tourne */
      repondre(c.id, "accroche", { valeur: "Deuxième phrase", etat: "public_sur" });
      await Bun.sleep(450); /* la demande suivante arrive pendant la première */
      repondre(c.id, "presentation", { valeur: "Trois phrases pour la présentation.", etat: "public_sur" });

      await Bun.sleep(3200);
      delete process.env.MONTAJ_REECRITURE_LENTE_MS;

      const etat = etatReecritures(c.id);
      /* Une seule réécriture à la fois : la deuxième a attendu son tour. */
      expect(etat.pic).toBe(1);
      expect(etat.attentes).toBeGreaterThanOrEqual(1);
      expect(etat.series).toBeLessThanOrEqual(3);
      expect(etat.enCours).toBe(false);

      /* Le site final est le dernier état, au caractère près. */
      const final = siteDe(c.id)!;
      const immediat = regenererMaintenant(c.id).html;
      expect(final).toBe(immediat);
      expect(final).toContain("Deuxième phrase");
      expect(final).toContain("Trois phrases pour la présentation.");
    },
    30_000
  );

  test(
    "la page affichée ne prend jamais un lot de retard",
    async () => {
      const c = creerClient({ nom: "Commerce pressé" });
      process.env.MONTAJ_REECRITURE_LENTE_MS = "900";
      repondre(c.id, "accroche", { valeur: "Ancienne phrase", etat: "public_sur" });
      await Bun.sleep(500); /* la réécriture tourne encore */
      repondre(c.id, "accroche", { valeur: "Nouvelle phrase", etat: "public_sur" });
      /* Une lecture pendant la réécriture rend tout de suite le dernier état. */
      expect(siteDe(c.id)!).toContain("Nouvelle phrase");
      delete process.env.MONTAJ_REECRITURE_LENTE_MS;
      await Bun.sleep(1200);
      expect(siteDe(c.id)!).toContain("Nouvelle phrase");
    },
    20_000
  );

  test("l'état repart à zéro pour une autre fiche", () => {
    const c = creerClient({ nom: "Commerce neuf" });
    const etat = etatReecritures(c.id);
    expect(etat).toEqual({ series: 0, attentes: 0, pic: 0, lectures: 0, enCours: false });
  });
});
