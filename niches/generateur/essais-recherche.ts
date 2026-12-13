/*
 * Essais du pré-remplissage, sans aucun appel réel.
 *
 * Un faux serveur écoute sur 127.0.0.1 et joue l'API Recherche d'entreprises et
 * Nominatim : aucun, un et plusieurs candidats, non diffusible, opposition
 * commerciale, entreprise cessée, 429, 500, double clic, délai, adresse
 * manquante, activité traduite.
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
  activite_principale: "10.71D",
  section_activite_principale: "C",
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

const autre = (o: any = {}) => ({
  ...entreprise(),
  siren: "987654321",
  nom_complet: "boulangerie des quatre coins de loire",
  activite_principale: "47.24Z",
  siege: { ...entreprise().siege, siret: "98765432100019", adresse: "3 PLACE DU MARCHE 44000 NANTES", code_postal: "44000" },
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
const chercher = async (o: any = {}) => {
  compteur = { api: 0, osm: 0 };
  return R.chercher({ nom: "Boulangerie des Quatre Coins", fetch, baseApi, baseNominatim: baseOsm, delaiMs: 0, cache: neuf(), ...o });
};

/* ------------------------------------------------------------------ URL */
const uAPI = R.urlAPI("Boulangerie des Quatre Coins", "Clisson");
ajouter("l'URL API vise /search", uAPI.indexOf("/search?") > 0);
ajouter("l'URL API porte le nom et la commune", uAPI.indexOf("q=Boulangerie%20des%20Quatre%20Coins%20Clisson") > 0);
ajouter("l'URL API demande minimal + siege, pas dirigeants", uAPI.indexOf("minimal=true") > 0 && uAPI.indexOf("include=siege") > 0 && uAPI.indexOf("dirigeants") < 0);
ajouter("l'URL API plafonne à 10 candidats", uAPI.indexOf("per_page=10") > 0);
ajouter("sans commune, la requête ne porte que le nom", R.urlAPI("Ma Maison", "", "http://x").indexOf("q=Ma%20Maison&") > 0);
const uOsm = R.urlNominatim("Frangins", "Clisson");
ajouter("l'URL Nominatim demande jsonv2 et l'adresse", uOsm.indexOf("format=jsonv2") > 0 && uOsm.indexOf("addressdetails=1") > 0 && uOsm.indexOf("limit=1") > 0);

/* --------------------------------------------------------- découpe adresse */
const d1 = R.decouperAdresse("12 RUE DES TANNEURS 44190 CLISSON");
ajouter("adresse découpée : rue, code, ville", d1.rue === "12 RUE DES TANNEURS" && d1.codePostal === "44190" && d1.ville === "CLISSON");
const d2 = R.decouperAdresse("2 PLACE DU MARCHE 44000 NANTES CEDEX 1");
ajouter("le CEDEX ne reste pas dans la ville", d2.ville === "NANTES");
const d3 = R.decouperAdresse("44190 CLISSON");
ajouter("une adresse sans rue garde le code et la ville", d3.rue === "" && d3.ville === "CLISSON");
ajouter("une adresse vide reste vide", R.decouperAdresse("").rue === "");

/* ---------------------------------------------------------------- activité */
ajouter("un code NAF connu sort en toutes lettres", R.activiteEnLettres("10.71D", "C") === "Boulangerie et boulangerie-pâtisserie");
ajouter("un code de commerce sort en toutes lettres", R.activiteEnLettres("47.24Z", "G") === "Commerce de détail de pain, pâtisserie et confiserie");
ajouter("un code inconnu retombe sur sa section, sans invention", R.activiteEnLettres("99.99Z", "G").indexOf("Commerce et réparation automobile") === 0);
ajouter("une activité absente reste dite", R.activiteEnLettres("", "") === "Activité non renseignée");

