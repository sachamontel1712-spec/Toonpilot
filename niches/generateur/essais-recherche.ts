/*
 * Essais du pré-remplissage, sans aucun appel réel.
 *
 * Un faux serveur écoute sur 127.0.0.1 et joue l'API Recherche d'entreprises et
 * Nominatim : cas normal, non diffusible, opposition commerciale, entreprise
 * cessée, aucun résultat, 429, adresse manquante, cache, délai.
 *
 * Utilisation : bun run niches/generateur/essais-recherche.ts
 */
const R = require("./recherche.js");

let controles = 0;
let echecs = 0;
function ajouter(id: string, ok: boolean, preuve = "") {
  controles += 1;
  if (!ok) echecs += 1;
  console.log(`  ${ok ? "ok  " : "RATÉ"} ${id}${preuve ? " — " + preuve : ""}`);
}

/* ---------------------------------------------------------------- fixtures */
const entreprise = (o: any = {}) => ({
  siren: "123456789",
  nom_complet: "boulangerie des quatre coins",
  nom_raison_sociale: "BOULANGERIE DES QUATRE COINS",
  etat_administratif: "A",
  statut_diffusion: "O",
  opposition_diffusion_commerciale: false,
  dirigeants: [{ nom: "Dupont", prenoms: "Jeanne", date_de_naissance: "1980-04", qualite: "Gérante" }],
  finances: { annee_existence1: { ca: 1, resultat_net: 2 } },
  siege: {
    siret: "12345678900012",
    adresse: "12 RUE DES TANNEURS 44190 CLISSON",
    code_postal: "44190",
    commune: "44043",
    statut_diffusion_etablissement: "O",
    coordonnees: "47.0864,-1.2810",
  },
  ...o,
});

type Cas = { api: any; osm?: any; statutApi?: number; statutOsm?: number };
let cas: Cas = { api: { results: [entreprise()] } };
let compteur = { api: 0, osm: 0 };
let derniersEntetes: any = {};
let dernieresUrl: string[] = [];

const serveur = Bun.serve({
  port: 0,
  hostname: "127.0.0.1",
  fetch(req) {
    const u = new URL(req.url);
    dernieresUrl.push(req.url);
    if (u.pathname.startsWith("/search")) {
      compteur.api += 1;
      derniersEntetes = Object.fromEntries(req.headers);
      return new Response(JSON.stringify(cas.api), {
        status: cas.statutApi || 200,
        headers: { "content-type": "application/json" },
      });
    }
    if (u.pathname.startsWith("/nominatim")) {
      compteur.osm += 1;
      return new Response(JSON.stringify(cas.osm || []), {
        status: cas.statutOsm || 200,
        headers: { "content-type": "application/json" },
      });
    }
    return new Response("non", { status: 404 });
  },
});

const baseApi = `http://127.0.0.1:${serveur.port}`;
const baseOsm = `http://127.0.0.1:${serveur.port}/nominatim`;
const neuf = () => {
  const m: Record<string, any> = {};
  return { lire: (k: string) => m[k] || null, ecrire: (k: string, v: any) => (m[k] = v), _m: m };
};
const appeler = async (o: any = {}) => {
  compteur = { api: 0, osm: 0 };
  cas = { api: { results: [entreprise()] } };
  return R.chercher({ nom: "Boulangerie des Quatre Coins", ville: "Clisson", fetch, baseApi, baseNominatim: baseOsm, delaiMs: 0, cache: neuf(), ...o });
};

/* ------------------------------------------------------------------ URL */
const uAPI = R.urlAPI("Boulangerie des Quatre Coins", "Clisson");
ajouter("l'URL API vise /search", uAPI.indexOf("/search?") > 0);
ajouter("l'URL API porte le nom et la commune", uAPI.indexOf("q=Boulangerie%20des%20Quatre%20Coins%20Clisson") > 0);
ajouter("l'URL API demande minimal + siege, pas dirigeants", uAPI.indexOf("minimal=true") > 0 && uAPI.indexOf("include=siege") > 0 && uAPI.indexOf("dirigeants") < 0);
ajouter("l'URL API plafonne à 5 résultats", uAPI.indexOf("per_page=5") > 0);
const uOsm = R.urlNominatim("Frangins", "Clisson");
ajouter("l'URL Nominatim demande jsonv2 et l'adresse", uOsm.indexOf("format=jsonv2") > 0 && uOsm.indexOf("addressdetails=1") > 0 && uOsm.indexOf("limit=1") > 0);

