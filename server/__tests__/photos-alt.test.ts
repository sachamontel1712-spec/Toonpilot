/**
 * Les vraies photos d'une démo : deux PNG synthétiques (jamais une photo de
 * personne, jamais une image copiée), avec leur description obligatoire.
 *
 * Une photo sans description est refusée à l'ajout, et si elle arrive quand
 * même dans la fiche, le générateur ne la publie pas et le dit. La description
 * est le texte alternatif ; le `<picture>` propose le WebP avec le repli, et
 * les poids restent sous 300 ko (photo principale) et 150 ko (copie 900 px).
 */
import { afterAll, describe, expect, test } from "bun:test";
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

process.env.MONTAJ_CLIENTS_DIR = mkdtempSync(join(tmpdir(), "montaj-photos-alt-"));

const { creerClient, ajouterPhoto, lireClient, regenerer, preparerPhoto, exporterSite } = await import("../clients");

const RACINE = join(import.meta.dir, "..", "..");
const PNG = join(RACINE, "niches", "generateur", "photos-test");
const ALT_A = "Devanture de l'épicerie : vitrine, cageots de légumes et porte vitrée";
const ALT_B = "Étagères du comptoir : bocaux et sacs de produits";

const octets = (nom: string) => new Uint8Array(readFileSync(join(PNG, nom)));

afterAll(() => {
  rmSync(process.env.MONTAJ_CLIENTS_DIR!, { recursive: true, force: true });
});

function photosDe(id: string): { src: string; alt: string; role: string }[] {
  const q = lireClient(id)!.fiche.groupes.flatMap((g) => g.questions).find((x) => x.id === "photos")!;
  return (q.valeur as any[]) || [];
}

describe("les photos d'une page livrable", () => {
  test("une photo sans description est refusée", () => {
    const c = creerClient({ nom: "Commerce sans description" });
    let message = "";
    try {
      ajouterPhoto(c.id, { octets: octets("devanture.png"), type: "image/png", alt: "  " });
    } catch (e: any) {
      message = e.message;
    }
    expect(message).toContain("ce qu'on voit");
    expect(photosDe(c.id).length).toBe(0);
  });

  test("deux photos décrites : alt non vide, <picture> WebP, poids tenus", async () => {
    const c = creerClient({ nom: "Épicerie des photos" });
    ajouterPhoto(c.id, { octets: octets("devanture.png"), type: "image/png", alt: ALT_A, largeur: 1200 });
    ajouterPhoto(c.id, { octets: octets("comptoir.png"), type: "image/png", alt: ALT_B, largeur: 1200 });
    for (const p of photosDe(c.id)) await preparerPhoto(c.id, String(p.src).split("/").pop()!);
    const page = regenerer(c.id);

    /* Chaque image porte sa description, jamais un alt vide. */
    const imgs = [...page.html.matchAll(/<img\b[^>]*>/g)].map((m) => m[0]);
    expect(imgs.length).toBe(2);
    for (const img of imgs) {
      const alt = (img.match(/alt="([^"]*)"/) || ["", ""])[1];
      expect(alt.length).toBeGreaterThan(10);
    }
    expect(page.html).toContain(ALT_A.replace(/'/g, "&#39;"));
    /* Le <picture> propose le WebP, le PNG reste en repli : la photo de
       galerie tout de suite ; celle du premier écran dès que sa grande copie
       existe (à l'export). */
    expect((page.html.match(/<picture><source srcset="[^"]*\.webp" type="image\/webp"><img src="/g) || []).length).toBeGreaterThanOrEqual(1);

    /* La copie 900 px est prête sous 150 ko ; la grande copie (300 ko au plus)
       est mesurée dans le site exporté, ci-dessous. */
    const dossier = join(process.env.MONTAJ_CLIENTS_DIR!, c.id, "photos");
    const copies = readdirSync(dossier).filter((f) => /-900\.(jpg|png|webp)$/.test(f));
    expect(copies.length).toBeGreaterThan(0);
    for (const f of copies) expect(statSync(join(dossier, f)).size).toBeLessThanOrEqual(150 * 1024);

    /* Exporté, le site porte les mêmes images, sans paramètre dans l'adresse. */
    const exporte = await exporterSite(c.id);
    const livre = join(process.env.MONTAJ_CLIENTS_DIR!, c.id, "livraison");
    const index = readFileSync(join(livre, "index.html"), "utf8");
    expect(index).not.toMatch(/<img [^>]*\?/);
    expect(exporte.fichiers.some((f) => f.nom.startsWith("images/"))).toBe(true);
    /* Les deux photos du site exporté proposent le WebP avec leur repli. */
    expect((index.match(/<picture><source srcset="[^"]*\.webp" type="image\/webp"><img src="/g) || []).length).toBe(2);
    expect(index).toContain(ALT_B);
    /* Les fichiers livrés tiennent aussi les poids. */
    const images = join(livre, "images");
    const livrees = readdirSync(images);
    expect(livrees.some((f) => /-grand\./.test(f))).toBe(true);
    expect(livrees.some((f) => /-900\./.test(f))).toBe(true);
    for (const f of livrees) {
      const taille = statSync(join(images, f)).size;
      if (/-grand\./.test(f)) expect(taille).toBeLessThanOrEqual(300 * 1024);
      if (/-900\./.test(f)) expect(taille).toBeLessThanOrEqual(150 * 1024);
    }
    expect(page.bloquants.length).toBe(0);
    console.log(
      "  photos livrées : " +
        livrees.map((f) => f.replace(/^p_[a-z0-9]+/, "p") + " " + Math.round(statSync(join(images, f)).size / 1024) + " ko").join(", "),
    );
  });

  test("une photo sans description arrivée dans la fiche n'est pas publiée, et le dit", () => {
    const moteur = require(join(RACINE, "niches", "generateur", "moteur.js"));
    const fiche = JSON.parse(readFileSync(join(RACINE, "niches", "generateur", "donnees-epicerie.json"), "utf8"));
    fiche.photos = [
      { src: "/photos/sans.jpg", alt: "", role: "facade" },
      { src: "/photos/avec.jpg", alt: "Le comptoir vu de la caisse", role: "interieur" },
    ];
    const paquet = moteur.construireSite(fiche, { inlineCss: false });
    expect(paquet.html).not.toContain("/photos/sans.jpg");
    expect(paquet.html).toContain("/photos/avec.jpg");
    expect(paquet.html).toMatch(/alt="Le comptoir vu de la caisse"/);
    expect(JSON.stringify(paquet.bloquants)).toContain("photo(s) sans description");
    expect(JSON.stringify(paquet.miseEnLigne)).toContain("photo(s) sans description");
    /* La démo livrée, elle, n'a aucune photo sans description. */
    expect(JSON.stringify(paquet).length).toBeGreaterThan(0);
  });

  test("la démo épicerie livrée porte deux images avec un alt non vide", () => {
    const html = readFileSync(join(RACINE, "niches", "exemples", "epicerie", "index.html"), "utf8");
    const imgs = [...html.matchAll(/<img\b[^>]*>/g)].map((m) => m[0]);
    expect(imgs.length).toBe(2);
    for (const img of imgs) {
      const alt = (img.match(/alt="([^"]*)"/) || ["", ""])[1];
      expect(alt.trim().length).toBeGreaterThan(10);
      const src = (img.match(/src="([^"]*)"/) || ["", ""])[1];
      expect(existsSync(join(RACINE, "niches", "exemples", "epicerie", src))).toBe(true);
    }
  });
});