/* --------------------------------------------------------------- candidats */
const c0 = R.candidats([]);
ajouter("aucun résultat : refus « aucun »", c0.liste.length === 0 && c0.refus === "aucun");
const c1 = R.candidats([entreprise()]);
ajouter("un candidat : nom, commune, SIREN, activité", c1.liste.length === 1 && c1.liste[0].siren === "123456789" && c1.liste[0].commune === "CLISSON" && c1.liste[0].activite === "Boulangerie et boulangerie-pâtisserie", JSON.stringify(c1.liste[0]));
const c2 = R.candidats([entreprise(), autre()]);
ajouter("deux candidats : les deux sont listés", c2.liste.length === 2 && c2.refus === "");
const c3 = R.candidats([entreprise({ statut_diffusion: "P" })]);
ajouter("statut de diffusion P : refus, pas de candidat", c3.liste.length === 0 && c3.refus === "non_diffusable");
const c4 = R.candidats([entreprise({ siege: { ...entreprise().siege, statut_diffusion_etablissement: "P" } })]);
ajouter("établissement non diffusible : refus", c4.liste.length === 0 && c4.refus === "non_diffusable");
const c5 = R.candidats([entreprise({ opposition_diffusion_commerciale: true })]);
ajouter("opposition commerciale : refus, motif le plus net", c5.liste.length === 0 && c5.refus === "opposition");
const c6 = R.candidats([entreprise({ etat_administratif: "C" })]);
ajouter("entreprise cessée : refus", c6.liste.length === 0 && c6.refus === "cessee");
const c7 = R.candidats([entreprise(), autre({ statut_diffusion: "P" })]);
ajouter("un refus et un bon : seul le bon est listé", c7.liste.length === 1 && c7.refus === "" && c7.liste[0].siren === "123456789");
const c8 = R.candidats([entreprise({ siren: "" }), entreprise()]);
ajouter("un enregistrement sans SIREN n'est pas listé deux fois", c8.liste.length === 1);
const douze = Array.from({ length: 12 }, (_, i) => entreprise({ siren: String(100000000 + i), nom_complet: `commerce ${i}` }));
const c9 = R.candidats(douze);
ajouter("12 résultats : 10 candidats au plus", c9.liste.length === 10, String(c9.liste.length));
ajouter("le dirigent ne sort jamais des candidats", JSON.stringify(c2).indexOf("Dupont") < 0 && JSON.stringify(c2).indexOf("1980") < 0);

/* ---------------------------------------------------------- propositions */
const p1 = R.propositions(c1.liste[0], "2026-12-13", baseApi);
const ids = p1.map((p: any) => p.id).sort().join(",");
ajouter("sept champs utiles, liste blanche", ids === "adresse,codePostal,m_rcs,m_siege,m_siret,nom,ville", ids);
ajouter("le nom garde sa casse d'origine, première lettre en capitale", p1.find((p: any) => p.id === "nom").valeur === "Boulangerie des quatre coins", p1.find((p: any) => p.id === "nom").valeur);
const tout = JSON.stringify(p1);
ajouter("le dirigeant ne sort jamais", tout.indexOf("Dupont") < 0 && tout.indexOf("Jeanne") < 0);
ajouter("la date de naissance ne sort jamais", tout.indexOf("1980") < 0);
ajouter("les finances ne sortent jamais", tout.indexOf("resultat_net") < 0);
ajouter("chaque proposition porte sa source et sa date", p1.every((p: any) => p.source && p.source.nom && p.source.date === "2026-12-13"));
ajouter("la source dit d'où viennent les données", p1[0].source.licence.indexOf("Licence Ouverte") >= 0);

/* --------------------------------------- ce que le registre ne donne pas */
const complet = c1.liste[0];
ajouter("adresse complète et activité traduite : rien ne manque", R.champsManquants(complet).length === 0, R.champsManquants(complet).join(","));
ajouter("données présentes : aucune question", R.questionsManquantes(complet).length === 0);
const sansAdresse = R.champsManquants({ ...complet, adresse: "", codePostal: "", commune: "" });
ajouter("adresse absente : adresse, code postal, ville et siège demandés", sansAdresse.join(",") === "adresse,codePostal,ville,m_siege", sansAdresse.join(","));
ajouter("adresse absente : la question est courte et à la deuxième personne", R.questionsManquantes({ ...complet, adresse: "", codePostal: "" })[0].question.indexOf("Quelle est l'adresse") === 0);
const incomplet = R.champsManquants({ ...complet, adresse: "12 RUE DES TANNEURS", codePostal: "", commune: "" });
ajouter("adresse sans code ni ville : deux questions, pas plus", incomplet.join(",") === "codePostal,ville", incomplet.join(","));
const sansVille = R.champsManquants({ ...complet, adresse: "12 RUE DES TANNEURS 85500", commune: "" });
ajouter("ville absente : « Dans quelle commune ? », et la ville n'est pas déduite", sansVille.indexOf("ville") >= 0 && R.QUESTIONS_MANQUE.ville === "Dans quelle commune ?");
const nonTraduit = R.champsManquants({ ...complet, code: "99.99Z", activite: "Code 99.99Z", activiteTraduite: false });
ajouter("activité non traduite : une question, pas un métier inventé", nonTraduit.join(",") === "activite" && R.QUESTIONS_MANQUE.activite === "Que fait l'entreprise, en une phrase ?", nonTraduit.join(","));
const toutAbsent = R.champsManquants({ siren: "", nom: "", adresse: "", codePostal: "", commune: "", siret: "", activite: "", activiteTraduite: false });
ajouter("tout absent : huit questions", toutAbsent.length === 8, toutAbsent.join(","));
ajouter("aucun code sans question : chaque id manquant a la sienne", toutAbsent.every((id: string) => !!R.QUESTIONS_MANQUE[id] && /\?$/.test(R.QUESTIONS_MANQUE[id])));
ajouter("un candidat du faux serveur porte son activité traduite", c1.liste[0].activiteTraduite === true && R.candidats([entreprise({ activite_principale: "99.99Z", section_activite_principale: "G" })]).liste[0].activiteTraduite === false);

