/*
 * Les réglages du site, écrits une seule fois — Montaj / outil « Niches ».
 *
 * La page du générateur et l'app Montaj lisent la même liste, écrivent les
 * mêmes valeurs et vérifient les mêmes règles. Aucun réglage n'est réécrit
 * ailleurs : ce fichier est le seul endroit qui dit ce qui existe.
 *
 * Ce qui agit vraiment sur la page livrée :
 *   - le template : la forme du site et ses mots (bouche, artisan, rdv) ;
 *   - la couleur de marque 1, et la 2 quand le client en a une ;
 *   - la palette proposée : elle remplit les deux couleurs, le fond, le texte
 *     et la teinte d'accent.
 *
 * Ce qui n'agit pas encore : l'offre (site neuf ou refonte) et les deux cases
 * d'accord ne changent qu'un commentaire dans la page. Elles sont donc marquées
 * « pas encore actif », jamais présentées comme un réglage utile.
 *
 * Les règles viennent de palette.js : un seul grand aplat de marque, accent au
 * bouton principal, contraste 4,5:1, aplat plafonné à 0,70 de saturation, accent
 * à ±0,15 de l'aplat, deux couleurs de marque à 30° au plus.
 *
 * Aucune dépendance, aucune requête. Sert au navigateur et à Bun.
 */
