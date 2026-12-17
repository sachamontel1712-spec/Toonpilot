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
 * Les deux routes réseau (/api/recherche, /api/fiche) sont écrites une seule
 * fois, dans api-publique.ts : l'app Montaj sur 4399 sert les mêmes, avec la même
 * page à /niches/pre-remplissage. Ce fichier n'ajoute que la distribution des
 * fichiers du générateur.
 *
 * Utilisation : bun run niches/generateur/serveur.ts
 * Variables d'essai (jamais en production) : MONTAJ_API, MONTAJ_OSM, PORT.
 */
import { join, normalize, dirname, extname, resolve } from "node:path";
import { reponseRecherche, reponseFiche } from "./api-publique.ts";
import { reponsePhoto } from "./api-photo.ts";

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

const serveur = Bun.serve({
  hostname: HOTE,
  port: PORT,
  async fetch(req) {
    const u = new URL(req.url);

    /* Une seule porte vers le réseau : celle du module partagé. */
    if (u.pathname === "/api/recherche") {
      if (req.method !== "GET") return new Response("méthode", { status: 405 });
      return reponseRecherche(u, process.env);
    }

    /* Le candidat choisi -> les sept champs. Aucune requête à l'API ici : on
       reprend les valeurs déjà reçues ; Nominatim seulement si l'adresse
       manque, et alors le serveur le fait une fois. */
    if (u.pathname === "/api/fiche") {
      if (req.method !== "GET") return new Response("méthode", { status: 405 });
      return reponseFiche(u, process.env);
    }

    /* Une photo arrive ici avant tout enregistrement : le poids et la
       signature sont vérifiés par le serveur, pas seulement par le navigateur. */
    if (u.pathname === "/api/photo") return reponsePhoto(req);

    /* Page de contrôle locale : servie à /controle/, avec ses scripts
       ../generateur/ qui retombent sur les fichiers du générateur. */
    if (u.pathname === "/controle") {
      return new Response(null, { status: 302, headers: { Location: "/controle/" } });
    }
    if (u.pathname === "/controle/" || u.pathname === "/controle/index.html") {
      const pageControle = resolve(join(ICI, "..", "controle", "index.html"));
      const fichierPage = Bun.file(pageControle);
      if (!(await fichierPage.exists())) return new Response("absente", { status: 404 });
      return new Response(fichierPage, {
        headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" },
      });
    }

    /* Fichiers du générateur, et rien d'autre : pas de dossier parent. */
    const cheminDemande = u.pathname.startsWith("/generateur/")
      ? "/" + u.pathname.slice("/generateur/".length)
      : u.pathname;
    const demande = cheminDemande === "/" ? "/index.html" : cheminDemande;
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