/* ---------------------------------------------------------------- chercher */
const r1 = await chercher();
ajouter("cas normal : état ok", r1.etat === "ok", r1.message);
ajouter("cas normal : un candidat", r1.candidats.length === 1 && r1.candidats[0].siren === "123456789");
ajouter("cas normal : une seule requête", r1.requetes === 1 && compteur.api === 1 && compteur.osm === 0);
ajouter("l'en-tête User-Agent porte Montaj", String(derniersEntetes["user-agent"] || "").indexOf("Montaj/") === 0, String(derniersEntetes["user-agent"]));
ajouter("la recherche ne remplit rien toute seule", r1.propositions === undefined);

const rSansVille = await chercher({ ville: "" });
ajouter("sans commune, la requête part quand même", rSansVille.etat === "ok" && dernieresUrl[0].indexOf("q=Boulangerie%20des%20Quatre%20Coins&") > 0);

cas = { api: { results: [entreprise(), autre()] } };
const r2 = await chercher();
ajouter("plusieurs candidats : la liste est renvoyée", r2.etat === "ok" && r2.candidats.length === 2);

cas = { api: { results: [] } };
const rZ = await chercher();
ajouter("aucun enregistrement : message demandé, mot pour mot", rZ.etat === "refus" && rZ.message.indexOf("Un entrepreneur individuel est souvent introuvable ou non diffusible") > 0, rZ.message);
ajouter("aucun enregistrement : rien n'est rempli", rZ.candidats.length === 0);

cas = { api: {}, statutApi: 429 };
const r429 = await chercher();
ajouter("429 : erreur lisible, rien n'est rempli", r429.etat === "erreur" && r429.candidats.length === 0 && r429.message.indexOf("attendre") >= 0, r429.message);

cas = { api: {}, statutApi: 500 };
const r500 = await chercher();
ajouter("500 : erreur explicite, rien n'est rempli", r500.etat === "erreur" && r500.candidats.length === 0 && r500.message.indexOf("500") > 0);

cas = { api: { results: [entreprise({ statut_diffusion: "P" })] } };
const rP = await chercher();
ajouter("non diffusible : refus net, message clair", rP.etat === "refus" && rP.message.indexOf("non diffusible") >= 0, rP.message);
cas = { api: { results: [entreprise({ opposition_diffusion_commerciale: true })] } };
const rO = await chercher();
ajouter("opposition commerciale : refus", rO.etat === "refus" && rO.message.indexOf("commerciale") >= 0);
cas = { api: { results: [entreprise({ etat_administratif: "C" })] } };
const rCe = await chercher();
ajouter("entreprise cessée : refus", rCe.etat === "refus" && rCe.message.indexOf("cessée") >= 0);

const rVide = await chercher({ nom: "" });
ajouter("nom vide : refus avant tout réseau", rVide.etat === "refus" && rVide.requetes === 0 && compteur.api === 0);

/* ------------------------------------------------------------ double clic */
cas = { api: { results: [entreprise()] } };
compteur = { api: 0, osm: 0 };
const pA = R.chercher({ nom: "Boulangerie des Quatre Coins", fetch, baseApi, baseNominatim: baseOsm, delaiMs: 0, cache: neuf() });
const pB = R.chercher({ nom: "Boulangerie des Quatre Coins", fetch, baseApi, baseNominatim: baseOsm, delaiMs: 0, cache: neuf() });
const [rA, rB] = await Promise.all([pA, pB]);
ajouter("double clic : une seule requête part", compteur.api === 1 && rA.candidats.length === 1 && rB.candidats.length === 1, "api " + compteur.api);