(function (root) {
  "use strict";

  var P = root.MontajPalette;
  var PAL = root.MontajPalettes;
  if ((!P || !PAL) && typeof require !== "undefined") {
    P = require("./palette.js");
    PAL = require("./palettes.js");
  }

  /* Les trois formes de site. Les noms sont ceux de moteur.js. */
  var TEMPLATES = [
    { id: "bouche", nom: "Commerce de bouche" },
    { id: "artisan", nom: "Artisan" },
    { id: "rdv", nom: "Service à rendez-vous" },
  ];

  /* L'offre vendue : affichée, mais sans effet visible dans la page. */
  var OFFRES = [
    { id: "neuf", nom: "Site neuf" },
    { id: "refonte", nom: "Refonte d'un site existant" },
  ];

  var INACTIFS = [
    "L'offre (site neuf ou refonte) et l'accord écrit changent un commentaire dans la page, rien de visible : pas encore actif.",
    "Le logo du client n'est ni gardé ni envoyé par le générateur : il n'est pas proposé ici.",
  ];

  var METIER_DU_TEMPLATE = { bouche: "boulanger", artisan: "artisan", rdv: "coiffeur" };

  function defaut() {
    return {
      template: "bouche",
      palette: "",
      couleur: "#1f7a4d",
      couleur2: "",
      fond: "",
      texte: "",
      fondSombre: "",
      texteSombre: "",
      teinteAccent: 0,
      offre: "neuf",
      accordEcrit: false,
      contenuFourni: true,
    };
  }

  function unTemplate(id) {
    for (var i = 0; i < TEMPLATES.length; i++) if (TEMPLATES[i].id === id) return TEMPLATES[i];
    return TEMPLATES[0];
  }

  function uneOffre(id) {
    for (var i = 0; i < OFFRES.length; i++) if (OFFRES[i].id === id) return OFFRES[i];
    return OFFRES[0];
  }

  function hex(v) {
    return P && P.normaliserHex ? P.normaliserHex(v) : "";
  }

  /** Les palettes proposées, telles que palettes.js les calcule. */
  function palettes() {
    return PAL ? PAL.lister() : [];
  }

  function paletteDe(id) {
    return PAL ? PAL.parId(id) : null;
  }

  /* Une valeur fausse ne passe jamais : elle retombe sur le défaut. */
  function normaliser(brut) {
    var d = defaut();
    var b = brut || {};
    var r = {
      template: unTemplate(String(b.template || "")).id,
      palette: paletteDe(String(b.palette || "")) ? String(b.palette) : "",
      couleur: hex(b.couleur) || d.couleur,
      couleur2: hex(b.couleur2) || "",
      fond: hex(b.fond) || "",
      texte: hex(b.texte) || "",
      fondSombre: hex(b.fondSombre) || "",
      texteSombre: hex(b.texteSombre) || "",
      teinteAccent: 0,
      offre: uneOffre(String(b.offre || "")).id,
      accordEcrit: b.accordEcrit === true || b.accordEcrit === "oui" || b.accordEcrit === "true" || b.accordEcrit === "1",
      contenuFourni: b.contenuFourni === false || b.contenuFourni === "non" || b.contenuFourni === "false" ? false : true,
    };
    var teinte = Number(b.teinteAccent);
    if (r.palette && isFinite(teinte)) r.teinteAccent = Math.round(((teinte % 360) + 360) % 360);
    return r;
  }

  /* Une palette choisie remplit les couleurs, le fond, le texte et l'accent.
     Le template reste celui que Sacha a choisi. */
  function appliquer(brut) {
    var r = normaliser(brut);
    var p = r.palette ? paletteDe(r.palette) : null;
    if (p) {
      r.couleur = p.couleur;
      r.couleur2 = p.couleur2 || "";
      r.fond = p.fond;
      r.texte = p.texte;
      r.teinteAccent = p.teinteAccent || 0;
      /* Une palette remplit aussi les deux couleurs du mode sombre, sauf
         choix déjà tapé à la main. */
      if (P && P.sombre) {
        var s = P.sombre(
          { dominante: p.couleur, secondaire: p.couleur2 || p.couleur, accent: p.accent },
          { fond: r.fondSombre, texte: r.texteSombre }
        );
        if (s) {
          if (!r.fondSombre) r.fondSombre = s.fond;
          if (!r.texteSombre) r.texteSombre = s.texte;
        }
      }
    } else {
      r.fond = "";
      r.texte = "";
      r.teinteAccent = 0;
    }
    return r;
  }

  /** Le mode sombre effectif, couleurs tapées comprises. */
  function sombreEffectif(brut) {
    var r = appliquer(brut);
    if (!P || !P.sombre) return null;
    return P.sombre(paletteEffective(r) || {}, { fond: r.fondSombre, texte: r.texteSombre });
  }

  /** La palette effective que le site va utiliser, règles calculées. */
  function paletteEffective(brut) {
    var r = appliquer(brut);
    if (!P || !P.construire) return null;
    return P.construire({
      couleur: r.couleur,
      couleur2: r.couleur2,
      secteur: r.template,
      fond: r.fond,
      texte: r.texte,
      teinteAccent: r.teinteAccent,
    });
  }

  /* Les règles du lot, vérifiées sur la palette effective : ce que le site
     livré montrera vraiment. Liste vide = tout passe. */
  function verifier(brut) {
    var r = appliquer(brut);
    var p = paletteEffective(r);
    if (!p) return ["palette indisponible"];
    var pb = [];
    var aplat = P.versHsl(p.aplat);
    var accent = P.versHsl(p.accent);
    var principale = P.versHsl(r.couleur);
    var dominante = P.versHsl(p.dominante);

    if (r.couleur2) {
      var ecartMarque = P.ecartTeinte(principale.h, P.versHsl(r.couleur2).h);
      if (ecartMarque > 30) pb.push("les deux couleurs de marque sont à " + Math.round(ecartMarque) + "°, 30° au plus");
    }
    if (aplat.s > 0.71) pb.push("aplat de marque à saturation " + aplat.s.toFixed(2) + ", au-delà de 0,70");
    if (Math.abs(accent.s - aplat.s) > 0.15 + 0.001)
      pb.push("saturation de l'accent " + accent.s.toFixed(2) + " contre " + aplat.s.toFixed(2) + " pour l'aplat");
    var ecartAccent = P.ecartTeinte(dominante.h, accent.h);
    if (ecartAccent < 150 || ecartAccent > 210) pb.push("l'accent est à " + Math.round(ecartAccent) + "° de la dominante, hors de 150-210°");
    var rat = p.ratios || {};
    if (!(rat.texteFond >= 4.5)) pb.push("texte sur fond à " + rat.texteFond + ":1");
    if (!(rat.dominante >= 4.5)) pb.push("texte sur la dominante à " + rat.dominante + ":1");
    if (!(rat.accent >= 4.5)) pb.push("texte sur l'accent à " + rat.accent + ":1");
    if (!(rat.accentFond >= 4.5)) pb.push("accent sur le fond à " + rat.accentFond + ":1");
    return pb;
  }

  /* Ce que les deux écrans affichent : la liste, et rien d'inventé. */
  function catalogue() {
    return {
      templates: TEMPLATES.slice(),
      offres: OFFRES.slice(),
      palettes: palettes().map(function (p) {
        return {
          id: p.id,
          nom: p.nom,
          metier: p.metier,
          metierNom: p.metierNom,
          template: p.template,
          couleur: p.couleur,
          couleur2: p.couleur2 || "",
          fond: p.fond,
          texte: p.texte,
          teinteAccent: p.teinteAccent || 0,
          accent: p.accent,
        };
      }),
      defaut: defaut(),
      modes: [
        { id: "auto", nom: "Automatique (le système du visiteur)" },
        { id: "clair", nom: "Clair" },
        { id: "sombre", nom: "Sombre" },
      ],
      inactifs: INACTIFS.slice(),
    };
  }

  var api = {
    TEMPLATES: TEMPLATES,
    OFFRES: OFFRES,
    INACTIFS: INACTIFS,
    defaut: defaut,
    normaliser: normaliser,
    appliquer: appliquer,
    paletteEffective: paletteEffective,
    sombreEffectif: sombreEffectif,
    verifier: verifier,
    palettes: palettes,
    paletteDe: paletteDe,
    catalogue: catalogue,
  };

  root.MontajReglages = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
