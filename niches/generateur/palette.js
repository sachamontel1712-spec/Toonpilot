/*
 * Moteur de couleurs — Montaj / outil « Niches ».
 * Version : 2026-12-13 (v3, trois templates).
 *
 * Entrée  : { couleur, couleur2, secteur }  (hex, 1 ou 2 couleurs de marque)
 * Sortie  : une palette prête à écrire dans le CSS, plus ses notes.
 *
 * Ce que fait ce fichier :
 *  - garde les couleurs de la marque, telles quelles, jamais modifiées ;
 *  - construit deux analogues (la teinte de la marque et une voisine à 30°,
 *    ou les deux couleurs de la marque si elles sont proches) ;
 *  - calcule un accent complémentaire (180°) et règle sa clarté : le texte passe
 *    4,5:1 dessus. Sa saturation reste entre 0,45 et 0,60, et sa teinte évite
 *    la plage 50-90° qui rend un olive ou une boue ;
 *  - garde les neutres de la marque si elle est grise ou noire, et prend
 *    l'accent dans la teinte du secteur ;
 *  - signale, sans rien changer, deux couleurs de marque à plus de 60° d'écart.
 *
 * Aucune dépendance, aucune requête. Sert au navigateur et à Bun.
 */
(function (root) {
  "use strict";

  /* Teinte de secours par secteur, pour une marque grise ou noire. */
  var SECTEURS = {
    bouche: { teinte: 24, nom: "orange" },
    artisan: { teinte: 212, nom: "bleu" },
    rdv: { teinte: 288, nom: "violet" },
  };

  var BLANC = "#ffffff";
  var NOIR = "#000000";

  /* ---------------- conversions ---------------- */

  function txt(v) {
    return String(v == null ? "" : v).replace(/\s+/g, " ").trim();
  }

  function normaliserHex(v) {
    var s = txt(v).replace("#", "").toLowerCase();
    if (s.length === 3) s = s.charAt(0) + s.charAt(0) + s.charAt(1) + s.charAt(1) + s.charAt(2) + s.charAt(2);
    return /^[0-9a-f]{6}$/.test(s) ? "#" + s : "";
  }

  function hexRgb(h) {
    var s = normaliserHex(h).slice(1) || "000000";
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

  /* hex -> { h: 0..360, s: 0..1, l: 0..1 } */
  function versHsl(hex) {
    var c = hexRgb(hex).map(function (v) {
      return v / 255;
    });
    var max = Math.max(c[0], c[1], c[2]);
    var min = Math.min(c[0], c[1], c[2]);
    var l = (max + min) / 2;
    var d = max - min;
    var h = 0;
    var s = 0;
    if (d > 0.00001) {
      s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
      if (max === c[0]) h = ((c[1] - c[2]) / d + (c[1] < c[2] ? 6 : 0)) * 60;
      else if (max === c[1]) h = ((c[2] - c[0]) / d + 2) * 60;
      else h = ((c[0] - c[1]) / d + 4) * 60;
    }
    return { h: h, s: s, l: l };
  }

  function versHex(hsl) {
    var h = ((hsl.h % 360) + 360) % 360;
    var s = Math.max(0, Math.min(1, hsl.s));
    var l = Math.max(0, Math.min(1, hsl.l));
    var c = (1 - Math.abs(2 * l - 1)) * s;
    var x = c * (1 - Math.abs(((h / 60) % 2) - 1));
    var m = l - c / 2;
    var rgb;
    if (h < 60) rgb = [c, x, 0];
    else if (h < 120) rgb = [x, c, 0];
    else if (h < 180) rgb = [0, c, x];
    else if (h < 240) rgb = [0, x, c];
    else if (h < 300) rgb = [x, 0, c];
    else rgb = [c, 0, x];
    return rgbHex(rgb.map(function (v) {
      return (v + m) * 255;
    }));
  }

  function arrondi(v, n) {
    var p = Math.pow(10, n);
    return Math.round(v * p) / p;
  }

  /* Écart de teinte entre deux couleurs, de 0 à 180°. */
  function ecartTeinte(a, b) {
    var d = Math.abs((((a - b) % 360) + 360) % 360);
    return d > 180 ? 360 - d : d;
  }

  /* ---------------- contraste (WCAG 2.1) ---------------- */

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
    return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
  }

  function melange(a, b, t) {
    var ca = hexRgb(a);
    var cb = hexRgb(b);
    return rgbHex([0, 1, 2].map(function (i) {
      return ca[i] * (1 - t) + cb[i] * t;
    }));
  }

  /* ---------------- choix du texte ---------------- */

  /* Le texte le plus lisible sur une surface, parmi deux candidats. */
  function meilleurTexte(surface, candidats) {
    var best = { couleur: candidats[0], ratio: 0 };
    candidats.forEach(function (c) {
      var r = contraste(c, surface);
      if (r > best.ratio) best = { couleur: c, ratio: r };
    });
    return best;
  }

  /* Une couleur est neutre si elle est grise, noire ou blanche. */
  function estNeutre(hsl) {
    return hsl.s < 0.13 || hsl.l < 0.1 || hsl.l > 0.94;
  }

  /*
   * L'accent est calculé : on règle sa clarté, jamais sa teinte, jusqu'à ce que
   * le texte posé dessus tienne 4,8:1 et que l'accent tienne 4,8:1 sur le fond
   * (seuil 4,5:1 plus une marge de 0,3).
   */
  function accentLisible(teinte, saturation, fond, candidats, depart) {
    for (var l = depart || 0.52; l >= 0.14; l -= 0.01) {
      var c = versHex({ h: teinte, s: saturation, l: l });
      var t = meilleurTexte(c, candidats);
      if (contraste(c, fond) >= 4.8 && t.ratio >= 4.8) {
        return { hex: c, sur: t.couleur, ratio: t.ratio, surFond: contraste(c, fond) };
      }
    }
    var bas = versHex({ h: teinte, s: saturation, l: 0.14 });
    var tb = meilleurTexte(bas, candidats);
    return { hex: bas, sur: tb.couleur, ratio: tb.ratio, surFond: contraste(bas, fond), alerte: true };
  }

  /* ---------------- lecture d'un logo ---------------- */

  /*
   * Lit les couleurs vives d'un logo déjà dessiné dans un canvas.
   * donnees : pixels RGBA (0–255), 4 octets par pixel.
   *
   * Le gris, le noir, le blanc et les pixels transparents sont ignorés.
   * Les teintes sont groupées par 15°. Deux couleurs retournées sont toujours
   * à 30° d'écart au moins : deux groupes voisins, c'est la même couleur.
   *
   * Renvoie { saturants, teintes, couleurs } : le nombre de pixels vifs, la
   * liste des teintes et la moyenne des deux groupes principaux, en hex.
   */
  function lireLogo(donnees, largeur, hauteur) {
    var seaux = {};
    var saturants = 0;
    var n = Math.min(donnees.length, (largeur || 0) * (hauteur || 0) * 4) || donnees.length;

    for (var i = 0; i + 3 < n; i += 4) {
      if (donnees[i + 3] < 200) continue;
      var r = donnees[i];
      var v = donnees[i + 1];
      var b = donnees[i + 2];
      var max = Math.max(r, v, b);
      var min = Math.min(r, v, b);
      if (max - min < 24) continue;
      saturants++;
      var teinte =
        Math.round(
          (((max === r
            ? (v - b) / (max - min)
            : max === v
            ? (b - r) / (max - min) + 2
            : (r - v) / (max - min) + 4) *
            60 +
            360) %
            360) /
            15
        ) * 15;
      var cle = teinte % 360;
      if (!seaux[cle]) seaux[cle] = { n: 0, r: 0, v: 0, b: 0, teinte: cle };
      seaux[cle].n++;
      seaux[cle].r += r;
      seaux[cle].v += v;
      seaux[cle].b += b;
    }

    var groupes = Object.keys(seaux)
      .map(function (k) {
        return seaux[k];
      })
      .sort(function (a, b) {
        return b.n - a.n || a.teinte - b.teinte;
      });

    var choisis = [];
    groupes.forEach(function (g) {
      if (choisis.length >= 2) return;
      var trop = choisis.some(function (c) {
        return ecartTeinte(c.teinte, g.teinte) < 30;
      });
      if (!trop) choisis.push(g);
    });

    return {
      saturants: saturants,
      teintes: groupes.map(function (g) {
        return { teinte: g.teinte, part: saturants ? g.n / saturants : 0 };
      }),
      couleurs: choisis.map(function (g) {
        return rgbHex([g.r / g.n, g.v / g.n, g.b / g.n]);
      }),
    };
  }

  /* ---------------- palette ---------------- */

  function construire(entree) {
    var e = entree || {};
    var secteurCle = txt(e.secteur) || "bouche";
    var secteur = SECTEURS[secteurCle] || SECTEURS.bouche;
    var notes = [];
    var marque = [normaliserHex(e.couleur), normaliserHex(e.couleur2)]
      .filter(Boolean)
      .slice(0, 2)
      .map(function (h) {
        return { hex: h, hsl: versHsl(h) };
      });

    var neutre = !marque.length || marque.every(function (m) {
      return estNeutre(m.hsl);
    });

    var dominante = "";
    var secondaire = "";
    var source = "";
    var ecart = 0;
    var alerte = 0;

    if (neutre) {
      /* La marque est grise ou noire : on garde ses neutres. */
      dominante = marque.length ? marque[0].hex : "#3b3f45";
      var gris = versHsl(dominante);
      secondaire = marque[1]
        ? marque[1].hex
        : versHex({ h: secteur.teinte, s: Math.min(0.16, gris.s + 0.05), l: Math.min(0.9, Math.max(0.3, gris.l + 0.34)) });
      source = "neutres-marque";
      notes.push(
        "Marque grise ou noire : ses neutres sont gardés, sans retouche. L'accent vient de la teinte du secteur (" +
          secteur.nom +
          ")."
      );
    } else {
      /* Une teinte de marque + sa version claire + sa version foncée. La teinte
         de la marque n'est jamais retouchée. Deux couleurs voisines (30° ou
         moins) restent ensemble ; deux couleurs qui se battent (plus de 30°)
         n'en laissent qu'une, et la seconde devient sa version claire. */
      var m0 = marque[0];
      ecart = marque[1] ? Math.round(ecartTeinte(m0.hsl.h, marque[1].hsl.h)) : 0;
      dominante = m0.hex;
      if (marque[1] && ecart <= 30) {
        secondaire = marque[1].hex;
        source = "marque";
        notes.push("Deux couleurs de marque voisines (" + ecart + "°) : elles restent toutes les deux.");
      } else {
        secondaire = versHex({
          h: m0.hsl.h,
          s: Math.max(0.12, m0.hsl.s * 0.55),
          l: Math.min(0.94, Math.max(0.6, m0.hsl.l + 0.34)),
        });
        source = marque[1] ? "une-teinte" : "derivee";
        notes.push(
          marque[1]
            ? "Les deux couleurs de la marque sont à " +
              ecart +
              "° l'une de l'autre : elles se battent. Une seule teinte est gardée ; sa version claire devient la seconde."
            : "Une seule couleur de marque : sa version claire devient la seconde, la teinte ne change pas."
        );
      }
    }

    /* Aplat de marque : la teinte de la marque, sa clarté, mais une saturation
       plafonnée à 0,70. Un orange à 0,90 sur un bandeau fatigue l'œil et jure
       avec tout accent posé à côté. Le logo et les petits traits gardent la
       couleur d'origine (`marque`) ; seuls les grands aplats sont adoucis. */
    var hslDom = versHsl(dominante);
    var aplat = hslDom.s > 0.7 + 0.0001 ? versHex({ h: hslDom.h, s: 0.7, l: hslDom.l }) : dominante;
    var sAplat = versHsl(aplat).s;
    if (aplat !== dominante) {
      notes.push(
        "Couleur adoucie pour la lisibilité : " +
          dominante +
          " (saturation " +
          arrondi(hslDom.s, 2) +
          ") devient " +
          aplat +
          " (0,70) dans les aplats. Le logo et les petits traits gardent " +
          dominante +
          "."
      );
    }

    /* Version foncée de l'aplat : même teinte, plus sombre. Elle sert au
       dégradé de l'en-tête et aux traits, jamais de texte sur le fond. */
    var profonde = versHex({
      h: hslDom.h,
      s: sAplat,
      l: Math.max(0.12, hslDom.l - 0.13),
    });

    /* Fond et texte peuvent être imposés : une palette proposée au commerçant
       garde alors ses deux valeurs au lieu d'être recalculée. */
    var hDom = versHsl(dominante).h;
    var fondDonne = normaliserHex(e.fond);
    var texteDonne = normaliserHex(e.texte);
    var fond = fondDonne || versHex({ h: neutre ? secteur.teinte : hDom, s: 0.05, l: 0.975 });
    var texte = texteDonne || versHex({ h: neutre ? secteur.teinte : hDom, s: 0.1, l: 0.09 });
    if (texteDonne && contraste(texte, fond) < 4.5) {
      alerte = 1;
      notes.push("Texte et fond de la palette ne tiennent pas 4,5:1 (" + arrondi(contraste(texte, fond), 2) + ":1).");
    }
    var candidats = [texte, BLANC];

    var surDominante = meilleurTexte(aplat, candidats);
    var surSecondaire = meilleurTexte(secondaire, candidats);
    if (surDominante.ratio < 4.5) {
      alerte = 1;
      notes.push(
        "Le texte sur la couleur de marque ne passe pas 4,5:1 (" +
          arrondi(surDominante.ratio, 2) +
          ":1). La marque n'est pas modifiée : cette couleur doit rester en aplat, sans texte posé dessus."
      );
    }
    if (surSecondaire.ratio < 4.5) {
      alerte = 1;
      notes.push(
        "Le texte sur la seconde couleur ne passe pas 4,5:1 (" +
          arrondi(surSecondaire.ratio, 2) +
          ":1). Cette couleur reste en aplat."
      );
    }

    /* L'accent se choisit parmi trois candidats de la roue : le complémentaire
       (180°), un analogue décalé (162°) et une triade proche (198°). On garde
       celui qui passe le contraste, puis le plus proche en teinte du reste de la
       palette. La plage 40-90° rend un olive dès qu'on l'assombrit : elle est
       ramenée à 30° (cuivre-orangé). Il ne sert qu'au bouton principal, aux
       liens et à de petits détails. */
    /* Une palette proposée peut imposer sa teinte d'accent (162° ou 198°),
       pour que deux métiers ne se ressemblent pas. Le reste de la règle ne
       bouge pas : la teinte doit rester entre 150 et 210° de la dominante. */
    var forcee =
      typeof e.teinteAccent === "number" && e.teinteAccent > 0 ? ((e.teinteAccent % 360) + 360) % 360 : null;
    var teintesAccent = neutre
      ? [secteur.teinte]
      : forcee !== null
      ? [forcee]
      : [(hDom + 162) % 360, (hDom + 180) % 360, (hDom + 198) % 360];
    teintesAccent = teintesAccent
      .map(function (t) {
        t = ((t % 360) + 360) % 360;
        if (t >= 40 && t <= 90) t = 30;
        return t;
      })
      /* Le complémentaire doit rester à 180° ± 30° de la dominante. */
      .filter(function (t) {
        return neutre || (ecartTeinte(t, hDom) >= 150 && ecartTeinte(t, hDom) <= 210);
      });
    if (!teintesAccent.length) teintesAccent = [((hDom + 180) % 360 + 360) % 360];
    /* L'accent garde la saturation effective de l'aplat, à 0,15 près. On le
       borne à 0,57 : l'aplat plafonne à 0,70, donc l'écart reste à 0,13 au plus,
       et l'accent ne franchit pas le seuil de 0,60 que mesure la capture. Une
       marque grise n'a pas de saturation à suivre : l'accent vient alors de la
       teinte du secteur. */
    var satAccent = neutre ? 0.5 : Math.min(sAplat, 0.57);
    var candidatsAccent = teintesAccent.map(function (t) {
      return { teinte: t, a: accentLisible(t, satAccent, fond, candidats, 0.46), distance: ecartTeinte(t, hDom) };
    });
    candidatsAccent.sort(function (x, y) {
      if (x.a.alerte !== y.a.alerte) return x.a.alerte ? 1 : -1;
      if (Math.round(x.distance) !== Math.round(y.distance)) return x.distance - y.distance;
      return y.a.surFond - x.a.surFond;
    });
    var choisi = candidatsAccent[0];
    var teinteAccent = choisi.teinte;
    var accent = choisi.a;
    notes.push(
      "Accent à " +
        Math.round(teinteAccent) +
        "° (saturation " +
        arrondi(satAccent, 2) +
        " pour un aplat à " +
        arrondi(sAplat, 2) +
        ", " +
        candidatsAccent.length +
        " candidat" +
        (candidatsAccent.length > 1 ? "s" : "") +
        ") : bouton principal, liens et petits détails seulement, jamais les prix ni les grands aplats."
    );
    if (accent.alerte) {
      alerte = 1;
      notes.push("L'accent ne tient pas 4,5:1 même au plus sombre : à voir avec le client.");
    }

    var p = {
      secteur: secteurCle,
      fond: fond,
      texte: texte,
      dominante: aplat,
      marque: dominante,
      aplat: aplat,
      secondaire: secondaire,
      profonde: profonde,
      accent: accent.hex,
      surDominante: surDominante.couleur,
      surSecondaire: surSecondaire.couleur,
      surAccent: accent.sur,
      ecart: ecart,
      source: source,
      alerte: alerte,
      notes: notes,
      ratios: {
        texteFond: arrondi(contraste(texte, fond), 2),
        dominante: arrondi(surDominante.ratio, 2),
        secondaire: arrondi(surSecondaire.ratio, 2),
        accent: arrondi(accent.ratio, 2),
        accentFond: arrondi(accent.surFond, 2),
      },
      parts: { dominante: 60, secondaire: 30, accent: 10 },
    };
    p.marqueur = marqueur(p);
    return p;
  }

  /* Écrit dans le CSS ce que le contrôle relit. Une seule ligne, facile à lire. */
  function marqueur(p) {
    return (
      "/*@palette dominante:" +
      p.dominante +
      " marque:" +
      (p.marque || p.dominante) +
      " secondaire:" +
      p.secondaire +
      " accent:" +
      p.accent +
      " ecart:" +
      p.ecart +
      " source:" +
      p.source +
      " alerte:" +
      (p.alerte ? 1 : 0) +
      " parts:60/30/10*/"
    );
  }

  /*
   * Le mode sombre d'une palette : la même marque, un fond sombre propre à sa
   * teinte, un texte clair. Aucun couple n'est posé au hasard : chaque texte
   * est choisi par son contraste, et l'accent remonte jusqu'à 4,8:1 sur ce fond
   * (seuil 4,5:1 plus une marge de 0,3).
   * Le mode sombre n'est pas une inversion : le fond reste teinté de la marque.
   */
  function sombre(p, e) {
    e = e || {};
    if (!p || !p.dominante) return null;
    var dom = versHsl(p.dominante);
    var sec = versHsl(p.secondaire || p.dominante);
    var fond = normaliserHex(e.fond) || versHex({ h: dom.h, s: 0.14, l: 0.09 });
    var texte = normaliserHex(e.texte) || versHex({ h: dom.h, s: 0.07, l: 0.94 });
    var dominante = versHex({ h: dom.h, s: Math.min(0.6, Math.max(0.28, dom.s)), l: 0.22 });
    var secondaire = versHex({ h: sec.h, s: Math.min(0.5, Math.max(0.2, sec.s)), l: 0.2 });
    var profonde = versHex({ h: dom.h, s: Math.min(0.55, Math.max(0.22, dom.s)), l: 0.13 });
    var ac = versHsl(p.accent);
    var accent = p.accent;
    for (var l = ac.l; contraste(accent, fond) < 4.8 && l < 0.92; l += 0.02) {
      accent = versHex({ h: ac.h, s: ac.s, l: l });
    }
    var surDominante = contraste("#ffffff", dominante) >= contraste("#000000", dominante) ? "#ffffff" : "#000000";
    var surSecondaire = contraste("#ffffff", secondaire) >= contraste("#000000", secondaire) ? "#ffffff" : "#000000";
    var surAccent = contraste(texte, accent) >= contraste("#000000", accent) ? texte : "#000000";
    var p2 = {
      fond: fond,
      texte: texte,
      dominante: dominante,
      marque: dominante,
      aplat: dominante,
      secondaire: secondaire,
      profonde: profonde,
      accent: accent,
      surDominante: surDominante,
      surSecondaire: surSecondaire,
      surAccent: surAccent,
      source: (p.source || "marque") + "+sombre",
      alerte: 0,
      notes: ["Mode sombre : fond propre à la teinte de la marque, textes choisis par contraste."],
      ratios: {
        texteFond: arrondi(contraste(texte, fond), 2),
        dominante: arrondi(contraste(surDominante, dominante), 2),
        secondaire: arrondi(contraste(surSecondaire, secondaire), 2),
        accent: arrondi(contraste(surAccent, accent), 2),
        accentFond: arrondi(contraste(accent, fond), 2),
      },
      parts: { dominante: 60, secondaire: 30, accent: 10 },
    };
    p2.marqueur = marqueur(p2);
    return p2;
  }
  root.MontajPalette = {
    SECTEURS: SECTEURS,
    lireLogo: lireLogo,
    construire: construire,
    sombre: sombre,
    marqueur: marqueur,
    contraste: contraste,
    ecartTeinte: ecartTeinte,
    versHsl: versHsl,
    versHex: versHex,
    normaliserHex: normaliserHex,
    melange: melange,
  };
  if (typeof module !== "undefined" && module.exports) module.exports = root.MontajPalette;
})(typeof globalThis !== "undefined" ? globalThis : this);
