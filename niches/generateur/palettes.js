/*
 * Palettes proposées — Montaj / outil « Niches ».
 * Version : 2026-12-13 (v1, propositions par métier).
 *
 * Quand la marque n'a pas de couleurs utilisables (pas de logo, ou deux teintes
 * qui se battent), le générateur ne subit pas la marque : il propose trois
 * palettes cohérentes pour le métier. Les trois dominantes d'un métier sont à
 * 60° l'une de l'autre au moins, et deux palettes quelconques à 30° au moins :
 * elles se distinguent au premier coup d'œil, pas à la nuance. Chacune suit la règle du lot :
 * une teinte principale, sa version claire, sa version foncée (calculée par
 * palette.js), l'accent de la règle, un fond très légèrement teinté, un texte
 * sombre. Un seul grand aplat de marque, accent au bouton, contraste 4,5:1.
 *
 * La méthode vient de cinq étapes (identité, principale, secondaires, fond,
 * texte) ; les schémas retenus sont l'analogue, le monochromatique et le
 * complémentaire divisé. Les schémas à plus de trois teintes (triadique,
 * tétradique, carré) et le néon sont écartés.
 *
 * Aucune dépendance, aucune requête. Sert au navigateur et à Bun.
 */
(function (root) {
  "use strict";

  var P = root.MontajPalette;
  if (!P && typeof require !== "undefined") P = require("./palette.js");

  var METHODE = [
    "Identité : trois adjectifs et le public, avant toute couleur.",
    "Principale : une seule teinte, portée par l'en-tête une seule fois.",
    "Secondaires : une seule, voisine de la principale ou version claire.",
    "Fond : clair, très légèrement teinté, jamais gris plat.",
    "Texte : sombre, 4,5:1 au moins sur le fond.",
  ];

  var SCHEMAS = {
    mono: "monochromatique",
    analogue: "analogue",
    divisee: "complémentaire divisée",
  };

  /* Le métier donne le template (forme du site) et le secteur de secours. */
  var METIERS = {
    boulanger: { nom: "Boulanger", template: "bouche", palettes: [] },
    coiffeur: { nom: "Coiffeur", template: "rdv", palettes: [] },
    artisan: { nom: "Artisan du bâtiment", template: "artisan", palettes: [] },
  };

  /*
   * Chaque palette : un nom court, un schéma, une couleur principale, la
   * seconde couleur (voisine à 30° au plus, ou sa version claire), le fond, le
   * texte, et parfois la teinte d'accent imposée (162° ou 198°).
   * Les teintes sont choisies pour le métier, pas copiées d'un article.
   */
  METIERS.boulanger.palettes = [
    { id: "boulanger-fournil", nom: "Fournil", schema: "analogue", couleur: "#8e4829", couleur2: "#865727", fond: "#f8f5f4", texte: "#2d1d16" },
    { id: "boulanger-seigle", nom: "Seigle", schema: "mono", couleur: "#596f25", fond: "#f7f8f4", texte: "#262d16" },
    { id: "boulanger-verger", nom: "Verger", schema: "analogue", couleur: "#307e47", couleur2: "#2d7652", fond: "#f4f8f5", texte: "#162d1d" },
];

METIERS.coiffeur.palettes = [
    { id: "coiffeur-lagune", nom: "Lagune", schema: "analogue", couleur: "#2b6882", couleur2: "#29527a", fond: "#f4f7f8", texte: "#16262d" },
    { id: "coiffeur-prune", nom: "Prune", schema: "analogue", couleur: "#48327b", couleur2: "#522f74", fond: "#f5f4f8", texte: "#1d162d" },
    { id: "coiffeur-fuchsia", nom: "Fuchsia", schema: "analogue", couleur: "#8a2e6e", couleur2: "#822b57", fond: "#f8f4f7", texte: "#2d1626" },
];

METIERS.artisan.palettes = [
    { id: "artisan-ambre", nom: "Ambre", schema: "mono", couleur: "#736221", fond: "#f8f7f4", texte: "#2d2816" },
    { id: "artisan-olive", nom: "Olive", schema: "analogue", couleur: "#3f7e30", couleur2: "#4a762d", fond: "#f5f8f4", texte: "#1a2d16" },
    { id: "artisan-ardoise", nom: "Ardoise", schema: "analogue", couleur: "#317265", couleur2: "#2e6b53", fond: "#f4f8f7", texte: "#162d28" },
];

/* Une palette déclarée devient une palette complète : dominante, version
     claire, version foncée, accent, ratios. Le calcul reste celui de
     palette.js, pour que l'aperçu et le site livré ne divergent jamais. */
  function construire(declaration, metier) {
    var m = METIERS[metier] || METIERS.boulanger;
    var d = declaration;
    var p = P.construire({
      couleur: d.couleur,
      couleur2: d.couleur2,
      secteur: m.template,
      fond: d.fond,
      texte: d.texte,
      teinteAccent: d.teinteAccent,
    });
    return {
      id: d.id,
      nom: d.nom,
      schema: d.schema,
      schemaNom: SCHEMAS[d.schema] || d.schema,
      metier: metier,
      metierNom: m.nom,
      template: m.template,
      couleur: d.couleur,
      couleur2: d.couleur2,
      fond: p.fond,
      texte: p.texte,
      teinteAccent: d.teinteAccent || 0,
      dominante: p.dominante,
      marque: p.marque || p.dominante,
      aplat: p.aplat || p.dominante,
      secondaire: p.secondaire,
      profonde: p.profonde,
      accent: p.accent,
      surDominante: p.surDominante,
      surSecondaire: p.surSecondaire,
      surAccent: p.surAccent,
      ratios: p.ratios,
      alerte: p.alerte,
      notes: p.notes,
    };
  }

  function proposer(metier) {
    var m = METIERS[metier] || METIERS.boulanger;
    return m.palettes.map(function (d) {
      return construire(d, metier);
    });
  }

  function lister() {
    var out = [];
    Object.keys(METIERS).forEach(function (cle) {
      proposer(cle).forEach(function (p) {
        out.push(p);
      });
    });
    return out;
  }

  function parId(id) {
    var tous = lister();
    for (var i = 0; i < tous.length; i++) if (tous[i].id === id) return tous[i];
    return null;
  }

  /* Ce qu'une palette doit tenir. Rend la liste des problèmes, vide si tout
     passe : le contrôle du générateur s'en sert tel quel. */
  function verifier(pal) {
    var pb = [];
    if (!pal) return ["palette absente"];
    var h1 = P.versHsl(pal.couleur).h;
    var h2 = P.versHsl(pal.secondaire).h;
    var ecart = P.ecartTeinte(h1, h2);
    var ecartDeclare = pal.couleur2 ? P.ecartTeinte(h1, P.versHsl(pal.couleur2).h) : 0;
    var s1 = P.versHsl(pal.couleur).s;
    var l1 = P.versHsl(pal.couleur).l;
    var sp = P.versHsl(pal.accent);
    var ecartAccent = P.ecartTeinte(h1, sp.h);

    if (!/^#[0-9a-f]{6}$/.test(pal.couleur) || !/^#[0-9a-f]{6}$/.test(pal.fond) || !/^#[0-9a-f]{6}$/.test(pal.texte)) {
      pb.push("une couleur n'est pas en hex à six chiffres");
    }
    if (s1 < 0.15) pb.push("la couleur principale est neutre : l'identité ne se voit pas");
    if (s1 > 0.8 && l1 > 0.45) pb.push("la couleur principale est trop vive (néon)");
    /* Aplat de marque : même teinte, saturation plafonnée à 0,70. */
    var aHsl = P.versHsl(pal.dominante);
    if (aHsl.s > 0.71) pb.push("aplat de marque à saturation " + aHsl.s.toFixed(2) + ", au-delà de 0,70");
    if (P.ecartTeinte(aHsl.h, h1) > 1) pb.push("la teinte de l'aplat a bougé de " + Math.round(P.ecartTeinte(aHsl.h, h1)) + "°");
    if (ecartDeclare > 30) pb.push("les deux couleurs déclarées sont à " + Math.round(ecartDeclare) + "° : elles se battent");
    if (pal.schema === "analogue" && (ecart < 10 || ecart > 30)) pb.push("schéma analogue : écart de " + Math.round(ecart) + "°, attendu 10-30°");
    if (pal.schema !== "analogue" && ecart > 8) pb.push("schéma " + pal.schemaNom + " : la seconde couleur doit rester la même teinte");
    if (ecartAccent < 150 || ecartAccent > 210) pb.push("l'accent est à " + Math.round(ecartAccent) + "° de la principale, hors de 150-210°");
    /* L'accent garde la saturation effective de l'aplat, à 0,15 près. */
    if (Math.abs(sp.s - aHsl.s) > 0.15 + 0.001)
      pb.push("saturation de l'accent " + sp.s.toFixed(2) + " contre " + aHsl.s.toFixed(2) + " pour l'aplat : écart au-delà de 0,15");
    if (sp.h >= 40 && sp.h <= 90) pb.push("teinte d'accent dans la plage olive 40-90°");

    var r = pal.ratios || {};
    /* Seuil 4,5:1 plus une marge de 0,3 : une palette proposée vise 4,8:1. */
    if (!(r.texteFond >= 4.8)) pb.push("texte sur fond à " + r.texteFond + ":1, marge sous 0,3");
    if (!(r.dominante >= 4.8)) pb.push("texte sur la dominante à " + r.dominante + ":1, marge sous 0,3");
    if (!(r.accent >= 4.8)) pb.push("texte sur l'accent à " + r.accent + ":1, marge sous 0,3");
    if (!(r.accentFond >= 4.8)) pb.push("accent sur le fond à " + r.accentFond + ":1, marge sous 0,3");
    if (pal.alerte) pb.push("palette en alerte : " + (pal.notes || []).join(" "));
    return pb;
  }

  root.MontajPalettes = {
    METHODE: METHODE,
    SCHEMAS: SCHEMAS,
    METIERS: METIERS,
    proposer: proposer,
    lister: lister,
    parId: parId,
    verifier: verifier,
    construire: construire,
  };
  if (typeof module !== "undefined" && module.exports) module.exports = root.MontajPalettes;
})(typeof globalThis !== "undefined" ? globalThis : this);
