/**
 * Lecture et écriture de PNG, sans dépendance.
 *
 * Lu   : PNG 8 bits, sans entrelacement, types 0 (gris), 2 (RVB), 4 (gris+alpha),
 *        6 (RVB+alpha). C'est ce que produit un navigateur en capture d'écran.
 * Écrit : PNG 8 bits RVB+alpha, filtre 0. Sert à fabriquer les images d'essai.
 *
 * Utilisation : import { lirePng, ecrirePng } from "./png.ts";
 */
import { readFileSync, writeFileSync } from "node:fs";
import { inflateSync, deflateSync } from "node:zlib";

export type Image = { largeur: number; hauteur: number; rgba: Uint8Array };

const SIGNATURE = [137, 80, 78, 71, 13, 10, 26, 10];

const TABLE_CRC = (() => {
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
  for (let i = 0; i < buf.length; i++) c = TABLE_CRC[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function u32(buf: Uint8Array, pos: number): number {
  return ((buf[pos] << 24) | (buf[pos + 1] << 16) | (buf[pos + 2] << 8) | buf[pos + 3]) >>> 0;
}

/** Décode un PNG en RVB+alpha (4 octets par pixel, non prémultiplié). */
export function lirePng(chemin: string): Image {
  const b = new Uint8Array(readFileSync(chemin));
  for (let i = 0; i < 8; i++) {
    if (b[i] !== SIGNATURE[i]) throw new Error("Ce n'est pas un PNG : " + chemin);
  }

  let pos = 8;
  let largeur = 0;
  let hauteur = 0;
  let profondeur = 0;
  let typeCouleur = -1;
  let entrelace = 0;
  const idat: Uint8Array[] = [];

  while (pos + 8 <= b.length) {
    const taille = u32(b, pos);
    const type = String.fromCharCode(b[pos + 4], b[pos + 5], b[pos + 6], b[pos + 7]);
    const debut = pos + 8;
    const fin = debut + taille;
    if (fin > b.length) throw new Error("PNG coupé : " + chemin);
    if (type === "IHDR") {
      largeur = u32(b, debut);
      hauteur = u32(b, debut + 4);
      profondeur = b[debut + 8];
      typeCouleur = b[debut + 9];
      entrelace = b[debut + 12];
    } else if (type === "IDAT") {
      idat.push(b.subarray(debut, fin));
    } else if (type === "IEND") {
      break;
    }
    pos = fin + 4; // longueur + type + données + CRC
  }

  if (!largeur || !hauteur) throw new Error("PNG sans en-tête lisible : " + chemin);
  if (profondeur !== 8) throw new Error("PNG " + profondeur + " bits : seul 8 bits est lu (" + chemin + ")");
  if (entrelace !== 0) throw new Error("PNG entrelacé : non lu (" + chemin + ")");

  const canaux = typeCouleur === 6 ? 4 : typeCouleur === 2 ? 3 : typeCouleur === 4 ? 2 : typeCouleur === 0 ? 1 : 0;
  if (!canaux) throw new Error("Type de couleur PNG " + typeCouleur + " non lu (" + chemin + ")");

  const unite = idat.reduce((n, u) => n + u.length, 0);
  const tout = new Uint8Array(unite);
  let o = 0;
  for (const u of idat) {
    tout.set(u, o);
    o += u.length;
  }
  const brut = new Uint8Array(inflateSync(tout));

  const parLigne = largeur * canaux;
  const attendu = (parLigne + 1) * hauteur;
  if (brut.length < attendu) throw new Error("Données PNG incomplètes : " + chemin);

  const pixels = new Uint8Array(largeur * hauteur * canaux);
  let precedent = new Uint8Array(parLigne);
  let p = 0;

  for (let y = 0; y < hauteur; y++) {
    const filtre = brut[p++];
    const ligne = brut.subarray(p, p + parLigne);
    p += parLigne;
    const sortie = new Uint8Array(parLigne);

    for (let i = 0; i < parLigne; i++) {
      const a = i >= canaux ? sortie[i - canaux] : 0;
      const bb = precedent[i];
      const c = i >= canaux ? precedent[i - canaux] : 0;
      let v = ligne[i];
      if (filtre === 1) v += a;
      else if (filtre === 2) v += bb;
      else if (filtre === 3) v += (a + bb) >> 1;
      else if (filtre === 4) {
        const est = a + bb - c;
        const da = Math.abs(est - a);
        const db = Math.abs(est - bb);
        const dc = Math.abs(est - c);
        v += da <= db && da <= dc ? a : db <= dc ? bb : c;
      } else if (filtre !== 0) throw new Error("Filtre PNG " + filtre + " inconnu");
      sortie[i] = v & 255;
    }
    sortie.forEach((v, i) => {
      pixels[y * parLigne + i] = v;
    });
    precedent = sortie;
  }

  const rgba = new Uint8Array(largeur * hauteur * 4);
  for (let i = 0, n = largeur * hauteur; i < n; i++) {
    const s = i * canaux;
    const d = i * 4;
    if (canaux === 4) {
      rgba[d] = pixels[s];
      rgba[d + 1] = pixels[s + 1];
      rgba[d + 2] = pixels[s + 2];
      rgba[d + 3] = pixels[s + 3];
    } else if (canaux === 3) {
      rgba[d] = pixels[s];
      rgba[d + 1] = pixels[s + 1];
      rgba[d + 2] = pixels[s + 2];
      rgba[d + 3] = 255;
    } else if (canaux === 2) {
      rgba[d] = rgba[d + 1] = rgba[d + 2] = pixels[s];
      rgba[d + 3] = pixels[s + 1];
    } else {
      rgba[d] = rgba[d + 1] = rgba[d + 2] = pixels[s];
      rgba[d + 3] = 255;
    }
  }

  return { largeur, hauteur, rgba };
}

function morceau(type: string, donnees: Uint8Array): Uint8Array {
  const out = new Uint8Array(12 + donnees.length);
  const vue = new DataView(out.buffer);
  vue.setUint32(0, donnees.length);
  for (let i = 0; i < 4; i++) out[4 + i] = type.charCodeAt(i);
  out.set(donnees, 8);
  const crc = crc32(out.subarray(4, 8 + donnees.length));
  vue.setUint32(8 + donnees.length, crc);
  return out;
}

/** Écrit un PNG RVB+alpha 8 bits. Sert aux images d'essai, pas au produit. */
export function ecrirePng(chemin: string, largeur: number, hauteur: number, rgba: Uint8Array): void {
  const parLigne = largeur * 4;
  const brut = new Uint8Array((parLigne + 1) * hauteur);
  for (let y = 0; y < hauteur; y++) {
    brut[y * (parLigne + 1)] = 0;
    brut.set(rgba.subarray(y * parLigne, (y + 1) * parLigne), y * (parLigne + 1) + 1);
  }

  const ihdr = new Uint8Array(13);
  const vue = new DataView(ihdr.buffer);
  vue.setUint32(0, largeur);
  vue.setUint32(4, hauteur);
  ihdr[8] = 8;
  ihdr[9] = 6;
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const morceaux = [
    new Uint8Array(SIGNATURE),
    morceau("IHDR", ihdr),
    morceau("IDAT", new Uint8Array(deflateSync(brut))),
    morceau("IEND", new Uint8Array(0)),
  ];
  const total = morceaux.reduce((n, m) => n + m.length, 0);
  const out = new Uint8Array(total);
  let o = 0;
  for (const m of morceaux) {
    out.set(m, o);
    o += m.length;
  }
  writeFileSync(chemin, out);
}
