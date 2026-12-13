// Durée réelle d'une piste audio, lue dans l'en-tête du fichier MP3.
// Le navigateur ne sait pas décoder ces pistes : la mesure se fait ici.
// Résultat mis en cache par fichier (taille + date de modification).

const DEBITS = [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320];
const cache = new Map<string, { taille: number; mtime: number; duree: number }>();

export function dureeMp3(buf: Uint8Array): number {
  let offset = 0;
  if (buf[0] === 0x49 && buf[1] === 0x44 && buf[2] === 0x33) {
    offset = 10 + (((buf[6] & 127) << 21) | ((buf[7] & 127) << 14) | ((buf[8] & 127) << 7) | (buf[9] & 127));
  }
  for (let j = offset; j < offset + 200000 && j < buf.length - 4; j++) {
    if (buf[j] === 0xff && (buf[j + 1] & 0xe0) === 0xe0) {
      const idx = (buf[j + 2] >> 4) & 0x0f;
      if (idx && idx !== 15) return ((buf.length - offset) * 8) / (DEBITS[idx] * 1000);
    }
  }
  return 0;
}

export async function dureeFichier(nom: string): Promise<number> {
  if (!/^[A-Za-z0-9._-]+\.mp3$/.test(nom)) return 0;
  const chemin = `data/media/${nom}`;
  const f = Bun.file(chemin);
  if (!(await f.exists())) return 0;
  const taille = f.size;
  const mtime = (await f.stat()).mtimeMs;
  const c = cache.get(nom);
  if (c && c.taille === taille && c.mtime === mtime) return c.duree;
  const duree = dureeMp3(new Uint8Array(await f.arrayBuffer()));
  cache.set(nom, { taille, mtime, duree });
  return duree;
}

/** Renvoie { nom: durée } ; 0 quand la durée est introuvable. */
export async function durationsDemandees(liste: string): Promise<Record<string, number>> {
  const noms = liste.split(",").map((s) => s.trim()).filter(Boolean).slice(0, 200);
  const out: Record<string, number> = {};
  for (const n of noms) out[n] = +(await dureeFichier(n)).toFixed(3);
  return out;
}
