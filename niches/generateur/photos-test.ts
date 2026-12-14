/**
 * Deux images de test synthétiques pour la démo « épicerie » : une devanture et
 * un comptoir, dessinés en aplats. Aucune photo de personne, aucune image
 * copiée, aucun téléchargement : les pixels sont calculés ici, puis écrits en
 * PNG.
 *
 * Sortie : niches/generateur/photos-test/devanture.png et comptoir.png
 */
import { mkdirSync } from "node:fs";
import { join } from "node:path";

const ICI = import.meta.dir;
const DOSSIER = join(ICI, "photos-test");

const L = 1200;
const H = 900;

type Rgb = [number, number, number];

function toile(fond: Rgb): Uint8Array {
  const px = new Uint8Array(L * H * 3);
  for (let i = 0; i < L * H; i++) px.set(fond, i * 3);
  return px;
}
function rect(px: Uint8Array, x: number, y: number, w: number, h: number, c: Rgb) {
  for (let j = Math.max(0, y); j < Math.min(H, y + h); j++) {
    for (let i = Math.max(0, x); i < Math.min(L, x + w); i++) px.set(c, (j * L + i) * 3);
  }
}
function disque(px: Uint8Array, cx: number, cy: number, r: number, c: Rgb) {
  for (let j = cy - r; j <= cy + r; j++) {
    for (let i = cx - r; i <= cx + r; i++) {
      if (i < 0 || i >= L || j < 0 || j >= H) continue;
      if ((i - cx) * (i - cx) + (j - cy) * (j - cy) <= r * r) px.set(c, (j * L + i) * 3);
    }
  }
}

/* CRC32 pour les tronçons PNG. */
const TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();
function crc32(buf: Uint8Array): number {
  let c = 0xffffffff;
  for (const b of buf) c = TABLE[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function troncon(type: string, donnees: Uint8Array): Uint8Array {
  const out = new Uint8Array(12 + donnees.length);
  const vue = new DataView(out.buffer);
  vue.setUint32(0, donnees.length);
  out.set(Buffer.from(type, "latin1"), 4);
  out.set(donnees, 8);
  vue.setUint32(8 + donnees.length, crc32(out.subarray(4, 8 + donnees.length)));
  return out;
}
function png(px: Uint8Array): Uint8Array {
  const brut = new Uint8Array(H * (L * 3 + 1));
  for (let y = 0; y < H; y++) {
    brut[y * (L * 3 + 1)] = 0;
    brut.set(px.subarray(y * L * 3, (y + 1) * L * 3), y * (L * 3 + 1) + 1);
  }
  const ihdr = new Uint8Array(13);
  const dv = new DataView(ihdr.buffer);
  dv.setUint32(0, L);
  dv.setUint32(4, H);
  ihdr[8] = 8;
  ihdr[9] = 2;
  /* PNG attend du zlib : en-tête 78 9c, du DEFLATE brut, puis l'Adler-32. */
  const deflate = Bun.deflateSync(brut);
  let a = 1;
  let b = 0;
  for (const octet of brut) {
    a = (a + octet) % 65521;
    b = (b + a) % 65521;
  }
  const adler = new Uint8Array(4);
  new DataView(adler.buffer).setUint32(0, ((b << 16) | a) >>> 0);
  const zlib = new Uint8Array(2 + deflate.length + 4);
  zlib[0] = 0x78;
  zlib[1] = 0x9c;
  zlib.set(deflate, 2);
  zlib.set(adler, 2 + deflate.length);
  const morceaux = [
    new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    troncon("IHDR", ihdr),
    troncon("IDAT", zlib),
    troncon("IEND", new Uint8Array(0)),
  ];
  const total = morceaux.reduce((s, m) => s + m.length, 0);
  const out = new Uint8Array(total);
  let p = 0;
  for (const m of morceaux) {
    out.set(m, p);
    p += m.length;
  }
  return out;
}

/* La devanture : mur clair, auvent à bandes, vitrine, porte, enseigne. */
function devanture(): Uint8Array {
  const px = toile([226, 214, 196]);
  rect(px, 0, 0, L, 150, [120, 86, 58]); /* bandeau du haut */
  for (let i = 0; i < 12; i++) rect(px, i * 100, 150, 50, 60, [150, 70, 52]); /* auvent */
  rect(px, 90, 260, 520, 430, [58, 82, 104]); /* vitrine */
  rect(px, 100, 270, 500, 410, [166, 198, 210]);
  rect(px, 360, 420, 40, 230, [88, 60, 44]); /* montant */
  rect(px, 120, 460, 230, 200, [112, 76, 48]); /* cageots */
  rect(px, 130, 470, 90, 80, [196, 72, 58]);
  rect(px, 230, 470, 110, 80, [92, 142, 70]);
  rect(px, 720, 260, 230, 600, [84, 58, 40]); /* porte */
  rect(px, 745, 285, 180, 250, [156, 190, 200]);
  disque(px, 770, 650, 12, [214, 176, 84]); /* poignée */
  rect(px, 420, 40, 360, 82, [244, 236, 220]); /* enseigne */
  rect(px, 440, 58, 320, 14, [120, 86, 58]);
  rect(px, 440, 84, 220, 12, [150, 110, 76]);
  rect(px, 0, 820, L, 80, [176, 160, 138]); /* trottoir */
  return png(px);
}

/* Le comptoir : trois étagères, des bocaux et des sacs en aplats. */
function comptoir(): Uint8Array {
  const px = toile([236, 226, 208]);
  rect(px, 0, 0, L, 70, [110, 78, 52]);
  const bois: Rgb = [146, 104, 66];
  for (const y of [240, 470, 700]) rect(px, 70, y, 1060, 22, bois);
  const bocaux: Rgb[] = [
    [176, 64, 48],
    [204, 150, 60],
    [92, 132, 76],
    [120, 84, 56],
    [150, 100, 150],
    [86, 122, 148],
  ];
  for (let rang = 0; rang < 3; rang++) {
    for (let i = 0; i < 8; i++) {
      const x = 110 + i * 130;
      const y = [90, 320, 550][rang];
      const c = bocaux[(i + rang * 2) % bocaux.length];
      const h = [130, 150, 120][(i + rang) % 3];
      rect(px, x, y + 150 - h, 86, h, c);
      rect(px, x + 8, y + 150 - h - 16, 70, 18, [96, 70, 48]); /* couvercle */
      rect(px, x + 14, y + 150 - h + 20, 58, 28, [246, 240, 228]); /* étiquette */
    }
  }
  rect(px, 0, 770, L, 130, [122, 88, 58]); /* devant du comptoir */
  rect(px, 0, 770, L, 14, [160, 118, 76]);
  return png(px);
}

mkdirSync(DOSSIER, { recursive: true });
const a = devanture();
const b = comptoir();
await Bun.write(join(DOSSIER, "devanture.png"), a);
await Bun.write(join(DOSSIER, "comptoir.png"), b);
console.log("devanture.png : " + a.length + " o");
console.log("comptoir.png  : " + b.length + " o");
