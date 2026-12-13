/*
 * Petit serveur local du générateur — Montaj / outil « Niches ».
 *
 * Deux raisons d'exister :
 *  1. servir index.html en http://127.0.0.1:4173/ (le double-clic reste possible) ;
 *  2. faire partir la requête à l'API Recherche d'entreprises du serveur, pas du
 *     navigateur : un navigateur interdit de changer User-Agent, un serveur non.
 *     La requête porte donc « Montaj/1.0 », comme le demande le document des
 *     sources, et aucune origine `file://` n'est en jeu.
 *
 * Deux routes réseau, pas une de plus : /api/recherche (un nom -> des candidats)
 * et /api/fiche (un candidat -> les sept champs). Elles appellent recherche.js
 * tel quel, avec son délai d'une seconde et son cache. Aucun autre appel ne sort.
 *
 * Utilisation : bun run niches/generateur/serveur.ts
 * Variables d'essai (jamais en production) : MONTAJ_API, MONTAJ_OSM, PORT.
 */
import { join, normalize, dirname, extname, resolve } from "node:path";
import R from "./recherche.js";

const ICI = dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1"));
const RACINE = resolve(ICI).toLowerCase();
const PORT = Number(process.env.PORT || 4173);
const HOTE = "127.0.0.1";
const TYPES: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".png": "image/png",
  ".svg": "image/svg+xml",
};

/* Le cache du module vit dans localStorage en navigateur : ici, en mémoire. */
const memoire: Record<string, unknown> = {};
const cache = {
  lire: (cle: string) => (memoire[cle] as never) || null,
  ecrire: (cle: string, valeur: unknown) => {
    memoire[cle] = valeur;
  },
};

const serveur = Bun.serve({
  hostname: HOTE,
  port: PORT,
  async fetch(req) {
    const u = new URL(req.url);

    if (u.pathname === "/api/recherche") {
      if (req.method !== "GET") return new Response("méthode", { status: 405 });
      const nom = (u.searchParams.get("nom") || "").trim();
      const ville = (u.searchParams.get("ville") || "").trim();
      const res = await R.chercher({
        nom,
        ville,
        cache,
        baseApi: process.env.MONTAJ_API || undefined,
        baseNominatim: process.env.MONTAJ_OSM || undefined,
      });
      return new Response(JSON.stringify(res), {
        headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" },
      });
    }

    /* Le candidat choisi -> les sept champs. Aucune requête à l'API ici : on
       reprend les valeurs déjà reçues ; Nominatim seulement si l'adresse
       manque, et alors le serveur le fait une fois. */
    if (u.pathname === "/api/fiche") {
      if (req.method !== "GET") return new Response("méthode", { status: 405 });
      const c = {
        siren: u.searchParams.get("siren") || "",
        nom: u.searchParams.get("nom") || "",
        adresse: u.searchParams.get("adresse") || "",
        codePostal: u.searchParams.get("codePostal") || "",
        commune: u.searchParams.get("commune") || "",
        siret: u.searchParams.get("siret") || "",
        code: u.searchParams.get("code") || "",
        activite: u.searchParams.get("activite") || "",
        activiteTraduite: u.searchParams.get("activiteTraduite") === "1",
      };
      const res = await R.preparer({
        candidat: c,
        baseApi: process.env.MONTAJ_API || undefined,
        baseNominatim: process.env.MONTAJ_OSM || undefined,
      });
      return new Response(JSON.stringify(res), {
        headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" },
      });
    }

    /* Fichiers du générateur, et rien d'autre : pas de dossier parent. */
    const demande = u.pathname === "/" ? "/index.html" : u.pathname;
    const chemin = normalize(join(ICI, decodeURIComponent(demande)));
    /* resolve + minuscules : Windows mélange / et \ dans ses chemins. */
    if (!resolve(chemin).toLowerCase().startsWith(RACINE)) return new Response("hors du dossier", { status: 403 });
    const fichier = Bun.file(chemin);
    if (!(await fichier.exists())) return new Response("absente", { status: 404 });
    return new Response(fichier, {
      headers: { "content-type": TYPES[extname(chemin)] || "application/octet-stream", "cache-control": "no-store" },
    });
  },
});

console.log(`${HOTE}:${serveur.port} — /api/recherche part du serveur (User-Agent Montaj/1.0).`);
