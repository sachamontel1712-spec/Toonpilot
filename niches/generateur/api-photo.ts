/*
 * Réception d'une photo par le serveur local, avant tout enregistrement.
 *
 * Le navigateur vérifie déjà le poids et le format ; le serveur ne le croit pas
 * sur parole. Un fichier de plus de 20 Mo est refusé sans être lu en entier, un
 * fichier dont la signature n'est pas une image est refusé, et la réponse dit
 * en français quoi faire.
 *
 * Utilisation : serveur.ts monte cette route, les essais l'appellent avec une
 * Request construite à la main.
 */
export const POIDS_MAX = 20 * 1024 * 1024;

export const MESSAGES = {
  tropLourde: "Cette photo dépasse 20 Mo. Réduisez-la, ou choisissez une autre photo.",
  illisible: "Ce fichier n'est pas une photo lisible. Choisissez un JPEG, un PNG ou un WebP.",
  methode: "Seul un envoi de photo est accepté ici.",
};

const JSON_ENTETE = { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" };

function refus(message: string, statut: number) {
  return new Response(JSON.stringify({ ok: false, message }), { status: statut, headers: JSON_ENTETE });
}

/* La signature du fichier, pas son nom : un .jpg renommé reste refusé. */
export function typePhoto(o: Uint8Array): string {
  const b = o;
  if (b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "image/jpeg";
  if (b.length >= 8 && b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return "image/png";
  if (
    b.length >= 12 &&
    b[0] === 0x52 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x46 &&
    b[8] === 0x57 && b[9] === 0x45 && b[10] === 0x42 && b[11] === 0x50
  ) {
    return "image/webp";
  }
  /* HEIC et HEIF : boîte « ftyp » puis la marque, entre 8 et 12. */
  if (b.length >= 12 && b[4] === 0x66 && b[5] === 0x74 && b[6] === 0x79 && b[7] === 0x70) {
    const marque = String.fromCharCode(b[8], b[9], b[10], b[11]).toLowerCase();
    if (["heic", "heix", "hevc", "hevx", "mif1", "msf1", "avif"].includes(marque)) return "image/" + marque;
  }
  return "";
}

export async function reponsePhoto(req: Request): Promise<Response> {
  if (req.method !== "POST") return refus(MESSAGES.methode, 405);

  /* L'annonce du client suffit pour refuser sans lire : c'est la limite dure. */
  const annonce = Number(req.headers.get("content-length") || 0);
  if (annonce > POIDS_MAX) return refus(MESSAGES.tropLourde, 413);

  let octets: Uint8Array;
  try {
    octets = new Uint8Array(await req.arrayBuffer());
  } catch {
    return refus(MESSAGES.illisible, 400);
  }
  if (octets.byteLength > POIDS_MAX) return refus(MESSAGES.tropLourde, 413);
  if (!octets.byteLength) return refus(MESSAGES.illisible, 400);

  const type = typePhoto(octets);
  if (!type) return refus(MESSAGES.illisible, 415);

  return new Response(JSON.stringify({ ok: true, octets: octets.byteLength, type }), {
    status: 200,
    headers: JSON_ENTETE,
  });
}
