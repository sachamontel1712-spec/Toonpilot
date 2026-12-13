/*
 * Pré-remplir une fiche avec des informations publiques.
 *
 * Deux sources, et deux seulement :
 *   - API Recherche d'entreprises (DINUM) : identité, adresse, SIREN/SIRET.
 *   - Nominatim (OpenStreetMap) : l'adresse, quand SIRENE n'en donne pas.
 *
 * Ce que ce fichier ne fait pas, volontairement :
 *   - il ne lit jamais les dirigeants, les finances ni les dates de naissance ;
 *   - il n'envoie rien à un service d'IA ;
 *   - il ne balaie pas une ville : une recherche = un nom + une commune ;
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
  var CLE_CACHE = "montaj.recherche.v1";

  /* Les seuls champs qu'on sait remplir, et leur source. */
  var SOURCE_API = { nom: "API Recherche d'entreprises", url: BASE_API + "/docs", licence: "SIRENE, Licence Ouverte 2.0" };
  var SOURCE_OSM = { nom: "OpenStreetMap (Nominatim)", url: "https://www.openstreetmap.org/copyright", licence: "ODbL" };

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

  function urlAPI(nom, ville, base) {
    var q = [nom, ville].filter(Boolean).join(" ").trim();
    /* minimal + include=siege : l'API ne renvoie ni dirigeants, ni finances,
       ni établissements. On ne demande que ce qu'on sait utiliser. */
    return (
      (base || BASE_API) +
      "/search?q=" + encodeURIComponent(q) +
      "&per_page=5&page=1&minimal=true&include=siege"
    );
  }

  function urlNominatim(nom, ville, base) {
    return (
      (base || BASE_NOMINATIM) +
      "/search?format=jsonv2&addressdetails=1&limit=1&q=" +
      encodeURIComponent([nom, ville].filter(Boolean).join(" "))
    );
  }

  /* Le bon résultat, ou aucun. Un nom qui ne ressemble pas ne passe pas : mieux
     vaut zéro proposition qu'une fiche sur le mauvais commerce. */
  function choisir(resultats, nom, ville) {
    var n = norm(nom), v = norm(ville);
    if (!resultats || !resultats.length) return { refus: "aucun" };
    var gardes = (resultats || []).filter(function (r) {
      if (!r) return false;
      if (r.statut_diffusion && r.statut_diffusion !== "O") return false;
      if (r.siege && r.siege.statut_diffusion_etablissement && r.siege.statut_diffusion_etablissement !== "O") return false;
      return true;
    });
    if (!gardes.length) return { refus: "non_diffusable" };
    var proches = gardes.filter(function (r) {
      var nn = norm(r.nom_complet || r.nom_raison_sociale);
      if (!nn || !n) return false;
      if (nn !== n && nn.indexOf(n) < 0 && n.indexOf(nn) < 0) return false;
      if (v) {
        var d = decouperAdresse((r.siege && r.siege.adresse) || "");
        var vv = norm(d.ville);
        if (vv && vv !== v && vv.indexOf(v) < 0) return false;
      }
      return true;
    });
    if (!proches.length) return { refus: "ambigu", nombre: gardes.length };
    /* Un seul établissement ouvert, et c'est celui du siège quand il existe. */
    proches.sort(function (a, b) {
      var oa = a.etat_administratif === "A" ? 0 : 1;
      var ob = b.etat_administratif === "A" ? 0 : 1;
      return oa - ob;
    });
    return { entreprise: proches[0], nombre: proches.length };
  }

  /* L'entreprise -> les propositions de la fiche. Liste blanche : tout le reste
     (dirigeants, finances, effectifs, dates de naissance) est ignoré. */
  function propositions(r, date, baseApi) {
    var out = [];
    var siege = (r && r.siege) || {};
    var d = decouperAdresse(siege.adresse);
    var nom = r.nom_complet || r.nom_raison_sociale || "";
    var source = { nom: SOURCE_API.nom, url: (baseApi || BASE_API) + "/docs", date: date, licence: SOURCE_API.licence };
    var ajouter = function (id, valeur, champ) {
      if (!valeur || !String(valeur).trim()) return;
      out.push({ id: id, valeur: String(valeur).trim(), champ: champ, source: source });
    };
    ajouter("nom", initiale(nom), "nom_complet");
    ajouter("adresse", d.rue, "siege.adresse");
    ajouter("codePostal", siege.code_postal || d.codePostal, "siege.code_postal");
    ajouter("ville", d.ville, "siege.adresse");
    ajouter("m_siret", siege.siret, "siege.siret");
    ajouter("m_rcs", r.siren, "siren");
    ajouter("m_siege", siege.adresse, "siege.adresse");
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
     sept jours. Le cache ne garde que les propositions, pas la réponse brute. */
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

  /*
   * chercher({nom, ville, fetch, cache, baseApi, baseNominatim, delaiMs,
   *          dormir, maintenant, date})
   * -> { etat, message, propositions, attribution, requetes, cache }
   *    etat : "ok" | "refus" | "erreur"
   */
  function chercher(o) {
    o = o || {};
    var nom = String(o.nom || "").trim();
    var ville = String(o.ville || "").trim();
    var f = o.fetch || (typeof root.fetch === "function" ? root.fetch.bind(root) : null);
    var cache = o.cache || cacheParDefaut();
    var baseApi = (o.baseApi || BASE_API).replace(/\/$/, "");
    var baseOsm = (o.baseNominatim || BASE_NOMINATIM).replace(/\/$/, "");
    var delaiMs = o.delaiMs === undefined ? DELAI_MS : o.delaiMs;
    var dormir = o.dormir || function (ms) { return new Promise(function (r) { setTimeout(r, ms); }); };
    var maintenant = o.maintenant || function () { return Date.now(); };
    var date = o.date || aujourdhui();
    var requetes = 0;
    var cle = cleCache(nom, ville);

    if (!nom) return Promise.resolve({ etat: "refus", message: "Écrivez le nom du commerce.", propositions: [], requetes: 0 });
    if (!f) return Promise.resolve({ etat: "erreur", message: "Ce navigateur ne sait pas interroger une source.", propositions: [], requetes: 0 });

    var garde = cache.lire(cle);
    if (garde && garde.quand && maintenant() - garde.quand < TTL_MS && garde.reponse) {
      /* Une copie : l'objet en cache garde son compte de requêtes d'origine. */
      var r0 = {};
      Object.keys(garde.reponse).forEach(function (k) { r0[k] = garde.reponse[k]; });
      r0.cache = true;
      r0.requetes = 0;
      return Promise.resolve(r0);
    }

    /* En-têtes : User-Agent quand l'hôte le permet (Bun), référence de l'outil
       sinon. Le navigateur interdit de changer User-Agent ; l'API le recommande
       sans l'exiger. */
    var entetes = { Accept: "application/json" };
    /* Un navigateur interdit de changer User-Agent : on ne le pose que hors
       navigateur (Bun), où l'en-tête part vraiment. */
    var dansNavigateur = typeof window !== "undefined" && typeof document !== "undefined";
    if (!dansNavigateur) entetes["User-Agent"] = UA;

    var reponse = { etat: "ok", message: "", propositions: [], attribution: "", requetes: 0, cache: false };

    return attendre(delaiMs, dormir, maintenant).then(function () {
      requetes++;
      return f(urlAPI(nom, ville, baseApi), { headers: entetes });
    }).then(function (r) {
      if (r.status === 429) {
        return { etat: "erreur", message: "La source demande d'attendre (trop de requêtes). Réessayez dans une minute.", propositions: [] };
      }
      if (!r.ok) {
        return { etat: "erreur", message: "La source a répondu " + r.status + ". Rien n'est rempli.", propositions: [] };
      }
      return r.json().then(function (j) { return { json: j }; });
    }).then(function (res) {
      if (res.etat) return res;
      var choix = choisir(res.json && res.json.results, nom, ville);
      if (choix.refus === "non_diffusable") {
        return { etat: "refus", message: "Fiche non diffusible : l'exploitant s'est opposé à la diffusion de ses données. Aucun pré-remplissage, rien n'est affiché.", propositions: [] };
      }
      if (choix.refus === "aucun") {
        return { etat: "refus", message: "Aucun commerce trouvé à ce nom. Vérifiez l'orthographe, ou remplissez à la main.", propositions: [] };
      }
      if (choix.refus === "ambigu") {
        return { etat: "refus", message: "Aucun résultat ne correspond à ce nom dans cette commune (" + choix.nombre + " autre(s) trouvé(s)). Ajoutez la commune, ou remplissez à la main.", propositions: [] };
      }
      var r = choix.entreprise;
      if (r.opposition_diffusion_commerciale) {
        return { etat: "refus", message: "L'exploitant s'oppose à la réutilisation commerciale de ses données. Aucun pré-remplissage.", propositions: [] };
      }
      if (r.etat_administratif === "C") {
        return { etat: "refus", message: "Entreprise fermée au registre (état « cessée »). Rien n'est proposé : vérifiez avec le commerçant.", propositions: [] };
      }
      reponse.propositions = propositions(r, date, baseApi);
      var d = decouperAdresse((r.siege && r.siege.adresse) || "");
      if (!d.rue || !d.ville) {
        return attendre(delaiMs, dormir, maintenant).then(function () {
          requetes++;
          return f(urlNominatim(nom, ville, baseOsm), { headers: entetes });
        }).then(function (o) {
          if (!o.ok) return reponse; /* OSM muet : on garde ce que SIRENE a donné */
          return o.json().then(function (liste) {
            var osm = adresseOSM(liste, date);
            if (!osm) return reponse;
            var deja = {};
            reponse.propositions.forEach(function (p) { deja[p.id] = true; });
            osm.propositions.forEach(function (p) {
              if (p.id === "adresse" && deja.adresse) return;
              reponse.propositions.push(p);
            });
            reponse.attribution = osm.attribution;
            return reponse;
          });
        });
      }
      return reponse;
    }).then(function (fin) {
      fin.requetes = requetes;
      if (fin.etat === "ok") cache.ecrire(cle, { quand: maintenant(), reponse: fin });
      return fin;
    }).catch(function () {
      return {
        etat: "erreur",
        message: "La source n'a pas répondu (réseau ou source coupée). Rien n'est rempli.",
        propositions: [],
        requetes: requetes,
        cache: false,
      };
    });
  }

  var api = {
    BASE_API: BASE_API,
    BASE_NOMINATIM: BASE_NOMINATIM,
    UA: UA,
    DELAI_MS: DELAI_MS,
    TTL_MS: TTL_MS,
    urlAPI: urlAPI,
    urlNominatim: urlNominatim,
    decouperAdresse: decouperAdresse,
    choisir: choisir,
    propositions: propositions,
    adresseOSM: adresseOSM,
    cleCache: cleCache,
    cacheParDefaut: cacheParDefaut,
    chercher: chercher,
  };

  root.MontajRecherche = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
