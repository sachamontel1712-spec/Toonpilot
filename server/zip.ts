/**
 * Une archive ZIP, écrite sans dépendance : les fichiers du site partent d'un
 * seul bloc vers le navigateur, du téléphone comme du PC.
 *
 * Les noms gardent leur dossier (« photos/p_1.jpg »), les octets partent en
 * deflate quand il fait gagner de la place, sinon tels quels.
 */
import { deflateRawSync } from "node:zlib";

export type Entree = { nom: string; octets: Uint8Array };

const table = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

function crc32(octets: Uint8Array): number {
  let crc = 0xffffffff;
  for (let i = 0; i < octets.length; i++) crc = table[(crc ^ octets[i]) & 0xff] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

/** L'heure du ZIP : toujours la même, pour que deux archives identiques le soient. */
const DATE = { heure: 0, minute: 0, seconde: 0, jour: 1, mois: 1, annee: 2024 };

function dosDate(): number {
  return ((DATE.annee - 1980) << 9) | (DATE.mois << 5) | DATE.jour;
}
function dosHeure(): number {
  return (DATE.heure << 11) | (DATE.minute << 5) | (DATE.seconde >> 1);
}

/** Taille compressée, méthode 8 (deflate) ou 0 (brut). */
function compresser(octets: Uint8Array): { donnees: Uint8Array; methode: number } {
  if (!octets.length) return { donnees: octets, methode: 0 };
  const compresse = new Uint8Array(deflateRawSync(octets));
  /* Sur un fichier déjà compressé, deflate grossit : on garde l'original. */
  if (compresse.length >= octets.length) return { donnees: octets, methode: 0 };
  return { donnees: compresse, methode: 8 };
}

/** Les entrées, dans l'ordre donné, deviennent une archive ZIP. */
export function zip(entrees: Entree[]): Uint8Array {
  const morceaux: Uint8Array[] = [];
  const central: Uint8Array[] = [];
  let position = 0;

  for (const entree of entrees) {
    const nom = new TextEncoder().encode(entree.nom);
    const { donnees, methode } = compresser(entree.octets);
    const crc = crc32(entree.octets);

    const local = new Uint8Array(30 + nom.length);
    const lv = new DataView(local.buffer);
    lv.setUint32(0, 0x04034b50, true);
    lv.setUint16(4, 20, true);
    lv.setUint16(6, 0x0800, true); /* noms en UTF-8 */
    lv.setUint16(8, methode, true);
    lv.setUint16(10, dosHeure(), true);
    lv.setUint16(12, dosDate(), true);
    lv.setUint32(14, crc, true);
    lv.setUint32(18, donnees.length, true);
    lv.setUint32(22, entree.octets.length, true);
    lv.setUint16(26, nom.length, true);
    lv.setUint16(28, 0, true);
    local.set(nom, 30);

    const fiche = new Uint8Array(46 + nom.length);
    const fv = new DataView(fiche.buffer);
    fv.setUint32(0, 0x02014b50, true);
    fv.setUint16(4, 20, true);
    fv.setUint16(6, 20, true);
    fv.setUint16(8, 0x0800, true);
    fv.setUint16(10, methode, true);
    fv.setUint16(12, dosHeure(), true);
    fv.setUint16(14, dosDate(), true);
    fv.setUint32(16, crc, true);
    fv.setUint32(20, donnees.length, true);
    fv.setUint32(24, entree.octets.length, true);
    fv.setUint16(28, nom.length, true);
    fv.setUint32(42, position, true);
    fiche.set(nom, 46);

    morceaux.push(local, donnees);
    central.push(fiche);
    position += local.length + donnees.length;
  }

  const tailleCentral = central.reduce((s, c) => s + c.length, 0);
  const fin = new Uint8Array(22);
  const f = new DataView(fin.buffer);
  f.setUint32(0, 0x06054b50, true);
  f.setUint16(8, entrees.length, true);
  f.setUint16(10, entrees.length, true);
  f.setUint32(12, tailleCentral, true);
  f.setUint32(16, position, true);

  const total = position + tailleCentral + 22;
  const sortie = new Uint8Array(total);
  let ou = 0;
  for (const m of morceaux) {
    sortie.set(m, ou);
    ou += m.length;
  }
  for (const c of central) {
    sortie.set(c, ou);
    ou += c.length;
  }
  sortie.set(fin, ou);
  return sortie;
}

/** Le nom de l'archive : « site-boulangerie-de-l-essai.zip », sans accent. */
export function nomArchive(nom: string): string {
  const sansAccent = String(nom || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
  const simple = sansAccent
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 50)
    .replace(/-+$/g, "");
  return "site-" + (simple || "commerce") + ".zip";
}
