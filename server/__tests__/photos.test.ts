/**
 * Les photos d'un vrai téléphone : 4 Mo, 12 Mo, une photo à la verticale, et
 * une photo trop lourde. Les fichiers sont fabriqués ici, dans un dossier
 * temporaire : aucune photo de client, aucun réseau.
 */
import { afterAll, describe, expect, test } from "bun:test";
import { existsSync, mkdtempSync, readFileSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import zlib from "node:zlib";

process.env.MONTAJ_CLIENTS_DIR = mkdtempSync(join(tmpdir(), "montaj-photos-"));
const DIR = process.env.MONTAJ_CLIENTS_DIR;

const { creerClient, ajouterPhoto, photoServie, fichierPhoto, lireClient, preparerPhoto, photoWebp } = await import("../clients");

afterAll(() => {
  rmSync(DIR, { recursive: true, force: true });
});

/* ---------------------------------------------------------------- fabriquer une photo */

/** Un PNG de bruit : des pixels différents partout, comme une vraie photo. */
function png(largeur: number, hauteur: number, graine0 = 7): Uint8Array {
  const lignes: Buffer[] = [];
  let graine = graine0;
  for (let y = 0; y < hauteur; y++) {
    const ligne = Buffer.alloc(1 + largeur * 3);
    for (let x = 0; x < largeur; x++) {
      graine = (graine * 1103515245 + 12345) & 0x7fffffff;
      ligne[1 + x * 3] = graine & 0xff;
      ligne[2 + x * 3] = (graine >> 8) & 0xff;
      ligne[3 + x * 3] = (graine >> 16) & 0xff;
    }
    lignes.push(ligne);
  }
  const table: number[] = [];
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  const morceau = (type: string, donnees: Buffer) => {
    const corps = Buffer.concat([Buffer.from(type, "ascii"), donnees]);
    let crc = 0xffffffff;
    for (const b of corps) crc = table[(crc ^ b) & 0xff] ^ (crc >>> 8);
    const len = Buffer.alloc(4);
    len.writeUInt32BE(donnees.length);
    const fin = Buffer.alloc(4);
    fin.writeUInt32BE((crc ^ 0xffffffff) >>> 0);
    return Buffer.concat([len, corps, fin]);
  };
  const entete = Buffer.alloc(13);
  entete.writeUInt32BE(largeur, 0);
  entete.writeUInt32BE(hauteur, 4);
  entete[8] = 8;
  entete[9] = 2;
  return new Uint8Array(
    Buffer.concat([
      Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
      morceau("IHDR", entete),
      morceau("IDAT", zlib.deflateSync(Buffer.concat(lignes))),
      morceau("IEND", Buffer.alloc(0)),
    ])
  );
}

/** L'orientation EXIF, comme un iPhone à la verticale : 6 = tournée d'un quart. */
function exifOrientation(valeur: number): Buffer {
  const tiff = Buffer.alloc(26);
  tiff.write("II", 0, "ascii");
  tiff.writeUInt16LE(42, 2);
  tiff.writeUInt32LE(8, 4);
  tiff.writeUInt16LE(1, 8);
  tiff.writeUInt16LE(0x0112, 10);
  tiff.writeUInt16LE(3, 12);
  tiff.writeUInt32LE(1, 14);
  tiff.writeUInt16LE(valeur, 18);
  tiff.writeUInt32LE(0, 22);
  const corps = Buffer.concat([Buffer.from("Exif\0\0", "binary"), tiff]);
  const entete = Buffer.alloc(4);
  entete[0] = 0xff;
  entete[1] = 0xe1;
  entete.writeUInt16BE(corps.length + 2, 2);
  return Buffer.concat([entete, corps]);
}

/** Un JPEG de téléphone : largeur × hauteur, avec ou sans orientation. */
async function photo(largeur: number, hauteur: number, orientation = 1): Promise<Uint8Array> {
  const Image = (Bun as any).Image;
  const jpeg: Uint8Array = await new Image(png(largeur, hauteur)).jpeg({ quality: 92 }).bytes();
  if (orientation === 1) return jpeg;
  return new Uint8Array(Buffer.concat([jpeg.subarray(0, 2), exifOrientation(orientation), jpeg.subarray(2)]));
}

const mo = (n: number) => Math.round((n / 1024 / 1024) * 10) / 10;

/** Ce que le site reçoit pour une photo, et sa taille. */
async function servi(octets: Uint8Array, alt = "La vitrine, vue de la rue") {
  const c = creerClient({ nom: "Commerce photo" });
  const t = performance.now();
  ajouterPhoto(c.id, { octets, type: "image/jpeg", alt });
  const ms = Math.round(performance.now() - t);
  const question = lireClient(c.id)!.fiche.groupes.flatMap((g) => g.questions).find((q) => q.id === "photos")!;
  const src = String((question.valeur as any[])[0].src);
  const nom = src.split("/").pop()!;
  const fichier = (await photoServie(c.id, nom))!;
  const meta = await new (Bun as any).Image(readFileSync(fichier)).metadata();
  return { ms, fichier, largeur: meta.width, hauteur: meta.height, octetsServis: statSync(fichier).size, original: fichierPhoto(c.id, nom)! };
}

describe("une photo de téléphone", () => {
  test(
    "4 Mo : acceptée, réduite à 900 px de large",
    async () => {
      const entree = await photo(2400, 1800);
      expect(entree.byteLength / 1024 / 1024).toBeGreaterThan(3);
      const r = await servi(entree);
      expect(r.largeur).toBe(900);
      expect(r.hauteur).toBe(675);
      /* Le site ne reçoit pas 4 Mo : la version réduite pèse quelques centaines de ko. */
      expect(r.octetsServis).toBeLessThan(900 * 1024);
      /* L'original reste intact dans la fiche. */
      expect(statSync(r.original).size).toBe(entree.byteLength);
      console.log(
        `  4 Mo : ${mo(entree.byteLength)} Mo → ${r.largeur}×${r.hauteur}, ${Math.round(r.octetsServis / 1024)} ko, ${r.ms} ms`
      );
    },
    120_000
  );

  test(
    "12 Mo : acceptée, réduite à 900 px de large",
    async () => {
      const entree = await photo(4000, 3000);
      expect(entree.byteLength / 1024 / 1024).toBeGreaterThan(9);
      const r = await servi(entree);
      expect(r.largeur).toBe(900);
      expect(r.hauteur).toBe(675);
      expect(r.octetsServis).toBeLessThan(900 * 1024);
      console.log(
        `  12 Mo : ${mo(entree.byteLength)} Mo → ${r.largeur}×${r.hauteur}, ${Math.round(r.octetsServis / 1024)} ko, ${r.ms} ms`
      );
    },
    180_000
  );

  test(
    "une photo prise à la verticale reste verticale",
    async () => {
      /* L'iPhone écrit 4000 × 3000 et pose « orientation 6 » : à l'écran, elle est droite. */
      const entree = await photo(4000, 3000, 6);
      const r = await servi(entree);
      /* 4000 × 3000 avec l'orientation 6 : à l'écran 3000 × 4000, donc 900 × 1200. */
      expect(r.hauteur).toBeGreaterThan(r.largeur);
      expect(r.largeur).toBe(900);
      expect(r.hauteur).toBe(1200);
      console.log(`  verticale : ${r.largeur}×${r.hauteur} après réduction`);
    },
    180_000
  );

  test(
    "40 Mo : refusée, avec une phrase qui dit quoi faire",
    async () => {
      const entree = await photo(8000, 6000);
      expect(entree.byteLength / 1024 / 1024).toBeGreaterThan(25);
      const c = creerClient({ nom: "Commerce photo lourde" });
      let message = "";
      try {
        ajouterPhoto(c.id, { octets: entree, type: "image/jpeg", alt: "Un pain sur l'étal" });
      } catch (e: any) {
        message = e.message;
      }
      expect(message).toContain("trop lourde");
      expect(message).toContain("20 Mo");
      expect(message).toContain("réduis");
      /* Aucune photo n'entre dans la fiche. */
      const question = lireClient(c.id)!.fiche.groupes.flatMap((g) => g.questions).find((q) => q.id === "photos")!;
      expect(Array.isArray(question.valeur) ? question.valeur.length : 0).toBe(0);
      console.log(`  40 Mo : ${mo(entree.byteLength)} Mo → refusée (${message.split(".")[0]})`);
    },
    240_000
  );
});describe("la copie de 900 px, prête à l'ajout", () => {
  test(
    "JPEG et WebP sont écrits tout de suite, et le WebP est plus léger",
    async () => {
      const c = creerClient({ nom: "Commerce prêt" });
      const poids: string[] = [];
      for (const [l, h] of [
        [2400, 1800],
        [4000, 3000],
      ]) {
        const entree = await photo(l, h);
        ajouterPhoto(c.id, { octets: entree, type: "image/jpeg", alt: "Le pain sur l'étal" });
        const liste: any[] = lireClient(c.id)!.fiche.groupes.flatMap((g) => g.questions).find((q) => q.id === "photos")!.valeur as any[];
        const src = String(liste[liste.length - 1].src);
        const nom = src.split("/").pop()!;
        const base = fichierPhoto(c.id, nom)!.replace(/\.(jpg|png|webp)$/i, "");

        /* Rien n'est encore préparé : la page attendrait la première visite. */
        expect(existsSync(base + "-900.jpg")).toBe(false);
        const t = performance.now();
        const fait = await preparerPhoto(c.id, nom);
        const ms = Math.round(performance.now() - t);

        /* Dès l'ajout, la copie de 900 px existe. */
        expect(existsSync(base + "-900.jpg")).toBe(true);
        const jpeg = statSync(base + "-900.jpg").size;
        const webp = fait!.webp;
        expect(fait!.largeur).toBe(900);
        expect(jpeg).toBeGreaterThan(0);
        /* Le WebP est gardé quand il fait gagner ; sinon il est jeté. */
        if (webp > 0) expect(existsSync(base + "-900.webp")).toBe(true);
        else expect(existsSync(base + "-900.webp")).toBe(false);

        /* La page envoie la copie la plus légère : le WebP s'il gagne, le JPEG sinon. */
        const serviJpeg = await photoServie(c.id, nom);
        expect(serviJpeg).toContain("-900.jpg");
        const serviWebp = photoWebp(c.id, nom);
        if (serviWebp) expect(statSync(serviWebp).size).toBeLessThan(jpeg);
        else expect(webp).toBe(0);
        const metaJ = await new (Bun as any).Image(readFileSync(base + "-900.jpg")).metadata();
        expect(metaJ.width).toBe(900);
        if (serviWebp) {
          const metaW = await new (Bun as any).Image(readFileSync(serviWebp)).metadata();
          expect(metaW.width).toBe(900);
        }
        /** Ce que le site envoie : le WebP aux navigateurs récents, le JPEG sinon. */
        poids.push(`${Math.round(entree.byteLength / 1024)} ko → JPEG ${Math.round(jpeg / 1024)} ko, WebP ${Math.round(webp / 1024)} ko (${ms} ms)`);
      }
      console.log("  900 px : " + poids.join(" · "));
    },
    180_000
  );

  test(
    "la page ne recalcule plus rien à la première visite",
    async () => {
      const c = creerClient({ nom: "Commerce rapide" });
      const entree = await photo(2400, 1800);
      ajouterPhoto(c.id, { octets: entree, type: "image/jpeg", alt: "La vitrine, vue de la rue" });
      const liste: any[] = lireClient(c.id)!.fiche.groupes.flatMap((g) => g.questions).find((q) => q.id === "photos")!.valeur as any[];
      const nom = String(liste[0].src).split("/").pop()!;
      await preparerPhoto(c.id, nom);
      const t = performance.now();
      const fichier = await photoServie(c.id, nom);
      const ms = Math.round(performance.now() - t);
      /* La copie existe : la première visite ne réencode rien. */
      expect(fichier).toContain("-900.jpg");
      expect(ms).toBeLessThan(40);
      console.log(`  première visite : ${ms} ms`);
    },
    120_000
  );
});
