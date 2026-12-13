/*
 * Pré-remplir une fiche avec des informations publiques.
 *
 * Deux sources, et deux seulement :
 *   - API Recherche d'entreprises (DINUM) : identité, adresse, SIREN/SIRET.
 *   - Nominatim (OpenStreetMap) : l'adresse, quand SIRENE n'en donne pas.
 *
 * Un seul champ à remplir : le nom du commerce. La commune est facultative ;
 * quand elle est là, elle affine la recherche. Un clic = une requête. Jamais à
 * la frappe, jamais d'autocomplétion, jamais de seconde requête automatique.
 *
 * La recherche ne remplit rien : elle renvoie une liste de candidats (10 au
 * plus) avec leur commune, leur SIREN et leur activité. Sacha en choisit un,
 * et le pré-remplissage se fait sur ce seul candidat.
 *
 * Ce que ce fichier ne fait pas, volontairement :
 *   - il ne lit jamais les dirigeants, les finances ni les dates de naissance ;
 *   - il n'envoie rien à un service d'IA ;
 *   - il ne balaie pas une ville : une recherche = un nom, une commune au plus ;
 *   - il ne garde pas la réponse brute, seulement les quelques champs utiles.
 *
 * Une valeur proposée n'est jamais « vraie » : elle arrive « public, à
 * confirmer », avec sa source et sa date. L'état de la question reste
 * « à demander » jusqu'au clic de Sacha (voir formulaire.js).
 *
 * Le fichier ne dépend de rien. Il sert dans le navigateur (global
 * MontajRecherche) et dans Bun (module.exports), comme fiche.js.
 */
