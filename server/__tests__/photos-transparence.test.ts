/**
 * Une image transparente garde sa transparence : jamais d'aplat noir.
 *
 * Le JPEG n'a pas de canal alpha : convertir un logo détouré en JPEG le remplit
 * de noir. Le serveur garde donc le PNG (et son jumeau WebP) dès qu'un pixel est
 * transparent. Une photo opaque, elle, ne change pas de chemin.
 */
import { afterAll, describe, expect, test } from "bun:test";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { deflateSync } from "node:zlib";
import { pixelPng, transparencePng } from "../png";

process.env.MONTAJ_CLIENTS_DIR = mkdtempSync(join(tmpdir(), "montaj-alpha-"));

const { creerClient, ajouterPhoto, lireClient, photoGrande, preparerPhoto, aTransparence } = await import("../clients");

afterAll(() => {
  rmSync(process.env.MONTAJ_CLIENTS_DIR!, { recursive: true, force: true });
});

/** Un PNG RGBA 8 bits, non entrelacé, écrit à la main (aucune dépendance). */
function png(largeur: number, hauteur: number, pixel: (x: number, y: number) => [number, number, number, number]): Uint8Array {
  const crcTable = (() => {
    const t = new Uint32Array(256);
    for (let n = 0; n < 256; n++) {
      let c = n;
      for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      t[n] = c >>> 0;
    }
    return t;
  })();
  const crc = (b: Buffer) => {
    let c = 0xffffffff;
    for (const o of b) c = crcTable[(c ^ o) & 0xff] ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  };
  const morceau = (type: string, data: Buffer) => {
    const l = Buffer.alloc(4);
    l.writeUInt32BE(data.byteLength);
    const t = Buffer.from(type, "latin1");
    const c = Buffer.alloc(4);
    c.writeUInt32BE(crc(Buffer.concat([t, data])));
    return Buffer.concat([l, t, data, c]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(largeur, 0);
  ihdr.writeUInt32BE(hauteur, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  const lignes: Buffer[] = [];
  for (let y = 0; y < hauteur; y++) {
    const l = Buffer.alloc(1 + largeur * 4);
    for (let x = 0; x < largeur; x++) {
      const [r, g, b, a] = pixel(x, y);
      const o = 1 + x * 4;
      l[o] = r;
      l[o + 1] = g;
      l[o + 2] = b;
      l[o + 3] = a;
    }
    lignes.push(l);
  }
  return new Uint8Array(
    Buffer.concat([
      Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
      morceau("IHDR", ihdr),
      morceau("IDAT", deflateSync(Buffer.concat(lignes))),
      morceau("IEND", Buffer.alloc(0)),
    ])
  );
}

const photosDe = (id: string) =>
  (lireClient(id)!.fiche.groupes.flatMap((g) => g.questions).find((q) => q.id === "photos")!.valeur as any[]) || [];

function fiche(octets: Uint8Array, alt: string) {
  const c = creerClient({ nom: "Commerce " + alt });
  ajouterPhoto(c.id, { octets, type: "image/png", alt });
  return { id: c.id, src: photosDe(c.id)[0].src as string, nom: String(photosDe(c.id)[0].src).split("/").pop() };
}

describe("une image transparente garde sa transparence", () => {
  /* Un logo : moitié transparente, moitié verte opaque. */
  const logo = png(640, 480, (x, y) => (x < 320 ? [0, 0, 0, 0] : [30, 120 - (y % 40), 60, 255]));

  test("le PNG transparent est reconnu comme transparent", () => {
    expect(transparencePng(logo)).toBe(true);
    expect(aTransparence(logo)).toBe(true);
    expect(pixelPng(logo, 0, 0)).toEqual([0, 0, 0, 0]);
  });

  test("la grande copie d'un logo reste un PNG, jamais un JPEG", async () => {
    const { id, nom } = fiche(logo, "Logo transparent");
    const g = await photoGrande(id, nom);
    expect(g).not.toBeNull();
    expect(g!.fichier.endsWith(".png")).toBe(true);
    expect(existsSync(g!.fichier)).toBe(true);
    /* Le coin du fichier livré est transparent : il n'a pas été rempli de noir. */
    const coin = pixelPng(new Uint8Array(readFileSync(g!.fichier)), 0, 0);
    expect(coin).not.toBeNull();
    expect(coin![3]).toBe(0);
    /* Aucun JPEG de la même photo n'est écrit. */
    expect(existsSync(g!.fichier.replace(/-grand\.png$/, "-grand.jpg"))).toBe(false);
  });

  test("la copie de 900 px d'un logo reste un PNG transparent", async () => {
    const { id, nom } = fiche(logo, "Logo transparent 900");
    const prep = await preparerPhoto(id, nom);
    expect(prep).not.toBeNull();
    const fichier = join(process.env.MONTAJ_CLIENTS_DIR!, id, "photos", nom.replace(/\.png$/, "-900.png"));
    expect(existsSync(fichier)).toBe(true);
    expect(existsSync(fichier.replace(/-900\.png$/, "-900.jpg"))).toBe(false);
    expect(pixelPng(new Uint8Array(readFileSync(fichier)), 0, 0)![3]).toBe(0);
  });

  /* Ce cas est celui qui cassait : un PNG transparent trop lourd pour tenir
     sous 300 ko basculait en JPEG, et son fond devenait noir. */
  test("un PNG transparent trop lourd reste un PNG, même au-dessus du plafond", async () => {
    const bruit = png(1600, 1200, (x, y) =>
      y < 600 ? [0, 0, 0, 0] : [(x * 7 + y * 13) & 255, (x * 31 + y * 3) & 255, (x * 11 + y * 17) & 255, 255]
    );
    const { id, nom } = fiche(bruit, "Motif transparent lourd");
    const g = await photoGrande(id, nom);
    expect(g).not.toBeNull();
    /* Sans le correctif, ce fichier s'appelait -grand.jpg : un fond noir. */
    expect(g!.fichier.endsWith(".png")).toBe(true);
    expect(pixelPng(new Uint8Array(readFileSync(g!.fichier)), 0, 0)![3]).toBe(0);
    /* Le poids est dit tel quel à l'app, même s'il dépasse le plafond. */
    expect(g!.octets).toBeGreaterThan(0);
    expect(g!.largeur).toBeLessThanOrEqual(1600);
  });

  test("une photo opaque ne change pas : elle passe en JPEG comme avant", async () => {
    const opaque = png(640, 480, (x, y) => [90 + (x % 30), 110 + (y % 20), 70 + ((x + y) % 25), 255]);
    expect(aTransparence(opaque)).toBe(false);
    const { id, nom } = fiche(opaque, "Photo opaque");
    const prep = await preparerPhoto(id, nom);
    expect(prep).not.toBeNull();
    expect(prep!.jpeg).toBeGreaterThan(500);
    const jpg = join(process.env.MONTAJ_CLIENTS_DIR!, id, "photos", nom.replace(/\.png$/, "-900.jpg"));
    expect(existsSync(jpg)).toBe(true);
  });
});
