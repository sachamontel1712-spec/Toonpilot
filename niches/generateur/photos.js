/*
 * La règle des photos, en un seul endroit : lue par l'app du générateur, par
 * les essais et par le serveur local.
 *
 * Six photos au plus par site. Chacune a un rôle, dans cet ordre : façade,
 * intérieur, produit ou prestation, équipe, détail, avant/après. Une photo sans
 * description écrite par le commerçant garde sa place : elle prend la phrase
 * neutre de son rôle. Aucune description n'est inventée.
 *
 * Poids et formats : 20 Mo au plus par fichier, JPEG, PNG, WebP, et HEIC quand
 * le navigateur sait le lire. La première photo est produite en 1600 px, les
 * autres en 900 px, en WebP quand c'est plus léger, en JPEG sinon.
 */
(function (root) {
  "use strict";

  var ROLES = [
    { cle: "facade", titre: "Façade", alt: "Façade de la boutique", sert: "montre où l'on entre." },
    { cle: "interieur", titre: "Intérieur", alt: "Intérieur du commerce", sert: "montre la salle ou l'atelier." },
    { cle: "produit", titre: "Produit ou prestation", alt: "Produit ou prestation du commerce", sert: "montre ce que le client achète." },
    { cle: "equipe", titre: "L'équipe", alt: "L'équipe au travail", sert: "montre qui va le recevoir." },
    { cle: "detail", titre: "Un détail", alt: "Détail du métier", sert: "montre la matière ou le geste." },
    { cle: "avant", titre: "Avant / après", alt: "Avant et après le travail", sert: "montre le résultat fini." },
  ];

  var MAX = 6;
  var POIDS_MAX = 20 * 1024 * 1024;
  var FORMATS = ["image/jpeg", "image/png", "image/webp", "image/heic", "image/heif"];

  var MESSAGE_TROP_LOURDE = "Cette photo dépasse 20 Mo. Réduisez-la, ou choisissez une autre photo.";
  var MESSAGE_ILLISIBLE = "Cette photo n'a pas pu être lue. Essayez un JPEG, un PNG ou un WebP ; un fichier HEIC demande un navigateur récent.";
  var MESSAGE_PAS_UNE_PHOTO = "Ce fichier n'est pas une photo. Choisissez un JPEG, un PNG ou un WebP.";

  function octetsMo(n) {
    return Math.round((Number(n || 0) / (1024 * 1024)) * 10) / 10;
  }

  function roleParCle(cle) {
    for (var i = 0; i < ROLES.length; i++) if (ROLES[i].cle === cle) return ROLES[i];
    return null;
  }

  /* Le rôle est choisi par l'utilisateur ; il ne se déduit plus du rang. Une
     photo sans rôle est « à classer » : elle s'affiche quand même, après les
     autres. */
  function roleDe(photo) {
    return roleParCle(photo && photo.role);
  }

  function aClasser(photo) {
    return !roleDe(photo);
  }

  /* La description du commerçant, sinon la phrase neutre du rôle. Jamais une
     phrase inventée sur ce que montre la photo. */
  function altDe(photo) {
    var ecrit = String((photo && photo.alt) || "").trim();
    if (ecrit) return ecrit;
    var role = roleDe(photo);
    return role ? role.alt : "Photo du commerce";
  }

  /* L'ordre de la page : la façade d'abord, puis les rôles dans leur ordre,
     puis les photos à classer, dans l'ordre choisi. */
  function ordonner(liste) {
    var avec = [];
    var sans = [];
    (liste || []).forEach(function (p) {
      (roleDe(p) ? avec : sans).push(p);
    });
    var rang = function (p) {
      return ROLES.indexOf(roleDe(p));
    };
    avec.sort(function (a, b) {
      return rang(a) - rang(b);
    });
    return avec.concat(sans);
  }

  /* Sur la page : une seule photo par rôle, la première de ce rôle, puis les
     photos à classer. Six au plus. Les autres restent dans la fiche. */
  function surPage(liste) {
    var vus = {};
    var out = [];
    ordonner(liste).forEach(function (p) {
      var role = roleDe(p);
      if (role) {
        if (vus[role.cle]) return;
        vus[role.cle] = true;
      }
      out.push(p);
    });
    return out.slice(0, MAX);
  }

  /* La photo principale du site : la façade si elle existe, sinon la première
     de l'ordre choisi. */
  function principale(liste) {
    var l = ordonner(liste);
    return l.length ? l[0] : null;
  }

  /* Les rôles portés par plus d'une photo : l'app le dit, le site garde la
     première. Aucune photo n'est refusée. */
  function doublons(liste) {
    var n = {};
    (liste || []).forEach(function (p) {
      var role = roleDe(p);
      if (role) n[role.cle] = (n[role.cle] || 0) + 1;
    });
    return ROLES.filter(function (r) {
      return (n[r.cle] || 0) > 1;
    }).map(function (r) {
      return { role: r, nombre: n[r.cle] };
    });
  }

  function nbAClasser(liste) {
    return (liste || []).filter(aClasser).length;
  }

  /* Le rôle choisi, ou vide pour « à classer ». */
  function avecRole(liste, i, cle) {
    var copie = (liste || []).slice();
    if (i < 0 || i >= copie.length) return copie;
    copie[i] = Object.assign({}, copie[i], { role: roleParCle(cle) ? cle : "" });
    return copie;
  }

  /* Monter / descendre : l'ordre choisi est celui de la fiche. */
  function deplacer(liste, de, vers) {
    var copie = (liste || []).slice();
    if (de < 0 || de >= copie.length || vers < 0 || vers >= copie.length || de === vers) return copie;
    var x = copie.splice(de, 1)[0];
    copie.splice(vers, 0, x);
    return copie;
  }

  /* Ce que l'app dit des rôles : combien restent à classer, et quel rôle est
     déjà pris. */
  function etatRoles(liste) {
    var restants = nbAClasser(liste);
    var doubles = doublons(liste);
    var l = [];
    if (restants) {
      l.push(
        restants === 1
          ? "1 photo est encore à classer : elle s'affiche après les autres."
          : restants + " photos sont encore à classer : elles s'affichent après les autres.",
      );
    }
    doubles.forEach(function (d) {
      l.push("Deux photos en " + d.role.titre + " : la première est utilisée sur la page.");
    });
    return l;
  }

  function altEcrit(photo) {
    return !!String((photo && photo.alt) || "").trim();
  }

  /* 1600 px pour la photo d'en-tête, 900 px pour les autres. */
  function cible(rang) {
    return Number(rang) === 0 ? 1600 : 900;
  }

  /* Le refus, avant de lire le fichier. Chaîne vide : le fichier passe. */
  function refusFichier(fichier) {
    if (!fichier) return MESSAGE_PAS_UNE_PHOTO;
    var type = String(fichier.type || "").toLowerCase();
    if (type && FORMATS.indexOf(type) < 0) return MESSAGE_PAS_UNE_PHOTO;
    if (Number(fichier.size) > POIDS_MAX) return MESSAGE_TROP_LOURDE;
    if (!Number(fichier.size)) return MESSAGE_ILLISIBLE;
    return "";
  }

  /* WebP quand il est plus léger, JPEG sinon. */
  function choisirFormat(webp, jpeg) {
    var w = webp && webp.src ? webp : null;
    var j = jpeg && jpeg.src ? jpeg : null;
    if (!w) return j;
    if (!j) return w;
    return w.octets <= j.octets ? w : j;
  }

  function nomFichier(rang, type) {
    var ext = String(type || "").indexOf("webp") >= 0 ? "webp" : "jpg";
    return "photo-" + (Number(rang) + 1) + "." + ext;
  }

  /* Ce qui manque encore, à côté du sélecteur. */
  function manque(nombre) {
    var n = Number(nombre) || 0;
    if (n >= MAX) return MAX + " photos : le maximum. Les autres restent dans la fiche, pas sur la page.";
    return (
      n + (n === 1 ? " photo sur " : " photos sur ") + MAX +
      ". Une photo sans rôle s'affiche quand même, après celles qui en ont un."
    );
  }

  /* Douze photos données : six sur la page, les autres restent dans la fiche. */
  function trop(nombre) {
    var n = Number(nombre) || 0;
    if (n <= MAX) return "";
    var reste = n - MAX;
    return (
      n + " photos données : les " + MAX + " premières restent sur la page, " +
      (reste === 1 ? "la dernière reste dans la fiche." : "les " + reste + " dernières restent dans la fiche.")
    );
  }

  root.MontajPhotos = {
    ROLES: ROLES,
    MAX: MAX,
    POIDS_MAX: POIDS_MAX,
    FORMATS: FORMATS,
    MESSAGE_TROP_LOURDE: MESSAGE_TROP_LOURDE,
    MESSAGE_ILLISIBLE: MESSAGE_ILLISIBLE,
    MESSAGE_PAS_UNE_PHOTO: MESSAGE_PAS_UNE_PHOTO,
    octetsMo: octetsMo,
    roleDe: roleDe,
    roleParCle: roleParCle,
    aClasser: aClasser,
    altDe: altDe,
    ordonner: ordonner,
    surPage: surPage,
    principale: principale,
    doublons: doublons,
    nbAClasser: nbAClasser,
    avecRole: avecRole,
    deplacer: deplacer,
    etatRoles: etatRoles,
    altEcrit: altEcrit,
    cible: cible,
    refusFichier: refusFichier,
    choisirFormat: choisirFormat,
    nomFichier: nomFichier,
    manque: manque,
    trop: trop,
  };
})(typeof globalThis !== "undefined" ? globalThis : this);