(function (root) {
  "use strict";

  var BASE_API = "https://recherche-entreprises.api.gouv.fr";
  var BASE_NOMINATIM = "https://nominatim.openstreetmap.org";
  var UA = "Montaj/1.0 (fiche commerce locale, une requete au clic)";
  var DELAI_MS = 1000; /* une requête par seconde, envers les deux sources */
  var TTL_MS = 7 * 24 * 3600 * 1000;
  var CLE_CACHE = "montaj.recherche.v2";
  var MAX_CANDIDATS = 10;

  var SOURCE_API = { nom: "API Recherche d'entreprises", url: BASE_API + "/docs", licence: "SIRENE, Licence Ouverte 2.0" };
  var SOURCE_OSM = { nom: "OpenStreetMap (Nominatim)", url: "https://www.openstreetmap.org/copyright", licence: "ODbL" };

  /* L'API donne un code NAF, pas son libellé. On traduit les activités des
     commerces et des métiers de l'outil ; les autres gardent leur section. */
  var ACTIVITES = {
    "10.71C": "Cuisson de produits de boulangerie",
    "10.71D": "Boulangerie et boulangerie-pâtisserie",
    "10.13B": "Charcuterie",
    "10.52Z": "Fabrication de glaces et sorbets",
    "10.82Z": "Fabrication de cacao, chocolaterie et confiserie",
    "41.20A": "Construction de maisons individuelles",
    "43.21A": "Installation électrique",
    "43.22A": "Installation d'eau et de gaz",
    "43.22B": "Installation d'équipements thermiques et de climatisation",
    "43.29A": "Travaux d'isolation",
    "43.32A": "Menuiserie bois et PVC",
    "43.32B": "Menuiserie métallique et serrurerie",
    "43.33Z": "Revêtement des sols et des murs",
    "43.34Z": "Peinture et vitrerie",
    "43.91A": "Travaux de charpente",
    "43.99C": "Maçonnerie générale et gros œuvre",
    "45.11Z": "Commerce de voitures et de véhicules légers",
    "45.20A": "Entretien et réparation de véhicules légers",
    "47.11B": "Commerce d'alimentation générale",
    "47.11C": "Supérette",
    "47.11D": "Supermarché",
    "47.21Z": "Commerce de détail de fruits et légumes",
    "47.22Z": "Commerce de détail de viandes",
    "47.23Z": "Commerce de détail de poissons et crustacés",
    "47.24Z": "Commerce de détail de pain, pâtisserie et confiserie",
    "47.25Z": "Commerce de détail de boissons",
    "47.26Z": "Commerce de détail de produits à base de tabac",
    "47.29Z": "Autre commerce de détail alimentaire",
    "47.30Z": "Commerce de détail de carburants",
    "47.41Z": "Commerce de détail d'ordinateurs",
    "47.42Z": "Commerce de détail de matériels de télécommunication",
    "47.51Z": "Commerce de détail de textiles",
    "47.52A": "Commerce de détail de quincaillerie",
    "47.52B": "Commerce de détail de bricolage",
    "47.54Z": "Commerce de détail d'appareils électroménagers",
    "47.59A": "Commerce de détail de meubles",
    "47.59B": "Commerce de détail d'autres équipements du foyer",
    "47.61Z": "Commerce de détail de livres",
    "47.62Z": "Commerce de détail de journaux et papeterie",
    "47.63Z": "Commerce de détail d'articles de sport",
    "47.64Z": "Commerce de détail d'articles de loisirs",
    "47.65Z": "Commerce de détail de jeux et jouets",
    "47.71Z": "Commerce de détail d'habillement",
    "47.72Z": "Commerce de détail de chaussures",
    "47.73Z": "Commerce de détail de produits pharmaceutiques",
    "47.74Z": "Commerce de détail d'articles médicaux",
    "47.75Z": "Commerce de détail de parfumerie et de produits de beauté",
    "47.76Z": "Commerce de détail de fleurs, plantes et animaux de compagnie",
    "47.77Z": "Commerce de détail d'horlogerie et de bijouterie",
    "47.78A": "Commerce de détail d'optique",
    "47.78B": "Commerce de détail de cadeaux",
    "47.78C": "Autre commerce de détail de biens neufs",
    "47.79Z": "Commerce de détail de biens d'occasion",
    "47.81Z": "Commerce de détail alimentaire sur éventaires et marchés",
    "47.82Z": "Commerce de détail de textiles sur éventaires et marchés",
    "47.89Z": "Autre commerce de détail sur éventaires et marchés",
    "47.91A": "Vente à distance sur catalogue général",
    "47.91B": "Vente à distance sur catalogue spécialisé",
    "55.10Z": "Hôtel et hébergement similaire",
    "55.20Z": "Hébergement touristique de courte durée",
    "56.10A": "Restauration traditionnelle",
    "56.10B": "Cafétariat et restauration rapide sur place",
    "56.10C": "Restauration de type rapide",
    "56.21Z": "Services des traiteurs",
    "56.29Z": "Autres services de restauration",
    "56.30Z": "Débit de boissons",
    "62.01Z": "Programmation informatique",
    "68.20A": "Location de logements",
    "68.20B": "Location de terrains et de biens immobiliers",
    "69.10Z": "Activités juridiques",
    "70.21Z": "Conseil en communication",
    "71.11Z": "Activités d'architecture",
    "74.10Z": "Activités de design",
    "74.20Z": "Activités photographiques",
    "81.21Z": "Nettoyage courant des bâtiments",
    "81.30Z": "Aménagement paysager",
    "85.51Z": "Enseignement de disciplines sportives et de loisirs",
    "86.21Z": "Médecin généraliste",
    "90.01Z": "Activités artistiques",
    "93.29Z": "Autres activités récréatives et de loisirs",
    "95.11Z": "Réparation d'ordinateurs",
    "95.21Z": "Réparation de produits électroniques",
    "96.01B": "Blanchisserie et teinturerie de détail",
    "96.02A": "Coiffure",
    "96.02B": "Soins de beauté",
    "96.04Z": "Entretien corporel",
    "96.09Z": "Autres services personnels",
  };

  /* Ce qu'on demande à la place d'une donnée absente. Une question courte, à la
     deuxième personne, jamais une valeur supposée. */
  var QUESTIONS_MANQUE = {
    nom: "Quel est le nom du commerce ?",
    adresse: "Quelle est l'adresse (numéro, rue) ?",
    codePostal: "Quel code postal ?",
    ville: "Dans quelle commune ?",
    m_siret: "Quel est le numéro SIRET ?",
    m_rcs: "Quel numéro SIREN ?",
    m_siege: "Quelle est l'adresse du siège ?",
    activite: "Que fait l'entreprise, en une phrase ?",
  };

  /* Repli sûr : la section du code NAF, en toutes lettres, jamais inventée. */
  var SECTIONS = {
    A: "Agriculture, sylviculture et pêche",
    B: "Industries extractives",
    C: "Industrie manufacturière",
    D: "Production d'électricité et de gaz",
    E: "Eau, assainissement et déchets",
    F: "Construction",
    G: "Commerce et réparation automobile",
    H: "Transports et entreposage",
    I: "Hébergement et restauration",
    J: "Information et communication",
    K: "Activités financières et d'assurance",
    L: "Activités immobilières",
    M: "Activités spécialisées techniques",
    N: "Services administratifs et de soutien",
    O: "Administration publique",
    P: "Enseignement",
    Q: "Santé humaine et action sociale",
    R: "Arts, spectacles et loisirs",
    S: "Autres activités de services",
    T: "Activités des ménages",
    U: "Activités extra-territoriales",
  };

  function norm(s) {
    return String(s || "")
      .toLowerCase()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/[^a-z0-9]+/g, " ")
      .trim();
  }

  function initiale(s) {
    var t = String(s || "").trim();
    return t ? t.charAt(0).toUpperCase() + t.slice(1) : "";
  }

  function aujourdhui() {
    var d = new Date();
    return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
  }

  /* « 12 RUE DES TANNEURS 37000 TOURS » -> rue, code postal, ville.
     SIRENE colle tout dans une chaîne : on la découpe, on ne la réécrit pas. */
  function decouperAdresse(brute) {
    var a = String(brute || "").replace(/\s+/g, " ").trim();
    if (!a) return { rue: "", codePostal: "", ville: "" };
    var m = a.match(/^(.*?)\s+(\d{5})\s+(.+)$/);
    if (!m) {
      var seule = a.match(/^(\d{5})\s+(.+)$/);
      if (seule) return { rue: "", codePostal: seule[1], ville: seule[2].replace(/\s+CEDEX.*$/i, "").trim() };
      return { rue: a, codePostal: "", ville: "" };
    }
    return { rue: m[1].trim(), codePostal: m[2], ville: m[3].replace(/\s+CEDEX.*$/i, "").trim() };
  }

  /* Activité en toutes lettres : le code NAF traduit, sinon sa section. */
  function activiteEnLettres(code, section) {
    var c = String(code || "").trim().toUpperCase();
    if (c && ACTIVITES[c]) return ACTIVITES[c];
    var s = String(section || "").trim().toUpperCase();
    if (s && SECTIONS[s]) return SECTIONS[s] + (c ? " (code " + c + ")" : "");
    return c ? "Activité déclarée au registre (code " + c + ")" : "Activité non renseignée";
  }

  function urlAPI(nom, ville, base) {
    var q = [nom, ville].filter(Boolean).join(" ").trim();
    /* minimal + include=siege : l'API ne renvoie ni dirigeants, ni finances,
       ni établissements. On ne demande que ce qu'on sait utiliser. */
    return (
      (base || BASE_API) +
      "/search?q=" + encodeURIComponent(q) +
      "&per_page=" + MAX_CANDIDATS + "&page=1&minimal=true&include=siege"
    );
  }

  function urlNominatim(nom, ville, base) {
    return (
      (base || BASE_NOMINATIM) +
      "/search?format=jsonv2&addressdetails=1&limit=1&q=" +
      encodeURIComponent([nom, ville].filter(Boolean).join(" "))
    );
  }

  /* Le motif de refus d'un enregistrement, ou "" s'il est utilisable. */
  function refusDe(r) {
    if (!r) return "aucun";
    if (r.opposition_diffusion_commerciale) return "opposition";
    if (r.statut_diffusion && r.statut_diffusion !== "O") return "non_diffusable";
    if (r.siege && r.siege.statut_diffusion_etablissement && r.siege.statut_diffusion_etablissement !== "O") return "non_diffusable";
    if (r.etat_administratif === "C") return "cessee";
    return "";
  }

  /*
   * Les enregistrements renvoyés -> les candidats affichables.
   *   { liste: [...], refus: "" }            des candidats
   *   { liste: [], refus: "aucun" }          rien au registre
   *   { liste: [], refus: "non_diffusable" } tout est refusé, motif le plus net
   * Candidat : { siren, nom, commune, code, activite, siret, adresse, codePostal }
   */
  function candidats(resultats) {
    var liste = [];
    var vus = {};
    var causes = [];
    (resultats || []).forEach(function (r) {
      if (!r) return;
      var motif = refusDe(r);
      if (motif) {
        causes.push(motif);
        return;
      }
      var siren = String(r.siren || "").trim();
      if (!siren || vus[siren]) return;
      vus[siren] = true;
      var siege = r.siege || {};
      var d = decouperAdresse(siege.adresse || "");
      var code = String(r.activite_principale || siege.activite_principale || "").trim().toUpperCase();
      liste.push({
        siren: siren,
        nom: initiale(r.nom_complet || r.nom_raison_sociale || ""),
        commune: d.ville || "",
        code: code,
        activite: activiteEnLettres(code, r.section_activite_principale),
        activiteTraduite: !!(code && ACTIVITES[code]),
        siret: siege.siret || "",
        adresse: siege.adresse || "",
        codePostal: siege.code_postal || d.codePostal || "",
      });
    });
    if (liste.length) return { liste: liste.slice(0, MAX_CANDIDATS), refus: "" };
    var motifNet = causes.indexOf("opposition") >= 0 ? "opposition" : causes.indexOf("non_diffusable") >= 0 ? "non_diffusable" : causes.indexOf("cessee") >= 0 ? "cessee" : "aucun";
    return { liste: [], refus: motifNet };
  }

  var MESSAGES = {
    aucun:
      "Aucun enregistrement à ce nom. Un entrepreneur individuel est souvent introuvable ou non diffusible : remplis la fiche à la main, ou essaie avec la commune.",
    non_diffusable:
      "Fiche non diffusible : l'exploitant s'est opposé à la diffusion de ses données. Aucun pré-remplissage, rien n'est affiché.",
    opposition:
      "L'exploitant s'oppose à la réutilisation commerciale de ses données. Aucun pré-remplissage.",
    cessee: "Entreprise fermée au registre (état « cessée »). Rien n'est proposé : vérifie avec le commerçant.",
  };

  /* Ce que le registre ne donne pas, pour ce candidat : les identifiants des
     sept champs, plus « activite » quand son code n'est pas traduit. Aucune
     déduction : un champ vide est vide, une ville inconnue n'est pas devinée. */
  function champsManquants(c) {
    c = c || {};
    var d = decouperAdresse(c.adresse);
    var manque = [];
    if (!String(c.nom || "").trim()) manque.push("nom");
    if (!String(c.adresse || "").trim() || !d.rue) manque.push("adresse");
    if (!String(c.codePostal || d.codePostal || "").trim()) manque.push("codePostal");
    if (!String(d.ville || c.commune || "").trim()) manque.push("ville");
    if (!String(c.siret || "").trim()) manque.push("m_siret");
    if (!String(c.siren || "").trim()) manque.push("m_rcs");
    if (!String(c.adresse || "").trim()) manque.push("m_siege");
    if (!c.activiteTraduite || !String(c.activite || "").trim()) manque.push("activite");
    return manque;
  }

  function questionsManquantes(c) {
    return champsManquants(c).map(function (id) {
      return { id: id, question: QUESTIONS_MANQUE[id] };
    });
  }

  /* Le candidat choisi -> les propositions de la fiche. Liste blanche : tout le
     reste (dirigeants, finances, effectifs, dates de naissance) est ignoré. */
  function propositions(c, date, baseApi) {
    var out = [];
    var d = decouperAdresse(c.adresse);
    var source = { nom: SOURCE_API.nom, url: (baseApi || BASE_API) + "/docs", date: date, licence: SOURCE_API.licence };
    var ajouter = function (id, valeur, champ) {
      if (!valeur || !String(valeur).trim()) return;
      out.push({ id: id, valeur: String(valeur).trim(), champ: champ, source: source });
    };
    ajouter("nom", initiale(c.nom), "nom_complet");
    ajouter("adresse", d.rue, "siege.adresse");
    ajouter("codePostal", c.codePostal || d.codePostal, "siege.code_postal");
    ajouter("ville", d.ville || c.commune, "siege.adresse");
    ajouter("m_siret", c.siret, "siege.siret");
    ajouter("m_rcs", c.siren, "siren");
    ajouter("m_siege", c.adresse, "siege.adresse");
    return out;
  }

  /* Adresse depuis OpenStreetMap, seulement quand SIRENE ne la donne pas. */
  function adresseOSM(liste, date) {
    var a = (liste || [])[0];
    if (!a) return null;
    var ad = a.address || {};
    var ville = ad.city || ad.town || ad.village || ad.municipality || "";
    var rue = [ad.house_number, ad.road].filter(Boolean).join(" ");
    var cp = ad.postcode || "";
    if (!rue && !ville) return null;
    return {
      propositions: [
        rue ? { id: "adresse", valeur: rue, champ: "address.road", source: { nom: SOURCE_OSM.nom, url: SOURCE_OSM.url, date: date, licence: SOURCE_OSM.licence } } : null,
        cp ? { id: "codePostal", valeur: cp, champ: "address.postcode", source: { nom: SOURCE_OSM.nom, url: SOURCE_OSM.url, date: date, licence: SOURCE_OSM.licence } } : null,
        ville ? { id: "ville", valeur: ville, champ: "address.city", source: { nom: SOURCE_OSM.nom, url: SOURCE_OSM.url, date: date, licence: SOURCE_OSM.licence } } : null,
      ].filter(Boolean),
      coordonnees: a.lat && a.lon ? a.lat + "," + a.lon : "",
      attribution: "© OpenStreetMap contributors",
    };
  }

  /* Cache local : une recherche identique ne repart pas sur le réseau pendant
     sept jours. Le cache ne garde que les candidats, pas la réponse brute. */
  function cacheParDefaut() {
    var memoire = {};
    try {
      if (root.localStorage) {
        return {
          lire: function (cle) {
            try {
              var v = root.localStorage.getItem(CLE_CACHE);
              var tout = v ? JSON.parse(v) : {};
              return tout[cle] || null;
            } catch (e) {
              return null;
            }
          },
          ecrire: function (cle, valeur) {
            try {
              var v = root.localStorage.getItem(CLE_CACHE);
              var tout = v ? JSON.parse(v) : {};
              tout[cle] = valeur;
              root.localStorage.setItem(CLE_CACHE, JSON.stringify(tout));
            } catch (e) {}
          },
        };
      }
    } catch (e) {}
    return {
      lire: function (cle) { return memoire[cle] || null; },
      ecrire: function (cle, valeur) { memoire[cle] = valeur; },
    };
  }

  function cleCache(nom, ville) {
    return norm(nom) + "|" + norm(ville);
  }

  /* Une seule porte pour le débit : deux requêtes, même vers deux hôtes
     différents, sont séparées d'au moins une seconde. */
  var dernier = 0;
  function attendre(delaiMs, dormir, maintenant) {
    var t = maintenant();
    var reste = Math.max(0, dernier + delaiMs - t);
    dernier = t + reste;
    if (reste > 0) return Promise.resolve(dormir(reste)).then(function () { return reste; });
    return Promise.resolve(reste);
  }

  /* Un nom, une commune au plus -> une liste de candidats. */
  function rechercher(o) {
    o = o || {};
    var nom = String(o.nom || "").trim();
    var ville = String(o.ville || "").trim();
    var f = o.fetch || (typeof root.fetch === "function" ? root.fetch.bind(root) : null);
    var cache = o.cache || cacheParDefaut();
    var baseApi = (o.baseApi || BASE_API).replace(/\/$/, "");
    var delaiMs = o.delaiMs === undefined ? DELAI_MS : o.delaiMs;
    var dormir = o.dormir || function (ms) { return new Promise(function (r) { setTimeout(r, ms); }); };
    var maintenant = o.maintenant || function () { return Date.now(); };
    var requetes = 0;
    var cle = cleCache(nom, ville);

    if (!nom) return Promise.resolve({ etat: "refus", refus: "nom", message: "Écris le nom du commerce.", candidats: [], requetes: 0 });
    if (!f) return Promise.resolve({ etat: "erreur", message: "Ce navigateur ne sait pas interroger une source.", candidats: [], requetes: 0 });

    var garde = cache.lire(cle);
    if (garde && garde.quand && maintenant() - garde.quand < TTL_MS && garde.candidats) {
      return Promise.resolve({ etat: "ok", candidats: garde.candidats.slice(), message: "", requetes: 0, cache: true });
    }

    /* Un navigateur interdit de changer User-Agent : on ne le pose que hors
       navigateur (Bun), où l'en-tête part vraiment. */
    var entetes = { Accept: "application/json" };
    var dansNavigateur = typeof window !== "undefined" && typeof document !== "undefined";
    if (!dansNavigateur) entetes["User-Agent"] = UA;

    return attendre(delaiMs, dormir, maintenant).then(function () {
      requetes++;
      return f(urlAPI(nom, ville, baseApi), { headers: entetes });
    }).then(function (r) {
      if (r.status === 429) {
        return { etat: "erreur", message: "La source demande d'attendre (trop de requêtes). Réessaie dans une minute.", candidats: [] };
      }
      if (!r.ok) {
        return { etat: "erreur", message: "La source a répondu " + r.status + ". Rien n'est rempli.", candidats: [] };
      }
      return r.json().then(function (j) {
        var choix = candidats(j && j.results);
        if (!choix.liste.length) {
          return { etat: "refus", refus: choix.refus, message: MESSAGES[choix.refus] || MESSAGES.aucun, candidats: [] };
        }
        return { etat: "ok", candidats: choix.liste, message: "", requetes: 0, cache: false };
      });
    }).then(function (fin) {
      fin.requetes = requetes;
      if (fin.etat === "ok") cache.ecrire(cle, { quand: maintenant(), candidats: fin.candidats });
      return fin;
    }).catch(function () {
      return {
        etat: "erreur",
        message: "La source n'a pas répondu (réseau ou source coupée). Rien n'est rempli.",
        candidats: [],
        requetes: requetes,
        cache: false,
      };
    });
  }

  /*
   * Le candidat choisi -> les propositions de la fiche.
   * Nominatim seulement quand l'adresse du siège manque, une seule fois.
   */
  function preparer(o) {
    o = o || {};
    var c = o.candidat || {};
    if (!c || !c.siren) {
      return Promise.resolve({ etat: "refus", message: "Choisis un enregistrement dans la liste.", propositions: [], requetes: 0 });
    }
    var f = o.fetch || (typeof root.fetch === "function" ? root.fetch.bind(root) : null);
    var baseApi = (o.baseApi || BASE_API).replace(/\/$/, "");
    var baseOsm = (o.baseNominatim || BASE_NOMINATIM).replace(/\/$/, "");
    var delaiMs = o.delaiMs === undefined ? DELAI_MS : o.delaiMs;
    var dormir = o.dormir || function (ms) { return new Promise(function (r) { setTimeout(r, ms); }); };
    var maintenant = o.maintenant || function () { return Date.now(); };
    var date = o.date || aujourdhui();
    var requetes = 0;

    var entetes = { Accept: "application/json" };
    var dansNavigateur = typeof window !== "undefined" && typeof document !== "undefined";
    if (!dansNavigateur) entetes["User-Agent"] = UA;

    var reponse = {
      etat: "ok",
      message: "",
      propositions: propositions(c, date, baseApi),
      manquants: questionsManquantes(c),
      attribution: "",
      requetes: 0,
      cache: false,
    };
    var d = decouperAdresse(c.adresse);
    if (d.rue && d.ville) return Promise.resolve(reponse);
    if (!f) return Promise.resolve(reponse);

    var q = [c.nom, c.commune].filter(Boolean).join(" ");
    return attendre(delaiMs, dormir, maintenant).then(function () {
      requetes++;
      return f(urlNominatim(c.nom, c.commune, baseOsm), { headers: entetes });
    }).then(function (r) {
      if (!r.ok) return reponse;
      return r.json().then(function (liste) {
        var osm = adresseOSM(liste, date);
        if (!osm) return reponse;
        var pick = function (id) {
          var p = null;
          reponse.propositions.forEach(function (x) { if (x.id === id) p = x.valeur; });
          return p;
        };
        var deja = {};
        reponse.propositions.forEach(function (p) { deja[p.id] = true; });
        osm.propositions.forEach(function (p) {
          if (p.id === "adresse" && deja.adresse) return;
          reponse.propositions.push(p);
        });
        reponse.attribution = osm.attribution;
        reponse.requetes = requetes;
        /* La rue vient d'arriver : la question d'adresse n'a plus lieu d'être. */
        var rue = pick("adresse"), cp = pick("codePostal"), vl = pick("ville");
        if (rue) {
          var enrichi = {};
          Object.keys(c).forEach(function (k) { enrichi[k] = c[k]; });
          enrichi.adresse = [rue, cp, vl].filter(Boolean).join(" ");
          reponse.manquants = questionsManquantes(enrichi);
        }
        return reponse;
      });
    }).catch(function () {
      reponse.requetes = requetes;
      return reponse; /* OSM muet : on garde ce que SIRENE a donné */
    });
  }

  /* Double clic : une recherche identique déjà en vol n'est pas relancée. */
  var enVol = {};
  function chercher(o) {
    o = o || {};
    var cle = cleCache(o.nom, o.ville);
    if (enVol[cle]) return enVol[cle];
    var p = rechercher(o);
    enVol[cle] = p;
    var liberer = function () { delete enVol[cle]; };
    p.then(liberer, liberer);
    return p;
  }

  var api = {
    BASE_API: BASE_API,
    BASE_NOMINATIM: BASE_NOMINATIM,
    UA: UA,
    DELAI_MS: DELAI_MS,
    TTL_MS: TTL_MS,
    MAX_CANDIDATS: MAX_CANDIDATS,
    urlAPI: urlAPI,
    urlNominatim: urlNominatim,
    decouperAdresse: decouperAdresse,
    activiteEnLettres: activiteEnLettres,
    refusDe: refusDe,
    candidats: candidats,
    QUESTIONS_MANQUE: QUESTIONS_MANQUE,
    champsManquants: champsManquants,
    questionsManquantes: questionsManquantes,
    propositions: propositions,
    adresseOSM: adresseOSM,
    cleCache: cleCache,
    cacheParDefaut: cacheParDefaut,
    chercher: chercher,
    rechercher: rechercher,
    preparer: preparer,
  };

  root.MontajRecherche = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
