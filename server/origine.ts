/**
 * La règle d'origine des requêtes qui modifient quelque chose.
 *
 * Un site ouvert dans le navigateur peut envoyer un POST vers 127.0.0.1 : sans
 * contrôle, il déclencherait un enregistrement, un import ou une création.
 * Chrome ne bloque pas ces envois, Firefox non plus depuis peu. On vérifie donc
 * deux choses, dans cet ordre :
 *
 * 1. L'Origin (ou, à défaut, le Referer) a le même hôte que l'en-tête Host.
 * 2. Cet hôte est connu du processus : 127.0.0.1:port, localhost:port, ou
 *    l'adresse du tunnel que l'app a elle-même ouvert. Jamais une adresse
 *    annoncée par la requête, jamais un joker.
 *
 * Origin « null », Origin absent et hôte inconnu sont refusés. Le tunnel ne
 * contourne rien : sa session par code reste exigée ailleurs.
 */

export type MotifRefus = "origine-nulle" | "origine-absente" | "hote-different" | "hote-inconnu";

export type Verdict = { ok: true } | { ok: false; motif: MotifRefus; attendu: string };

export type OptionsOrigine = {
  port: number;
  /** L'adresse du tunnel ouverte par ce processus, ou une chaîne vide. */
  adresseTunnel?: string;
};

/** Une méthode qui ne modifie rien se contente de la règle de session. */
export function estEcriture(methode: string): boolean {
  const m = (methode || "").toUpperCase();
  return m === "POST" || m === "PUT" || m === "PATCH" || m === "DELETE";
}

/** L'hôte d'une adresse de tunnel : « x.trycloudflare.com », sans port. */
export function hoteDuTunnel(adresse: string | undefined): string {
  if (!adresse) return "";
  try {
    return new URL(adresse).host.toLowerCase();
  } catch {
    return "";
  }
}

/** Les hôtes que ce processus accepte, dits en clair pour le message d'erreur. */
export function hotesConnus(options: OptionsOrigine): string[] {
  const { port } = options;
  const liste = [`127.0.0.1:${port}`, `localhost:${port}`];
  const tunnel = hoteDuTunnel(options.adresseTunnel);
  if (tunnel) liste.push(tunnel);
  return liste;
}

export function hoteConnu(hote: string, options: OptionsOrigine): boolean {
  const h = (hote || "").toLowerCase();
  if (!h) return false;
  const tunnel = hoteDuTunnel(options.adresseTunnel);
  if (tunnel && (h === tunnel || h === `${tunnel}:443`)) return true;
  return h === `127.0.0.1:${options.port}` || h === `localhost:${options.port}`;
}

/** L'adresse à rappeler dans le message : le PC d'abord, le tunnel ensuite. */
export function adresseAttendue(options: OptionsOrigine): string {
  const locale = `http://127.0.0.1:${options.port}`;
  const tunnel = options.adresseTunnel ? String(options.adresseTunnel) : "";
  return tunnel ? `${locale} ou ${tunnel}` : locale;
}

/**
 * L'origine déclarée : Origin d'abord, Referer ensuite. « null » (iframe
 * opaque, page locale) est traité comme une absence, et refusé.
 */
export function origineDeclaree(entetes: Headers): { origine: string; nulle: boolean } {
  const brute = entetes.get("origin");
  if (brute !== null) {
    const o = brute.trim();
    if (!o || o.toLowerCase() === "null") return { origine: "", nulle: true };
    return { origine: o, nulle: false };
  }
  const referer = entetes.get("referer");
  if (referer) {
    try {
      const u = new URL(referer);
      return { origine: `${u.protocol}//${u.host}`, nulle: false };
    } catch {
      return { origine: "", nulle: false };
    }
  }
  return { origine: "", nulle: false };
}

export function verdictEcriture(entetes: Headers, options: OptionsOrigine): Verdict {
  const attendu = adresseAttendue(options);
  const { origine, nulle } = origineDeclaree(entetes);
  if (nulle) return { ok: false, motif: "origine-nulle", attendu };
  if (!origine) return { ok: false, motif: "origine-absente", attendu };

  const hote = (entetes.get("host") || "").trim().toLowerCase();
  if (!hote) return { ok: false, motif: "hote-different", attendu };

  let hoteOrigine = "";
  try {
    hoteOrigine = new URL(origine).host.toLowerCase();
  } catch {
    return { ok: false, motif: "origine-absente", attendu };
  }
  if (hoteOrigine !== hote) return { ok: false, motif: "hote-different", attendu };
  if (!hoteConnu(hote, options)) return { ok: false, motif: "hote-inconnu", attendu };
  return { ok: true };
}

const PHRASES: Record<MotifRefus, string> = {
  "origine-nulle": "origine nulle",
  "origine-absente": "origine absente",
  "hote-different": "hôte de l'origine différent de l'hôte de la requête",
  "hote-inconnu": "hôte inconnu de cette application",
};

/** Le message d'erreur : l'adresse non autorisée et l'adresse attendue. */
export function messageRefus(motif: MotifRefus, attendu: string): string {
  return `Adresse non autorisée (${PHRASES[motif]}). Adresse attendue : ${attendu}.`;
}