/* ------------------------------------------------------------------ cache */
const cache = neuf();
const a = await chercher({ cache });
const b = await chercher({ cache });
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
const chercherVite = (nom: string) => R2.chercher({ nom, fetch, baseApi, baseNominatim: baseOsm, delaiMs: 1000, dormir, maintenant, cache: neuf() });
cas = { api: { results: [entreprise()] } };
const t1 = await chercherVite("Boulangerie des Quatre Coins");
await chercherVite("Boulangerie des Quatre Coins de Loire");
ajouter("deux recherches d'affilée : une seconde entre elles, pas plus", attendu >= 1000 && attendu < 2000, attendu + " ms");
ajouter("la première recherche n'attend pas", t1.etat === "ok");
ajouter("le délai par défaut est d'une seconde", R.DELAI_MS === 1000);

/* ------------------------------------------------------------- préparer */
const cand = c1.liste[0];
compteur = { api: 0, osm: 0 };
const pr1 = await R.preparer({ candidat: cand, fetch, baseApi, baseNominatim: baseOsm, delaiMs: 0 });
ajouter("adresse complète : aucune requête pour préparer", pr1.etat === "ok" && compteur.osm === 0 && compteur.api === 0 && pr1.requetes === 0);
ajouter("adresse complète : aucune question à poser", Array.isArray(pr1.manquants) && pr1.manquants.length === 0, JSON.stringify(pr1.manquants));
ajouter("le candidat choisi donne sept champs", pr1.propositions.length === 7);
const prVide = await R.preparer({ candidat: {}, fetch, baseApi, baseNominatim: baseOsm, delaiMs: 0 });
ajouter("sans candidat : refus, rien n'est préparé", prVide.etat === "refus" && prVide.propositions.length === 0);

cas = {
  osm: [{ lat: "47.08", lon: "-1.28", address: { house_number: "3", road: "Rue du Château", postcode: "44190", city: "Clisson" } }],
};
compteur = { api: 0, osm: 0 };
const prOsm = await R.preparer({
  candidat: { ...cand, adresse: "44190 CLISSON" },
  fetch,
  baseApi,
  baseNominatim: baseOsm,
  delaiMs: 0,
});
ajouter("adresse sans rue : Nominatim est appelé une fois", compteur.osm === 1 && prOsm.requetes === 1);
ajouter("adresse complétée par OSM : plus de question d'adresse", !prOsm.manquants.some((m: any) => m.id === "adresse"), JSON.stringify(prOsm.manquants));
ajouter("l'adresse vient d'OpenStreetMap", (prOsm.propositions.find((p: any) => p.id === "adresse") || {}).valeur === "3 Rue du Château");
ajouter("l'attribution OpenStreetMap est renvoyée", String(prOsm.attribution).indexOf("© OpenStreetMap contributors") >= 0);
ajouter("la proposition OSM cite ODbL", (prOsm.propositions.find((p: any) => p.id === "adresse") || {}).source.licence === "ODbL");

cas = { osm: [] };
compteur = { api: 0, osm: 0 };
const prMuet = await R.preparer({ candidat: { ...cand, adresse: "44190 CLISSON" }, fetch, baseApi, baseNominatim: baseOsm, delaiMs: 0 });
ajouter("Nominatim muet : SIRENE suffit, pas d'attribution", prMuet.etat === "ok" && prMuet.propositions.length > 0 && prMuet.attribution === "");
ajouter("Nominatim muet : la question d'adresse reste ouverte", prMuet.manquants.some((m: any) => m.id === "adresse"), JSON.stringify(prMuet.manquants));

const prDir = await R.preparer({ candidat: { ...cand, dirigeants: entreprise().dirigeants }, fetch, baseApi, baseNominatim: baseOsm, delaiMs: 0 });
ajouter("les dirigeants passés par erreur ne sont pas copiés", JSON.stringify(prDir.propositions).indexOf("Dupont") < 0);

ajouter("aucune proposition sans valeur", pr1.propositions.every((p: any) => String(p.valeur).trim() !== ""));

serveur.stop(true);
console.log(`\n${controles} essais de pré-remplissage, ${echecs} en échec.`);
if (echecs) process.exit(1);
