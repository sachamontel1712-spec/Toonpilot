/*
 * Moteur de site vitrine statique — Montaj / outil « Niches ».
 * Version : 2026-12-13 (v3, trois templates).
 *
 * Entrée  : une fiche (objet JSON, voir donnees-boulanger.json).
 * Sortie  : { html, css, legalHtml } — des chaînes, aucun fichier écrit ici.
 *
 * Trois templates : commerce de bouche, artisan, service à rendez-vous.
 * Les règles sont les mêmes ; la forme et les mots changent.
 *
 * La palette vient du module palette.js : deux analogues (les couleurs de la
 * marque, jamais retouchées) plus un accent complémentaire calculé. Le CSS
 * écrit la palette dans un commentaire @palette que le contrôle relit.
 *
 * Un seul grand aplat de marque par page : l'en-tête. Les bandes et le pied de
 * page gardent une teinte très claire et un trait de la marque ; l'accent ne
 * sert qu'au bouton et à de petits détails, jamais aux prix ni aux titres.
 *
 * Ce que le moteur garantit encore : titre de 60 caractères au plus, un seul
 * h1, un texte de remplacement par image, JSON-LD complet, une police, cinq
 * entrées de menu, un bouton principal par section, paragraphes de 3 lignes,
 * téléphone et adresse cliquables, mentions légales à compléter, zones
 * tactiles de 44 px au moins.
 */
