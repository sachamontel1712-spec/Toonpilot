/**
 * La baisse de largeur se déclenche pour de vrai.
 *
 * Une image très large (6 000 px) et volontairement bruitée ne tient pas sous
 * 300 ko à 1 600 px, même à qualité 60. Le serveur descend alors la largeur par
 * paliers. Le tableau des essais est imprimé : poids et largeur à chaque étape.
 */
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { existsSync, mkdtempSync, readFileSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { deflateSync } from "node:zlib";

process.env.MONTAJ_CLIENTS_DIR = mkdtempSync(join(tmpdir(), "montaj-largeur-"));

const { creerClient, ajouterPhoto, lireClient, photoGrande, POIDS_GRAND, POIDS_900, preparerPhoto } = await import("../clients");

afterAll(() => {
  rmSync(process.env.MONTAJ_CLIENTS_DIR!, { recursive: true, force: true });
});

/** PNG RGB 8 bits, non entrelacé, à partir d'un tableau de pixels. */
function pngRgb(largeur: number, hauteur: number, octets: Uint8Array): Uint8Array {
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
  ihdr[9] = 2;
  const ligne = largeur * 3;
  const brut = Buffer.alloc((ligne + 1) * hauteur);
  for (let y = 0; y < hauteur; y++) {
    brut[y * (ligne + 1)] = 0;
    octets.copy
      ? (octets as any).copy(brut, y * (ligne + 1) + 1, y * ligne, (y + 1) * ligne)
      : brut.set(octets.subarray(y * ligne, (y + 1) * ligne), y * (ligne + 1) + 1);
  }
  return new Uint8Array(
    Buffer.concat([
      Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
      morceau("IHDR", ihdr),
      morceau("IDAT", deflateSync(brut, { level: 0 })),
      morceau("IEND", Buffer.alloc(0)),
    ])
  );
}

const I = (Bun as any).Image;
let id = "";
let nom = "";
let nom900 = "";

beforeAll(async () => {
  const L = 6000;
  const H = 6000;
  /* Du bruit pur : chaque pixel est indépendant, aucune compression possible. */
  const pixels = new Uint8Array(L * H * 3);
  let graine = 12345;
  for (let i = 0; i < pixels.length; i++) {
    graine = (graine * 1103515245 + 12345) & 0x7fffffff;
    pixels[i] = (graine >>> 16) & 0xff;
  }
  const source = pngRgb(L, H, pixels);
  const brut = await new I(source).jpeg({ quality: 92 }).bytes();
  console.log(`  source : ${L} × ${H}, ${Math.round((brut.byteLength / 1024 / 1024) * 10) / 10} Mo`);
  const c = creerClient({ nom: "Commerce très large" });
  /* Une petite photo suffit à créer la ligne dans la fiche ; le fichier du
     dossier est remplacé par la grande image, comme le ferait un dépôt direct. */
  ajouterPhoto(c.id, { octets: await new I(source).resize(600, 600).jpeg({ quality: 70 }).bytes(), type: "image/jpeg", alt: "Photo très large et bruitée" });
  const p = (lireClient(c.id)!.fiche.groupes.flatMap((g) => g.questions).find((q) => q.id === "photos")!.valeur as any[])[0];
  id = c.id;
  nom = String(p.src).split("/").pop();
  nom900 = nom;
  await Bun.write(join(process.env.MONTAJ_CLIENTS_DIR!, id, "photos", nom), brut);
}, 180000);

describe("la baisse de largeur se déclenche pour de vrai", () => {
  test("6 000 px de bruit : qualité puis largeur, jusqu'à passer sous 300 ko", async () => {
    const g = await photoGrande(id, nom);
    expect(g).not.toBeNull();
    /* Le tableau des essais : largeur, qualité, poids. */
    const lignes = g!.essais.map((e) => `${e.largeur} px · qualité ${e.qualite} · ${Math.round(e.octets / 1024)} ko`);
    console.log("\n  grande copie, chemin suivi :\n    " + lignes.join("\n    "));
    expect(g!.essais.length).toBeGreaterThan(2);
    /* La qualité a bien été baissée jusqu'à 60 avant de toucher la largeur. */
    expect(g!.essais.map((e) => e.qualite)).toContain(60);
    /* La largeur est descendue sous 1 600 px. */
    expect(g!.largeur).toBeLessThan(1600);
    /* Et la copie tient sous le plafond. */
    expect(g!.octets).toBeLessThanOrEqual(POIDS_GRAND);
    expect(statSync(g!.fichier).size).toBeLessThanOrEqual(POIDS_GRAND);
    /* Le fichier écrit est un vrai JPEG, à la largeur annoncée. */
    const meta = await new I(readFileSync(g!.fichier)).metadata();
    expect(Math.round(Number(meta.width))).toBe(g!.largeur);
  }, 120000);

  test("la copie 900 px tient sous 150 ko", async () => {
    const prep = await preparerPhoto(id, nom900);
    expect(prep).not.toBeNull();
    console.log(`  900 px · qualité choisie au plus bas si besoin · ${Math.round(prep!.jpeg / 1024)} ko`);
    expect(prep!.jpeg).toBeLessThanOrEqual(POIDS_900);
    const f = join(process.env.MONTAJ_CLIENTS_DIR!, id, "photos", nom900.replace(/\.jpg$/, "-900.jpg"));
    expect(existsSync(f)).toBe(true);
    expect(statSync(f).size).toBeLessThanOrEqual(POIDS_900);
  }, 120000);
});
