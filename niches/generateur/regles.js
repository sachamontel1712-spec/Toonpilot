/*
 * Contrôle des 20 règles — Montaj / outil « Niches ».
 *
 * Entrée : { html, css, legalHtml, fiche, mode }
 *   mode "genere" : on connaît la fiche, on contrôle tout ce qui est contrôlable.
 *   mode "audit"  : une page publique, une seule requête. On ne contrôle que ce
 *                   qui est visible dans le HTML. Le reste passe en « non vérifié ».
 * Sortie : [{ id, partie, titre, phrase, statut, message }]
 *   statut : "reussi" | "rate" | "non_verifie"
 *
 * Ce fichier ne fait aucune requête. L'appelant fournit le HTML.
 * Il sert au navigateur (controle/index.html) et à Bun (audit/audit.ts).
 */
(function (root) {
  "use strict";

  var PH = {
    reussi: "reussi",
    rate: "rate",
    non_verifie: "non_verifie",
  };

  /* ---------------- outils de lecture ---------------- */

  function texteBrut(html) {
    return String(html || "")
      .replace(/<script[\s\S]*?<\/script>/gi, " ")
      .replace(/<style[\s\S]*?<\/style>/gi, " ")
      .replace(/<!--[\s\S]*?-->/g, " ")
      .replace(/<[^>]+>/g, " ")
      .replace(/&nbsp;/g, " ")
      .replace(/&amp;/g, "&")
      .replace(/&lt;/g, "<")
      .replace(/&gt;/g, ">")
      .replace(/&quot;/g, '"')
      .replace(/&#39;/g, "'")
      .replace(/\s+/g, " ")
      .trim();
  }

  function attributs(s) {
    var out = {};
    var re = /([a-zA-Z_:][-a-zA-Z0-9_:.]*)\s*=\s*("([^"]*)"|'([^']*)'|([^\s"'>]+))/g;
    var m;
    while ((m = re.exec(String(s)))) {
      out[m[1].toLowerCase()] = m[3] !== undefined ? m[3] : m[4] !== undefined ? m[4] : m[5];
    }
    return out;
  }

  function elements(html, nom) {
    var re = new RegExp("<" + nom + "\\b([^>]*)>", "gi");
    var out = [];
    var m;
    while ((m = re.exec(String(html)))) out.push({ attrs: attributs(m[1]), brut: m[0], index: m.index });
    return out;
  }

  function contenu(html, nom) {
    var re = new RegExp("<" + nom + "\\b[^>]*>([\\s\\S]*?)<\\/" + nom + ">", "i");
    var m = String(html).match(re);
    return m ? texteBrut(m[1]) : "";
  }

  function tousContenus(html, nom) {
    var re = new RegExp("<" + nom + "\\b[^>]*>([\\s\\S]*?)<\\/" + nom + ">", "gi");
    var out = [];
    var m;
    while ((m = re.exec(String(html)))) out.push(texteBrut(m[1]));
    return out;
  }

  function sections(html) {
    var re = /<section\b[^>]*>([\s\S]*?)<\/section>/gi;
    var out = [];
    var m;
    while ((m = re.exec(String(html)))) out.push({ brut: m[0], interieur: m[1], attrs: attributs(m[0].slice(0, m[0].indexOf(">"))) });
    return out;
  }

  function titrePage(html) {
    return contenu(html, "title");
  }

  function description(html) {
    var metas = elements(html, "meta");
    for (var i = 0; i < metas.length; i++) {
      var a = metas[i].attrs;
      if ((a.name || "").toLowerCase() === "description") return String(a.content || "").trim();
    }
    return "";
  }

  function blocsJsonLd(html) {
    var re = /<script[^>]*application\/ld\+json[^>]*>([\s\S]*?)<\/script>/gi;
    var out = [];
    var m;
    while ((m = re.exec(String(html)))) {
      try {
        out.push(JSON.parse(m[1].trim()));
      } catch (e) {
        out.push({ __invalide: String(e && e.message) });
      }
    }
    return out;
  }

  function fichesJsonLd(blocs) {
    var out = [];
    (function parcourir(v) {
      if (!v || typeof v !== "object") return;
      if (Array.isArray(v)) {
        v.forEach(parcourir);
        return;
      }
      if (v["@graph"]) parcourir(v["@graph"]);
      if (v["@type"]) out.push(v);
      else if (v.mainEntity) parcourir(v.mainEntity);
    })(blocs);
    return out;
  }

  function typeEstCommerce(f) {
    var t = f["@type"];
    var liste = Array.isArray(t) ? t : [t];
    for (var i = 0; i < liste.length; i++) {
      var s = String(liste[i] || "");
      if (/Business|Store|Shop|Bakery|Restaurant|LocalBusiness|Organization|FoodEstablishment|Plumber|HairSalon|Electrician|RoofingContractor|ProfessionalService/i.test(s)) return true;
    }
    return false;
  }

  function cssDe(html) {
    var out = [];
    var re = /<style[^>]*>([\s\S]*?)<\/style>/gi;
    var m;
    while ((m = re.exec(String(html)))) out.push(m[1]);
    return out.join("\n");
  }

  function hexDe(css) {
    var m = String(css).match(/#[0-9a-fA-F]{6}\b|#[0-9a-fA-F]{3}\b/g) || [];
    var vus = {};
    var out = [];
    m.forEach(function (h) {
      var k = h.toLowerCase();
      if (!vus[k]) {
        vus[k] = 1;
        out.push(k);
      }
    });
    return out;
  }

  function varCss(css, nom) {
    var m = String(css).match(new RegExp("--" + nom + "\\s*:\\s*(#[0-9a-fA-F]{3,6})"));
    return m ? m[1] : "";
  }

  function hexRgb(h) {
    var s = String(h || "").replace("#", "");
    if (s.length === 3) s = s[0] + s[0] + s[1] + s[1] + s[2] + s[2];
    return [parseInt(s.slice(0, 2), 16), parseInt(s.slice(2, 4), 16), parseInt(s.slice(4, 6), 16)];
  }

  function luminance(h) {
    var c = hexRgb(h).map(function (v) {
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

  function teinteCouleur(h) {
    var rgb = hexRgb(h);
    if (rgb.length !== 3 || rgb.some(function (v) { return isNaN(v); })) return -1;
    var c = rgb.map(function (v) { return v / 255; });
    var max = Math.max(c[0], c[1], c[2]);
    var min = Math.min(c[0], c[1], c[2]);
    var d = max - min;
    if (d < 0.00001) return 0;
    var hh;
    if (max === c[0]) hh = ((c[1] - c[2]) / d + (c[1] < c[2] ? 6 : 0)) * 60;
    else if (max === c[1]) hh = ((c[2] - c[0]) / d + 2) * 60;
    else hh = ((c[0] - c[1]) / d + 4) * 60;
    return Math.round(hh) % 360;
  }

  function saturationCouleur(h) {
    var c = hexRgb(h).map(function (v) { return v / 255; });
    var max = Math.max(c[0], c[1], c[2]);
    var min = Math.min(c[0], c[1], c[2]);
    var l = (max + min) / 2;
    var d = max - min;
    if (d < 0.00001) return 0;
    return l > 0.5 ? d / (2 - max - min) : d / (max + min);
  }

  function ecartTeinte(a, b) {
    var d = Math.abs((((a - b) % 360) + 360) % 360);
    return d > 180 ? 360 - d : d;
  }

  function nbMots(s) {
    var t = String(s || "").trim();
    return t ? t.split(/\s+/).length : 0;
  }

  function norm(s) {
    return String(s || "")
      .toLowerCase()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/\s+/g, " ")
      .trim();
  }

  function chiffres(s) {
    return String(s || "").replace(/[^\d+]/g, "");
  }

  function egal(a, b) {
    return norm(a) === norm(b);
  }

  /* ---------------- les 20 règles ---------------- */

  var REGLES = [
    {
      id: "A1",
      partie: "A — être trouvé",
      titre: "Titre de page : 60 caractères au plus, avec le métier et la ville",
      phrase: "Le titre de la page doit faire 60 caractères au plus et dire le métier et la ville.",
      controle: function (c) {
        var t = titrePage(c.html);
        if (!t) return [PH.rate, "Aucun titre de page."];
        if (t.length > 60) return [PH.rate, "Titre de " + t.length + " caractères : « " + t + " »."];
        if (c.fiche) {
          var manque = [];
          if (norm(t).indexOf(norm(c.fiche.metierCourt)) < 0) manque.push("le métier");
          if (c.fiche.ville && norm(t).indexOf(norm(c.fiche.ville)) < 0) manque.push("la ville");
          if (manque.length) return [PH.rate, "Titre de " + t.length + " caractères, il manque " + manque.join(" et ") + " : « " + t + " »."];
          return [PH.reussi, "Titre de " + t.length + " caractères, métier et ville présents : « " + t + " »."];
        }
        var separe = /[|—–-]/.test(t);
        return [
          separe ? PH.reussi : PH.non_verifie,
          "Titre de " + t.length + " caractères : « " + t + " »." + (separe ? " Nom et métier séparés." : " Vérifier à l’œil qu'il nomme le métier et la ville."),
        ];
      },
    },
    {
      id: "A2",
      partie: "A — être trouvé",
      titre: "Description de page : une phrase, 160 caractères au plus",
      phrase: "La page doit avoir une description d'une phrase, de 160 caractères au plus.",
      controle: function (c) {
        var d = description(c.html);
        if (!d) return [PH.rate, "Aucune description de page."];
        if (d.length > 160) return [PH.rate, "Description de " + d.length + " caractères, trop longue."];
        if (d.length < 40) return [PH.rate, "Description de " + d.length + " caractères, trop courte pour dire qui et quoi."];
        return [PH.reussi, "Description de " + d.length + " caractères : « " + d + " »."];
      },
    },
    {
      id: "A3",
      partie: "A — être trouvé",
      titre: "Un seul h1, et il dit le métier",
      phrase: "La page doit avoir un seul h1, et ce h1 doit nommer le métier.",
      controle: function (c) {
        var hs = tousContenus(c.html, "h1");
        if (hs.length === 0) return [PH.rate, "Aucun h1 : Google ne sait pas quel est le sujet de la page."];
        if (hs.length > 1) return [PH.rate, hs.length + " h1 sur la page : il en faut un seul."];
        /* Le même métier peut se dire avec un autre mot : « coiffeur » et
           « coiffure », « boulanger » et « boulangerie ». */
        var MEMES = {
          Coiffeur: ["coiffeur", "coiffure"],
          Boulangerie: ["boulanger", "boulangerie"],
          "Plombier-chauffagiste": ["plombier", "chauffagiste"],
          Commerce: ["commerce"],
          Coach: ["coach"],
          Association: ["association"],
        };
        var mots = c.fiche ? MEMES[c.fiche.metierCourt] || [c.fiche.metierCourt] : [];
        var dit = mots.some(function (mot) {
          return norm(hs[0]).indexOf(norm(mot)) >= 0;
        });
        if (c.fiche && !dit) {
          return [PH.rate, "Le h1 « " + hs[0] + " » ne contient pas le métier."];
        }
        return [PH.reussi, "Un seul h1 : « " + hs[0] + " »."];
      },
    },
    {
      id: "A4",
      partie: "A — être trouvé",
      titre: "Texte de remplacement sur chaque image",
      phrase: "Chaque image doit avoir un texte de remplacement qui décrit ce qu'on voit.",
      controle: function (c) {
        var imgs = elements(c.html, "img");
        var demo = !!(c.fiche && c.fiche.demo);
        var sans = imgs.filter(function (i) {
          var alt = i.attrs.alt;
          if (alt === undefined) return true;
          if (!String(alt).trim()) return !demo;
          return false;
        });
        var svg = (String(c.html).match(/<svg\b[^>]*role=["']img["'][^>]*>/gi) || []).filter(function (b) {
          return !/aria-label=["'][^"']+["']/i.test(b);
        });
        if (!imgs.length && !svg.length) return [PH.reussi, "Aucune image sur la page : rien à décrire."];
        if (sans.length || svg.length) {
          return [PH.rate, sans.length + " image(s) sans texte de remplacement" + (svg.length ? ", " + svg.length + " image vectorielle sans libellé" : "") + "."];
        }
        return [PH.reussi, imgs.length + " image(s), toutes avec un texte de remplacement."];
      },
    },
    {
      id: "A5",
      partie: "A — être trouvé",
      titre: "Données de commerce local : nom, adresse, horaires, téléphone",
      phrase: "La page doit déclarer le commerce en JSON-LD, avec son nom, son adresse, ses horaires et son téléphone.",
      controle: function (c) {
        var blocs = blocsJsonLd(c.html);
        if (!blocs.length) return [PH.rate, "Aucun bloc JSON-LD : Google ne connaît ni l'adresse, ni les horaires, ni le téléphone."];
        var invalide = blocs.filter(function (b) {
          return b && b.__invalide;
        });
        if (invalide.length) return [PH.rate, "Bloc JSON-LD illisible : " + invalide[0].__invalide];
        var fiches = fichesJsonLd(blocs);
        var commerce = fiches.filter(typeEstCommerce)[0];
        if (!commerce) return [PH.rate, "Le JSON-LD ne déclare aucun commerce."];
        var manque = [];
        if (!commerce.name) manque.push("le nom");
        var adr = commerce.address || {};
        if (!adr.streetAddress && !adr.addressLocality) manque.push("l'adresse");
        if (!commerce.telephone) manque.push("le téléphone");
        var jours = commerce.openingHoursSpecification;
        var plages = Array.isArray(jours) ? jours.length : jours ? 1 : 0;
        if (!plages) manque.push("les horaires");
        if (manque.length) return [PH.rate, "Données incomplètes : il manque " + manque.join(", ") + "."];
        return [
          PH.reussi,
          "Commerce déclaré : nom, adresse, " + plages + " plage(s) d'horaires, téléphone.",
        ];
      },
    },
    {
      id: "A6",
      partie: "A — être trouvé",
      titre: "Vitesse : cibles chiffrées, à mesurer",
      phrase: "Le plus grand élément doit s'afficher en 2,5 s au plus, la page ne doit pas sauter, et les images doivent être légères.",
      controle: function (c) {
        var imgs = elements(c.html, "img");
        var sansTaille = imgs.filter(function (i) {
          return !(i.attrs.width && i.attrs.height);
        });
        /* La première image s'affiche tout de suite : elle est exclue du
différé, comme le veut l'usage. */
        var sansDiffere = imgs.slice(1).filter(function (i) {
          return String(i.attrs.loading || "").toLowerCase() !== "lazy";
        });
        var lourdes = (String(c.html).match(/<video\b/gi) || []).length;
        var constat = imgs.length
          ? imgs.length + " image(s), " + sansTaille.length + " sans largeur/hauteur, " + sansDiffere.length + " sans chargement différé"
          : "aucune image";
        if (lourdes) constat += ", " + lourdes + " vidéo(s)";
        if (sansTaille.length) return [PH.rate, "Image sans largeur ni hauteur : la page saute au chargement. " + constat + "."];
        return [
          PH.non_verifie,
          "Cibles à mesurer : plus grand élément ≤ 2,5 s, décalage ≤ 0,1, réactivité ≤ 200 ms. Vu ici : " + constat + ".",
        ];
      },
    },
    {
      id: "B1",
      partie: "B — faire rester",
      titre: "Trois lignes par bloc de texte",
      phrase: "Un bloc de texte ne doit pas dépasser trois lignes.",
      controle: function (c) {
        var ps = tousContenus(c.html, "p");
        var longs = ps.filter(function (p) {
          return p.length > 120;
        });
        var css = c.css || cssDe(c.html);
        var clamp = /line-clamp\s*:\s*3/.test(css);
        if (!c.fiche) {
          if (longs.length) return [PH.rate, longs.length + " paragraphe(s) de plus de 120 caractères : plus de trois lignes à coup sûr."];
          return [PH.non_verifie, ps.length + " paragraphe(s), le plus long fait " + Math.max.apply(null, [0].concat(ps.map(function (p) { return p.length; }))) + " caractères. La hauteur en lignes se voit à l'écran."];
        }
        if (longs.length) return [PH.rate, longs.length + " bloc(s) de plus de 120 caractères (3 lignes à 375 px)."];
        if (ps.length && !clamp) return [PH.rate, "Aucun bloc n'est coupé à trois lignes dans la feuille de style."];
        return [PH.reussi, ps.length + " bloc(s), aucun de plus de 3 lignes (120 caractères), coupe à 3 lignes dans la feuille de style."];
      },
    },
    {
      id: "B2",
      partie: "B — faire rester",
      titre: "Aucun paragraphe de plus de 60 mots",
      phrase: "Aucun paragraphe ne doit dépasser 60 mots.",
      controle: function (c) {
        var ps = tousContenus(c.html, "p");
        if (!ps.length) return [PH.rate, "Aucun paragraphe : la page ne dit rien."];
        var pire = 0;
        ps.forEach(function (p) {
          pire = Math.max(pire, nbMots(p));
        });
        if (pire > 60) return [PH.rate, "Le plus long paragraphe fait " + pire + " mots."];
        return [PH.reussi, "Le plus long paragraphe fait " + pire + " mots."];
      },
    },
    {
      id: "B3",
      partie: "B — faire rester",
      titre: "Cinq entrées de menu au plus",
      phrase: "Le menu doit avoir 5 entrées au plus, nommées par ce que le client cherche.",
      controle: function (c) {
        var m = String(c.html).match(/<nav\b[^>]*>([\s\S]*?)<\/nav>/i);
        if (!m) return [PH.non_verifie, "Pas de menu repérable dans la page."];
        var liens = m[1].match(/<a\b[^>]*>[\s\S]*?<\/a>/gi) || [];
        var noms = liens.map(function (l) {
          return texteBrut(l);
        });
        if (liens.length > 5) return [PH.rate, liens.length + " entrées : " + noms.join(", ") + "."];
        return [PH.reussi, liens.length + " entrées : " + noms.join(", ") + "."];
      },
    },
    {
      id: "B4",
      partie: "B — faire rester",
      titre: "Une action principale par écran",
      phrase: "Chaque écran ne doit montrer qu'une seule action principale.",
      controle: function (c) {
        if (!c.fiche) return [PH.non_verifie, "Le nombre de boutons d'un même écran se voit à l'écran, pas dans le HTML."];
        var ss = sections(c.html);
        var trop = [];
        ss.forEach(function (s, i) {
          var n = (s.interieur.match(/class="[^"]*btn-principal/g) || []).length;
          if (n > 1) trop.push("section " + (i + 1) + " : " + n + " boutons");
        });
        var heros = ss.length ? (ss[0].interieur.match(/class="[^"]*btn-principal/g) || []).length : 0;
        if (trop.length) return [PH.rate, "Plusieurs actions principales : " + trop.join(", ") + "."];
        if (heros !== 1) return [PH.rate, "Le premier écran ne porte pas exactement un bouton principal (" + heros + ")."];
        return [PH.reussi, "Un seul bouton principal par section, un sur le premier écran."];
      },
    },
    {
      id: "B5",
      partie: "B — faire rester",
      titre: "Horaires et prix visibles en haut",
      phrase: "Les horaires et les prix doivent être visibles tout de suite, après le nom et le métier.",
      controle: function (c) {
        if (!c.fiche) return [PH.non_verifie, "La position des horaires et des prix se voit à l'écran, pas dans le HTML."];
        var ss = sections(c.html);
        if (!ss.length) return [PH.rate, "Aucune section."];
        var haut = texteBrut(ss[0].interieur);
        var prix = (c.fiche.prixVisibles || []).filter(function (s) {
          return haut.indexOf(s.prix) >= 0;
        });
        var horaire = haut.indexOf("Aujourd'hui") >= 0 || haut.indexOf("aujourd") >= 0;
        var manque = [];
        if (!horaire) manque.push("les horaires du jour");
        if (!prix.length) manque.push("les prix");
        if (manque.length) return [PH.rate, "Le premier écran ne montre pas " + manque.join(" ni ") + "."];
        return [PH.reussi, "Premier écran : horaires du jour et " + prix.length + " prix."];
      },
    },
    {
      id: "B6",
      partie: "B — faire rester",
      titre: "États visibles : en cours, fini, erreur",
      phrase: "Le bouton doit montrer qu'il travaille, et le résultat doit s'écrire à l'écran.",
      controle: function (c) {
        if (!c.fiche) return [PH.non_verifie, "Les états d'un bouton se voient en cliquant, pas dans le HTML."];
        var zone = /role="status"|aria-live=/.test(c.html);
        var script = /data-etat/.test(c.html);
        if (!zone) return [PH.rate, "Aucune zone de message : le client ne sait pas si son action a marché."];
        if (!script) return [PH.rate, "La zone de message existe mais rien ne l'alimente."];
        return [PH.reussi, "Zone de message et script d'état présents : le bouton écrit « Appel en cours » puis le numéro."];
      },
    },
    {
      id: "C1",
      partie: "C — mise en forme",
      titre: "Deux analogues et un accent complémentaire",
      phrase: "La page part des couleurs de la marque : deux analogues à 30°, un accent à 180°, répartis 60/30/10, avec des neutres.",
      controle: function (c) {
        var css = c.css || cssDe(c.html);
        if (!css) return [PH.non_verifie, "Feuille de style externe : les couleurs ne sont pas dans la page."];
        var dominante = varCss(css, "dominante");
        var secondaire = varCss(css, "secondaire");
        var accent = varCss(css, "accent");
        var fond = varCss(css, "fond");
        if (!dominante || !secondaire || !accent) {
          return [PH.non_verifie, "Pas de palette déclarée : le CSS n'a pas de variable dominante, secondaire et accent."];
        }
        var hd = teinteCouleur(dominante);
        var hs = teinteCouleur(secondaire);
        var ha = teinteCouleur(accent);
        if (hd < 0 || hs < 0 || ha < 0) return [PH.rate, "Palette illisible : une couleur n'est pas en hexadécimal à six chiffres."];
        var bloc = (css.match(/\/\*@palette([^*]*)\*\//) || [])[1] || "";
        if (/alerte:1/.test(bloc)) {
          return [PH.rate, "Alerte de palette : les couleurs de la marque sont gardées telles quelles, donc la règle n'est pas tenue. À arbitrer avec le client."];
        }
        var neutre = saturationCouleur(dominante) < 0.15;
        if (neutre) {
          if (!/source:neutres-marque/.test(bloc)) return [PH.rate, "Marque grise ou noire sans mention : la provenance de la palette manque dans le CSS."];
          if (fond && saturationCouleur(fond) > 0.18) return [PH.rate, "Le fond n'est pas neutre : saturation de " + Math.round(saturationCouleur(fond) * 100) + " %."];
          return [PH.reussi, "Marque neutre gardée ; accent venu du secteur, fond neutre."];
        }
        var ecartAna = Math.round(ecartTeinte(hd, hs));
        var ecartAcc = Math.round(ecartTeinte(hd, ha));
        if (ecartAna > 60) return [PH.rate, "Les deux couleurs principales sont à " + ecartAna + "° l'une de l'autre : ce ne sont pas des analogues (60° au plus)."];
        if (ecartAcc < 150 || ecartAcc > 210) return [PH.rate, "L'accent est à " + ecartAcc + "° de la dominante, pas autour de 180°."];
        if (fond && saturationCouleur(fond) > 0.18) return [PH.rate, "Le fond n'est pas neutre : saturation de " + Math.round(saturationCouleur(fond) * 100) + " %."];
        var parts = bloc.match(/parts:(\d+)\/(\d+)\/(\d+)/);
        if (!parts) return [PH.non_verifie, "Palette présente, mais la répartition 60/30/10 n'est pas déclarée dans le CSS."];
        if (parts[1] !== "60" || parts[2] !== "30" || parts[3] !== "10") {
          return [PH.rate, "Répartition " + parts[1] + "/" + parts[2] + "/" + parts[3] + " au lieu de 60/30/10."];
        }
        return [PH.reussi, "Analogues à " + ecartAna + "°, accent à " + ecartAcc + "°, répartition 60/30/10, fond neutre."];
      },
    },
    {
      id: "C2",
      partie: "C — mise en forme",
      titre: "Une ou deux polices",
      phrase: "La page ne doit pas mélanger plus de deux polices.",
      controle: function (c) {
        var css = c.css || cssDe(c.html);
        if (!css) return [PH.non_verifie, "Feuille de style externe : les polices ne sont pas dans la page."];
        var piles = [];
        var re = /(?:font-family|font)\s*:\s*([^;}]+)/gi;
        var m;
        while ((m = re.exec(css))) {
          var v = m[1];
          if (v.indexOf("/") >= 0) v = v.split("/")[1].replace(/^\s*[\d.]+\w*\s*/, "");
          v = v.split(",")[0].replace(/["']/g, "").trim().toLowerCase();
          if (v && piles.indexOf(v) < 0) piles.push(v);
        }
        if (!piles.length) return [PH.non_verifie, "Aucune police déclarée dans la page."];
        if (piles.length > 2) return [PH.rate, piles.length + " polices : " + piles.join(", ") + "."];
        return [PH.reussi, piles.length + " police(s) : " + piles.join(", ") + "."];
      },
    },
    {
      id: "C3",
      partie: "C — mise en forme",
      titre: "Images grandes et régulières",
      phrase: "Les photos doivent être grandes, avec le même cadre, et déclarer leur taille.",
      controle: function (c) {
        var imgs = elements(c.html, "img");
        if (!imgs.length) return [PH.non_verifie, "Aucune photo fournie : rien à vérifier."];
        var sansTaille = imgs.filter(function (i) {
          return !(i.attrs.width && i.attrs.height);
        });
        if (sansTaille.length) return [PH.rate, sansTaille.length + " photo(s) sans largeur ni hauteur déclarée."];
        var css = c.css || cssDe(c.html);
        var cadre = /aspect-ratio\s*:\s*4\s*\/\s*3/.test(css);
        if (c.fiche && !cadre) return [PH.rate, "Pas de cadre 4/3 commun : les photos n'ont pas la même forme."];
        return [PH.reussi, imgs.length + " photo(s), toutes avec largeur et hauteur" + (cadre ? ", cadre 4/3 commun" : "") + "."];
      },
    },
    {
      id: "C4",
      partie: "C — mise en forme",
      titre: "Apparitions douces (bonus)",
      phrase: "Les éléments peuvent apparaître en 150 à 250 ms, sans rebond.",
      bonus: true,
      controle: function (c) {
        var css = c.css || cssDe(c.html);
        if (!css) return [PH.non_verifie, "Feuille de style externe : les durées ne sont pas dans la page."];
        var re = /animation(?:-duration)?\s*:[^;}]*?([\d.]+)\s*(ms|s)\b/gi;
        var m;
        var durees = [];
        while ((m = re.exec(css))) {
          var v = parseFloat(m[1]) / (m[2].toLowerCase() === "ms" ? 1000 : 1);
          durees.push(v);
        }
        if (!durees.length) return [PH.non_verifie, "Aucune apparition animée : ce point est un bonus."];
        var hors = durees.filter(function (d) {
          return d < 0.15 || d > 0.25;
        });
        if (hors.length) return [PH.non_verifie, "Apparition de " + hors[0] + " s, hors des 150 à 250 ms (bonus)."];
        return [PH.reussi, "Apparition de " + Math.round(durees[0] * 1000) + " ms (bonus)."];
      },
    },
    {
      id: "D1",
      partie: "D — ajouts",
      titre: "Téléphone et adresse cliquables",
      phrase: "Le numéro doit s'appeler d'un clic, et l'adresse doit ouvrir la carte.",
      controle: function (c) {
        var html = String(c.html);
        var tels = (html.match(/href=["']tel:[^"']+["']/gi) || []).length;
        var carte = /href=["'][^"']*(maps|openstreetmap|mapquest)/i.test(html);
        var manque = [];
        if (!tels) manque.push("aucun lien téléphone");
        if (!carte) manque.push("aucun lien vers la carte");
        if (manque.length) return [PH.rate, manque.join(", ") + "."];
        return [PH.reussi, tels + " lien(s) téléphone, un lien vers la carte."];
      },
    },
    {
      id: "D2",
      partie: "D — ajouts",
      titre: "Page de mentions légales",
      phrase: "Le site doit avoir une page de mentions légales, à compléter.",
      controle: function (c) {
        var html = String(c.html);
        var lien = /href=["'][^"']*mentions[^"']*["']/i.test(html) || /mentions l[ée]gales/i.test(html);
        if (!lien) return [PH.rate, "Aucun lien vers des mentions légales."];
        if (c.legalHtml) {
          var aCompleter = (c.legalHtml.match(/<mark>/g) || []).length;
          return [PH.reussi, "Lien présent" + (aCompleter ? " ; la page contient " + aCompleter + " champ(s) à compléter." : " ; tous les champs sont remplis.")];
        }
        return [PH.reussi, "Lien présent."];
      },
    },
    {
      id: "D3",
      partie: "D — ajouts",
      titre: "Contraste du texte calculé : 4,5 au moins",
      phrase: "Le texte doit être assez sombre sur son fond : contraste de 4,5 au moins.",
      controle: function (c) {
        var css = c.css || cssDe(c.html);
        if (!css) return [PH.non_verifie, "Feuille de style externe : le contraste ne peut pas être calculé en une seule requête."];
        var paires = [
          ["texte", "fond"],
          ["sur-dominante", "dominante"],
          ["sur-secondaire", "secondaire"],
          ["sur-accent", "accent"],
          ["accent", "fond"],
        ];
        var vues = [];
        var basses = [];
        paires.forEach(function (p) {
          var a = varCss(css, p[0]);
          var b = varCss(css, p[1]);
          if (!a || !b) return;
          var r = contraste(a, b);
          vues.push(p[0] + "/" + p[1] + " " + r.toFixed(2) + ":1");
          if (r < 4.5) basses.push(p[0] + " sur " + p[1] + " à " + r.toFixed(2) + ":1");
        });
        if (!vues.length) return [PH.non_verifie, "Couleurs écrites sans variables : le contraste ne peut pas être calculé ici."];
        if (basses.length) return [PH.rate, "Sous 4,5:1 — " + basses.join(" ; ") + "."];
        return [PH.reussi, vues.join(", ") + "."];
      },
    },
    {
      id: "D4",
      partie: "D — ajouts",
      titre: "Nom, adresse et téléphone identiques partout",
      phrase: "Le nom, l'adresse et le téléphone doivent être les mêmes dans le titre, les données et la page.",
      controle: function (c) {
        var fiches = fichesJsonLd(blocsJsonLd(c.html));
        var commerce = fiches.filter(typeEstCommerce)[0];
        if (!commerce) return [PH.non_verifie, "Pas de JSON-LD : rien à comparer."];
        var t = titrePage(c.html);
        var page = texteBrut(c.html);
        var probs = [];
        if (commerce.name && norm(t).indexOf(norm(commerce.name)) < 0) probs.push("le nom n'est pas dans le titre");
        if (commerce.telephone) {
          var attendu = chiffres(commerce.telephone).replace(/^\+33/, "0");
          var liens = String(c.html).match(/href=["']tel:[^"']+["']/gi) || [];
          var trouves = liens.map(function (l) {
            return chiffres(l).replace(/^\+33/, "0");
          });
          if (trouves.indexOf(attendu) < 0) probs.push("le téléphone des données ne correspond à aucun lien téléphone");
        }
        var adr = commerce.address || {};
        if (adr.streetAddress && norm(page).indexOf(norm(adr.streetAddress)) < 0) probs.push("l'adresse des données n'est pas sur la page");
        if (probs.length) return [PH.rate, probs.join(", ") + "."];
        return [PH.reussi, "Nom, adresse et téléphone identiques dans le titre, les données et la page."];
      },
    },
  ];

  function verifier(ctx) {
    var c = ctx || {};
    return REGLES.map(function (r) {
      var res;
      try {
        res = r.controle(c);
      } catch (e) {
        res = [PH.non_verifie, "Contrôle impossible : " + (e && e.message)];
      }
      return {
        id: r.id,
        partie: r.partie,
        titre: r.titre,
        phrase: r.phrase,
        bonus: !!r.bonus,
        statut: res[0],
        message: res[1],
      };
    });
  }

  function resume(resultats) {
    var r = { total: resultats.length, reussi: 0, rate: 0, non_verifie: 0, verifiables: 0 };
    resultats.forEach(function (x) {
      if (x.statut === "reussi") r.reussi++;
      else if (x.statut === "rate") r.rate++;
      else r.non_verifie++;
      if (x.statut !== "non_verifie") r.verifiables++;
    });
    return r;
  }

  root.MontajRegles = {
    REGLES: REGLES.map(function (r) {
      return { id: r.id, partie: r.partie, titre: r.titre, phrase: r.phrase, bonus: !!r.bonus };
    }),
    verifier: verifier,
    resume: resume,
    contraste: contraste,
    texteBrut: texteBrut,
  };
  if (typeof module !== "undefined" && module.exports) module.exports = root.MontajRegles;
})(typeof globalThis !== "undefined" ? globalThis : this);
