/*
 * Les deux routes du pré-remplissage, écrites une seule fois.
 *
 * Cette page sert deux serveurs :
 *   - niches/generateur/serveur.ts (le serveur de dev du générateur) ;
 *   - server/index.ts (l'app Montaj, sur 4399), qui sert aussi la page à
 *     /niches/pre-remplissage. Une seule adresse à retenir : 4399.
 *
 * Un serveur appelle ces fonctions, jamais le navigateur : c'est le seul moyen
 * de poser l'en-tête « Montaj/1.0 ». Aucun autre appel ne sort d'ici.
 *
 * Variables d'essai : MONTAJ_API et MONTAJ_OSM remplacent les deux sources par
 * un faux registre. En production, elles sont absentes.
 */
import R from "./recherche.js";

/* Une recherche identique ne repart pas sur le réseau pendant sept jours.
   Le cache ne garde que les candidats, pas la réponse brute. */
const memoire: Record<string, unknown> = {};
const cache = {
  lire: (cle: string) => (memoire[cle] as never) || null,
  ecrire: (cle: string, valeur: unknown) => {
    memoire[cle] = valeur;
  },
};

type Env = Record<string, string | undefined>;

const json = (corps: unknown) =>
  new Response(JSON.stringify(corps), {
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" },
  });

/** /api/recherche : un nom, une commune au plus -> jusqu'à 10 candidats. */
export async function reponseRecherche(url: URL, env: Env = process.env): Promise<Response> {
  const nom = (url.searchParams.get("nom") || "").trim();
  const ville = (url.searchParams.get("ville") || "").trim();
  const res = await R.chercher({
    nom,
    ville,
    cache,
    baseApi: env.MONTAJ_API || undefined,
    baseNominatim: env.MONTAJ_OSM || undefined,
  });
  return json(res);
}

/** /api/fiche : le candidat choisi -> les sept champs, et ce qui manque. */
export async function reponseFiche(url: URL, env: Env = process.env): Promise<Response> {
  const candidat = {
    siren: url.searchParams.get("siren") || "",
    nom: url.searchParams.get("nom") || "",
    adresse: url.searchParams.get("adresse") || "",
    codePostal: url.searchParams.get("codePostal") || "",
    commune: url.searchParams.get("commune") || "",
    siret: url.searchParams.get("siret") || "",
    code: url.searchParams.get("code") || "",
    activite: url.searchParams.get("activite") || "",
    activiteTraduite: url.searchParams.get("activiteTraduite") === "1",
  };
  const res = await R.preparer({
    candidat,
    baseApi: env.MONTAJ_API || undefined,
    baseNominatim: env.MONTAJ_OSM || undefined,
  });
  return json(res);
}

export default { reponseRecherche, reponseFiche, cache };