/* --------------------------------------------------------- découpe adresse */
const d1 = R.decouperAdresse("12 RUE DES TANNEURS 44190 CLISSON");
ajouter("adresse découpée : rue, code, ville", d1.rue === "12 RUE DES TANNEURS" && d1.codePostal === "44190" && d1.ville === "CLISSON");
const d2 = R.decouperAdresse("2 PLACE DU MARCHE 44000 NANTES CEDEX 1");
ajouter("le CEDEX ne reste pas dans la ville", d2.ville === "NANTES");
const d3 = R.decouperAdresse("44190 CLISSON");
ajouter("une adresse sans rue garde le code et la ville", d3.rue === "" && d3.ville === "CLISSON");
const d4 = R.decouperAdresse("");
ajouter("une adresse vide reste vide", d4.rue === "" && d4.ville === "");

/* ---------------------------------------------------------------- choix */
const c1 = R.choisir([entreprise()], "Boulangerie des Quatre Coins", "Clisson");
ajouter("un nom et une commune qui collent : retenu", c1.entreprise && c1.entreprise.siren === "123456789");
const c2 = R.choisir([], "Frangins", "Clisson");
ajouter("aucun résultat : refus « aucun »", c2.refus === "aucun");
const c3 = R.choisir([entreprise({ statut_diffusion: "P" })], "Boulangerie des Quatre Coins", "Clisson");
ajouter("statut de diffusion P : refus", c3.refus === "non_diffusable");
const c4 = R.choisir([entreprise({ siege: { ...entreprise().siege, statut_diffusion_etablissement: "P" } })], "Boulangerie des Quatre Coins", "Clisson");
ajouter("établissement non diffusible : refus", c4.refus === "non_diffusable");
const c5 = R.choisir([entreprise()], "Boulangerie des Quatre Coins", "Vertou");
ajouter("le même nom dans une autre commune : refus", c5.refus === "ambigu");
const c6 = R.choisir([entreprise()], "Poissonnerie du Port", "Clisson");
ajouter("un nom qui ne ressemble pas : refus", c6.refus === "ambigu");

/* ---------------------------------------------------------- propositions */
const p1 = R.propositions(entreprise(), "2026-12-13", baseApi);
const ids = p1.map((p: any) => p.id).sort().join(",");
ajouter("sept champs utiles, liste blanche", ids === "adresse,codePostal,m_rcs,m_siege,m_siret,nom,ville", ids);
ajouter("le nom garde sa casse d'origine, première lettre en capitale", p1.find((p: any) => p.id === "nom").valeur === "Boulangerie des quatre coins", p1.find((p: any) => p.id === "nom").valeur);
const tout = JSON.stringify(p1);
ajouter("le dirigeant ne sort jamais", tout.indexOf("Dupont") < 0 && tout.indexOf("Jeanne") < 0);
ajouter("la date de naissance ne sort jamais", tout.indexOf("1980") < 0);
ajouter("les finances ne sortent jamais", tout.indexOf("resultat_net") < 0);
ajouter("chaque proposition porte sa source et sa date", p1.every((p: any) => p.source && p.source.nom && p.source.date === "2026-12-13"));
ajouter("la source dit d'où viennent les données", p1[0].source.licence.indexOf("Licence Ouverte") >= 0);

/* ---------------------------------------------------------------- chercher */
const r1 = await appeler();
ajouter("cas normal : état ok", r1.etat === "ok", r1.message);
ajouter("cas normal : 7 propositions", r1.propositions.length === 7);
ajouter("cas normal : une seule requête", r1.requetes === 1 && compteur.api === 1 && compteur.osm === 0);
ajouter("l'en-tête User-Agent porte Montaj", String(derniersEntetes["user-agent"] || "").indexOf("Montaj/") === 0, String(derniersEntetes["user-agent"]));
ajouter("l'appel réseau porte la commune dans q", dernieresUrl[0].indexOf("Clisson") > 0);

cas = { api: {}, statutApi: 429 };
compteur = { api: 0, osm: 0 };
const r429b = await R.chercher({ nom: "Boulangerie des Quatre Coins", ville: "Clisson", fetch, baseApi, baseNominatim: baseOsm, delaiMs: 0, cache: neuf() });
ajouter("429 : refus lisible, rien n'est rempli", r429b.etat === "erreur" && r429b.propositions.length === 0 && r429b.message.indexOf("attendre") >= 0, r429b.message);

cas = { api: {}, statutApi: 500 };
const r500 = await R.chercher({ nom: "Boulangerie des Quatre Coins", ville: "Clisson", fetch, baseApi, baseNominatim: baseOsm, delaiMs: 0, cache: neuf() });
ajouter("500 : erreur explicite, rien n'est rempli", r500.etat === "erreur" && r500.propositions.length === 0);

