/**
 * Lecture minimale d'un PNG, sans dépendance : ce qu'il faut pour savoir si
 * une image a des pixels transparents, et pour lire un pixel dans un test.
 *
 * On ne décode que le cas courant : PNG 8 bits, non entrelacé, couleur RGB ou
 * RGBA (ou gris + alpha). Les autres cas rendent `null` : l'appelant garde
 * alors le fichier tel quel, plutôt que de risquer un aplat noir.
 */
import { inflateSync } from "node:zlib";

type Tete = {
  largeur: number;
  hauteur: number;
  couleur: number;
  canaux: number;
  bpp: number;
};

const SIGNATURE = [137, 80, 78, 71, 13, 10, 26, 10];

function tetePng(octets: Uint8Array): Tete | null {
  if (octets.byteLength < 33) return null;
  for (let i = 0; i < 8; i++) if (octets[i] !== SIGNATURE[i]) return null;
  const buf = Buffer.from(octets.buffer, octets.byteOffset, octets.byteLength);
  if (buf.toString("latin1", 12, 16) !== "IHDR") return null;
  const largeur = buf.readUInt32BE(16);
  const hauteur = buf.readUInt32BE(20);
  const profondeur = buf[24];
  const couleur = buf[25];
  const entrelace = buf[28];
  /* 8 bits, non entrelacé, et un canal alpha présent. */
  if (profondeur !== 8 || entrelace !== 0) return null;
  if (couleur !== 4 && couleur !== 6) return null;
  const canaux = couleur === 6 ? 4 : 2;
  return { largeur, hauteur, couleur, canaux, bpp: canaux };
}

/** Les lignes décodées du PNG (filtres retirés), ou `null` si on ne sait pas. */
function lignesPng(octets: Uint8Array): { t: Tete; lignes: Buffer[] } | null {
  const t = tetePng(octets);
  if (!t) return null;
  const buf = Buffer.from(octets.buffer, octets.byteOffset, octets.byteLength);
  const morceaux: Buffer[] = [];
  let p = 8;
  while (p + 8 <= buf.byteLength) {
    const len = buf.readUInt32BE(p);
    const type = buf.toString("latin1", p + 4, p + 8);
    if (type === "IDAT") morceaux.push(buf.subarray(p + 8, p + 8 + len));
    if (type === "IEND") break;
    p += 12 + len;
  }
  if (!morceaux.length) return null;
  let data: Buffer;
  try {
    data = inflateSync(Buffer.concat(morceaux));
  } catch {
    return null;
  }
  const taille = t.largeur * t.bpp;
  const lignes: Buffer[] = [];
  let avant = Buffer.alloc(taille);
  let o = 0;
  for (let y = 0; y < t.hauteur; y++) {
    if (o + 1 + taille > data.byteLength) return null;
    const filtre = data[o++];
    const courant = Buffer.from(data.subarray(o, o + taille));
    o += taille;
    for (let i = 0; i < taille; i++) {
      const a = i >= t.bpp ? courant[i - t.bpp] : 0;
      const b = avant[i];
      const c = i >= t.bpp ? avant[i - t.bpp] : 0;
      const x = courant[i];
      let v = x;
      if (filtre === 1) v = x + a;
      else if (filtre === 2) v = x + b;
      else if (filtre === 3) v = x + ((a + b) >> 1);
      else if (filtre === 4) {
        const q = a + b - c;
        const pa = Math.abs(q - a);
        const pb = Math.abs(q - b);
        const pc = Math.abs(q - c);
        v = x + (pa <= pb && pa <= pc ? a : pb <= pc ? b : c);
      }
      courant[i] = v & 255;
    }
    lignes.push(courant);
    avant = courant;
  }
  return { t, lignes };
}

/**
 * Vrai si au moins un pixel est transparent. Faux si le PNG est opaque.
 * `null` si on ne sait pas lire ce PNG : dans ce cas, on ne le convertit pas.
 */
export function transparencePng(octets: Uint8Array): boolean | null {
  const lu = lignesPng(octets);
  if (!lu) return null;
  const alpha = lu.t.canaux - 1;
  for (const ligne of lu.lignes) {
    for (let x = 0; x < lu.t.largeur; x++) if (ligne[x * lu.t.bpp + alpha] < 255) return true;
  }
  return false;
}

/** Un pixel du PNG, ou `null` si on ne sait pas le lire. Pour les tests. */
export function pixelPng(octets: Uint8Array, x: number, y: number): [number, number, number, number] | null {
  const lu = lignesPng(octets);
  if (!lu) return null;
  const { t, lignes } = lu;
  if (x < 0 || y < 0 || x >= t.largeur || y >= t.hauteur) return null;
  const o = x * t.bpp;
  const ligne = lignes[y];
  if (t.canaux === 4) return [ligne[o], ligne[o + 1], ligne[o + 2], ligne[o + 3]];
  const g = ligne[o];
  return [g, g, g, ligne[o + 1]];
}