(function (root) {
  "use strict";

  var VERSION = "2026-12-13";
  var JOURS = ["lundi", "mardi", "mercredi", "jeudi", "vendredi", "samedi", "dimanche"];
  var JOURS_COURT = ["Lun", "Mar", "Mer", "Jeu", "Ven", "Sam", "Dim"];
  var JOURS_SCHEMA = [
    "Monday",
    "Tuesday",
    "Wednesday",
    "Thursday",
    "Friday",
    "Saturday",
    "Sunday",
  ];

  var FOND = "#ffffff";
  var TEXTE = "#15181d";

  /* Une seule phrase, au même endroit. Elle apparaît en tête de chaque page
     juridique, sur la fiche et sur la feuille de rendez-vous. Le contrôle la
     cherche mot pour mot : si elle manque, la mise en ligne est refusée. */
  var LIGNE_MODELE =
    "Modèle de départ à relire par le commerçant, ne tient pas lieu de conseil juridique.";

  /* Politique de sécurité. Aucun script en ligne, aucune ressource d'un autre
     site : les pages n'utilisent que leur propre CSS, et le bloc JSON-LD, qui
     n'est pas exécuté (vérifié dans Chrome : aucune violation signalée).
     frame-ancestors n'est pas lue dans une balise <meta> : la vraie valeur
     voyage dans le fichier _headers, à la racine du site. */

  /* Le libellé long commence toujours par le libellé court : le h1 et le titre
     contiennent donc le métier, et le contrôle le vérifie sans exception. */
  var METIERS = {
    professionnel: { court: "Commerce", long: "Commerce", accent: "#334155" },
    boulanger: { court: "Boulangerie", long: "Boulangerie artisanale", accent: "#b45309" },
    artisan: { court: "Plombier-chauffagiste", long: "Artisan plombier-chauffagiste", accent: "#1d4ed8" },
    coiffeur: { court: "Coiffeur", long: "Salon de coiffure", accent: "#9333ea" },
    association: { court: "Association", long: "Association locale", accent: "#0f766e" },
    coach: { court: "Coach", long: "Coach", accent: "#c2410c" },
    epicerie: { court: "Épicerie", long: "Épicerie de quartier", accent: "#8a5a2b" },
  };

  /* Trois templates. Même socle de règles, forme et mots différents. */
  var TEMPLATES = {
    bouche: {
      nom: "Commerce de bouche",
      prestations: "Nos produits",
      sousPrestations: "Ce que nous préparons, avec le prix quand il est affiché.",
      sousEtapes: "Trois étapes, de la commande au retrait en boutique.",
      forme: "cartes",
      etapes: [
        "Passez à la boutique, aux horaires affichés.",
        "Choisissez sur place, ou commandez par téléphone.",
        "Revenez chercher votre commande, au jour dit.",
      ],
    },
    artisan: {
      nom: "Artisan",
      prestations: "Nos interventions",
      sousPrestations: "Ce qu'on répare ou installe, avec le prix de départ.",
      sousEtapes: "Trois étapes, du premier appel au règlement sur place.",
      forme: "liste",
      etapes: [
        "Appelez, et décrivez ce qui ne va pas.",
        "On convient d'un passage et d'un prix de départ.",
        "L'intervention se fait, puis le règlement se fait sur place.",
      ],
    },
    rdv: {
      nom: "Service à rendez-vous",
      prestations: "Prestations et tarifs",
      sousPrestations: "Ce que nous faisons, le prix et ce qui est compris.",
      sousEtapes: "Trois étapes, de la prise de rendez-vous au règlement sur place.",
      forme: "liste",
      etapes: [
        "Appelez pour demander un rendez-vous.",
        "Le rendez-vous dure la durée annoncée pour la prestation.",
        "Vous réglez sur place, à la fin du rendez-vous.",
      ],
    },
  };

  /* Sans métier connu, aucune étape propre à un trade : trois phrases neutres. */
  var ETAPES_NEUTRES = [
    "Appelez le commerce, aux horaires affichés.",
    "On convient d'un passage ou d'un rendez-vous.",
    "Le règlement se fait sur place, à la fin.",
  ];

  /* La phrase sous le titre suit les étapes choisies. */
  var ETAPES_SOUS = "Trois étapes, de l'appel au règlement sur place.";

  var SECTEUR_PAR_METIER = {
    boulanger: "bouche",
    artisan: "artisan",
    coiffeur: "rdv",
    association: "bouche",
    coach: "rdv",
  };

  /* La palette vient de la marque. Sans palette.js, palette de secours. */
  function paletteDe(fiche, template) {
    var p = root.MontajPalette;
    if (p && p.construire) {
      return p.construire({
        couleur: fiche.couleur,
        couleur2: fiche.couleur2,
        secteur: template,
        fond: fiche.fond,
        texte: fiche.texte,
        teinteAccent: fiche.teinteAccent,
      });
    }
    var a = accentLisible(txt(fiche.couleur) || "#334155");
    return {
      secteur: template,
      fond: FOND,
      texte: TEXTE,
      dominante: a,
      marque: a,
      aplat: a,
      secondaire: melange(FOND, a, 0.2),
      profonde: melange(a, "#000000", 0.15),
      accent: a,
      surDominante: FOND,
      surSecondaire: TEXTE,
      surAccent: FOND,
      ecart: 0,
      source: "secours",
      alerte: 0,
      notes: ["palette.js absent : palette de secours, sans analogues."],
      ratios: {},
      parts: { dominante: 60, secondaire: 30, accent: 10 },
      marqueur: "/*@palette source:secours*/",
    };
  }

  /* ---------------- texte ---------------- */

  function txt(v) {
    return String(v == null ? "" : v).replace(/\s+/g, " ").trim();
  }

  function esc(v) {
    return txt(v)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function chiffres(v) {
    return txt(v).replace(/[^\d+]/g, "");
  }

  function telLien(v) {
    var t = chiffres(v);
    return t.charAt(0) === "0" ? "+33" + t.slice(1) : t;
  }

  function telAffiche(v) {
    /* 01 23 45 67 89 pour un numéro français de 10 chiffres. */
    var d = chiffres(v);
    if (/^0\d{9}$/.test(d)) {
      return d.replace(/(\d{2})(?=\d)/g, "$1 ").trim();
    }
    return txt(v);
  }

  /* Bandeau visible en tête d'une page juridique. */
  function bandeauModele() {
    return '    <p class="modele">' + esc(LIGNE_MODELE) + "</p>";
  }

  function couper(s, max) {
    var t = txt(s);
    if (t.length <= max) return t;
    var point = t.slice(0, max);
    var espace = point.lastIndexOf(" ");
    if (espace > max * 0.6) point = point.slice(0, espace);
    return point.replace(/[.,;:!?–-]$/, "") + "…";
  }

  function sansPointFinal(s) {
    return txt(s).replace(/[.…]+$/, "");
  }

  function phrases(s) {
    var t = txt(s);
    if (!t) return [];
    var out = t.match(/[^.!?]+[.!?]*/g) || [t];
    return out.map(txt).filter(Boolean);
  }

  /* Découpe une présentation en blocs de 3 lignes au plus (120 caractères). */
  function paragraphes(s, max) {
    var out = [];
    var cour = "";
    phrases(s).forEach(function (p) {
      if (!cour) {
        cour = p;
        return;
      }
      if ((cour + " " + p).length <= 118) cour = cour + " " + p;
      else {
        out.push(cour);
        cour = p;
      }
    });
    if (cour) out.push(cour);
    return out
      .map(function (p) {
        return couper(p, 120);
      })
      .slice(0, max || 3);
  }

  function estFerme(v) {
    var t = txt(v).toLowerCase();
    return !t || t === "fermé" || t === "ferme" || t === "closed" || t === "-";
  }

  /* « 6h30–13h, 15h30–19h30 » devient deux couples d'heures. */
  function horaireParse(v) {
    var t = txt(v).replace(/\(.*?\)/g, "").replace(/\s/g, "");
    if (estFerme(t)) return [];
    var out = [];
    t.split(/[,;/]+/).forEach(function (plage) {
      var m = plage.match(/^(\d{1,2})(?:[h:]\s*(\d{1,2})?)?\s*[-–—à]+\s*(\d{1,2})(?:[h:]\s*(\d{1,2})?)?$/i);
      if (!m) return;
      var h1 = ("0" + m[1]).slice(-2) + ":" + (m[2] === undefined ? "00" : ("0" + m[2]).slice(-2));
      var h2 = ("0" + m[3]).slice(-2) + ":" + (m[4] === undefined ? "00" : ("0" + m[4]).slice(-2));
      out.push({ opens: h1, closes: h2 });
    });
    return out;
  }

  /* ---------------- couleurs ---------------- */

  function hexRgb(h) {
    var s = txt(h).replace("#", "");
    if (s.length === 3) s = s.charAt(0) + s.charAt(0) + s.charAt(1) + s.charAt(1) + s.charAt(2) + s.charAt(2);
    if (!/^[0-9a-f]{6}$/i.test(s)) s = "15181d";
    return [parseInt(s.slice(0, 2), 16), parseInt(s.slice(2, 4), 16), parseInt(s.slice(4, 6), 16)];
  }

  function rgbHex(rgb) {
    return (
      "#" +
      rgb
        .map(function (v) {
          var n = Math.max(0, Math.min(255, Math.round(v)));
          return ("0" + n.toString(16)).slice(-2);
        })
        .join("")
    );
  }

  function luminance(hex) {
    var c = hexRgb(hex).map(function (v) {
      var s = v / 255;
      return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
    });
    return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
  }

  function contraste(a, b) {
    var l1 = luminance(a);
    var l2 = luminance(b);
    var clair = Math.max(l1, l2);
    var sombre = Math.min(l1, l2);
    return (clair + 0.05) / (sombre + 0.05);
  }

  function melange(a, b, t) {
    var ca = hexRgb(a);
    var cb = hexRgb(b);
    return rgbHex([0, 1, 2].map(function (i) {
      return ca[i] * (1 - t) + cb[i] * t;
    }));
  }

  /* L'accent sert de texte sur le fond et de fond sous un texte blanc :
     il doit tenir 4,5:1 dans les deux cas. On l'assombrit jusqu'à y arriver. */
  function accentLisible(accent) {
    var c = /^#[0-9a-f]{6}$/i.test(txt(accent)) ? txt(accent).toLowerCase() : "#334155";
    for (var i = 0; i < 40; i++) {
      if (contraste(c, FOND) >= 4.8 && contraste(c, "#ffffff") >= 4.8) break;
      c = melange(c, "#000000", 0.08);
    }
    return c;
  }

  function teinte(accent, part) {
    return melange(FOND, accent, part);
  }

  /* ---------------- fiche ---------------- */

  function titrePage(f) {
    var queue = f.metierCourt + (f.ville ? " à " + f.ville : "");
    /* « Boulangerie des Quatre Coins » dit déjà le métier : le titre garde le
       nom entier et la ville, sans répéter le métier. */
    var ditLeMetier = f.nom.toLowerCase().indexOf(f.metierCourt.toLowerCase()) >= 0;
    var essais = [
      ditLeMetier && f.ville ? f.nom + " — " + f.ville : "",
      f.nom + " — " + queue,
      f.nom + " — " + f.metierCourt + (f.ville ? ", " + f.ville : ""),
    ];
    for (var i = 0; i < essais.length; i++) {
      if (essais[i] && essais[i].length <= 60) return essais[i];
    }
    /* Le nom est coupé, jamais la ville ni le métier : le titre garde les deux. */
    var place = 60 - queue.length - 5;
    place = Math.max(14, place);
    var nom = f.nom.split(" — ")[0].split(" - ")[0];
    return couper(nom, place) + " — " + queue;
  }

  /* Les six rôles d'une photo, dans l'ordre de la page. Une photo sans
     description écrite par le commerçant garde sa place et prend la phrase
     neutre de son rôle : elle est vraie, et ne décrit rien d'autre. */
  var ROLES_PHOTO = [
    { cle: "facade", titre: "Façade", alt: "Façade de la boutique", sert: "montre où l'on entre." },
    { cle: "interieur", titre: "Intérieur", alt: "Intérieur du commerce", sert: "montre la salle ou l'atelier." },
    { cle: "produit", titre: "Produit ou prestation", alt: "Produit ou prestation du commerce", sert: "montre ce que le client achète." },
    { cle: "equipe", titre: "L'équipe", alt: "L'équipe au travail", sert: "montre qui va le recevoir." },
    { cle: "detail", titre: "Un détail", alt: "Détail du métier", sert: "montre la matière ou le geste." },
    { cle: "avant", titre: "Avant / après", alt: "Avant et après le travail", sert: "montre le résultat fini." },
  ];
  var PHOTOS_MAX = 6;
  var PRODUITS_MAX = 12;

  function rolePhoto(cle) {
    for (var i = 0; i < ROLES_PHOTO.length; i++) if (ROLES_PHOTO[i].cle === cle) return ROLES_PHOTO[i];
    return null;
  }

  /* L'ordre du site : la facade d'abord, puis les roles dans leur ordre, puis
     les photos a classer, dans l'ordre choisi. Une seule photo par role : la
     premiere de ce role. Les autres restent dans la fiche. */
  function ordonnerPhotos(liste) {
    var restants = liste.slice();
    var out = [];
    ROLES_PHOTO.forEach(function (role) {
      for (var i = 0; i < restants.length; i++) {
        if (restants[i].role === role.cle) {
          out.push(restants[i]);
          restants.splice(i, 1);
          return;
        }
      }
    });
    /* Les photos a classer gardent l'ordre choisi. */
    return out.concat(
      restants.filter(function (p) {
        return !p.role;
      }),
    );
  }

  /* Photos d'attente : des formes du métier, aux couleurs de la marque, sans
     l'accent (trop vif). Jamais un carré gris. */
  function motif(i, palette, metier) {
    var a = palette.dominante;
    var b = palette.secondaire;
    var clair = melange(palette.fond, palette.dominante, 0.1);
    var f = function (c) {
      return "fill='" + c + "'";
    };
    var familles = {
      boulanger: [
        "<ellipse cx='400' cy='330' rx='250' ry='130' " + f(a) + " opacity='.4'/>" +
          "<path d='M260 310 q40 -50 80 0 M370 300 q40 -50 80 0 M480 310 q40 -50 80 0' stroke='" +
          b +
          "' stroke-width='18' fill='none' opacity='.7' stroke-linecap='round'/>",
        "<rect x='150' y='150' width='500' height='300' rx='16' " + f(b) + " opacity='.3'/>" +
          "<ellipse cx='300' cy='300' rx='70' ry='110' " + f(a) + " opacity='.5'/>" +
          "<ellipse cx='470' cy='300' rx='70' ry='110' " + f(a) + " opacity='.3'/>",
        "<rect x='110' y='380' width='580' height='22' rx='11' " + f(a) + " opacity='.5'/>" +
          "<ellipse cx='270' cy='330' rx='100' ry='55' " + f(b) + " opacity='.5'/>" +
          "<ellipse cx='470' cy='330' rx='100' ry='55' " + f(a) + " opacity='.3'/>",
      ],
      artisan: [
        "<path d='M170 430 h190 q70 0 70 -70 v-130' stroke='" +
          a +
          "' stroke-width='46' fill='none' opacity='.45' stroke-linecap='round'/>" +
          "<circle cx='430' cy='230' r='52' " + f(b) + " opacity='.6'/>",
        "<rect x='230' y='290' width='340' height='210' rx='10' " + f(b) + " opacity='.3'/>" +
          "<path d='M180 300 L400 160 L620 300 Z' " + f(a) + " opacity='.5'/>",
        "<rect x='160' y='285' width='360' height='56' rx='28' " + f(a) + " opacity='.45'/>" +
          "<circle cx='560' cy='313' r='66' " + f(b) + " opacity='.4'/>",
      ],
      coiffeur: [
        "<circle cx='400' cy='320' r='150' " + f(b) + " opacity='.35'/>" +
          "<path d='M250 320 a150 150 0 0 1 300 0' " + f(a) + " opacity='.5'/>",
        "<rect x='200' y='140' width='400' height='340' rx='40' " + f(b) + " opacity='.28'/>" +
          "<rect x='255' y='215' width='110' height='190' rx='55' " + f(a) + " opacity='.4'/>" +
          "<path d='M470 215 l80 190 M550 215 l-80 190' stroke='" + a + "' stroke-width='14' opacity='.5' stroke-linecap='round'/>",
        "<rect x='150' y='320' width='200' height='150' rx='40' " + f(a) + " opacity='.4'/>" +
          "<rect x='450' y='320' width='200' height='150' rx='40' " + f(b) + " opacity='.5'/>",
      ],
      commerce: [
        "<circle cx='440' cy='300' r='190' " + f(a) + " opacity='.34'/>" +
          "<rect x='130' y='160' width='210' height='300' rx='26' " + f(b) + " opacity='.55'/>",
        "<rect x='90' y='330' width='620' height='14' " + f(a) + " opacity='.45'/>" +
          "<circle cx='310' cy='230' r='118' " + f(b) + " opacity='.5'/>" +
          "<circle cx='510' cy='230' r='118' " + f(a) + " opacity='.26'/>",
        "<rect x='120' y='110' width='560' height='380' rx='18' " + f(b) + " opacity='.28'/>" +
          "<rect x='190' y='180' width='180' height='240' rx='10' " + f(a) + " opacity='.45'/>" +
          "<rect x='430' y='180' width='180' height='110' rx='10' " + f(a) + " opacity='.26'/>",
      ],
    };
    var jeu = familles[metier] || [];
    var formes = jeu[(Number(i) || 0) % (jeu.length || 1)];
    if (!formes) return "";
    return (
      "<svg xmlns='http://www.w3.org/2000/svg' width='1200' height='900' viewBox='0 0 800 600' role='img'>" +
      "<rect width='800' height='600' fill='" + clair + "'/>" +
      formes +
      "</svg>"
    );
  }

  /* Un métier sans formes propres n'a pas de motif : sans photo réelle, sa
     section photos n'a rien à montrer et disparaît. */
  function motifDisponible(metier) {
    return ["boulanger", "artisan", "coiffeur", "commerce"].indexOf(txt(metier)) >= 0;
  }

  /* « exemple.fr/ », « https://exemple.fr » et « Exemple.FR » donnent tous
     « https://exemple.fr ». Une adresse inventee reste absente. */
  function domainePropre(v) {
    var t = txt(v)
      .toLowerCase()
      .replace(/^https?:\/\//, "")
      .replace(/\/+$/, "")
      .replace(/[^a-z0-9.\-]/g, "");
    if (!t || t.indexOf(".") < 0) return "";
    return "https://" + t;
  }

  /* Le module palette : posé par la page, ou chargé sous Bun. Sans lui, pas
     de mode sombre calculé ; on ne devine pas les couleurs. */
  var PALETTE = null;
  function paletteLib() {
    if (PALETTE) return PALETTE;
    if (root.MontajPalette) return (PALETTE = root.MontajPalette);
    if (typeof require !== "undefined") {
      try {
        PALETTE = require("./palette.js");
      } catch (e) {
        PALETTE = null;
      }
    }
    return PALETTE;
  }

  function normaliser(fiche, opts) {
    var f = fiche || {};
    var metier = txt(f.metier).toLowerCase() || "professionnel";
    var m = METIERS[metier] || { court: "Professionnel", long: "Professionnel", accent: "#334155" };

    var horaires = {};
    var h = f.horaires || {};
    for (var i = 0; i < JOURS.length; i++) horaires[JOURS[i]] = txt(h[JOURS[i]]);

    var services = (f.services || [])
      .map(function (s) {
        if (typeof s === "string") return { nom: txt(s), description: "", prix: "" };
        return {
          nom: txt(s && s.nom),
          description: couper(s && s.description, 118),
          prix: txt(s && s.prix),
        };
      })
      .filter(function (s) {
        return s.nom;
      })
      .slice(0, 6);

    /* Une photo = un fichier, son rôle et sa description. La description écrite
       par le commerçant est le texte alternatif. Sans elle, une vraie photo
       n'est pas publiée (photosBloquants le dit) ; un motif de démonstration
       reste décoratif, alt vide. */
    var photos = (f.photos || [])
      .map(function (p) {
        var src = txt(p && p.src);
        var fichier = txt(p && p.fichier);
        return {
          src: src,
          fichier: fichier,
          ecrit: txt(p && p.alt),
          motif: !!src && src.indexOf("data:image/svg+xml") === 0,
          largeur: Number(p && p.largeur) || 0,
          hauteur: Number(p && p.hauteur) || 0,
          octets: (p && p.octets) || null,
          role: rolePhoto(txt(p && p.role)) ? txt(p && p.role) : "",
        };
      })
      .filter(function (p) {
        return p.src || p.fichier;
      })
      /* Le role est choisi, pas deduit du rang. Une photo sans role s'affiche
         quand meme : elle passe apres celles qui en ont un. */
      .map(function (p) {
        return {
          src: p.src,
          fichier: p.fichier,
          alt: p.motif ? "" : p.ecrit,
          motif: p.motif,
          largeur: p.largeur,
          hauteur: p.hauteur,
          octets: p.octets,
          role: p.role,
        };
      })
      .filter(function (p) {
        return p.motif || p.alt;
      });
    photos = ordonnerPhotos(photos).slice(0, PHOTOS_MAX);

    /* Trois formules au plus, une seule mise en avant. Le commerçant fournit
       les noms et les prix : rien n'est inventé. */
    var formules = (f.formules || [])
      .map(function (x) {
        return {
          nom: couper(x && x.nom, 40),
          prix: couper(x && x.prix, 24),
          detail: couper(x && x.detail, 118),
          elue: !!(x && x.elue),
        };
      })
      .filter(function (x) {
        return x.nom;
      })
      .slice(0, 3);
    if (formules.length && !formules.some(function (x) { return x.elue; })) formules[0].elue = true;

    /* Les produits : douze au plus, un prix TTC obligatoire. Un produit sans
       prix ne sort pas : il n'y aurait rien à commander. Le treizième est
       refusé par l'app, pas tronqué en silence. */
    var produits = (f.produits || [])
      .map(function (p) {
        return {
          nom: couper(p && p.nom, 60),
          prix: couper(p && p.prix, 24),
          description: couper(p && p.description, 160),
          photo: p && p.photo ? String(p.photo) : "",
          disponible: !p || p.disponible !== false,
          surCommande: !!(p && p.surCommande),
        };
      })
      .filter(function (p) {
        return p.nom && p.prix;
      })
      .slice(0, PRODUITS_MAX);

    var avis = (f.avis || [])
      .map(function (a) {
        return { texte: couper(a && a.texte, 118), nom: couper(a && a.nom, 40) };
      })
      .filter(function (a) {
        return a.texte;
      })
      .slice(0, 2);

    var template = TEMPLATES[txt(f.template)] ? txt(f.template) : SECTEUR_PAR_METIER[metier] || "bouche";
    var palette = paletteDe(
      {
        couleur: txt(f.couleur) || m.accent,
        couleur2: txt(f.couleur2),
        fond: txt(f.fond),
        texte: txt(f.texte),
        teinteAccent: Number(f.teinteAccent) || 0,
      },
      template
    );

    var base = {
      demo: !!f.demo,
      template: template,
      offre: txt(f.offre) === "refonte" ? "refonte" : "neuf",
      accordEcrit: !!f.accordEcrit,
      contenuFourni: !!f.contenuFourni,
      nom: couper(txt(f.nom) || "Nom à compléter", 80),
      metier: metier,
      metierCourt: txt(f.metierCourt) || m.court,
      metierLong: txt(f.metierLabel) || m.long,
      ville: couper(txt(f.ville), 46),
      codePostal: txt(f.codePostal).slice(0, 8),
      adresse: couper(txt(f.adresse), 80),
      activite: couper(txt(f.activite), 120),
      specialite: couper(txt(f.specialite), 120),
      telephone: telAffiche(f.telephone).slice(0, 20),
      email: txt(f.email).slice(0, 80),
      domaine: domainePropre(f.domaine),
      horaires: horaires,
      services: services,
      formules: formules,
      avis: avis,
      paiements: couper(txt(f.paiements), 118),
      couleur: palette.dominante,
      fondSombre: txt(f.fondSombre),
      texteSombre: txt(f.texteSombre),
      paletteSombre:
        paletteLib() && paletteLib().sombre
          ? paletteLib().sombre(palette, { fond: txt(f.fondSombre), texte: txt(f.texteSombre) })
          : null,
      palette: palette,
      mentions: f.mentions || {},
      vente: f.vente || {},
      produits: produits,
    };

    /* Un commerce qui prend des commandes à distance vend en ligne : le groupe
       « Vente en ligne » passe à oui, et les CGV deviennent obligatoires. */
    if (produits.length) base.vente = Object.assign({}, base.vente, { enLigne: "oui" });

    /* La description est composée de faits : activité, commune, ouverture,
       produits listés. Rien d'autre n'entre dedans. */
    base.description = phraseDescription(base);
    /* L'accroche est la phrase du commerçant. S'il n'en a pas donné, la phrase
       de faits prend sa place : jamais un slogan fabriqué. */
    base.accroche = couper(txt(f.accroche) || txt(f.specialite) || base.description, 160);
    base.presentation = paragraphes(txt(f.presentation), 3);
    base.titre = titrePage(base);
    base.h1 = base.metierLong + (base.ville ? " à " + base.ville : "");

    /* Un site qui triche sur son titre, sa description ou ses données ne sort pas. */
    var fautesReferencement = referencementRefuse(base);
    if (fautesReferencement.length) {
      throw new Error("Site refusé : " + fautesReferencement.join(" ; ") + ".");
    }

    /* Trois étapes : les mots du commerçant quand il les a donnés, sinon le
       texte du métier. Jamais un mélange des deux. */
    var etapesFiche = (f.etapes || [])
      .map(function (t) {
        return couper(t, 118);
      })
      .filter(Boolean)
      .slice(0, 3);
    base.etapes = etapesFiche.length
      ? etapesFiche
      : txt(f.metier)
        ? (TEMPLATES[template] || TEMPLATES.bouche).etapes
        : ETAPES_NEUTRES;
    /* La phrase sous le titre suit la source des étapes, jamais un slogan. */
    base.sousEtapes = etapesFiche.length
      ? "Trois étapes, dans l'ordre du commerce."
      : txt(f.metier)
        ? (TEMPLATES[template] || TEMPLATES.bouche).sousEtapes
        : ETAPES_SOUS;
    base.zone = (f.zone || [])
      .map(function (z) {
        return couper(z, 40);
      })
      .filter(Boolean)
      .slice(0, 6);

    /* Exporté, le site sert ses photos depuis images/ ; en aperçu, il les porte
       dans la page. */
    base.inlineImages = !!(opts && opts.inlineCss);

    if (!base.photos && base.demo && motifDisponible(base.metier)) {
      /* Le motif est un fichier du dossier images/, comme une photo : la page
         ne le porte pas. L'aperçu garde la version en ligne. */
      base.photos = [0, 1, 2].map(function (n) {
        var svg = motif(n, base.palette, base.metier);
        return {
          src: "data:image/svg+xml," + encodeURIComponent(svg),
          fichier: "motif-" + (n + 1) + ".svg",
          octets: svg,
          alt: "",
        };
      });
    }
    base.photos = photos.length ? photos : base.photos || [];

    var aujourdhui = new Date().getDay();
    var jour = JOURS[(aujourdhui + 6) % 7];
    base.aujourdhui = jour;
    base.ouvertAujourdhui = !estFerme(horaires[jour]);
    base.horaireAujourdhui = horaires[jour];
    base.prixVisibles = services
      .filter(function (s) {
        return s.prix;
      })
      .slice(0, 3);

    /* Ce que la page ne peut pas montrer. La page le dit, au lieu de le
       remplacer par une valeur plausible. */
    base.manque = [];
    if (!base.telephone) base.manque.push("le téléphone");
    var joursRemplis = JOURS.filter(function (j) {
      return horaires[j] && !estFerme(horaires[j]);
    });
    if (!joursRemplis.length) base.manque.push("les horaires d'ouverture");
    if (!services.length) base.manque.push("les prestations et leurs prix");
    if (!base.adresse) base.manque.push("l'adresse du local");
    return base;
  }

  /* ---------------- CSS ---------------- */

  /* Les variables d'une palette. Les deux modes passent par ici : aucune
     couleur n'est ecrite deux fois. */
  function varsPalette(q) {
    return "--fond:" + q.fond + ";--texte:" + q.texte + ";--dominante:" + q.dominante +
      ";--marque:" + (q.marque || q.dominante) + ";--secondaire:" + q.secondaire + ";--accent:" + q.accent +
      ";--sur-dominante:" + q.surDominante + ";--sur-secondaire:" + q.surSecondaire +
      ";--sur-accent:" + q.surAccent + ";--profonde:" + q.profonde + ";";
  }

  /* SHA-256 puis base64 : la politique autorise le bloc de styles par son
     empreinte, sans unsafe-inline. */
  var K256 = [
    0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
    0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
    0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
    0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
    0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
    0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
    0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
    0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
  ];
  function sha256(texte) {
    var octets = [];
    for (var i = 0; i < texte.length; i++) {
      var c = texte.charCodeAt(i);
      if (c < 128) octets.push(c);
      else if (c < 2048) octets.push(192 | (c >> 6), 128 | (c & 63));
      else octets.push(224 | (c >> 12), 128 | ((c >> 6) & 63), 128 | (c & 63));
    }
    var bits = octets.length * 8;
    octets.push(128);
    while (octets.length % 64 !== 56) octets.push(0);
    var haut = Math.floor(bits / 4294967296);
    var bas = bits >>> 0;
    octets.push((haut >>> 24) & 255, (haut >>> 16) & 255, (haut >>> 8) & 255, haut & 255);
    octets.push((bas >>> 24) & 255, (bas >>> 16) & 255, (bas >>> 8) & 255, bas & 255);
    var h = [0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19];
    var ror = function (x, n) {
      return (x >>> n) | (x << (32 - n));
    };
    for (var o = 0; o < octets.length; o += 64) {
      var w = [];
      for (var j = 0; j < 16; j++) {
        w[j] = (octets[o + j * 4] << 24) | (octets[o + j * 4 + 1] << 16) | (octets[o + j * 4 + 2] << 8) | octets[o + j * 4 + 3];
      }
      for (var j2 = 16; j2 < 64; j2++) {
        var s0 = ror(w[j2 - 15], 7) ^ ror(w[j2 - 15], 18) ^ (w[j2 - 15] >>> 3);
        var s1 = ror(w[j2 - 2], 17) ^ ror(w[j2 - 2], 19) ^ (w[j2 - 2] >>> 10);
        w[j2] = (w[j2 - 16] + s0 + w[j2 - 7] + s1) | 0;
      }
      var a = h[0], b = h[1], c = h[2], d = h[3], e = h[4], f = h[5], g = h[6], hh = h[7];
      for (var t = 0; t < 64; t++) {
        var S1 = ror(e, 6) ^ ror(e, 11) ^ ror(e, 25);
        var ch = (e & f) ^ (~e & g);
        var t1 = (hh + S1 + ch + K256[t] + w[t]) | 0;
        var S0 = ror(a, 2) ^ ror(a, 13) ^ ror(a, 22);
        var maj = (a & b) ^ (a & c) ^ (b & c);
        var t2 = (S0 + maj) | 0;
        hh = g; g = f; f = e; e = (d + t1) | 0;
        d = c; c = b; b = a; a = (t1 + t2) | 0;
      }
      h[0] = (h[0] + a) | 0; h[1] = (h[1] + b) | 0; h[2] = (h[2] + c) | 0; h[3] = (h[3] + d) | 0;
      h[4] = (h[4] + e) | 0; h[5] = (h[5] + f) | 0; h[6] = (h[6] + g) | 0; h[7] = (h[7] + hh) | 0;
    }
    var sortie = [];
    for (var k = 0; k < 8; k++) {
      sortie.push((h[k] >>> 24) & 255, (h[k] >>> 16) & 255, (h[k] >>> 8) & 255, h[k] & 255);
    }
    var b64 = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
    var out = "";
    for (var q = 0; q < sortie.length; q += 3) {
      var n = (sortie[q] << 16) | ((sortie[q + 1] || 0) << 8) | (sortie[q + 2] || 0);
      out += b64.charAt((n >> 18) & 63) + b64.charAt((n >> 12) & 63);
      out += q + 1 < sortie.length ? b64.charAt((n >> 6) & 63) : "=";
      out += q + 2 < sortie.length ? b64.charAt(n & 63) : "=";
    }
    return out;
  }

  /* Apres sha256 : l'empreinte du script du mode se calcule sur le script. */
  /* Le script du mode tient en quelques lignes : il reste dans la page pour
     eviter un aller-retour, et la politique l'autorise par son empreinte. */
  /* Le script du mode tient en quelques lignes : il reste dans la page pour
     eviter un aller-retour. La politique l'autorise par son empreinte, et
     l'empreinte se calcule sur le script lui-meme : elle ne peut pas mentir. */
  /* Pose le mode avant le premier rendu : pas de clignotement. Le choix du
     visiteur est garde dans localStorage, jamais envoye nulle part. */
  var SCRIPT_MODE_BOOT =
    "(function(d){var m;try{m=localStorage.getItem('montaj-mode')}catch(e){}" +
    "if(m!='clair'&&m!='sombre'){m=matchMedia('(prefers-color-scheme:dark)').matches?'sombre':'clair'}" +
    "d.setAttribute('data-mode',m)})(document.documentElement)";

  var HASH_MODE = "sha256-" + sha256(SCRIPT_MODE_BOOT);
  var CSP_SITE =
    "default-src 'none'; script-src 'self' '" + HASH_MODE + "'; style-src 'self'; img-src 'self' data:; " +
    "font-src 'self'; connect-src 'none'; form-action 'none'; base-uri 'none'; " +
    "object-src 'none'; frame-ancestors 'none'; upgrade-insecure-requests";
  /* Le meta ne repete pas ce que default-src 'none' couvre deja ; le fichier
     _headers, lui, garde la politique complete. */
  var CSP_META =
    "default-src 'none'; script-src 'self' '" + HASH_MODE + "'; style-src 'self'; img-src 'self' data:; " +
    "font-src 'self'; form-action 'none'; base-uri 'none'; upgrade-insecure-requests";

  /* Les styles du premier ecran : les memes lignes que la feuille complete,
     gardees par selecteur. Rien n'est recopie a la main. */
  var PREMIER_ECRAN = /^(?::root|\*|html|body|h1|h2|h3|p|a|img|section|\.largeur|\.saut|\.barre|\.marque|\.menu|\.tel-haut|\.mode-b|\.heros|\.sur-titre|\.accroche|\.spec|\.actions|\.btn|@media \(max-width)/;
  /* Le CSS ne perd rien a perdre ses espaces autour de { } ; : et , : la
     valeur est la meme, le rendu aussi. */
  function cssSerre(texte) {
    return String(texte || "")
      .replace(/[ \t]*\n[ \t]*/g, "")
      .replace(/\s*([{};:,])\s*/g, "$1")
      .replace(/;}/g, "}")
      .trim();
  }

  function cssPremierEcran(feuille, corps) {
    var texte = String(feuille || "");
    /* Les classes réellement écrites dans la page. Une règle qui ne nomme
       aucune d'elles ne s'applique à rien : elle ne part pas. */
    var presente = {};
    (String(corps || "").match(/class="[^"]*"/g) || []).forEach(function (a) {
      a.slice(7, -1)
        .split(/\s+/)
        .forEach(function (c) {
          if (c) presente[c] = true;
        });
    });
    var utile = function (sel) {
      /* Ce que le script pose après le premier écran reste : il arrive vite. */
      if (/attente|\.js\b|actif/.test(sel)) return true;
      var classes = sel.match(/\.[a-zA-Z][\w-]*/g) || [];
      if (!classes.length) return true;
      for (var i = 0; i < classes.length; i++) if (presente[classes[i].slice(1)]) return true;
      return false;
    };
    /* Le mouvement ne peint aucun pixel : ni transition ni animation dans le
       bloc du premier écran. La feuille les apporte, avec la règle qui les
       éteint quand le visiteur demande moins de mouvement. */
    var anime = function (declarations) {
      return /transition|animation/.test(declarations);
    };
    var garderRegle = function (sel, declarations) {
      if (!PREMIER_ECRAN.test(sel)) return false;
      if (/:hover|:focus|aria-current|::before|::after/.test(sel)) return false;
      /* Le sous-titre de la marque est masque sur telephone : la feuille le pose. */
      if (sel.indexOf(".marque-m") >= 0) return false;
      if (anime(declarations)) return false;
      return utile(sel);
    };
    /* Un bloc se lit a ses accolades : les media queries s'imbriquent. */
    var lire = function (source) {
      var sortie = [];
      var i = 0;
      while (i < source.length) {
        var ouvre = source.indexOf("{", i);
        if (ouvre < 0) break;
        var tete = source.slice(i, ouvre).replace(/\/\*[\s\S]*?\*\//g, "").trim();
        var profondeur = 0;
        var j = ouvre;
        for (; j < source.length; j++) {
          var c = source.charAt(j);
          if (c === "{") profondeur++;
          else if (c === "}") {
            profondeur--;
            if (!profondeur) break;
          }
        }
        var dedans = source.slice(ouvre + 1, j);
        if (tete.indexOf("@media") === 0) {
          var gardees = lire(dedans);
          if (gardees.length) sortie.push(tete + "{" + gardees.join("") + "}");
        } else if (tete.indexOf("@") !== 0 && garderRegle(tete, dedans)) {
          sortie.push(tete + "{" + dedans + "}");
        }
        i = j + 1;
      }
      return sortie;
    };
    var corpsCss = lire(texte).join("");
    /* Une variable que le bloc n'utilise nulle part se lira dans la feuille
       complete : rien ne la reclame avant elle. */
    var sortie = corpsCss.replace(
      /(:root(?:\[data-mode="sombre"\])?)\{([^}]*)\}/g,
      function (tout, tete, decls) {
        var ailleurs = corpsCss.split(tout).join("");
        var restees = decls.split(";").filter(function (d) {
          var nom = (d.match(/^(--[\w-]+):/) || [])[1];
          if (!nom) return !!d.trim();
          return ailleurs.indexOf("var(" + nom + ")") >= 0 || ailleurs.indexOf("var(" + nom + ",") >= 0;
        });
        return restees.length ? tete + "{" + restees.join(";") + "}" : "";
      },
    );
    return cssSerre(sortie);
  }

  function css(p, sombre) {
    return [
      "/* Montaj — couleurs de la marque, deux analogues, un accent. */",
      p.marqueur,
      ":root{" + varsPalette(p) +
      "--doux:color-mix(in srgb,var(--texte) 68%,var(--fond));",
      "--trait:color-mix(in srgb,var(--texte) 14%,var(--fond));",
      "--page:color-mix(in srgb,var(--dominante) 4%,var(--fond));",
      "--surface:color-mix(in srgb,var(--dominante) 6%,var(--fond));",
      "--voile:color-mix(in srgb,var(--dominante) 9%,var(--fond));",
      "--r:14px;--r-s:10px;--decalage:104px;",
      "--ombre:0 1px 2px color-mix(in srgb,var(--profonde) 12%,#0000),0 12px 30px -18px color-mix(in srgb,var(--profonde) 40%,#0000);",
      "--ombre-douce:0 1px 1px color-mix(in srgb,var(--profonde) 8%,#0000),0 5px 14px -10px color-mix(in srgb,var(--profonde) 26%,#0000)}",
      /* Le mode sombre reprend les memes variables, puis les memes regles. */
      sombre ? ':root[data-mode="sombre"]{' + varsPalette(sombre) + '--pt:' + sombre.accent + '}' : "",
      "*,*::before,*::after{box-sizing:border-box}",
      "html{scroll-behavior:smooth}",
      "body{margin:0;background:var(--page);color:var(--texte);",
      "font:16px/1.55 system-ui,-apple-system,'Segoe UI',Roboto,Arial,sans-serif;",
      "}",
      "h1,h2,h3{margin:0;line-height:1.15;letter-spacing:-.02em}",
      "p{margin:0}",
      /* L'accent ne porte pas le texte courant : un lien se souligne et garde la
         couleur du texte. L'accent reste au bouton, aux barres et aux puces. */
      "a{color:var(--texte);text-decoration:underline;text-underline-offset:2px}",
      "img{display:block;max-width:100%;height:auto}",
      "mark{background:color-mix(in srgb,var(--accent) 18%,var(--fond));color:var(--texte)}",
      ".largeur{width:min(1060px,90vw);margin:0 auto}",
      ".bloc{display:-webkit-box;-webkit-line-clamp:3;-webkit-box-orient:vertical;overflow:hidden;max-width:60ch}",
      ".saut{position:absolute;left:-9999px}",
      ".saut:focus{left:12px;top:12px;z-index:30;background:var(--fond);padding:10px 14px;border:2px solid var(--accent);border-radius:8px}",
      ".demo{background:var(--texte);color:var(--fond);font-size:12px;letter-spacing:.08em;text-transform:uppercase;text-align:center;padding:7px 12px}",
      ".barre{position:sticky;top:0;z-index:10;background:linear-gradient(155deg,var(--dominante),var(--profonde));color:var(--sur-dominante);box-shadow:0 1px 0 color-mix(in srgb,var(--profonde) 55%,#0000)}",
      ".progres{position:absolute;left:0;right:0;bottom:0;height:3px;background:color-mix(in srgb,var(--sur-dominante) 16%,#0000)}",
      ".progres span{display:block;height:100%;width:100%;transform:scaleX(0);transform-origin:0 50%;background:var(--sur-dominante)}",
      ".barre-in{display:flex;align-items:center;gap:16px;padding:10px 0;min-height:64px}",
      ".marque{display:flex;align-items:center;gap:10px;min-height:44px;text-decoration:none;color:var(--sur-dominante);min-width:0}",
      ".marque-point{width:34px;height:34px;flex:none;border-radius:9px;background:var(--pt,var(--sur-dominante));color:var(--marque);display:grid;place-items:center;font-weight:800;font-size:16px}",
      ".marque-n{display:block;font-weight:800;font-size:16px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}",
      ".marque-m{display:block;font-size:12px}",
      ".menu{display:flex;gap:18px;margin-left:auto;font-size:14.5px}",
      ".menu a{display:inline-flex;align-items:center;min-height:44px;min-width:44px;text-decoration:none;color:color-mix(in srgb,var(--sur-dominante) 84%,var(--dominante))}",
      /* Le survol n'existe que sous une souris : rien ne reste « collé » au
         doigt sur un écran tactile. */
      "@media(hover:hover){.menu a:hover{text-decoration:underline}}",
      /* Le clavier se voit : un contour de 3 px, à la couleur du texte. */
      ":focus-visible{outline:3px solid}",
      ".menu a[aria-current=\"true\"]{color:var(--sur-dominante);box-shadow:inset 0 -2px 0 var(--sur-dominante)}",
      ".tel-haut{display:inline-flex;align-items:center;min-height:44px;font-weight:700;text-decoration:none;color:var(--sur-dominante);white-space:nowrap;border-bottom:2px solid var(--sur-dominante);padding-bottom:2px}",
      ".mode-b{border:1px solid var(--sur-dominante);border-radius:9px;padding:0 12px;min-height:44px;background:transparent}",
      /* Les photos gardent un liseré : sur fond sombre, une image claire reste
         une image, avec son contour. */
      "section{padding:clamp(36px,6vw,64px) 0}",
      "section[id],#contact{scroll-margin-top:var(--decalage)}",
      ".heros{padding-top:clamp(24px,4vw,40px);padding-bottom:clamp(0px,1vw,10px);background:linear-gradient(180deg,var(--voile),transparent 72%)}",
      ".heros-in{display:grid;grid-template-columns:minmax(0,1.1fr) minmax(0,.9fr);gap:clamp(20px,4vw,48px);align-items:start}",
      ".sur-titre{font-size:12px;font-weight:800;letter-spacing:.14em;text-transform:uppercase;color:var(--accent);margin-bottom:10px}",
      ".heros h1{font-size:clamp(1.9rem,4.2vw,3rem);max-width:17ch}",
      ".accroche{margin-top:14px;font-size:clamp(1rem,1.3vw,1.15rem);color:var(--doux)}",
      ".spec{font-weight:600}",
      ".actions{display:flex;flex-wrap:wrap;gap:10px;margin-top:22px}",
      ".btn{display:inline-flex;align-items:center;justify-content:center;gap:8px;min-height:44px;text-decoration:none;font-weight:700;padding:12px 18px;border-radius:var(--r-s);font-size:16px;border:1.5px solid #0000}",
      ".btn-principal{background:var(--accent);color:var(--sur-accent);box-shadow:0 1px 0 color-mix(in srgb,var(--texte) 18%,#0000)}",

      ".btn-secondaire{border-color:color-mix(in srgb,var(--texte) 26%,var(--fond));background:color-mix(in srgb,var(--fond) 92%,var(--dominante))}",
      ".fiche{background:var(--fond);color:var(--texte);border:1px solid var(--trait);border-top:4px solid var(--marque);border-radius:var(--r);padding:20px;box-shadow:var(--ombre)}",
      ".fiche-t{font-size:12px;text-transform:uppercase;letter-spacing:.1em;color:var(--doux);margin-bottom:10px}",
      ".fiche-jour{font-size:16px;font-weight:700;margin-bottom:12px}",
      ".fiche-l{display:flex;justify-content:space-between;gap:14px;padding:8px 0;border-top:1px solid var(--trait);font-size:16px}",
      ".fiche-l b{white-space:nowrap}",
      ".fiche-a{margin-top:12px;font-size:16px}",
      ".fiche-a a{color:var(--texte);font-weight:700;text-decoration:underline}",
      ".fiche mark{background:var(--voile);color:var(--texte)}",
      ".titre-sec{font-size:clamp(1.3rem,2.2vw,1.75rem)}",
      ".sous-sec{margin-top:8px;color:var(--doux);max-width:56ch}",
      ".modele{margin:14px 0 0;padding:11px 14px;border-left:4px solid var(--accent);background:var(--voile);font-size:16px;font-weight:650}",
      ".grille{display:grid;grid-template-columns:repeat(auto-fit,minmax(230px,1fr));gap:14px;margin-top:22px}",
      ".carte{border:1px solid var(--trait);border-radius:var(--r-s);padding:18px;display:flex;flex-direction:column;gap:6px;background:var(--fond);box-shadow:var(--ombre-douce)}",
      ".carte-n{font-size:16px;font-weight:750}",
      ".carte-d{color:var(--doux);font-size:16px}",
      ".carte-p{margin-top:auto;padding-top:8px;font-weight:800;color:var(--texte);font-size:16px}",
      ".prix{border:1px solid var(--trait);border-radius:var(--r-s);overflow:hidden;background:var(--fond);margin-top:22px;box-shadow:var(--ombre-douce)}",
      ".prix-l{display:flex;justify-content:space-between;align-items:baseline;gap:18px;padding:14px 16px;border-top:1px solid var(--trait)}",
      ".prix-l:first-child{border-top:0}",
      ".prix-l .n{font-weight:750;font-size:15.5px}",
      ".prix-l .d{display:block;color:var(--doux);font-size:14.5px;margin-top:2px;max-width:52ch}",
      ".prix-l b{color:var(--texte);font-weight:800;white-space:nowrap;font-size:15.5px}",
      ".photos{display:grid;grid-template-columns:repeat(auto-fit,minmax(140px,1fr));gap:12px;margin-top:22px}",
      /* Le cadrage prend le haut de l'image : un visage reste entier sur téléphone. */
      /* La photo principale se voit dans le premier écran : même case et même
         cadrage que la galerie. Le <picture> remplace l'image quand un WebP plus
         léger existe, sans changer la case. */
      ".photos img,.photos>div,.photos picture,.heros-photo{display:block;width:100%;height:auto;aspect-ratio:4/3;object-fit:cover;object-position:50% 32%;border-radius:12px;background:var(--voile)}",
      /* Le motif de démonstration est un décor CSS : la case est la même. */
      ".photos>div{background:var(--voile) no-repeat 50% 32%/cover}",
      "#photos .photos>div:nth-child(1){background-image:url(images/motif-1.svg)}",
      "#photos .photos>div:nth-child(2){background-image:url(images/motif-2.svg)}",
      "#photos .photos>div:nth-child(3){background-image:url(images/motif-3.svg)}",
      /* Une ou deux photos ne s'étirent pas sur toute la largeur : elles gardent
         la taille d'une vignette de galerie. */
      ".photos.peu{grid-template-columns:repeat(2,minmax(0,1fr));max-width:760px}",
      "@media(max-width:520px){.photos.peu{grid-template-columns:1fr;max-width:none}}",
      "#prestations{padding-top:clamp(22px,3vw,34px)}",
      ".formules{display:grid;grid-template-columns:repeat(auto-fit,minmax(215px,1fr));gap:14px;margin-top:22px}",
      ".formule{border:1px solid var(--trait);border-radius:var(--r-s);padding:18px;background:var(--fond);display:flex;flex-direction:column;gap:8px;box-shadow:var(--ombre-douce)}",
      ".formule .nom{font-size:15.5px;font-weight:750}",
      ".formule .tarif{font-size:1.35rem;font-weight:800;color:var(--texte)}",
      ".formule .detail{font-size:16px;color:var(--doux)}",
      ".formule.elue{background:var(--surface);border-color:var(--trait);border-top:4px solid var(--profonde);color:var(--texte)}",
      ".formule.elue .tarif{color:var(--texte)}",
      ".formule.elue .detail{color:var(--doux)}",
      ".drapeau{font-size:11px;letter-spacing:.1em;text-transform:uppercase;font-weight:800;color:color-mix(in srgb,var(--secondaire) 55%,var(--texte))}",
      ".etapes{display:grid;grid-template-columns:repeat(auto-fit,minmax(205px,1fr));gap:16px;margin-top:22px}",
      ".etape{display:flex;gap:12px;align-items:flex-start}",
      ".etape p{font-size:16px;color:var(--doux)}",
      ".etape-n{flex:none;width:34px;height:34px;border-radius:50%;background:var(--accent);color:var(--sur-accent);display:grid;place-items:center;font-weight:800}",
      ".cta-in{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:16px}",
      ".apropos{display:grid;gap:10px;max-width:62ch;margin-top:16px}",
      ".avis-grille{margin-top:20px}",
      ".avis{border:1px solid var(--trait);border-radius:var(--r-s);padding:18px;background:var(--fond);display:grid;gap:8px;align-content:start;box-shadow:var(--ombre-douce)}",
      ".avis p{font-size:16px}",
      ".avis-nom{font-size:13.5px;color:var(--doux)}",
      ".badge{justify-self:start;font-size:11px;letter-spacing:.08em;text-transform:uppercase;font-weight:800;color:var(--accent);border:1px solid var(--trait);border-radius:999px;padding:2px 9px}",
      ".faq{margin-top:20px;border:1px solid var(--trait);border-radius:var(--r-s);overflow:hidden;background:var(--fond);box-shadow:var(--ombre-douce)}",
      ".faq details{border-top:1px solid var(--trait)}",
      ".faq details:first-child{border-top:0}",
      ".faq summary{padding:14px 16px;font-weight:750;cursor:pointer;min-height:44px;display:flex;align-items:center;gap:10px}",
      ".faq summary::marker{color:var(--accent)}",
      ".faq summary::after{content:\"+\";margin-left:auto;color:var(--accent);font-weight:800;font-size:18px;line-height:1}",
      ".faq details[open] summary::after{content:\"–\"}",
      ".faq .rep{padding:0 16px 14px;color:var(--doux);font-size:16px}",
      ".manque{list-style:none;padding:0;margin:16px 0 0;display:grid;gap:8px}",
      ".manque li{font-size:15px;color:var(--doux)}",
      ".bande{background:var(--voile);color:var(--texte);border-top:4px solid var(--marque)}",
      ".bande .sous-sec{color:var(--doux)}",
      ".deux{display:grid;grid-template-columns:repeat(auto-fit,minmax(280px,1fr));gap:24px;align-items:start;margin-top:22px}",
      ".liste{border:1px solid var(--trait);border-radius:var(--r-s);overflow:hidden;background:var(--fond);color:var(--texte);box-shadow:var(--ombre-douce)}",
      ".liste-l{display:flex;justify-content:space-between;gap:14px;padding:11px 16px;border-top:1px solid var(--trait);font-size:15px}",
      ".liste-l:first-child{border-top:0}",
      ".liste-l .j{color:color-mix(in srgb,var(--texte) 68%,var(--fond))}",
      ".liste-l.ferme .h{color:color-mix(in srgb,var(--texte) 60%,var(--fond))}",
      ".contact{background:var(--fond);color:var(--texte);border:1px solid var(--trait);border-radius:var(--r-s);padding:20px;margin-top:14px;box-shadow:var(--ombre-douce)}",
      ".page{padding:36px 0 60px}",
      ".marge22{margin-top:22px}",
      ".marge26{margin-top:26px}",
      ".marge32{margin-top:32px}",
      ".p404{padding:clamp(48px,9vw,110px) 0}",
      ".contact-l{margin-bottom:14px}",
      ".contact .lab{font-size:11.5px;letter-spacing:.1em;text-transform:uppercase;color:color-mix(in srgb,var(--texte) 68%,var(--fond));margin-bottom:3px}",
      ".contact a:not(.btn){color:var(--texte);font-weight:700;text-decoration:underline}",
      ".etat{margin-top:12px;font-size:14px;color:var(--texte);font-weight:700}",
      ".etat:empty{display:none}",
      "footer{background:var(--voile);color:var(--texte);border-top:4px solid var(--marque);padding:24px 0;font-size:13.5px}",
      ".pied{display:flex;flex-wrap:wrap;justify-content:space-between;gap:12px}",
      ".pied a{color:var(--texte);text-decoration:underline}",
      ".t-artisan .heros-in{grid-template-columns:1fr;gap:20px}",
      ".t-artisan .fiche{width:100%;max-width:720px}",
      ".t-rdv .heros-in{grid-template-columns:1fr;text-align:center;justify-items:center}",
      ".t-rdv .heros h1{max-width:none}",
      ".t-rdv .accroche{margin-left:auto;margin-right:auto}",
      ".t-rdv .actions{justify-content:center}",
      ".t-rdv .fiche{text-align:left;width:100%;max-width:620px}",
      "@media (max-width:820px){:root{--decalage:148px}.heros-in{grid-template-columns:1fr}.barre-in{flex-wrap:wrap;gap:8px}.marque{margin-right:auto}.marque-m{display:none}",
      ".menu{order:3;width:100%;margin-left:0;justify-content:space-between;gap:10px;font-size:13px;border-top:1px solid color-mix(in srgb,var(--sur-dominante) 24%,var(--dominante));padding-top:4px}.tel-haut{font-size:14px}}",
      "@media (max-width:520px){.heros h1{max-width:none}.btn{padding:12px 15px}.prix-l{flex-wrap:wrap;gap:6px}}",
      /* Sur téléphone, tout le texte courant fait 16 px au moins et les
         boutons gardent 44 px de haut. */
      /* Barre de téléphone : deux rangées, le numéro en bouton. */
      "@media (prefers-reduced-motion:no-preference){",
      /* Les sections arrivent une par une, une seule fois, et seulement
         si elles etaient hors de l ecran. */
      "main section,main .carte,main .formule,main .avis{transition:opacity .3s cubic-bezier(.22,.61,.36,1),transform .3s cubic-bezier(.22,.61,.36,1)}",
      ".attente{opacity:0;transform:translateY(10px)}",
      /* Le survol ne bouge que sous une souris : rien ne glisse sous le doigt. */
      "@media (hover:hover){",
      ".btn{transition:transform .16s ease}",
      ".btn:hover{transform:translateY(-1px)}",
      ".carte,.formule,.avis{transition:opacity .3s cubic-bezier(.22,.61,.36,1),transform .2s ease}",
      ".carte:hover,.formule:hover,.avis:hover{transform:translateY(-2px)}",
      "}",
      /* La barre collante se detache de la page quand on defile. */
      '.barre::after{content:"";position:absolute;left:0;right:0;top:100%;height:16px;pointer-events:none;background:linear-gradient(color-mix(in srgb,var(--profonde) 30%,#0000),#0000);opacity:0;transition:opacity .2s ease}',
      ".barre[data-defile]::after{opacity:1}",
      ".progres span{transition:transform .15s linear}",
      "}",
      "@media (prefers-reduced-motion:reduce){html{scroll-behavior:auto}.attente{opacity:1;transform:none}}",
      "@media (max-width:560px){.barre-in{padding:6px 0}.marque{flex:1;margin:0}.marque-n{font-size:13px;white-space:normal}.mode-b{padding:0 6px;font-size:13px}}",
      "@media (max-width:380px){.btn{width:100%}.marque-point{display:none}}",
    ].join("\n");
  }

  /* ---------------- JSON-LD ---------------- */

/* ---------------- référencement, partage, aperçu ---------------- */

  /* Type schema.org du métier. Rien d'autre n'est déclaré : un type inconnu
     retombe sur LocalBusiness, jamais sur un type inventé. */
  var TYPES_SCHEMA = {
    boulanger: "Bakery",
    artisan: "Plumber",
    coiffeur: "HairSalon",
    coach: "EducationalOrganization",
    association: "Organization",
    professionnel: "LocalBusiness",
  };

  function adressePage(f, fichier) {
    var base = f.domaine ? String(f.domaine).replace(/\/+$/, "") : "";
    if (!base) return "";
    return base + "/" + (fichier || "");
  }

  /* Une photo intégrée en data URI ne sert pas d'aperçu : les messageries
     n'acceptent qu'une adresse. Sans photo, la carte dessinée prend la place. */
  function imagePartage(f) {
    var p = f.photos && f.photos.length ? f.photos[0].src : "";
    if (!p || p.indexOf("data:") === 0) return "apercu.png";
    return p;
  }

  /* Titre, adresse canonique et balises d'aperçu pour une page. */
  function metaPartage(f, titre, description, fichier) {
    var url = adressePage(f, fichier);
    var image = imagePartage(f);
    /* Sans domaine, aucune adresse absolue n'existe : og:image est omise. Une
       adresse relative ne sert à aucune messagerie. */
    if (image.indexOf("http") !== 0) image = adressePage(f, image);
    var l = [];
    if (url) l.push('  <link rel="canonical" href="' + esc(url) + '">');
    if (image) l.push('  <meta property="og:image" content="' + esc(image) + '">');
    l.push(
      '  <meta property="og:type" content="website">',
      /* og:title porte deja le nom du commerce : og:site_name le repeterait.
         og:locale se lit dans lang="fr" ; twitter reprend og, sans copie. */
      '  <meta property="og:title" content="' + esc(titre) + '">',
      '  <meta property="og:description" content="' + esc(description) + '">'
    );
    if (url) l.push('  <meta property="og:url" content="' + esc(url) + '">');
    /* Largeur et hauteur de l'aperçu se lisent dans l'image ; son texte de
       remplacement repete le titre de la page : rien a en garder. */
    /* X (Twitter) reprend og:title, og:description et og:image quand les
       balises twitter manquent : une seule carte suffit. */
    l.push('  <meta name="twitter:card" content="summary_large_image">');

    return l;
  }

  /* ---------- carte d'aperçu 1200 × 630, dessinée sans dépendance ----------
     Deux couleurs seulement (marque et blanc), un octet par pixel ramené à un
     bit : le fichier reste sous 100 Ko et se compresse sans outil externe. */

  var GLYPHES = {
    A: "01110/10001/10001/11111/10001/10001/10001",
    B: "11110/10001/10001/11110/10001/10001/11110",
    C: "01110/10001/10000/10000/10000/10001/01110",
    D: "11110/10001/10001/10001/10001/10001/11110",
    E: "11111/10000/10000/11110/10000/10000/11111",
    F: "11111/10000/10000/11110/10000/10000/10000",
    G: "01110/10001/10000/10111/10001/10001/01111",
    H: "10001/10001/10001/11111/10001/10001/10001",
    I: "11111/00100/00100/00100/00100/00100/11111",
    J: "00111/00010/00010/00010/00010/10010/01100",
    K: "10001/10010/10100/11000/10100/10010/10001",
    L: "10000/10000/10000/10000/10000/10000/11111",
    M: "10001/11011/10101/10101/10001/10001/10001",
    N: "10001/11001/10101/10011/10001/10001/10001",
    O: "01110/10001/10001/10001/10001/10001/01110",
    P: "11110/10001/10001/11110/10000/10000/10000",
    Q: "01110/10001/10001/10001/10101/10010/01101",
    R: "11110/10001/10001/11110/10100/10010/10001",
    S: "01111/10000/10000/01110/00001/00001/11110",
    T: "11111/00100/00100/00100/00100/00100/00100",
    U: "10001/10001/10001/10001/10001/10001/01110",
    V: "10001/10001/10001/10001/10001/01010/00100",
    W: "10001/10001/10001/10101/10101/11011/10001",
    X: "10001/10001/01010/00100/01010/10001/10001",
    Y: "10001/10001/01010/00100/00100/00100/00100",
    Z: "11111/00001/00010/00100/01000/10000/11111",
    "0": "01110/10011/10101/10101/10101/11001/01110",
    "1": "00100/01100/00100/00100/00100/00100/01110",
    "2": "01110/10001/00001/00010/00100/01000/11111",
    "3": "11111/00010/00100/00010/00001/10001/01110",
    "4": "00010/00110/01010/10010/11111/00010/00010",
    "5": "11111/10000/11110/00001/00001/10001/01110",
    "6": "00110/01000/10000/11110/10001/10001/01110",
    "7": "11111/00001/00010/00100/01000/01000/01000",
    "8": "01110/10001/10001/01110/10001/10001/01110",
    "9": "01110/10001/10001/01111/00001/00010/01100",
    " ": "00000/00000/00000/00000/00000/00000/00000",
    "-": "00000/00000/00000/11111/00000/00000/00000",
    ".": "00000/00000/00000/00000/00000/01100/01100",
    ",": "00000/00000/00000/00000/01100/01100/00100",
    "'": "00100/00100/00000/00000/00000/00000/00000",
    ":": "00000/01100/01100/00000/01100/01100/00000",
  };

  function plierTexte(t) {
    var map = {
      "À": "A", "Â": "A", "Ä": "A", "É": "E", "È": "E", "Ê": "E", "Ë": "E",
      "Î": "I", "Ï": "I", "Ô": "O", "Ö": "O", "Ù": "U", "Û": "U", "Ü": "U",
      "Ç": "C", "·": "-", "’": "'", "‘": "'", "–": "-", "—": "-",
    };
    var s = String(t || "");
    var out = "";
    for (var i = 0; i < s.length; i++) {
      var c = s.charAt(i);
      out += map[c] || c;
    }
    return out
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .toUpperCase();
  }

  function decouperTexte(texte, colonnes) {
    var mots = String(texte).split(/\s+/).filter(Boolean);
    var lignes = [];
    var ligne = "";
    for (var i = 0; i < mots.length; i++) {
      var m = mots[i];
      while (m.length > colonnes) {
        if (ligne) {
          lignes.push(ligne);
          ligne = "";
        }
        lignes.push(m.slice(0, colonnes));
        m = m.slice(colonnes);
      }
      var essai = ligne ? ligne + " " + m : m;
      if (essai.length <= colonnes) ligne = essai;
      else {
        if (ligne) lignes.push(ligne);
        ligne = m;
      }
    }
    if (ligne) lignes.push(ligne);
    return lignes;
  }

  function dessinerTexte(bits, L, H, x0, y0, texte, echelle) {
    var x = x0;
    for (var i = 0; i < texte.length; i++) {
      var g = (GLYPHES[texte.charAt(i)] || GLYPHES[" "]).split("/");
      for (var r = 0; r < g.length; r++) {
        for (var c = 0; c < g[r].length; c++) {
          if (g[r].charAt(c) !== "1") continue;
          for (var dy = 0; dy < echelle; dy++) {
            var y = y0 + r * echelle + dy;
            if (y < 0 || y >= H) continue;
            for (var dx = 0; dx < echelle; dx++) {
              var xp = x + c * echelle + dx;
              if (xp < 0 || xp >= L) continue;
              bits[y * L + xp] = 1;
            }
          }
        }
      }
      x += 6 * echelle;
    }
    return x;
  }

  function dessinerPlein(bits, L, H, x0, y0, largeur, hauteur) {
    for (var y = y0; y < y0 + hauteur && y < H; y++) {
      for (var x = x0; x < x0 + largeur && x < L; x++) {
        if (y >= 0 && x >= 0) bits[y * L + x] = 1;
      }
    }
  }

  var TABLE_CRC = null;
  function crc32(donnees) {
    if (!TABLE_CRC) {
      TABLE_CRC = [];
      for (var n = 0; n < 256; n++) {
        var c = n;
        for (var k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
        TABLE_CRC[n] = c >>> 0;
      }
    }
    var crc = 0xffffffff;
    for (var i = 0; i < donnees.length; i++) crc = TABLE_CRC[(crc ^ donnees[i]) & 255] ^ (crc >>> 8);
    return (crc ^ 0xffffffff) >>> 0;
  }

  function adler32(donnees) {
    var a = 1;
    var b = 0;
    for (var i = 0; i < donnees.length; i++) {
      a = (a + donnees[i]) % 65521;
      b = (b + a) % 65521;
    }
    return ((b << 16) | a) >>> 0;
  }

  /* zlib sans compression : des blocs stockés, acceptés par tous les lecteurs. */
  function zlibStocke(donnees) {
    var parts = [new Uint8Array([0x78, 0x01])];
    var i = 0;
    while (i < donnees.length) {
      var n = Math.min(65535, donnees.length - i);
      var bloc = new Uint8Array(5 + n);
      bloc[0] = i + n >= donnees.length ? 1 : 0;
      bloc[1] = n & 255;
      bloc[2] = (n >>> 8) & 255;
      bloc[3] = ~n & 255;
      bloc[4] = (~n >>> 8) & 255;
      bloc.set(donnees.subarray(i, i + n), 5);
      parts.push(bloc);
      i += n;
    }
    var ad = adler32(donnees);
    parts.push(new Uint8Array([(ad >>> 24) & 255, (ad >>> 16) & 255, (ad >>> 8) & 255, ad & 255]));
    var taille = 0;
    for (var p = 0; p < parts.length; p++) taille += parts[p].length;
    var out = new Uint8Array(taille);
    var pos = 0;
    for (var q = 0; q < parts.length; q++) {
      out.set(parts[q], pos);
      pos += parts[q].length;
    }
    return out;
  }

  function pngChunk(type, donnees) {
    var out = new Uint8Array(12 + donnees.length);
    var vue = new DataView(out.buffer);
    vue.setUint32(0, donnees.length);
    for (var i = 0; i < 4; i++) out[4 + i] = type.charCodeAt(i);
    out.set(donnees, 8);
    var crcDonnees = new Uint8Array(4 + donnees.length);
    for (var j = 0; j < 4; j++) crcDonnees[j] = type.charCodeAt(j);
    crcDonnees.set(donnees, 4);
    vue.setUint32(8 + donnees.length, crc32(crcDonnees));
    return out;
  }

  function hexRgb(hex) {
    var h = String(hex || "#334155").replace("#", "");
    if (h.length === 3) h = h.charAt(0) + h.charAt(0) + h.charAt(1) + h.charAt(1) + h.charAt(2) + h.charAt(2);
    return [parseInt(h.slice(0, 2), 16) || 0, parseInt(h.slice(2, 4), 16) || 0, parseInt(h.slice(4, 6), 16) || 0];
  }

  /* Carte de partage : nom du commerce et métier, en blanc sur la couleur de
     marque. Aucune donnée que la fiche ne contient pas. */
  function apercuPng(f) {
    var L = 1200;
    var H = 630;
    var bits = new Uint8Array(L * H);
    var marge = 72;
    var utile = L - 2 * marge;

    var nom = plierTexte(f.nom);
    var echelle = 16;
    var lignes = [];
    while (echelle > 6) {
      lignes = decouperTexte(nom, Math.floor(utile / (6 * echelle)));
      if (lignes.length * 9 * echelle <= 300) break;
      echelle -= 1;
    }
    var y = 170 - Math.max(0, (lignes.length - 1) * 20);
    for (var i = 0; i < lignes.length; i++) {
      dessinerTexte(bits, L, H, marge, y, lignes[i], echelle);
      y += 9 * echelle;
    }
    dessinerPlein(bits, L, H, marge, y + 24, 108, 8);
    y += 74;

    var sous = plierTexte([f.metierLong, f.ville].filter(Boolean).join(" - "));
    var lignesSous = decouperTexte(sous, Math.floor(utile / (6 * 5)));
    for (var j = 0; j < lignesSous.length && j < 2; j++) {
      dessinerTexte(bits, L, H, marge, y, lignesSous[j], 5);
      y += 9 * 5;
    }

    var largeurOctets = (L + 7) >> 3;
    var brut = new Uint8Array((largeurOctets + 1) * H);
    for (var r = 0; r < H; r++) {
      var base = r * (largeurOctets + 1);
      brut[base] = 0;
      for (var c = 0; c < largeurOctets; c++) {
        var octet = 0;
        for (var k = 0; k < 8; k++) {
          var x = c * 8 + k;
          if (x < L && bits[r * L + x]) octet |= 0x80 >> k;
        }
        brut[base + 1 + c] = octet;
      }
    }

    var ihdr = new Uint8Array(13);
    var vue = new DataView(ihdr.buffer);
    vue.setUint32(0, L);
    vue.setUint32(4, H);
    ihdr[8] = 1;
    ihdr[9] = 3;
    ihdr[10] = 0;
    ihdr[11] = 0;
    ihdr[12] = 0;
    var fondRgb = hexRgb(f.couleur);
    var plte = new Uint8Array([fondRgb[0], fondRgb[1], fondRgb[2], 255, 255, 255]);
    var morceaux = [
      new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]),
      pngChunk("IHDR", ihdr),
      pngChunk("PLTE", plte),
      pngChunk("IDAT", zlibStocke(brut)),
      pngChunk("IEND", new Uint8Array(0)),
    ];
    var taille = 0;
    for (var m = 0; m < morceaux.length; m++) taille += morceaux[m].length;
    var png = new Uint8Array(taille);
    var pos = 0;
    for (var n = 0; n < morceaux.length; n++) {
      png.set(morceaux[n], pos);
      pos += morceaux[n].length;
    }
    return png;
  }

  /* ---------- garde-fou : un site qui triche ne sort pas ---------- */

  var MOTS_VIDES = {
    avec: 1, pour: 1, dans: 1, chez: 1, votre: 1, notre: 1, vous: 1, nous: 1,
    tous: 1, tout: 1, toute: 1, plus: 1, sans: 1, sur: 1, une: 1, des: 1,
    les: 1, est: 1, sont: 1, que: 1, qui: 1, aux: 1, par: 1, du: 1, de: 1,
    la: 1, le: 1, et: 1, en: 1, il: 1, on: 1,
  };

  function repetitionTriple(texte) {
    var mots = plierTexte(texte)
      .toLowerCase()
      .split(/[^a-z0-9]+/);
    var compte = {};
    for (var i = 0; i < mots.length; i++) {
      var m = mots[i];
      if (!m || m.length < 4 || MOTS_VIDES[m]) continue;
      compte[m] = (compte[m] || 0) + 1;
      if (compte[m] >= 3) return m;
    }
    return "";
  }

  /* Rend la liste des fautes. Vide : le site passe. Le second argument sert
     aux essais : il permet de présenter des données structurées fautives. */
  function referencementRefuse(f, texteLd) {
    var fautes = [];
    if (String(f.titre || "").length > 60) fautes.push("titre de page au-dessus de 60 caractères");
    if (String(f.description || "").length > 160) fautes.push("description au-dessus de 160 caractères");
    if (INTERDITS_TEXTE.test(String(f.description || ""))) fautes.push("description avec superlatif ou point d'exclamation");
    var rep = repetitionTriple(f.description);
    if (rep) fautes.push("mot « " + rep + " » répété trois fois dans la description");
    var ld = texteLd || jsonld(f);
    if (/aggregateRating|ratingValue|reviewCount|"review"/.test(ld)) {
      fautes.push("note ou avis dans les données structurées");
    }
    return fautes;
  }

/* ---------------- la phrase de présentation, tirée des faits ---------------- */

  /* Aucun superlatif, aucun point d'exclamation : la phrase décrit, elle ne crie pas. */
  var INTERDITS_TEXTE = /(!|meilleur|meilleure|n°\s?1|num[eé]ro\s+un|incontournable|exceptionnel|leader|top\s?\d)/i;

/* "06:30" -> "6 h 30", "14:00" -> "14 h". */
  function heureFrancaise(hhmm) {
    var h = Number(String(hhmm).slice(0, 2));
    var mn = Number(String(hhmm).slice(3, 5));
    return h + " h" + (mn ? " " + (mn < 10 ? "0" + mn : mn) : "");
  }

  /* L'heure d'ouverture, dite seulement si elle vaut la plupart des jours.
     Un jour qui ouvre plus tard est nommé, ou l'heure n'est pas écrite. */
  function ouvertureJuste(f) {
    var jours = [];
    for (var i = 0; i < JOURS.length; i++) {
      var p = horaireParse(f.horaires[JOURS[i]]);
      if (p.length && p[0].opens) jours.push({ jour: JOURS[i], heure: p[0].opens });
    }
    if (!jours.length) return null;
    var compte = {};
    for (var j = 0; j < jours.length; j++) compte[jours[j].heure] = (compte[jours[j].heure] || 0) + 1;
    var mode = "";
    var max = 0;
    for (var h in compte) {
      if (compte[h] > max || (compte[h] === max && h < mode)) {
        mode = h;
        max = compte[h];
      }
    }
    /* La moitié des jours ne suffit pas : il faut la majorité. */
    if (max * 2 <= jours.length) return null;
    if (Number(mode.slice(0, 2)) > 9) return null;
    var court = "ouverture dès " + heureFrancaise(mode);
    var autres = jours.filter(function (x) {
      return x.heure !== mode;
    });
    var long = court;
    if (autres.length === 1 && autres[0].heure > mode) {
      long = court + ", sauf le " + autres[0].jour + " à " + heureFrancaise(autres[0].heure);
    }
    return { court: court, long: long };
  }

  /* Le jour de fermeture, seulement s'il en existe un seul dans la semaine. */
  function jourFermeture(f) {
    var fermes = [];
    var ouverts = 0;
    for (var i = 0; i < JOURS.length; i++) {
      var p = horaireParse(f.horaires[JOURS[i]]);
      if (p.length) ouverts++;
      else if (f.horaires[JOURS[i]] && estFerme(f.horaires[JOURS[i]])) fermes.push(JOURS[i]);
    }
    return ouverts === 6 && fermes.length === 1 ? fermes[0] : "";
  }

  /* Les jours de fermeture, tels que la fiche les donne. */
  function joursFermes(f) {
    var out = [];
    for (var i = 0; i < JOURS.length; i++) {
      var v = f.horaires[JOURS[i]];
      if (v && estFerme(v)) out.push(JOURS[i]);
    }
    return out;
  }

  /* « fermé le lundi », ou « fermé le lundi et le dimanche ». */
  function fermetureDite(f, combien) {
    var j = joursFermes(f);
    if (!j.length || j.length > (combien || 2)) return "";
    if (j.length === 1) return "fermé le " + j[0];
    return "fermé le " + j[0] + " et le " + j[1];
  }

  /* Les produits listés dans la fiche, en minuscules, sans slogan. */
  function produitsFiche(f, combien) {
    var limite = combien || 2;
    var out = [];
    for (var i = 0; i < f.services.length && out.length < limite; i++) {
      var nom = String(f.services[i].nom || "").trim();
      if (!nom || INTERDITS_TEXTE.test(nom)) continue;
      if (nom.charAt(0) === nom.charAt(0).toUpperCase() && !/^[A-Z]{2}/.test(nom)) {
        nom = nom.charAt(0).toLowerCase() + nom.slice(1);
      }
      out.push(nom);
    }
    return out;
  }

  /* Une phrase reprise au milieu d'une autre commence en minuscule. */
  function enMinuscule(t) {
    var s = String(t || "");
    if (!s) return s;
    if (s.charAt(0) === s.charAt(0).toUpperCase() && !/^[A-Z]{2}/.test(s)) {
      return s.charAt(0).toLowerCase() + s.slice(1);
    }
    return s;
  }

  function sansPointFinal(t) {
    return String(t || "").replace(/[.\s]+$/, "");
  }

  function assemblerDescription(debut, faits) {
    var p = faits.length ? debut + " : " + faits.join(", ") : debut;
    return p.replace(/\s+/g, " ").replace(/\s+([,.])/g, "$1").trim();
  }

/* Une spécialité qui apporte quelque chose : une matière, une méthode, une
     durée, un lieu, un savoir-faire nommé. « Du bon pain » n'apporte rien. */
  var MOTS_CONCRETS = /(levain|farine|bl[ée]|seigle|beurre|cr[èe]me|miel|sucre|chocolat|fruit|moulin|bois|four|feu|p[ée]triss|cuisson|cuit|main|atelier|sur place|local|circuit court|bio|label|aop|igp|silicone|sulfate|produit|v[ée]g[ée]tal|coloration|soin|diagnostic|devis|garantie|outil|pompe|chaudi|ballon|fuite|entretien|pose|r[ée]novation|d[ée]pannage|heure|jour|an|mois|minute)/i;

  function specialitePorte(spec) {
    var s = txt(spec);
    if (!s) return false;
    if (INTERDITS_TEXTE.test(s)) return false;
    /* Une durée ou une quantité est déjà un fait. */
    if (/\d/.test(s)) return true;
    return MOTS_CONCRETS.test(s);
  }

  /* Deux familles, choisies par les faits, jamais au hasard :
     « matiere » quand une spécialité précise et des produits se répondent,
     « usage » quand il ne reste que les produits et les horaires,
     « simple » quand il n'y a même pas de produit. */
  function familleDescription(f) {
    var produits = produitsFiche(f);
    if (specialitePorte(f.specialite) && produits.length) return "matiere";
    if (produits.length) return "usage";
    return "simple";
  }

  /* La ligne sous le titre ne doit pas se retrouver dans la description : la
     description porte la spécialité, ou la ligne la montre, jamais les deux. */
  function ligneTitre(f) {
    var accroche = txt(f.accroche);
    if (accroche) return accroche;
    return txt(f.specialite);
  }

  var VIDES = /^(le|la|les|l|du|de|des|d|un|une|et|a|au|aux|en|dans|sur|pour|par|avec|sans|chez|ici|on|y|se|sa|son|ses|ce|cet|cette|qui|que|dont|ou|dès|des|lors|sauf|ferme|fermé|ouvert|ouverture|jusqu|vers|entre|chaque|tout|tous|toute|apres|après|avant)$/i;

  /* Aucun mot ne revient plus de deux fois. */
  function motsRepetes(texte) {
    var vus = {};
    var mots = String(texte || "").toLowerCase().match(/[a-zà-ÿ]{4,}/g) || [];
    for (var i = 0; i < mots.length; i++) {
      var m = mots[i];
      if (VIDES.test(m)) continue;
      vus[m] = (vus[m] || 0) + 1;
      if (vus[m] > 2) return m;
    }
    return "";
  }

  /* Une phrase : le métier, puis la matière, puis ce qu'on y trouve. */
  function phraseMatiere(f) {
    var activite = sansPointFinal(txt(f.activite) && !INTERDITS_TEXTE.test(txt(f.activite)) ? txt(f.activite) : f.metierLong);
    var spec = enMinuscule(sansPointFinal(txt(f.specialite)));
    var produits = produitsFiche(f);
    var ville = txt(f.ville);
    if (activite.length > 90) activite = couper(activite, 90);
    var debut = activite + (ville ? " à " + ville : "");
    var heure = ouvertureJuste(f);
    var dire = function (liste, quand) {
      var morceaux = [debut];
      if (spec) morceaux.push(spec);
      if (quand) morceaux.push(quand);
      if (liste.length) morceaux.push(liste.join(", "));
      return morceaux.join(", ");
    };
    var phrase = dire(produits, heure ? heure.long : "");
    /* Le plafond rogne par la fin : le second produit part avant l'heure. */
    if (phrase.length > 159) phrase = dire(produits.slice(0, 1), heure ? (phrase.length > 180 ? heure.court : heure.long) : "");
    if (phrase.length > 159) phrase = dire(produits.slice(0, 1), heure ? heure.court : "");
    if (phrase.length > 159) phrase = dire([], heure ? heure.court : "");
    var jour = jourFermeture(f);
    if (phrase.length < 100 && jour) phrase += ", fermé le " + jour;
    return phrase;
  }

  /* Une phrase d'usage : on entre à telle heure pour telles choses. */
  function phraseUsage(f) {
    var tous = produitsFiche(f, 3);
    var heure = ouvertureJuste(f);
    var ville = txt(f.ville);
    /* « ouverture dès 6 h 30 » devient « dès 6 h 30 » : le verbe est déjà là. */
    var quand = heure ? " " + heure.court.replace(/^ouverture /, "") : "";
    var debut = ville ? "À " + ville + ", on entre" : "Ici, on entre";
    var choisis = tous.slice(0, 2);
    var phrase = debut + quand + " pour " + choisis.join(" et ");
    /* Une phrase trop courte prend une troisième chose, jamais un mot inventé. */
    if (phrase.length < 100 && tous.length > 2) {
      choisis = tous.slice(0, 3);
      phrase = debut + quand + " pour " + choisis.join(", ");
    }
    if (phrase.length < 100) {
      var ferme = fermetureDite(f, 2);
      if (ferme) phrase += ", " + ferme;
    }
    return phrase;
  }

  /* Sans produit : l'activité, la commune, la spécialité, l'heure. */
  function phraseSimple(f) {
    var activite = sansPointFinal(txt(f.activite) && !INTERDITS_TEXTE.test(txt(f.activite)) ? txt(f.activite) : f.metierLong);
    var ville = txt(f.ville);
    var morceaux = [activite + (ville ? " à " + ville : "")];
    if (specialitePorte(f.specialite)) morceaux.push(enMinuscule(sansPointFinal(txt(f.specialite))));
    var heure = ouvertureJuste(f);
    if (heure) morceaux.push(heure.long);
    var jour = jourFermeture(f);
    if (jour) morceaux.push("fermé le " + jour);
    return morceaux.join(", ");
  }

  /* Une phrase de commerçant : ce qu'il fait, où, ce qui le distingue, et ce
     qu'on y trouve. Chaque mot vient d'un champ de la fiche. */
  function phraseDescription(f) {
    var famille = familleDescription(f);
    var phrase = famille === "matiere" ? phraseMatiere(f) : famille === "usage" ? phraseUsage(f) : phraseSimple(f);
    phrase = phrase.replace(/\s+/g, " ").replace(/\s+([,.])/g, "$1").trim();

    /* Bornes : on retire un morceau par la fin, jamais au milieu. */
    if (phrase.length > 159) {
      phrase = phrase.replace(/, fermé le [^,]+$/, "");
      if (phrase.length > 159) phrase = couper(phrase, 159).replace(/[,;:\s]+$/, "");
    }
    if (!/[.!?]$/.test(phrase)) phrase += ".";
    return phrase;
  }

  /* Ce qui manque pour une phrase qui donne envie d'y aller. */
  function textesFaibles(f) {
    var l = [];
    if (!txt(f.activite)) l.push("description faible : l'activité de l'entreprise manque");
    if (!f.services.length) l.push("description faible : il manque les produits ou les services");
    if (!JOURS.some(function (j) { return horaireParse(f.horaires[j]).length; })) {
      l.push("description faible : il manque les horaires d'ouverture");
    }
    if (!txt(f.specialite)) l.push("description faible : la spécialité manque");
    else if (!specialitePorte(f.specialite)) l.push("spécialité trop vague, à préciser au téléphone");
    if (!txt(f.accroche)) l.push("accroche à demander : aucune phrase du commerçant");
    else if (INTERDITS_TEXTE.test(txt(f.accroche))) l.push("accroche à revoir : superlatif ou point d'exclamation");
    return l;
  }

  function jsonld(f) {
    /* Deux jours qui ouvrent aux memes heures tiennent dans une seule entree,
       et le jour s'ecrit « Tuesday » : meme donnee, moins d'octets. */
    var parPlage = {};
    var ordre = [];
    JOURS.forEach(function (j, i) {
      var plages = horaireParse(f.horaires[j]);
      if (!plages.length) return;
      var cle = plages
        .map(function (p) {
          return p.opens + "-" + p.closes;
        })
        .join("|");
      if (!parPlage[cle]) {
        parPlage[cle] = { plages: plages, jours: [] };
        ordre.push(cle);
      }
      parPlage[cle].jours.push(JOURS_SCHEMA[i]);
    });
    var jours = [];
    ordre.forEach(function (cle) {
      var e = parPlage[cle];
      e.plages.forEach(function (p) {
        jours.push({
          "@type": "OpeningHoursSpecification",
          dayOfWeek: e.jours.length === 1 ? e.jours[0] : e.jours,
          opens: p.opens,
          closes: p.closes,
        });
      });
    });

    var d = {
      "@context": "https://schema.org",
      "@type": TYPES_SCHEMA[f.metier] || "LocalBusiness",
      name: f.nom,
      telephone: f.telephone ? telLien(f.telephone) : undefined,
      address: {
        "@type": "PostalAddress",
        streetAddress: f.adresse,
        postalCode: f.codePostal || undefined,
        addressLocality: f.ville,
        addressCountry: "FR",
      },
      openingHoursSpecification: jours.length ? jours : undefined,
      areaServed: f.zone && f.zone.length ? f.zone : undefined,
      /* L'adresse de la page se lit dans le lien canonique, et le courriel
         dans le lien mailto : le robot les trouve sans qu'on les répète. */
      image: adressePage(f, imagePartage(f)) || undefined,
    };
    return JSON.stringify(d).replace(/</g, "\\u003c");
  }

  /* ---------------- rendu ---------------- */

  function liensMenu(f) {
    /* La section photos n'existe que s'il y a au moins une photo du commerce.
       Sans photo, ni la section ni le lien ne s'affichent : un site livré ne
       montre jamais le texte d'attente. */
    var l = [
      { href: "#prestations", texte: "Prestations" },
      { href: "#horaires", texte: "Horaires" },
      { href: "#contact", texte: "Contact" },
    ];
    if (f.produits && f.produits.length) l.splice(1, 0, { href: "produits.html", texte: "Produits" });
    if (galerieVisible(f)) l.splice(f.produits && f.produits.length ? 2 : 1, 0, { href: "#photos", texte: "Photos" });
    return l.slice(0, 5);
  }

  function barre(f) {
    return [
      '  <header class="barre">',
      '    <div class="largeur barre-in">',
      '      <a class="marque" href="#haut">',
      '        <span class="marque-point" aria-hidden="true">' + esc(f.nom.charAt(0).toUpperCase()) + "</span>",
      '        <span><span class="marque-n">' + esc(f.nom) + "</span>",
      '        <span class="marque-m">' + esc(f.metierLong) + (f.ville ? " · " + esc(f.ville) : "") + "</span></span>",
      "      </a>",
      '      <nav class="menu" aria-label="Menu principal">',
      liensMenu(f)
        .map(function (l) {
          return '        <a href="' + l.href + '">' + l.texte + "</a>";
        })
        .join("\n"),
      "      </nav>",
      f.telephone
        ? '      <a class="tel-haut" href="tel:' + esc(telLien(f.telephone)) + '">' + esc(f.telephone) + "</a>"
        : "",
      '      <button class="tel-haut mode-b" data-mode-bouton aria-pressed="false" title="Passer en sombre">Sombre</button>',
      "    </div>",
      '    <div class="progres" aria-hidden="true"><span data-progres></span></div>',
      "  </header>",
    ]
      .filter(Boolean)
      .join("\n");
  }

  /* Une vraie photo du commerce peut prendre la place d'honneur, à droite du
     titre. Un motif de démonstration ou une image portée par la page reste dans
     la galerie : rien n'est dessiné en double. */
  function photoEnHeros(f) {
    var p = f.photos && f.photos.length ? f.photos[0] : null;
    if (!p) return false;
    var src = String(p.src || "");
    if (!src || src.indexOf("data:") === 0) return false;
    return !/^motif-[1-9]\.svg$/.test(String(p.fichier || ""));
  }

  /* La galerie garde sa place quand une autre photo reste à montrer. */
  function galerieVisible(f) {
    if (!f.photos || !f.photos.length) return false;
    return !photoEnHeros(f) || f.photos.length > 1;
  }

  function heros(f) {
    var visuel = "";
    if (photoEnHeros(f)) {
      var p = f.photos[0];
      var srcP = p.fichier && !f.inlineImages ? "images/" + p.fichier : p.src;
      var lp = p.largeur || (p.fichier ? 1600 : 800);
      var hp = p.hauteur || Math.round(lp * 0.75);
      visuel =
        '        <img src="' + esc(srcP) + '" class="heros-photo" alt="' + esc(p.alt) + '" width="' + lp +
        '" height="' + hp + '" loading="eager" fetchpriority="high" decoding="async">';
    }
    var prix = f.prixVisibles
      .map(function (s) {
        return (
          '        <div class="fiche-l"><span>' + esc(s.nom.slice(0, 34)) + "</span><b>" + esc(s.prix) + "</b></div>"
        );
      })
      .join("\n");

    return [
      '  <section class="heros" id="haut">',
      '    <div class="largeur heros-in">',
      "      <div>",
        /* Le nom et la ville sont déjà dans la barre : le titre dit le métier. */
      "        <h1>" + esc(f.h1) + "</h1>",
      '        <p class="accroche bloc">' +
        esc(f.accroche) +
        (f.specialite && f.specialite !== f.accroche && familleDescription(f) !== "matiere"
          ? '<br><span class="spec">' + esc(f.specialite) + "</span>"
          : "") +
        "</p>",
      '        <div class="actions">',
      f.telephone
        ? '          <a class="btn btn-principal" href="tel:' + esc(telLien(f.telephone)) + '">Appeler maintenant</a>'
        : '          <a class="btn btn-principal" href="#contact">Nous écrire</a>',
      '          <a class="btn btn-secondaire" href="#prestations">Voir les prestations</a>',
      "        </div>",
      "      </div>",
      '      <aside class="fiche">',
      visuel,
      '        <h2 class="fiche-t">Horaires et prix</h2>',
      (f.horaireAujourdhui
        ? '        <p class="fiche-jour">' + esc("Aujourd'hui : " + f.horaireAujourdhui) + "</p>"
        : ""),
      prix || '        <p class="carte-d">Les prix sont à demander par téléphone.</p>',
      f.adresse || f.ville
        ? '        <p class="fiche-a"><a href="' +
          esc(lienCarte(f)) +
          '" target="_blank" rel="noopener noreferrer">' +
          esc([f.adresse, f.ville].filter(Boolean).join(", ")) +
          "</a></p>"
        : "",
      "      </aside>",
      "    </div>",
      "  </section>",
    ]
      .filter(Boolean)
      .join("\n");
  }

  function lienCarte(f) {
    var q = [f.adresse, f.codePostal, f.ville].filter(Boolean).join(", ");
    return "https://www.google.com/maps/search/?api=1&query=" + encodeURIComponent(q);
  }

  function prestations(f) {
    if (!f.services.length) return "";
    var t = TEMPLATES[f.template] || TEMPLATES.bouche;
    var corps = "";
    if (t.forme === "cartes") {
      corps = [
        '      <div class="grille">',
        f.services
          .map(function (s) {
            return [
              '        <article class="carte">',
              '          <h3 class="carte-n">' + esc(s.nom) + "</h3>",
              s.description ? '          <p class="carte-d bloc">' + esc(s.description) + "</p>" : "",
              s.prix ? '          <p class="carte-p">' + esc(s.prix) + "</p>" : "",
              "        </article>",
            ]
              .filter(Boolean)
              .join("\n");
          })
          .join("\n"),
        "      </div>",
      ].join("\n");
    } else {
      corps = [
        '      <div class="prix">',
        f.services
          .map(function (s) {
            return [
              '        <div class="prix-l">',
              '          <div><span class="n">' + esc(s.nom) + "</span>" +
                (s.description ? '<span class="d bloc">' + esc(s.description) + "</span>" : "") +
                "</div>",
              s.prix ? "          <b>" + esc(s.prix) + "</b>" : "",
              "        </div>",
            ]
              .filter(Boolean)
              .join("\n");
          })
          .join("\n"),
        "      </div>",
      ].join("\n");
    }

    return [
      '  <section id="prestations">',
      '    <div class="largeur">',
      '      <h2 class="titre-sec">' + esc(t.prestations) + "</h2>",
      '      <p class="sous-sec">' + esc(t.sousPrestations) + "</p>",
      corps,
      "    </div>",
      "  </section>",
    ].join("\n");
  }

  function galerie(f) {
    /* Pas de photo du client et pas de motif du métier : pas de section. Le
       texte d'attente est réservé à la démonstration et ne part jamais sur un
       site livré. */
    if (!galerieVisible(f)) return "";
    /* La photo de tête est déjà dans le premier écran : la galerie montre les
       suivantes, dans le même ordre. */
    var enHeros = photoEnHeros(f);
    var liste = enHeros ? f.photos.slice(1) : f.photos;
    var imgs = liste
      .map(function (p, i) {
        /* Sur un site exporté, la photo est un fichier du dossier images/ ; en
           aperçu, elle reste dans la page. */
        var src = p.fichier && !f.inlineImages ? "images/" + p.fichier : p.src;
        if (!src) return "";
        /* Un motif de démonstration n'est pas une photo du commerce : il part en
           décor CSS (#photos .photos>div), hors du HTML. La page de démonstration
           s'allège d'autant, et rien ne change à l'écran : même case, même
           cadrage, même ordre. */
        if (p.fichier && !f.inlineImages && /^motif-[1-9]\.svg$/.test(p.fichier)) {
          return "<div></div>";
        }
        var l = p.largeur || (p.fichier ? (i === 0 ? 1600 : 900) : 800);
        var h = p.hauteur || Math.round(l * 0.75);
        return (
          '        <img src="' +
          esc(src) +
          '" alt="' +
          esc(p.alt) +
          '" width="' +
          l +
          '" height="' +
          h +
          '"' +
          /* La première photo part tout de suite, et avant les autres. Les
             suivantes attendent leur tour. Un motif de démonstration est un
             data URI : il se charge toujours, sinon une capture montre des
             cadres vides. */
          (!enHeros && i === 0 ? ' loading="eager" fetchpriority="high"' : src.indexOf("data:") !== 0 ? ' loading="lazy"' : "") +
          ' decoding="async">'
        );
      })
      .filter(Boolean)
      .join("\n");
    return [
      '  <section id="photos">',
      '    <div class="largeur">',
      '      <h2 class="titre-sec">Le commerce en photos</h2>',
      '      <div class="photos' + (liste.length < 3 ? " peu" : "") + '">',
      imgs,
      "      </div>",
      "    </div>",
      "  </section>",
    ].join("\n");
  }

  function formulesSection(f) {
    if (!f.formules.length) return "";
    /* Une « formule » qui répète une prestation déjà écrite plus haut, au même
       prix, n'apprend rien au visiteur : on ne la montre pas. S'il ne reste
       rien, la section disparaît au lieu de doubler la précédente. */
    var plat = function (t) {
      return String(t || "")
        .toLowerCase()
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .replace(/[^a-z0-9]+/g, " ")
        .trim();
    };
    var simple = function (t) {
      return plat(t)
        .split(" ")
        .map(function (w) {
          return w.replace(/s$/, "");
        })
        .join(" ");
    };
    var dejaNom = {};
    var dejaTexte = [];
    (f.services || []).forEach(function (s) {
      var n = simple(s.nom);
      if (n) dejaNom[n] = true;
      var d = plat(s.description);
      if (d.length > 16) dejaTexte.push(d);
    });
    var mots = function (t) {
      return plat(t)
        .split(" ")
        .filter(function (w) {
          return w.length >= 4;
        });
    };
    var redit = function (detail) {
      var d = mots(detail);
      if (d.length < 3) return false;
      return dejaTexte.some(function (t) {
        var autres = t.split(" ");
        var communs = d.filter(function (w) {
          return autres.indexOf(w) >= 0;
        });
        /* Les trois quarts des mots déjà écrits plus haut : même information. */
        return communs.length / d.length >= 0.75;
      });
    };
    var nouvelles = f.formules.filter(function (x) {
      var n = simple(x.nom);
      if (dejaNom[n]) return false;
      return !redit(x.detail);
    });
    /* Une seule formule isolée ne fait pas une section : deux au moins. */
    if (nouvelles.length < 2) return "";
    var cartes = nouvelles
      .map(function (x) {
        return [
          '        <article class="formule' + (x.elue ? " elue" : "") + '">',
'',
          '          <h3 class="nom">' + esc(x.nom) + "</h3>",
          x.prix ? '          <p class="tarif">' + esc(x.prix) + "</p>" : "",
          x.detail ? '          <p class="detail bloc">' + esc(x.detail) + "</p>" : "",
          "        </article>",
        ]
          .filter(Boolean)
          .join("\n");
      })
      .join("\n");
    return [
      '  <section id="formules">',
      '    <div class="largeur">',
      '      <h2 class="titre-sec">Nos formules</h2>',
      '',
      '      <div class="formules">',
      cartes,
      "      </div>",
      "    </div>",
      "  </section>",
    ].join("\n");
  }

  function etapesSection(f) {
    var lignes = f.etapes
      .map(function (e, i) {
        return [
          '        <div class="etape">',
          '          <span class="etape-n" aria-hidden="true">' + (i + 1) + "</span>",
          '          <p class="bloc">' + esc(e) + "</p>",
          "        </div>",
        ].join("\n");
      })
      .join("\n");
    return [
      '  <section id="etapes">',
      '    <div class="largeur">',
      '      <h2 class="titre-sec">Comment ça se passe</h2>',
        '      <p class="sous-sec">' + esc(f.sousEtapes || ETAPES_SOUS) + "</p>",
      '      <div class="etapes">',
      lignes,
      "      </div>",
      "    </div>",
      "  </section>",
    ].join("\n");
  }

  function bandeAppel(f) {
    return [
      '  <section class="bande" id="appel">',
      '    <div class="largeur cta-in">',
      '      <div>',
      '        <h2 class="titre-sec">Une question ? Le plus simple est d\'appeler.</h2>',
      '        <p class="sous-sec">On répond pendant les horaires, et on dit tout de suite si c\'est possible.</p>',
      "      </div>",
      f.telephone
        ? '      <a class="btn btn-principal" href="tel:' + esc(telLien(f.telephone)) + '">Appeler maintenant</a>'
        : '      <a class="btn btn-principal" href="#contact">Nous joindre</a>',
      "    </div>",
      "  </section>",
    ].join("\n");
  }

  function aproposSection(f) {
    if (!f.presentation.length) return "";
    return [
      '  <section id="apropos">',
      '    <div class="largeur">',
      '      <h2 class="titre-sec">Qui je suis</h2>',
      '      <div class="apropos">',
      f.presentation
        .map(function (p) {
          return '        <p class="bloc">' + esc(p) + "</p>";
        })
        .join("\n"),
      "      </div>",
      "    </div>",
      "  </section>",
    ].join("\n");
  }

  /* Aucun avis inventé, aucun exemple d'avis : sans avis fourni, pas de section. */
  function avisSection(f) {
    if (!f.avis.length) return "";
    var cartes = f.avis
      .map(function (a) {
        return [
          '        <article class="avis">',
          '          <p class="bloc">« ' + esc(a.texte) + " »</p>",
          a.nom ? '          <p class="avis-nom">' + esc(a.nom) + "</p>" : "",
          "        </article>",
        ]
          .filter(Boolean)
          .join("\n");
      })
      .join("\n");

    return [
      '  <section id="avis">',
      '    <div class="largeur">',
      '      <h2 class="titre-sec">Avis des clients</h2>',
      '      <p class="sous-sec">Avis fournis par le commerce. Ce sont ses mots, pas les nôtres.</p>',
      '      <div class="grille avis-grille">',
      cartes,
      "      </div>",
      "    </div>",
      "  </section>",
    ].join("\n");
  }

  /* Questions dont la réponse vient des champs déjà remplis. Aucune promesse. */
  function questionsSection(f) {
    var q = [];
    var jour = f.aujourdhui;
    q.push([
      "Quels sont vos horaires ?",
      f.ouvertAujourdhui
        ? "Aujourd'hui, " + jour + " : " + f.horaireAujourdhui + ". Les horaires de la semaine sont écrits plus bas."
        : "Aujourd'hui, " + jour + " : fermé. Les horaires de la semaine sont écrits plus bas.",
    ]);
    if (f.adresse || f.ville) {
      q.push([
        "Où êtes-vous ?",
        [f.adresse, f.codePostal, f.ville].filter(Boolean).join(", ") + ". Le lien ouvre l'itinéraire.",
      ]);
    }
    if (f.telephone) {
      q.push(["Comment vous joindre ?", "Par téléphone au " + f.telephone + ", pendant les horaires."]);
    } else if (f.email) {
      q.push(["Comment vous joindre ?", "Par e-mail à " + f.email + "." ]);
    }
    if (f.paiements) q.push(["Quels moyens de paiement ?", f.paiements + "."]);
    if (f.services.length) {
      q.push([
        "Les prix sont-ils fixes ?",
        "Le prix affiché est celui du commerce. Ce qui n'est pas chiffré s'annonce " +
          (f.template === "artisan" ? "avant l'intervention." : f.template === "rdv" ? "avant le rendez-vous." : "avant la commande."),
      ]);
    }

    var blocs = q
      .slice(0, 4)
      .map(function (x) {
        return [
          "        <details>",
          "          <summary>" + esc(x[0]) + "</summary>",
          '          <p class="rep bloc">' + esc(couper(x[1], 118)) + "</p>",
          "        </details>",
        ].join("\n");
      })
      .join("\n");

    return [
      '  <section id="questions">',
      '    <div class="largeur">',
      '      <h2 class="titre-sec">Questions fréquentes</h2>',
      '      <div class="faq">',
      blocs,
      "      </div>",
      "    </div>",
      "  </section>",
    ].join("\n");
  }

  /* Ce que le rendez-vous doit encore remplir. Visible, jamais remplacé par
     une valeur plausible. */
  function manqueSection(f) {
    if (!f.manque.length) return "";
    return [
      '  <section id="a-completer">',
      '    <div class="largeur">',
      '      <h2 class="titre-sec">À compléter avant la mise en ligne</h2>',
      '      <p class="sous-sec">Ces réponses manquent encore. La page ne les invente pas : elle les laisse vides jusqu\'au rendez-vous.</p>',
      '      <ul class="manque">',
      f.manque
        .map(function (m) {
          return '        <li><mark>à compléter</mark> ' + esc(m) + "</li>";
        })
        .join("\n"),
      "      </ul>",
      "    </div>",
      "  </section>",
    ].join("\n");
  }

  function horairesSection(f) {
    var lignes = JOURS.map(function (j, i) {
      var ferme = estFerme(f.horaires[j]);
      return (
        '          <div class="liste-l' +
        (ferme ? " ferme" : "") +
        '"><span class="j">' +
        JOURS_COURT[i] +
        '</span><span class="h">' +
        esc(ferme ? "Fermé" : f.horaires[j]) +
        "</span></div>"
      );
    }).join("\n");

    return [
      '  <section class="bande" id="horaires">',
      '    <div class="largeur">',
      '      <h2 class="titre-sec">Horaires et accès</h2>',
      '      <p class="sous-sec">Jour par jour, du lundi au dimanche.</p>',
      '      <div class="deux">',
      '        <div class="liste">',
      lignes,
      "        </div>",
      '        <div id="contact">',
      contact(f),
      "        </div>",
      "      </div>",
      "    </div>",
      "  </section>",
    ].join("\n");
  }

  function contact(f) {
    return [
      '          <h2 class="titre-sec">Nous joindre</h2>',
      '          <div class="contact">',
      f.telephone
        ? '            <div class="contact-l"><div class="lab">Téléphone</div><a href="tel:' +
          esc(telLien(f.telephone)) +
          '">' +
          esc(f.telephone) +
          "</a></div>"
        : '            <div class="contact-l"><div class="lab">Téléphone</div><mark>à compléter</mark></div>',
      f.email
        ? '            <div class="contact-l"><div class="lab">E-mail</div><a href="mailto:' +
          esc(f.email) +
          '">' +
          esc(f.email) +
          "</a></div>"
        : "",
      f.adresse || f.ville
        ?           '            <div class="contact-l"><div class="lab">Adresse</div><a href="' +
          esc(lienCarte(f)) +
          '" target="_blank" rel="noopener noreferrer">' +
          esc([f.adresse, f.codePostal, f.ville].filter(Boolean).join(", ")) +
          "</a></div>"
        : "",
      f.paiements
        ? '            <div class="contact-l"><div class="lab">Paiement</div><span>' + esc(f.paiements) + "</span></div>"
        : "",
      f.zone.length
        ? '            <div class="contact-l"><div class="lab">Zone d\'intervention</div><span>' + esc(f.zone.join(", ")) + "</span></div>"
        : "",
      f.telephone || f.email
        ? '            <a class="btn btn-principal" href="' +
          (f.telephone ? "tel:" + esc(telLien(f.telephone)) : "mailto:" + esc(f.email)) +
          '">' +
          (f.telephone ? "Appeler" : "Écrire un e-mail") +
          "</a>"
        : "",
      '            <p class="etat" role="status" aria-live="polite" data-etat></p>',
      "          </div>",
    ]
      .filter(Boolean)
      .join("\n");
  }

  /* Pose le mode, puis rend active la feuille chargee en media=print : le
     premier ecran est deja peint par le bloc de styles, la suite arrive sans
     bloquer. */
  var SCRIPT_BOOT =
    SCRIPT_MODE_BOOT +
    ";(function(){var l=document.getElementById('css-complet');if(l){l.media='all';}})()";

  var SCRIPT_ETAT = [
    "(function(){",
    "function demarrer(){",
    '  var etats=document.querySelectorAll("[data-etat]");',
    '  var btns=document.querySelectorAll("a.btn-principal");',
    "  function dire(m){for(var i=0;i<etats.length;i++){etats[i].textContent=m;etats[i].removeAttribute(\"data-vide\");}}",
    "  btns.forEach(function(b){b.addEventListener(\"click\",function(){",
    '    dire("Appel en cours. Si rien ne se passe, copiez le numéro affiché plus bas.");',
    "  });});",
    '  var nums=document.querySelectorAll("a[href^=\\"tel:\\"]");',
    "  nums.forEach(function(n){n.addEventListener(\"click\",function(){",
    '    dire("Numéro prêt à appeler : "+n.textContent+".");',
    "  });});",
    /* Suivi de lecture et apparition des blocs. Sans ce fichier, la page reste
       entière, lisible et sans animation : rien n'est caché en CSS. */
    '  document.documentElement.className+=" js";',
    '  var barre=document.querySelector("[data-progres]");',
    '  var liens=Array.prototype.slice.call(document.querySelectorAll(".menu a[href^=\\"#\\"]"));',
    '  var cibles=liens.map(function(a){return document.getElementById(a.getAttribute("href").slice(1));});',
    '  var calme=window.matchMedia&&window.matchMedia("(prefers-reduced-motion: reduce)").matches;',
    "  var attente=false;",
    '  var entete=document.querySelector(".barre");',
    "  function dessine(){",
    "    attente=false;",
    "    var h=document.documentElement.scrollHeight-window.innerHeight;",
    "    var p=h>0?Math.min(1,Math.max(0,window.pageYOffset/h)):0;",
    '    if(barre)barre.style.transform="scaleX("+p.toFixed(4)+")";',
    '    if(entete)entete.toggleAttribute("data-defile",window.pageYOffset>8);',
    "    var actif=-1;",
    "    for(var i=0;i<cibles.length;i++){if(cibles[i]&&cibles[i].getBoundingClientRect().top<=140)actif=i;}",
    '    for(var j=0;j<liens.length;j++){if(j===actif)liens[j].setAttribute("aria-current","true");else liens[j].removeAttribute("aria-current");}',
    "  }",
    "  function demande(){if(!attente){attente=true;window.requestAnimationFrame(dessine);}}",
    '  window.addEventListener("scroll",demande,{passive:true});',
    '  window.addEventListener("resize",demande);',
    "  dessine();",
    '  if(entete)document.documentElement.style.setProperty("--decalage",Math.round(entete.getBoundingClientRect().height+14)+"px");',
    /* Les blocs hors de l'ecran attendent leur tour. Ce qui est deja visible ne
       bouge pas : le premier ecran ne clignote jamais. */
    '  if(!calme&&"IntersectionObserver" in window){',
    '    var blocs=[].slice.call(document.querySelectorAll("main section,main .carte,main .formule,main .avis"));',
    "    var file=[],pas=0;",
    '    function suite(){pas=0;var e=file.shift();if(e)e.classList.remove("attente");if(file.length)pas=setTimeout(suite,90);}',
    '    var obs=new IntersectionObserver(function(es){var n=0;es.forEach(function(e){if(e.isIntersecting){obs.unobserve(e.target);file.push(e.target);n++;}});if(n&&!pas)pas=setTimeout(suite,0);},{threshold:.12,rootMargin:"0px 0px -8% 0px"});',
    '    blocs.forEach(function(b){if(b.getBoundingClientRect().top>innerHeight+40)b.classList.add("attente");obs.observe(b);});',
    "  }",
    '  var b=document.querySelector("[data-mode-bouton]");',
    '  if(b){',
    '    var d=document.documentElement;',
    '    var p=function(){var m=d.getAttribute("data-mode")==="sombre";b.setAttribute("aria-pressed",m?"true":"false");b.textContent=m?"Clair":"Sombre";b.title=m?"Passer en clair":"Passer en sombre";};',
    '    b.onclick=function(){var m=d.getAttribute("data-mode")==="sombre"?"clair":"sombre";d.setAttribute("data-mode",m);try{localStorage.setItem("montaj-mode",m)}catch(e){}p();};',
    '    p();',
    '  }',
    "}",
    "if(document.readyState==='loading'){document.addEventListener('DOMContentLoaded',demarrer)}else{demarrer()}",
    "})();",
  ].join("\n");

  function construireSite(fiche, opts) {
    var f = normaliser(fiche, opts);
    var inline = !!(opts && opts.inlineCss);
    var feuille = css(f.palette, f.paletteSombre);
    var lienCss = (opts && opts.cssHref) || "style.css";
    /* Les styles du premier ecran tiennent dans la page, et la politique les
       autorise par leur empreinte : aucun unsafe-inline. */
    /* Le bloc critique se calcule après coup : il lit les classes du corps.
       Les deux emplacements sont remplis une fois la page assemblée. */
    var critique = "";
    var hashStyle = "sha256-@@HASH@@";
    /* L'accueil execute le script complet : son empreinte s'ajoute a celle du
       script du mode que la politique porte deja. */
    var cspPage = CSP_META.replace("style-src 'self'", "style-src 'self' '" + hashStyle + "'").replace(
      "script-src 'self'",
      "script-src 'self' '" + "sha256-" + sha256(SCRIPT_BOOT) + "'",
    );
    var provenance =
      f.offre === "refonte" && f.accordEcrit
        ? "<!-- Contenu fourni par le commerçant. Accord écrit avant reprise. -->"
        : "<!-- Contenu déclaré fourni par le commerçant, ou site neuf. -->";

    var html = [
      "<!doctype html>",
      '<html lang="fr">',
      "<head>",
      '  <meta charset="utf-8">',
      '  <meta name="viewport" content="width=device-width, initial-scale=1">',
      "  <title>" + esc(f.titre) + "</title>",
      '  <meta name="description" content="' + esc(f.description) + '">',
      '  <meta name="theme-color" content="' + esc(f.palette.dominante) + '">',
      "  @@PARTAGE@@",
      provenance,
      inline ? "" : '  <meta http-equiv="Content-Security-Policy" content="' + cspPage + '">',
      /* Sans feuille, la page reste lisible : le texte garde sa taille, les
         liens restent soulignes. */
      inline ? "  <style>\n" + feuille + "\n  </style>" : "  <style>@@CSS@@</style>",
      inline ? "" : '  <link rel="preload" as="style" href="' + esc(lienCss) + '">',
      inline ? "" : '  <link id="css-complet" rel="stylesheet" href="' + esc(lienCss) + '" media="print">',
      '  <script>' + SCRIPT_BOOT + '</script>',
      inline ? "" : '  <noscript><link rel="stylesheet" href="' + esc(lienCss) + '"></noscript>',
      '  <script type="application/ld+json">',
      jsonld(f),
      "  </script>",
      "</head>",
      '<body class="t-' + f.template + '">',
      f.demo
        ? '  <div class="demo">Exemple de démonstration — <b>données fictives</b>, pas un vrai commerce</div>'
        : "",
      '  <a class="saut" href="#contact">Aller au contact</a>',
      barre(f),
      "  <main>",
      heros(f),
      prestations(f),
      formulesSection(f),
      etapesSection(f),
      bandeAppel(f),
      galerie(f),
      aproposSection(f),
      avisSection(f),
      questionsSection(f),
      manqueSection(f),
      horairesSection(f),
      "  </main>",
      "  <footer>",
      '    <div class="largeur pied">',
      "      <span>" +
        esc(f.nom) +
        (f.adresse ? " · " + esc(f.adresse) : "") +
        (f.ville ? " · " + esc(f.ville) : "") +
        (f.telephone ? " · " + esc(f.telephone) : "") +
        "</span>",
      '      <span>' +
        '<a href="mentions-legales.html">Mentions légales</a> · ' +
        (txt((f.vente || {}).enLigne) === "oui" ? '<a href="cgv.html">CGV</a> · ' : "") +
        '<a href="confidentialite.html">Données personnelles</a> · Page générée avec Montaj</span>',
      "    </div>",
      "  </footer>",
      inline ? "  <script>\n" + SCRIPT_ETAT + "\n  </script>" : '  <script src="etat.js" defer></script>',
      "</body>",
      "</html>",
    ]
      .filter(function (l) {
        return l !== "";
      })
      .join("\n");

    /* Le partage et le referencement restent sur toutes les pages, y compris
       celles des exemples : elles montrent ce qu'un site livre porte. */
    html = html.replace("@@PARTAGE@@", metaPartage(f, f.titre, f.description, "").join("\n"));

    if (!inline) {
      critique = cssPremierEcran(feuille, html.slice(html.indexOf("<body")));
      html = html
        .replace("@@CSS@@", critique)
        .replace("sha256-@@HASH@@", "sha256-" + sha256(critique));
    }

    return paquet(html, feuille, fiche, f, opts);
  }

  /* ---------------- fichiers servis ---------------- */

  /* Le fichier _headers est lu par l'hebergement statique (Cloudflare Workers,
     Netlify, Cloudflare Pages). Il n'est jamais servi comme une page. */
  function entetes(hashStyle) {
    var csp = hashStyle ? CSP_SITE.replace("style-src 'self'", "style-src 'self' '" + hashStyle + "'") : CSP_SITE;
    /* Les pages legales n'executent que le script du mode. */
    csp = csp.replace("script-src 'self'", "script-src 'self' '" + HASH_MODE + "'");
    return [
      "/*",
      "  Content-Security-Policy: " + csp,
      "  Strict-Transport-Security: max-age=31536000",
      "  X-Content-Type-Options: nosniff",
      "  X-Frame-Options: DENY",
      "  Referrer-Policy: strict-origin-when-cross-origin",
      "  Permissions-Policy: camera=(), microphone=(), geolocation=(), payment=(), usb=()",
      "  Cross-Origin-Opener-Policy: same-origin",
      "",
      "/*.css",
      "  Cache-Control: public, max-age=3600",
      "",
      /* Les images portent un nom unique (p_<horodatage>), donc un cache long
         ne sert jamais une ancienne photo. */
      "/images/*",
      "  Cache-Control: public, max-age=31536000, immutable",
      "",
    ].join("\n");
  }

  function robotsTxt(f) {
    var l = ["User-agent: *", "Allow: /"];
    if (f.domaine) l.push("", "Sitemap: " + f.domaine + "/sitemap.xml");
    return l.join("\n") + "\n";
  }

  /* Un plan de site ne contient que la page d'accueil : les mentions legales
     portent noindex. Sans adresse connue, pas de plan de site du tout. */
  /* Toutes les pages publiques y sont, les pages légales comprises. La 404 et
     la page d'aperçu n'y sont jamais. En page unique (aperçu de l'app), les
     pages légales sont dans le fichier : il n'y a qu'une adresse. */
  function sitemapXml(f, uneSeulePage) {
    if (!f.domaine) return "";
    var base = String(f.domaine).replace(/\/+$/, "");
    var pages = [["", "1.0"]];
    if (!uneSeulePage) {
      pages.push(["mentions-legales.html", "0.3"], ["confidentialite.html", "0.3"]);
      if (f.produits && f.produits.length) pages.push(["produits.html", "0.6"]);
      if (txt((f.vente || {}).enLigne) === "oui") pages.push(["cgv.html", "0.3"]);
    }
    var out = ['<?xml version="1.0" encoding="UTF-8"?>', '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">'];
    for (var i = 0; i < pages.length; i++) {
      out.push(
        "  <url>",
        "    <loc>" + esc(base + "/" + pages[i][0]) + "</loc>",
        "    <lastmod>" + VERSION + "</lastmod>",
        "    <changefreq>monthly</changefreq>",
        "    <priority>" + pages[i][1] + "</priority>",
        "  </url>"
      );
    }
    out.push("</urlset>", "");
    return out.join("\n");
  }

  function page404(f, lienCss) {
    lienCss = lienCss || "style.css";
    return [
      "<!doctype html>",
      '<html lang="fr">',
      "<head>",
      '  <meta charset="utf-8">',
      '  <meta name="viewport" content="width=device-width, initial-scale=1">',
      "  <title>Page introuvable — " + esc(f.nom) + "</title>",
      '  <meta name="description" content="Cette page n\'existe plus. Retour au site de ' + esc(f.nom) + ".\">",
      '  <meta name="robots" content="noindex">',
      '  <meta http-equiv="Content-Security-Policy" content="' + CSP_META + '">',
      '  <link rel="stylesheet" href="' + esc(lienCss) + '">',
      '  <script>' + SCRIPT_MODE_BOOT + '</script>',
      "</head>",
      '<body class="t-' + f.template + '">',
      '  <main class="largeur p404">',
      "    <h1>Cette page n'existe pas.</h1>",
      '    <p class="sous-sec">Le lien est peut-être ancien. Voici le chemin du retour.</p>',
      '    <div class="actions">',
      '      <a class="btn btn-principal" href="index.html">Retour à l\'accueil</a>',
      f.telephone
        ? '      <a class="btn btn-secondaire" href="tel:' + esc(telLien(f.telephone)) + '">Appeler</a>'
        : '      <a class="btn btn-secondaire" href="index.html#contact">Nous joindre</a>',
      "    </div>",
      '    <p class="sous-sec marge22">' + esc([f.nom, f.ville].filter(Boolean).join(" · ")) + "</p>",
      '    <p class="sous-sec"><a href="mentions-legales.html">Mentions légales</a> · ' +
        (txt((f.vente || {}).enLigne) === "oui" ? '<a href="cgv.html">CGV</a> · ' : "") +
        '<a href="confidentialite.html">Données personnelles</a></p>',
      "  </main>",
      "</body>",
      "</html>",
      "",
    ].join("\n");
  }

  /* Les pages légales, dans le fichier unique : chacun de leurs textes devient
     une section du même document. Rien à côté, rien à charger. */
  function legalDansLeFichier(html, pages) {
    var liens = { mentions: "mentions-legales.html", confidentialite: "confidentialite.html", cgv: "cgv.html" };
    var sections = [];
    var sortie = html;
    pages.forEach(function (p) {
      var id = p[0], doc = String(p[1] || "");
      if (!doc) return;
      var corps = doc.match(/<main[^>]*>([\s\S]*?)<\/main>/);
      if (!corps) return;
      var texte = corps[1]
        .replace(/<h1([^>]*)>/i, "<h2$1>")
        .replace(new RegExp("<" + "/h1>", "i"), "</h2>")
        .split('href="index.html"').join('href="#"');
      Object.keys(liens).forEach(function (j) {
        texte = texte.split('href="' + liens[j] + '"').join('href="#' + j + '"');
      });
      sections.push('<section class="page-legale largeur page" id="' + id + '" hidden>' + texte + "</section>");
      sortie = sortie.split('href="' + liens[id] + '"').join('href="#' + id + '"');
    });
    if (!sections.length) return sortie;
    Object.keys(liens).forEach(function (id) {
      sortie = sortie.split('href="' + liens[id] + '"').join('href="#' + id + '"');
    });
    var css = "<style>.legal main.page{display:none}</style>";
    var js =
      "<script>(function(){var s=[].slice.call(document.querySelectorAll('.page-legale'));function m(){var h=location.hash.slice(1),v=s.filter(function(x){return x.id===h})[0];s.forEach(function(x){x.hidden=x!==v});document.body.classList.toggle('legal',!!v);if(v)window.scrollTo(0,0)}addEventListener('hashchange',m);m()})()<\/script>";
    return sortie.replace("</body>", sections.join("\n") + css + js + "\n</body>");
  }

  /* Le paquet complet : ce qui part chez l'hebergeur, rien de plus. */
  function paquet(html, feuille, fiche, f, opts) {
    var inline = !!(opts && opts.inlineCss);
    var lienCss = (opts && opts.cssHref) || "style.css";
    /* L'indentation du generateur ne sert a personne : on la retire. */
    var serre = function (h) {
      /* Ce qui part chez le visiteur : aucun commentaire de generation, aucun
         espace autour d'une balise de bloc (il ne se voit pas), un seul espace
         entre deux mots. L'espace entre deux elements en ligne, lui, reste :
         c'est lui qui separe deux mots. */
      var blocs =
        "div|p|section|header|footer|main|nav|ul|ol|li|h1|h2|h3|article|details|summary|table|tr|td|th|figure|form|fieldset|noscript";
      return String(h || "")
        .replace(/<!--[\s\S]*?-->/g, "")
        .replace(new RegExp("\\s*(</?(?:" + blocs + ")\\b[^>]*>)", "g"), "$1")
        .replace(new RegExp("(</?(?:" + blocs + ")\\b[^>]*>)\\s+", "g"), "$1")
        .replace(/[ \t]+/g, " ")
        .replace(/ +>/g, ">")
        .trim();
    };
    var legalHtml = construireMentions(fiche, opts);
    var confidentialite = construireConfidentialite(fiche, opts);
    var cgv = construireCgv(fiche, opts);
    var page = serre(inline
      ? legalDansLeFichier(html, [
          ["mentions", legalHtml],
          ["confidentialite", confidentialite],
          ["cgv", cgv],
        ])
      : html);
    return {
      html: page,
      css: feuille,
      legalHtml: serre(legalHtml),
      js: inline ? "" : SCRIPT_ETAT + "\n",
      jsMode: inline ? "" : SCRIPT_MODE_BOOT + "\n",
      /* Le fichier _headers autorise le bloc de styles par son empreinte : elle
         se lit sur la page, pas sur une seconde construction du bloc. */
      entetes: entetes(
        "sha256-" + sha256((page.match(/<style>([\s\S]*?)<\/style>/) || ["", ""])[1] || ""),
      ),
      robots: robotsTxt(f),
      sitemap: sitemapXml(f, inline),
      apercu: apercuPng(f),
      notFound: serre(page404(f, lienCss)),
      confidentialite: serre(construireConfidentialite(fiche, opts)),
      cgv: serre(construireCgv(fiche, opts)),
      produits: serre(construireProduits(fiche, opts)),
      bloquants: cgvBloquants(fiche).concat(produitsBloquants(fiche)).concat(photosBloquants(fiche)),
      miseEnLigne: cgvBloquants(fiche).concat(produitsBloquants(fiche)).concat(photosBloquants(fiche)).concat(miseEnLigneBloquants(fiche)),
      csp: CSP_SITE,
      /* Les fichiers du dossier images/ : l'app les écrit à côté des pages. */
      images: (f.photos || [])
        .filter(function (p) {
          return p.fichier && p.octets;
        })
        .map(function (p) {
          return { nom: p.fichier, octets: p.octets };
        }),
    };
  }

  var A_COMPLETER = "À COMPLÉTER";

  function construireMentions(fiche, opts) {
    var lienCss = (opts && opts.cssHref) || "style.css";
    var f = normaliser(fiche);
    var inline = !!(opts && opts.inlineCss);
    var m = f.mentions || {};
    var v = function (k, def) {
      var t = txt(m[k]) || txt(def) || "";
      return t ? t : "<mark>" + A_COMPLETER + "</mark>";
    };

    var nomComplet = [txt(m.exploitantPrenom), txt(m.exploitantNom)].filter(Boolean).join(" ");
    var exploitant = nomComplet
      ? nomComplet + (m.ei ? ", entrepreneur individuel (EI)" : "")
      : m.ei
        ? "<mark>" + A_COMPLETER + "</mark> (entrepreneur individuel)"
        : v("editeur", f.nom);
    var immatriculation = m.dispense
      ? "Dispensé d'immatriculation (micro-entrepreneur)"
      : m.rcs
        ? txt(m.rcs)
        : "<mark>" + A_COMPLETER + "</mark>";
    var tva = m.nonAssujetti ? "Non assujetti" : m.tva ? txt(m.tva) : "<mark>" + A_COMPLETER + "</mark>";

    var lignes = [
      ["Éditeur du site", v("editeur", f.nom)],
      ["Exploitant", exploitant],
      ["Forme juridique et capital", v("forme", "")],
      ["Numéro SIRET", v("siret", "")],
      ["RCS ou SIREN", immatriculation],
      ["TVA intracommunautaire", tva],
      ["Adresse du siège", v("siege", [f.adresse, f.codePostal, f.ville].filter(Boolean).join(", "))],
      ["Téléphone", f.telephone || "<mark>" + A_COMPLETER + "</mark>"],
      ["Adresse e-mail", f.email || "<mark>" + A_COMPLETER + "</mark>"],
      ["Directeur de la publication", v("directeur", f.nom)],
      ["Hébergeur : nom", v("hebergeur", "")],
      ["Hébergeur : adresse", v("hebergeurAdresse", "")],
      ["Hébergeur : téléphone", v("hebergeurTel", "")],
    ];

    var table = lignes
      .map(function (l) {
        return (
          '        <div class="liste-l"><span class="j">' +
          esc(l[0]) +
          '</span><span class="h">' +
          (String(l[1]).indexOf("<mark>") === 0 ? l[1] : esc(l[1])) +
          "</span></div>"
        );
      })
      .join("\n");

    var vend = txt((f.vente || {}).enLigne) === "oui";
    var sectionCgv = vend
      ? [
          '    <h2 class="titre-sec marge26">Conditions générales de vente</h2>',
          '    <p class="sous-sec bloc">Le commerce vend en ligne. Les conditions applicables sont sur la page <a href="cgv.html">Conditions générales de vente</a>.</p>',
        ].join("\n")
      : [
          '    <h2 class="titre-sec marge26">Conditions générales de vente</h2>',
          '    <p class="sous-sec bloc">Ce site ne vend rien en ligne. Il n\'a donc pas de conditions générales de vente, et aucun paiement n\'y est possible.</p>',
        ].join("\n");

    var html = [
      "<!doctype html>",
      '<html lang="fr">',
      "<head>",
      '  <meta charset="utf-8">',
      '  <meta name="viewport" content="width=device-width, initial-scale=1">',
      "  <title>Mentions légales — " + esc(f.nom) + "</title>",
      '  <meta name="description" content="Mentions légales de ' + esc(f.nom) + ".\">",
      ...metaPartage(f, "Mentions légales — " + f.nom, "Mentions légales de " + f.nom + ".", "mentions-legales.html"),
      inline ? "" : '  <meta http-equiv="Content-Security-Policy" content="' + CSP_META + '">',
      inline ? "  <style>\n" + css(f.palette, f.paletteSombre) + "\n  </style>" : '  <link rel="stylesheet" href="' + esc(lienCss) + '">',
      '  <script>' + SCRIPT_MODE_BOOT + '</script>',
      "</head>",
      '<body class="t-' + f.template + '">',
      '  <header class="barre">',
      '    <div class="largeur barre-in">',
      '      <a class="marque" href="index.html"><span class="marque-point" aria-hidden="true">' +
        esc(f.nom.charAt(0).toUpperCase()) +
        '</span><span><span class="marque-n">' +
        esc(f.nom) +
        '</span><span class="marque-m">' +
        esc(f.metierLong) +
        "</span></span></a>",
      f.telephone
        ? '      <a class="tel-haut" href="tel:' + esc(telLien(f.telephone)) + '">' + esc(f.telephone) + "</a>"
        : "",
      '<a class="tel-haut" href="index.html">Retour à l\'accueil</a>',
      "    </div>",
      "  </header>",
      '  <main class="largeur page">',
      "    <h1>Mentions légales</h1>",
      bandeauModele(),
      '    <p class="sous-sec">Les champs inconnus restent « à compléter ». Rien n\'est inventé.</p>',
      '    <div class="liste marge22">',
      table,
      "    </div>",
      "    <h2 class=\"titre-sec marge32\">Données personnelles</h2>",
      '    <p class="sous-sec bloc">Ce site n\'a ni formulaire ni compte : les messages arrivent par téléphone ou par e-mail. Le détail figure sur la page <a href="confidentialite.html">Données personnelles</a>.</p>',
      "    <h2 class=\"titre-sec marge26\">Témoins (cookies) et mesure d\'audience</h2>",
      '    <p class="sous-sec bloc">Ce site ne pose aucun témoin (cookie), ne charge aucun script extérieur et ne mesure pas les visites. Il n\'y a donc pas de bandeau de consentement.</p>',
      sectionCgv,
      '    <h2 class="titre-sec marge26">Contenus et photos</h2>',
      '    <p class="sous-sec bloc">Les textes et les photos ont été fournis par le commerçant. Toute reprise depuis un autre site demande un accord écrit.</p>',
      '    <p class="sous-sec marge22">Dernière mise à jour : ' + esc(txt(m.dateMaj) || VERSION) + "</p>",
      "  </main>",
      "</body>",
      "</html>",
    ].join("\n");

    return html;
  }

  /* Page des donnees personnelles : un texte court, factuel, tire de la fiche.
     Aucune collecte n'est decrite en plus de ce que le site fait vraiment. */
  function construireConfidentialite(fiche, opts) {
    var lienCss = (opts && opts.cssHref) || "style.css";
    var f = normaliser(fiche);
    var inline = !!(opts && opts.inlineCss);
    var m = f.mentions || {};
    var manque = "<mark>" + A_COMPLETER + "</mark>";
    var v = function (k, def) {
      var t = txt(m[k]) || txt(def) || "";
      return t ? esc(t) : manque;
    };
    var contact = f.email
      ? '<a href="mailto:' + esc(f.email) + '">' + esc(f.email) + "</a>"
      : f.telephone
        ? '<a href="tel:' + esc(telLien(f.telephone)) + '">' + esc(f.telephone) + "</a>"
        : manque;
    var responsable =
      esc(f.nom) + (m.ei ? ", entrepreneur individuel (EI)" : "") + " — " + (f.adresse ? esc(f.adresse) + ", " : "") + (f.ville ? esc(f.ville) : "") + (f.adresse || f.ville ? "" : " " + manque);

    var blocs = [
      ["Qui garde vos données", "Le responsable du traitement est " + responsable + ". Pour toute question : " + contact + "."],
      ["Pourquoi", "Pour une seule chose : répondre à un appel ou à un e-mail. Le commerce ne fait rien d'autre avec vos coordonnées."],
      ["Sur quelle base", "La réponse à votre demande, et l'intérêt du commerce à y répondre. Un appel ou un e-mail reste un acte volontaire de votre part."],
      ["Est-ce obligatoire", "Non. Rien ne vous oblige à appeler ni à écrire. Si vous ne le faites pas, le commerce ne garde rien sur vous."],
      ["Qui reçoit quoi", "Le commerce seulement. Aucun prestataire, aucun outil de mesure, aucun réseau publicitaire."],
      ["Combien de temps", "Durée de conservation fixée par le commerce : " + v("duree", "") + ". Passé ce délai, le message est supprimé."],
      ["Vos droits", "Vous pouvez demander à voir vos données, les faire corriger ou les faire effacer. Écrivez à " + contact + " : le commerce répond et agit."],
      ["Si vous n'êtes pas satisfait", "Vous pouvez adresser une réclamation à la CNIL, sur <a href=\"https://www.cnil.fr/fr/plaintes\" target=\"_blank\" rel=\"noopener noreferrer\">cnil.fr</a>."],
      ["Transfert hors d'Europe", "Le site n'envoie rien à l'étranger : il n'utilise aucun service extérieur. Les messages passent seulement par la messagerie du commerce."],
      ["Témoins (cookies) et mesure d'audience", "Ce site n'utilise aucun traceur : il ne pose aucun témoin, ne charge aucun script extérieur et ne compte pas les visites. Il n'y a donc pas de bandeau de consentement à cliquer."],
      ["Formulaire et compte", "Il n'y a ni formulaire ni compte à créer. Vous appelez ou vous écrivez, et rien ne s'inscrit tout seul."],
      [
        "Vente en ligne",
        txt((f.vente || {}).enLigne) === "oui"
          ? 'Le commerce vend en ligne. Le prix, le paiement et la livraison sont décrits dans les <a href="cgv.html">conditions générales de vente</a>.'
          : "Ce site ne vend rien en ligne. Il n'a pas de conditions générales de vente, et aucun paiement n'y est possible.",
      ],
    ];

    var corps = blocs
      .map(function (b) {
        /* Un bloc « html » porte déjà ses paragraphes : on ne les emballe pas
           dans un second <p>, ce qui fermerait le premier trop tôt. */
        return '    <h2 class="titre-sec marge26">' + esc(b[0]) + "</h2>\n" + (b[2] ? b[1] : '    <p class="sous-sec bloc">' + b[1] + "</p>");
      })
      .join("\n");

    return [
      "<!doctype html>",
      '<html lang="fr">',
      "<head>",
      '  <meta charset="utf-8">',
      '  <meta name="viewport" content="width=device-width, initial-scale=1">',
      "  <title>Données personnelles — " + esc(f.nom) + "</title>",
      '  <meta name="description" content="Ce que ' + esc(f.nom) + " fait de vos données, et comment les faire effacer.\">",
      ...metaPartage(f, "Données personnelles — " + f.nom, "" + f.nom + ".", "confidentialite.html"),
      inline ? "" : '  <meta http-equiv="Content-Security-Policy" content="' + CSP_META + '">',
      inline ? "  <style>\n" + css(f.palette, f.paletteSombre) + "\n  </style>" : '  <link rel="stylesheet" href="' + esc(lienCss) + '">',
      '  <script>' + SCRIPT_MODE_BOOT + '</script>',
      "</head>",
      '<body class="t-' + f.template + '">',
      '  <header class="barre">',
      '    <div class="largeur barre-in">',
      '      <a class="marque" href="index.html"><span class="marque-point" aria-hidden="true">' +
        esc(f.nom.charAt(0).toUpperCase()) +
        '</span><span><span class="marque-n">' +
        esc(f.nom) +
        '</span><span class="marque-m">' +
        esc(f.metierLong) +
        "</span></span></a>",
      f.telephone
        ? '      <a class="tel-haut" href="tel:' + esc(telLien(f.telephone)) + '">' + esc(f.telephone) + "</a>"
        : "",
      '<a class="tel-haut" href="index.html">Retour à l\'accueil</a>',
      "    </div>",
      "  </header>",
      '  <main class="largeur page">',
      "    <h1>Données personnelles</h1>",
      bandeauModele(),
      '    <p class="sous-sec">Ce site ne demande rien et ne garde rien de lui-même. Voici ce qui se passe si vous appelez ou si vous écrivez.</p>',
      corps,
      '    <p class="sous-sec marge22"><a href="mentions-legales.html">Mentions légales</a> · ' +
        (txt((f.vente || {}).enLigne) === "oui" ? '<a href="cgv.html">CGV</a> · ' : "") +
        "Dernière mise à jour : " +
        esc(txt(m.dateMaj) || VERSION) +
        "</p>",
      "  </main>",
      "</body>",
      "</html>",
    ]
      .filter(function (l) {
        return l !== "";
      })
      .join("\n");
  }

  /* Ce qui bloque une mise en ligne : la page CGV reste « À COMPLÉTER » et le
     contrôle échoue tant que le commerce n'a pas répondu. Rien n'est deviné. */
  function cgvBloquants(fiche) {
    var f = normaliser(fiche);
    var v = f.vente || {};
    if (txt(v.enLigne) !== "oui") return [];
    var b = [];
    var particuliers = txt(v.clients) === "particuliers" || txt(v.clients) === "les deux";
    if (particuliers && !v.retractation) {
      b.push({ id: "retractation", message: "Vente aux particuliers sans droit de rétractation de 14 jours." });
    }
    if (!txt(v.mediateur)) {
      b.push({ id: "mediateur", message: "Médiateur de la consommation non renseigné." });
    }
    return b;
  }

  /* Ce qui bloque la mise en ligne, hors vente : les mentions doivent nommer
     l'hebergeur, son adresse et son telephone. Rien n'est devine.
     Voir niches/HERBERGEURS.md. */
  function miseEnLigneBloquants(fiche) {
    var f = normaliser(fiche);
    var m = f.mentions || {};
    var b = [];
    if (!txt(m.hebergeur)) {
      b.push({ id: "hebergeur", message: "Nom de l'hébergeur non renseigné dans les mentions légales." });
    }
    if (!txt(m.hebergeurAdresse)) {
      b.push({ id: "hebergeurAdresse", message: "Adresse de l'hébergeur non renseignée." });
    }
    if (!txt(m.hebergeurTel)) {
      b.push({ id: "hebergeurTel", message: "Téléphone de l'hébergeur non renseigné." });
    }
    return b;
  }

  /* Conditions generales de vente : seulement si le commerce vend en ligne.
     Le texte reprend les reponses de la fiche ; une rubrique sans reponse
     affiche « A COMPLETER ». Aucune clause copiee, aucun conseil juridique. */
  /*
   * La page des produits : une liste, un prix TTC, et un bouton « Commander »
   * qui ouvre un message déjà écrit (mailto), ou le composeur (tel, sms).
   * Aucun panier, aucun paiement, aucun JavaScript : la commande part par le
   * canal que le commerçant utilise déjà.
   */
  function lienCommande(f, p) {
    var v = f.vente || {};
    if (f.email) {
      var sujet = "Commande : " + p.nom;
      var corps = "Bonjour, je souhaite commander : " + p.nom + " (" + p.prix + "). Merci.";
      return (
        "mailto:" + encodeURIComponent(f.email).replace(/%40/g, "@") +
        "?subject=" + encodeURIComponent(sujet) + "&body=" + encodeURIComponent(corps)
      );
    }
    if (f.telephone) return "tel:" + telLien(f.telephone);
    if (txt(v.sms)) return "sms:" + String(txt(v.sms)).replace(/[^0-9+]/g, "");
    return "index.html#contact";
  }

  /* Ce qui empêche de publier une liste de produits : plus de douze, ou un
     produit sans prix (il n'y aurait rien à commander). */
  function produitsBloquants(fiche) {
    var liste = (fiche && fiche.produits) || [];
    var b = [];
    if (liste.length > PRODUITS_MAX) {
      b.push({
        id: "produits",
        message: liste.length + " produits : le maximum est " + PRODUITS_MAX + ". Retire-en " + (liste.length - PRODUITS_MAX) + " avant de publier.",
      });
    }
    var sansPrix = liste.filter(function (p) {
      return p && txt(p.nom) && !txt(p.prix);
    }).length;
    if (sansPrix) {
      b.push({ id: "produit-prix", message: sansPrix + " produit(s) sans prix : un prix TTC est obligatoire pour commander." });
    }
    return b;
  }

  /* Ce qui empêche de publier une photo : une vraie photo sans description.
     La description est le texte alternatif, lu par un lecteur d'écran. Un motif
     de démonstration est décoratif et n'en a pas besoin. */
  function photosBloquants(fiche) {
    var liste = (fiche && fiche.photos) || [];
    var sans = liste.filter(function (p) {
      if (!p) return false;
      var src = txt(p.src);
      var fichier = txt(p.fichier);
      if (!src && !fichier) return false;
      var motif = !!src && src.indexOf("data:image/svg+xml") === 0;
      return !motif && !txt(p.alt);
    }).length;
    if (!sans) return [];
    return [
      {
        id: "photo-description",
        message: sans + " photo(s) sans description : écris ce qu'on voit sur la photo, ce sera son texte alternatif.",
      },
    ];
  }

  function construireProduits(fiche, opts) {
    var f = normaliser(fiche);
    if (!f.produits.length) return "";
    var lienCss = (opts && opts.cssHref) || "style.css";
    var cartes = f.produits
      .map(function (p) {
        return [
          '        <article class="carte">',
          p.photo && /^images\//.test(p.photo) ? '          <img src="' + esc(p.photo) + '" alt="" width="600" height="450" loading="lazy" decoding="async">' : "",
          '          <h2 class="carte-n">' + esc(p.nom) + "</h2>",
          '          <p class="carte-p">' + esc(p.prix) + " TTC</p>",
          p.description ? '          <p class="carte-d">' + esc(p.description) + "</p>" : "",
          '          <p class="carte-d">' + (p.disponible ? "Disponible" : "Épuisé pour le moment") + (p.surCommande ? " · sur commande" : "") + "</p>",
          '          <a class="btn btn-principal" href="' + esc(lienCommande(f, p)) + '">Commander</a>',
          "        </article>",
        ]
          .filter(Boolean)
          .join("\n");
      })
      .join("\n");
    return [
      "<!doctype html>",
      '<html lang="fr">',
      "<head>",
      '  <meta charset="utf-8">',
      '  <meta name="viewport" content="width=device-width, initial-scale=1">',
      "  <title>Produits — " + esc(f.nom) + "</title>",
      '  <meta name="description" content="' + esc(f.produits.length + " produit(s) de " + f.nom + (f.ville ? ", à " + f.ville : "") + ". Prix TTC, commande par message ou par téléphone.") + '">',
      '  <meta name="robots" content="index,follow">',
      '  <meta http-equiv="Content-Security-Policy" content="' + CSP_META + '">',
      '  <link rel="stylesheet" href="' + esc(lienCss) + '">',
      "  <script>" + SCRIPT_MODE_BOOT + "</script>",
      "</head>",
      '<body class="t-' + f.template + '">',
      '  <main class="largeur page">',
      '    <p class="sous-sec"><a href="index.html">' + esc(f.nom) + "</a></p>",
      '    <h1 class="titre-sec">Les produits</h1>',
      '    <p class="sous-sec">Prix TTC. La commande part par message ou par téléphone : aucun paiement sur cette page.</p>',
      '    <div class="grille">',
      cartes,
      "    </div>",
      '    <p class="sous-sec marge22">Modèle de départ à relire par le commerçant avant la mise en ligne.</p>',
      '    <p class="sous-sec"><a href="index.html">Retour à l&#39;accueil</a> · ' +
        (txt((f.vente || {}).enLigne) === "oui" ? '<a href="cgv.html">CGV</a> · ' : "") +
        '<a href="mentions-legales.html">Mentions légales</a></p>',
      "  </main>",
      "</body>",
      "</html>",
      "",
    ]
      .filter(function (x) {
        return x !== "";
      })
      .join("\n");
  }

  function construireCgv(fiche, opts) {
    var lienCss = (opts && opts.cssHref) || "style.css";
    var f = normaliser(fiche);
    var inline = !!(opts && opts.inlineCss);
    var v = f.vente || {};
    if (txt(v.enLigne) !== "oui") return "";
    var manque = "<mark>" + A_COMPLETER + "</mark>";
    var val = function (t) {
      var x = txt(t);
      return x ? esc(x) : manque;
    };
    var clients = txt(v.clients);
    var particuliers = clients === "particuliers" || clients === "les deux";
    var prix = (f.services || [])
      .filter(function (s) {
        return txt(s.prix);
      })
      .map(function (s) {
        return esc(txt(s.nom)) + " : " + esc(txt(s.prix));
      });
    var livraison =
      txt(v.livraison) === "livraison"
        ? "Le client est livré à l'adresse qu'il indique."
        : txt(v.livraison) === "retrait"
          ? "Le client vient chercher sa commande au commerce."
          : txt(v.livraison) === "les deux"
            ? "Le client choisit entre la livraison et le retrait au commerce."
            : "Mode de remise : " + manque;
    var adresseCommerce = [f.adresse, f.codePostal, f.ville].filter(Boolean).join(", ");
    var formule = [
      '    <p class="sous-sec bloc">Adressé à ' + esc(f.nom) + (adresseCommerce ? ", " + esc(adresseCommerce) : "") + ".</p>",
      '    <p class="sous-sec bloc">« Je vous notifie par la présente ma rétractation du contrat portant sur la vente du bien ou du service ci-dessous. »</p>',
      '    <p class="sous-sec bloc">Commandé le : ……… Reçu le : ………</p>',
      '    <p class="sous-sec bloc">Nom du client : ……… Adresse du client : ………</p>',
      '    <p class="sous-sec bloc">Date : ……… Signature : ………</p>',
    ].join("\n");

    /* « de l'Épicerie », « de la Boulangerie » : jamais « de Épicerie ». */
    var elide = /^[aeiouyàâäéèêëîïôöûü]/i.test(f.nom || "");
    var blocs = [
      [
        "Objet",
        "Ces conditions régissent la vente en ligne des produits et services " + (elide ? "d'" : "de ") + esc(f.nom) + ". Elles reprennent les réponses du commerce ; elles ne sont pas un conseil juridique.",
      ],
      [
        "Prix",
        prix.length
          ? "Les prix sont indiqués en euros, toutes taxes comprises, sur les pages du site."
          : "Prix : " + manque + ". Ils seront affichés en euros, toutes taxes comprises.",
      ],
      ["Frais et délai", "Frais et délai annoncés : " + val(v.frais) + "."],
      ["Livraison ou retrait", livraison],
      [
        "Exécution",
        "La commande est préparée après le paiement, puis livrée ou remise au retrait. Le client reçoit la confirmation de sa commande par le commerce.",
      ],
      ["Paiement en ligne", "Moyens de paiement acceptés : " + val(v.paiement) + "."],
      [
        particuliers ? "Droit de rétractation de 14 jours" : "Droit de rétractation",
        particuliers
          ? v.retractation
            ? "Le client particulier dispose de 14 jours pour se rétracter, sans avoir à se justifier. " +
              (txt(v.retractationComment) ? "Pour l'exercer : " + esc(txt(v.retractationComment)) + "." : "Pour l'exercer : " + manque + ".")
            : "Le droit de rétractation de 14 jours n'est pas encore décrit. " + manque + ". " +
              "La mise en ligne est bloquée tant que le commerce n'a pas répondu."
          : "Ce commerce vend à des professionnels. Le droit de rétractation de 14 jours ne s'applique pas à ces ventes.",
      ],
      ["Formulaire type de rétractation", formule, true],
      [
        "Garantie légale de conformité",
        "Le client bénéficie de la garantie légale de conformité, dans les conditions prévues par la loi.",
      ],
      ["Autres garanties", "Garantie commerciale et service après-vente : " + manque + "."],
      [
        "Réclamation et médiateur de la consommation",
        txt(v.mediateur)
          ? "Pour une réclamation, écrivez d'abord au commerce. Médiateur de la consommation inscrit : " +
            esc(txt(v.mediateur)) +
            (txt(v.mediateurContact) ? " — " + esc(txt(v.mediateurContact)) : " — " + manque) +
            "."
          : "Médiateur de la consommation : " + manque + ". Le commerce doit en désigner un. La mise en ligne est bloquée jusque-là.",
      ],
      ["Droit applicable", "Le droit français s'applique à ces ventes."],
    ];

    var corps = blocs
      .map(function (b) {
        /* Un bloc « html » porte déjà ses paragraphes : on ne les emballe pas
           dans un second <p>, ce qui fermerait le premier trop tôt. */
        return '    <h2 class="titre-sec marge26">' + esc(b[0]) + "</h2>\n" + (b[2] ? b[1] : '    <p class="sous-sec bloc">' + b[1] + "</p>");
      })
      .join("\n");

    return [
      "<!doctype html>",
      '<html lang="fr">',
      "<head>",
      '  <meta charset="utf-8">',
      '  <meta name="viewport" content="width=device-width, initial-scale=1">',
      "  <title>Conditions générales de vente — " + esc(f.nom) + "</title>",
      '  <meta name="description" content="Conditions générales de vente en ligne ' + (elide ? "d'" : "de ") + esc(f.nom) + ".\">",
      ...metaPartage(f, "Conditions générales de vente — " + f.nom, "Conditions générales de vente en ligne " + (elide ? "d'" : "de ") + f.nom + ".", "cgv.html"),
      inline ? "" : '  <meta http-equiv="Content-Security-Policy" content="' + CSP_META + '">',
      inline ? "  <style>\n" + css(f.palette, f.paletteSombre) + "\n  </style>" : '  <link rel="stylesheet" href="' + esc(lienCss) + '">',
      '  <script>' + SCRIPT_MODE_BOOT + '</script>',
      "</head>",
      '<body class="t-' + f.template + '">',
      '  <header class="barre">',
      '    <div class="largeur barre-in">',
      '      <a class="marque" href="index.html"><span class="marque-point" aria-hidden="true">' +
        esc(f.nom.charAt(0).toUpperCase()) +
        '</span><span><span class="marque-n">' +
        esc(f.nom) +
        '</span><span class="marque-m">' +
        esc(f.metierLong) +
        "</span></span></a>",
      f.telephone
        ? '      <a class="tel-haut" href="tel:' + esc(telLien(f.telephone)) + '">' + esc(f.telephone) + "</a>"
        : "",
      '<a class="tel-haut" href="index.html">Retour à l\'accueil</a>',
      "    </div>",
      "  </header>",
      '  <main class="largeur page">',
      "    <h1>Conditions générales de vente</h1>",
      bandeauModele(),
      '    <p class="sous-sec">Le commerce vend en ligne. Cette page reprend ses réponses. Les rubriques sans réponse restent « à compléter ».</p>',
      corps,
      '    <p class="sous-sec marge22"><a href="mentions-legales.html">Mentions légales</a> · <a href="confidentialite.html">Données personnelles</a> · Dernière mise à jour : ' +
        esc(txt((f.mentions || {}).dateMaj) || VERSION) +
        "</p>",
      "  </main>",
      "</body>",
      "</html>",
      "",
    ]
      .filter(function (l) {
        return l !== "";
      })
      .join("\n");
  }

  root.MontajVitrine = {
    VERSION: VERSION,
    LIGNE_MODELE: LIGNE_MODELE,
    CSP_SITE: CSP_SITE,
    entetes: entetes,
    JOURS: JOURS,
    METIERS: METIERS,
    FOND: FOND,
    TEXTE: TEXTE,
    normaliser: normaliser,
    titrePage: titrePage,
    construireSite: construireSite,
    apercuPng: apercuPng,
    phraseDescription: phraseDescription,
    familleDescription: familleDescription,
    specialitePorte: specialitePorte,
    ligneTitre: ligneTitre,
    motsRepetes: motsRepetes,
    textesFaibles: textesFaibles,
    referencementRefuse: referencementRefuse,
    construireMentions: construireMentions,
    construireCgv: construireCgv,
    cgvBloquants: cgvBloquants,
    contraste: contraste,
    accentLisible: accentLisible,
    horaireParse: horaireParse,
    ROLES_PHOTO: ROLES_PHOTO,
    PHOTOS_MAX: PHOTOS_MAX,
    motifDisponible: motifDisponible,
    telLien: telLien,
    couper: couper,
  };
  if (typeof module !== "undefined" && module.exports) module.exports = root.MontajVitrine;
})(typeof globalThis !== "undefined" ? globalThis : this);