const rP = await appeler({ fetch: (u: string, o: any) => (cas = { api: { results: [entreprise({ statut_diffusion: "P" })] } }, fetch(u, o)) });
ajouter("non diffusible : refus net, message clair", rP.etat === "refus" && rP.message.indexOf("non diffusible") >= 0, rP.message);
const rO = await appeler({ fetch: (u: string, o: any) => (cas = { api: { results: [entreprise({ opposition_diffusion_commerciale: true })] } }, fetch(u, o)) });
ajouter("opposition commerciale : refus", rO.etat === "refus" && rO.message.indexOf("commerciale") >= 0);
const rC = await appeler({ fetch: (u: string, o: any) => (cas = { api: { results: [entreprise({ etat_administratif: "C" })] } }, fetch(u, o)) });
ajouter("entreprise cessée : refus", rC.etat === "refus" && rC.message.indexOf("cessée") >= 0);
const rV = await appeler({ fetch: (u: string, o: any) => (cas = { api: { results: [] } }, fetch(u, o)) });
ajouter("aucun résultat : message, pas d'invention", rV.etat === "refus" && rV.propositions.length === 0);

/* ------------------------------------------------------------------ cache */
const cache = neuf();
const a = await appeler({ cache });
const b = await appeler({ cache });
ajouter("une recherche identique sort du cache", b.cache === true && b.requetes === 0 && a.requetes === 1);
ajouter("le cache ne contient pas la réponse brute", JSON.stringify(cache._m).indexOf("dirigeants") < 0);
ajouter("la clé de cache ignore casse et accents", R.cleCache("École Sainte-Marie", "Nantes") === R.cleCache("ecole sainte marie", "NANTES"));

/* ------------------------------------------------------------------ délai */
/* Le compteur de débit est global : on recharge le module pour partir d'une
   horloge propre, sinon les essais précédents faussent l'attente. */
delete require.cache[require.resolve("./recherche.js")];
const R2 = require("./recherche.js");
let horloge = 1000;
let attendu = 0;
const dormir = (ms: number) => { attendu += ms; horloge += ms; return Promise.resolve(); };
const maintenant = () => horloge;
const chercherVite = () => R2.chercher({ nom: "Boulangerie des Quatre Coins", ville: "Clisson", fetch, baseApi, baseNominatim: baseOsm, delaiMs: 1000, dormir, maintenant, cache: neuf() });
const t1 = await chercherVite();
await chercherVite();
ajouter("deux recherches d'affilée : une seconde entre elles, pas plus", attendu >= 1000 && attendu < 2000, attendu + " ms");
ajouter("la première recherche n'attend pas", t1.etat === "ok");
ajouter("le délai par défaut est d'une seconde", R.DELAI_MS === 1000);


/* -------------------------------------------------------- Nominatim, si besoin */
cas = {
  api: { results: [entreprise({ siege: { ...entreprise().siege, adresse: "44190 CLISSON", statut_diffusion_etablissement: "O" } })] },
  osm: [{ lat: "47.08", lon: "-1.28", address: { house_number: "3", road: "Rue du Château", postcode: "44190", city: "Clisson" } }],
};
compteur = { api: 0, osm: 0 };
const rOSM = await R.chercher({ nom: "Boulangerie des Quatre Coins", ville: "Clisson", fetch, baseApi, baseNominatim: baseOsm, delaiMs: 0, cache: neuf() });
ajouter("adresse SIRENE sans rue : Nominatim est appelé une fois", rOSM.requetes === 2 && compteur.osm === 1, "requêtes " + rOSM.requetes);
ajouter("l'adresse vient d'OpenStreetMap", (rOSM.propositions.find((p: any) => p.id === "adresse") || {}).valeur === "3 Rue du Château");
ajouter("l'attribution OpenStreetMap est renvoyée", String(rOSM.attribution).indexOf("© OpenStreetMap contributors") >= 0);
ajouter("la proposition OSM cite ODbL", (rOSM.propositions.find((p: any) => p.id === "adresse") || {}).source.licence === "ODbL");

cas = {
  api: { results: [entreprise({ siege: { ...entreprise().siege, adresse: "44190 CLISSON", statut_diffusion_etablissement: "O" } })] },
  osm: [],
};
compteur = { api: 0, osm: 0 };
const rOSM2 = await R.chercher({ nom: "Boulangerie des Quatre Coins", ville: "Clisson", fetch, baseApi, baseNominatim: baseOsm, delaiMs: 0, cache: neuf() });
ajouter("Nominatim muet : SIRENE suffit, pas d'attribution", rOSM2.etat === "ok" && rOSM2.propositions.length > 0 && rOSM2.attribution === "");

/* ------------------------------------------------------ aucune écriture */
const rRefus = await R.chercher({ nom: "", ville: "Clisson", fetch, baseApi, baseNominatim: baseOsm, delaiMs: 0, cache: neuf() });
ajouter("nom vide : refus avant tout réseau", rRefus.etat === "refus" && rRefus.requetes === 0);

const fin = r1;
ajouter("aucune proposition sans valeur", fin.propositions.every((p: any) => String(p.valeur).trim() !== ""));

serveur.stop(true);
console.log(`\n${controles} essais de pré-remplissage, ${echecs} en échec.`);
if (echecs) process.exit(1);
