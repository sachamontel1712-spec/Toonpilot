/**
 * Le code d'accès de Montaj quand l'app passe par un lien public.
 *
 * Rien n'est écrit sur le disque : le code vit en mémoire et meurt avec le
 * serveur. Une session dure deux heures, se révoque, et trois codes faux
 * d'affilée bloquent l'adresse une minute. Aucun code dans l'URL, seulement
 * dans un cookie httpOnly.
 *
 * Le temps et le hasard sont injectables : les essais n'attendent pas deux
 * heures et ne dépendent pas du vrai hasard.
 */

export const DUREE_SESSION_MS = 2 * 60 * 60 * 1000;
export const BLOCAGE_MS = 60 * 1000;
export const MAX_ESSAIS = 3;
export const COOKIE = "montaj_acces";

/** Ce qui ne demande jamais le code : la page d'entrée et son envoi. */
const LIBRES = new Set(["/entree", "/entree/", "/api/entree", "/favicon.ico"]);

export function cheminLibre(chemin: string): boolean {
  return LIBRES.has(chemin);
}

/** Six chiffres, zéros de tête compris. */
export function tirerCode(hasard: () => number = Math.random): string {
  const n = Math.floor(hasard() * 1_000_000) % 1_000_000;
  return String(n).padStart(6, "0");
}

export function codeBienForme(saisie: unknown): boolean {
  return typeof saisie === "string" && /^\d{6}$/.test(saisie.trim());
}

export type Session = { jeton: string; expire: number; parLien: boolean };

export type Essai =
  | { ok: true; session: Session }
  | { ok: false; motif: "forme" | "faux" | "bloque"; essaisRestants?: number; bloqueJusqua?: number };

export class Guichet {
  private sessions = new Map<string, Session>();
  private essais = new Map<string, { n: number; bloqueJusqua: number }>();
  private codeCourant: string;

  constructor(
    private options: {
      code?: string;
      hasard?: () => number;
      maintenant?: () => number;
      jeton?: () => string;
    } = {}
  ) {
    this.codeCourant = options.code ?? tirerCode(options.hasard);
  }

  private get maintenant(): number {
    return this.options.maintenant ? this.options.maintenant() : Date.now();
  }

  get code(): string {
    return this.codeCourant;
  }

  /** Un nouvel essai, avec l'adresse d'où il vient. */
  essayer(saisie: unknown, adresse: string): Essai {
    const maintenant = this.maintenant;
    const etat = this.essais.get(adresse);
    if (etat && etat.bloqueJusqua > maintenant) {
      return { ok: false, motif: "bloque", bloqueJusqua: etat.bloqueJusqua };
    }
    if (!codeBienForme(saisie)) {
      this.compterEchec(adresse, maintenant);
      return { ok: false, motif: "forme" };
    }
    if (String(saisie).trim() !== this.codeCourant) {
      const restants = this.compterEchec(adresse, maintenant);
      return restants === undefined
        ? { ok: false, motif: "bloque", bloqueJusqua: (this.essais.get(adresse) || {}).bloqueJusqua }
        : { ok: false, motif: "faux", essaisRestants: restants };
    }
    this.essais.delete(adresse);
    return { ok: true, session: this.ouvrirSession(false) };
  }

  private compterEchec(adresse: string, maintenant: number): number | undefined {
    const etat = this.essais.get(adresse) || { n: 0, bloqueJusqua: 0 };
    etat.n += 1;
    if (etat.n >= MAX_ESSAIS) {
      etat.bloqueJusqua = maintenant + BLOCAGE_MS;
      etat.n = 0;
      this.essais.set(adresse, etat);
      return undefined;
    }
    this.essais.set(adresse, etat);
    return MAX_ESSAIS - etat.n;
  }

  ouvrirSession(parLien = false): Session {
    const jeton = this.options.jeton ? this.options.jeton() : crypto.randomUUID().replace(/-/g, "");
    const session = { jeton, expire: this.maintenant + DUREE_SESSION_MS, parLien };
    this.sessions.set(jeton, session);
    return session;
  }

  session(jeton: string | null | undefined): Session | null {
    if (!jeton) return null;
    const s = this.sessions.get(jeton);
    if (!s) return null;
    if (s.expire <= this.maintenant) {
      this.sessions.delete(jeton);
      return null;
    }
    return s;
  }

  fermer(jeton: string | null | undefined): boolean {
    if (!jeton) return false;
    return this.sessions.delete(jeton);
  }

  /**
   * Un nouveau code : l'ancien ne vaut plus, et les sessions ouvertes tombent.
   * Les appareils déjà connectés devront ressaisir le nouveau.
   */
  regenerer(): { code: string; fermees: number } {
    this.codeCourant = tirerCode(this.options.hasard);
    const fermees = this.sessions.size;
    this.sessions.clear();
    this.essais.clear();
    return { code: this.codeCourant, fermees };
  }

  /** Le nombre de sessions ouvertes : sert aux essais et au diagnostic. */
  get ouvertes(): number {
    return this.sessions.size;
  }
}

/** Lit un cookie dans l'en-tête Cookie, sans dépendance. */
export function lireCookie(entete: string | null, nom: string = COOKIE): string | null {
  if (!entete) return null;
  for (const morceau of entete.split(";")) {
    const i = morceau.indexOf("=");
    if (i < 0) continue;
    if (morceau.slice(0, i).trim() === nom) return decodeURIComponent(morceau.slice(i + 1).trim());
  }
  return null;
}

/** Le cookie de session : httpOnly, SameSite=Strict, deux heures. */
export function cookieSession(jeton: string, secure: boolean): string {
  const parts = [
    `${COOKIE}=${encodeURIComponent(jeton)}`,
    "Path=/",
    `Max-Age=${Math.floor(DUREE_SESSION_MS / 1000)}`,
    "HttpOnly",
    "SameSite=Strict",
  ];
  if (secure) parts.push("Secure");
  return parts.join("; ");
}

export function cookieEfface(secure: boolean): string {
  const parts = [`${COOKIE}=`, "Path=/", "Max-Age=0", "HttpOnly", "SameSite=Strict"];
  if (secure) parts.push("Secure");
  return parts.join("; ");
}

/** Le lien vient-il du tunnel, et non du PC ? */
export function vientDuLien(req: Request): boolean {
  const h = req.headers;
  if (h.get("cf-connecting-ip") || h.get("cf-ray")) return true;
  if ((h.get("x-forwarded-proto") || "").includes("https")) return true;
  return false;
}

/**
 * La connexion vient-elle du PC lui-même ?
 *
 * Trois conditions, toutes nécessaires : l'adresse du pair est la boucle
 * locale, l'en-tête Host désigne cette machine, et aucun en-tête de proxy
 * (Cloudflare, X-Forwarded-*) n'est présent. Une requête du tunnel ne peut donc
 * jamais se faire passer pour le PC, même en forgeant Host.
 */
export function estLocal(req: Request, port: number, ip: string): boolean {
  const h = req.headers;
  if (h.get("cf-connecting-ip") || h.get("cf-ray") || h.get("x-forwarded-for")) return false;
  if (h.get("x-forwarded-proto") || h.get("x-forwarded-host")) return false;
  const pair = (ip || "").toLowerCase();
  const boucle = pair === "127.0.0.1" || pair === "::1" || pair === "::ffff:127.0.0.1";
  if (!boucle) return false;
  const hote = (h.get("host") || "").trim().toLowerCase();
  return hote === `127.0.0.1:${port}` || hote === `localhost:${port}`;
}

export function estHttps(req: Request): boolean {
  const proto = req.headers.get("x-forwarded-proto") || "";
  if (proto.includes("https")) return true;
  try {
    return new URL(req.url).protocol === "https:";
  } catch {
    return false;
  }
}

/** Les en-têtes posés sur toutes les réponses, y compris la page d'entrée. */
export function entetesSur(): Record<string, string> {
  return {
    "X-Robots-Tag": "noindex, nofollow",
    "Cache-Control": "no-store, max-age=0",
    "Referrer-Policy": "no-referrer",
    "X-Content-Type-Options": "nosniff",
  };
}
