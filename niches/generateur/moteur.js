/*
 * Moteur de site vitrine statique — Montaj / outil « Niches ».
 *
 * Entrée  : une fiche (objet JSON, voir donnees-boulanger.json).
 * Sortie  : { html, css } — deux chaînes, aucun fichier écrit ici.
 *
 * Aucune dépendance, aucune requête réseau. Le même code sert au formulaire
 * du navigateur (script classique) et au script Bun (exemples.ts).
 */
(function (root) {
  "use strict";

  var JOURS = ["lundi", "mardi", "mercredi", "jeudi", "vendredi", "samedi", "dimanche"];
  var JOURS_COURT = ["Lun", "Mar", "Mer", "Jeu", "Ven", "Sam", "Dim"];

  var ACCENTS = {
    boulanger: "#b45309",
    artisan: "#1d4ed8",
    coiffeur: "#9333ea",
    association: "#0f766e",
    coach: "#c2410c",
  };

  var METIERS = {
    boulanger: "Boulangerie",
    artisan: "Artisan du bâtiment",
    coiffeur: "Coiffeur / esthéticienne",
    association: "Association",
    coach: "Coach / professeur",
  };

  function txt(v) {
    return String(v == null ? "" : v).trim();
  }

  function esc(v) {
    return txt(v)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function telLien(v) {
    return txt(v).replace(/[^\d+]/g, "");
  }

  function estFerme(v) {
    var t = txt(v).toLowerCase();
    return !t || t === "fermé" || t === "ferme" || t === "closed" || t === "-";
  }

  /** Normalise la fiche : coupe les textes trop longs, remplit les manques. */
  function normaliser(fiche) {
    var f = fiche || {};
    var metier = txt(f.metier).toLowerCase();
    var horaires = {};
    var h = f.horaires || {};
    for (var i = 0; i < JOURS.length; i++) horaires[JOURS[i]] = txt(h[JOURS[i]]);

    var services = (f.services || [])
      .map(function (s) {
        if (typeof s === "string") return { nom: txt(s), description: "", prix: "" };
        return { nom: txt(s && s.nom), description: txt(s && s.description), prix: txt(s && s.prix) };
      })
      .filter(function (s) {
        return s.nom;
      })
      .slice(0, 8);

    return {
      demo: !!f.demo,
      nom: txt(f.nom).slice(0, 60),
      metier: metier,
      metierLabel: txt(f.metierLabel) || METIERS[metier] || "Professionnel",
      accroche: txt(f.accroche).slice(0, 180),
      presentation: txt(f.presentation).slice(0, 400),
      adresse: txt(f.adresse).slice(0, 120),
      ville: txt(f.ville).slice(0, 60),
      telephone: txt(f.telephone).slice(0, 24),
      email: txt(f.email).slice(0, 80),
      horaires: horaires,
      services: services,
      couleur: /^#[0-9a-f]{6}$/i.test(txt(f.couleur)) ? txt(f.couleur) : ACCENTS[metier] || "#334155",
    };
  }

  function lienCarte(f) {
    var q = [f.adresse, f.ville].filter(Boolean).join(", ");
    return "https://www.google.com/maps/search/?api=1&query=" + encodeURIComponent(q);
  }

  function css(accent) {
    return [
      ":root{--accent:" + accent + ";--ink:#15181d;--muted:#5c6470;--line:#e3e5e9;--paper:#ffffff;--soft:#f6f7f9;--radius:14px}",
      "*,*::before,*::after{box-sizing:border-box}",
      "html{scroll-behavior:smooth}",
      "body{margin:0;font-family:system-ui,-apple-system,'Segoe UI',Roboto,Arial,sans-serif;color:var(--ink);background:var(--paper);line-height:1.6;-webkit-font-smoothing:antialiased}",
      "h1,h2,h3{line-height:1.15;margin:0;letter-spacing:-0.02em}",
      "p{margin:0}",
      "a{color:inherit}",
      "img{max-width:100%;display:block}",
      ".wrap{width:min(1080px,92vw);margin:0 auto}",
      ".skip{position:absolute;left:-9999px}",
      ".skip:focus{left:12px;top:12px;z-index:10;background:#fff;padding:10px 14px;border-radius:8px;outline:2px solid var(--accent)}",
      /* bandeau démo */
      ".demo{background:#111418;color:#fff;font-size:12.5px;letter-spacing:.06em;text-transform:uppercase;text-align:center;padding:7px 12px}",
      ".demo b{color:#ffd23f}",
      /* en-tête */
      "header.bar{position:sticky;top:0;z-index:5;background:rgba(255,255,255,.94);backdrop-filter:blur(8px);border-bottom:1px solid var(--line)}",
      ".bar-in{display:flex;align-items:center;justify-content:space-between;gap:16px;padding:14px 0}",
      ".brand{display:flex;align-items:center;gap:12px;min-width:0}",
      ".brand-mark{width:38px;height:38px;border-radius:11px;background:var(--accent);color:#fff;display:grid;place-items:center;font-weight:800;font-size:17px;flex:none}",
      ".brand-t{min-width:0}",
      ".brand-n{font-weight:800;font-size:17px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}",
      ".brand-m{font-size:12.5px;color:var(--muted)}",
      ".tel{display:inline-flex;align-items:center;gap:8px;background:var(--accent);color:#fff;text-decoration:none;font-weight:700;padding:11px 16px;border-radius:10px;font-size:14.5px;white-space:nowrap}",
      ".tel:hover{filter:brightness(1.08)}",
      /* héros */
      ".hero{padding:clamp(48px,9vw,96px) 0 clamp(36px,6vw,64px);background:linear-gradient(180deg,var(--soft),#fff)}",
      ".hero-in{display:grid;grid-template-columns:minmax(0,1.15fr) minmax(0,.85fr);gap:clamp(24px,4vw,56px);align-items:center}",
      ".eyebrow{display:inline-block;font-size:12px;font-weight:800;letter-spacing:.14em;text-transform:uppercase;color:var(--accent);margin-bottom:14px}",
      ".hero h1{font-size:clamp(2rem,4.6vw,3.3rem)}",
      ".lead{margin-top:16px;font-size:clamp(1rem,1.4vw,1.15rem);color:var(--muted);max-width:52ch}",
      ".cta{display:flex;flex-wrap:wrap;gap:12px;margin-top:26px}",
      ".btn{display:inline-flex;align-items:center;gap:9px;text-decoration:none;font-weight:700;padding:13px 20px;border-radius:11px;font-size:15px;border:1.5px solid transparent}",
      ".btn-main{background:var(--accent);color:#fff}",
      ".btn-ghost{border-color:var(--line);color:var(--ink);background:#fff}",
      ".btn:hover{transform:translateY(-1px)}",
      ".card-side{background:#fff;border:1px solid var(--line);border-radius:var(--radius);padding:22px;box-shadow:0 18px 40px -28px rgba(15,20,30,.45)}",
      ".card-side h2{font-size:13px;text-transform:uppercase;letter-spacing:.1em;color:var(--muted);margin-bottom:12px}",
      ".kv{display:flex;gap:10px;padding:9px 0;border-top:1px solid var(--line);font-size:14.5px}",
      ".kv:first-of-type{border-top:0}",
      ".kv span{color:var(--muted);min-width:82px;flex:none}",
      ".kv b{font-weight:650;overflow-wrap:anywhere}",
      /* sections */
      "section{padding:clamp(44px,7vw,76px) 0}",
      ".sec-head{max-width:60ch;margin-bottom:28px}",
      ".sec-head h2{font-size:clamp(1.4rem,2.4vw,1.9rem)}",
      ".sec-head p{margin-top:10px;color:var(--muted)}",
      ".grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(240px,1fr));gap:16px}",
      ".svc{border:1px solid var(--line);border-radius:var(--radius);padding:20px;background:#fff;display:flex;flex-direction:column;gap:8px}",
      ".svc-n{font-weight:750;font-size:16.5px}",
      ".svc-d{color:var(--muted);font-size:14.5px}",
      ".svc-p{margin-top:auto;font-weight:800;color:var(--accent);font-size:14.5px}",
      ".band{background:var(--soft)}",
      ".hours{display:grid;grid-template-columns:repeat(auto-fit,minmax(280px,1fr));gap:24px;align-items:start}",
      ".hours-list{border:1px solid var(--line);border-radius:var(--radius);background:#fff;overflow:hidden}",
      ".hours-row{display:flex;justify-content:space-between;gap:16px;padding:12px 18px;border-top:1px solid var(--line);font-size:15px}",
      ".hours-row:first-child{border-top:0}",
      ".hours-row .d{color:var(--muted)}",
      ".hours-row.closed .h{color:#98a0ab}",
      ".contact-card{background:#fff;border:1px solid var(--line);border-radius:var(--radius);padding:22px}",
      ".contact-card .c+.c{margin-top:14px}",
      ".contact-card .lab{font-size:12px;letter-spacing:.1em;text-transform:uppercase;color:var(--muted);margin-bottom:4px}",
      ".contact-card a{color:var(--accent);font-weight:700;text-decoration:none}",
      "footer{border-top:1px solid var(--line);padding:26px 0;color:var(--muted);font-size:13px}",
      ".foot{display:flex;flex-wrap:wrap;justify-content:space-between;gap:10px}",
      "@media (max-width:760px){.hero-in{grid-template-columns:1fr}.tel{padding:10px 13px;font-size:13.5px}.brand-m{display:none}}",
      "@media (prefers-reduced-motion:no-preference){.btn,.svc{transition:transform .16s ease}}",
    ].join("\n");
  }

  function construireSite(fiche, opts) {
    var f = normaliser(fiche);
    var inline = !!(opts && opts.inlineCss);
    var feuille = css(f.couleur);
    var nom = f.nom || "Votre nom";
    var initiale = nom.charAt(0).toUpperCase();
    var accroche = f.accroche || "Un professionnel près de chez vous.";
    var telHref = telLien(f.telephone);
    var cart = f.adresse || f.ville ? lienCarte(f) : "";

    var lignesServices = f.services
      .map(function (s) {
        return (
          '      <article class="svc">\n' +
          '        <h3 class="svc-n">' +
          esc(s.nom) +
          "</h3>\n" +
          (s.description ? '        <p class="svc-d">' + esc(s.description) + "</p>\n" : "") +
          (s.prix ? '        <p class="svc-p">' + esc(s.prix) + "</p>\n" : "") +
          "      </article>"
        );
      })
      .join("\n");

    var lignesHoraires = JOURS.map(function (j, i) {
      var ferme = estFerme(f.horaires[j]);
      return (
        '        <div class="hours-row' +
        (ferme ? " closed" : "") +
        '"><span class="d">' +
        JOURS_COURT[i] +
        '</span><span class="h">' +
        esc(ferme ? "Fermé" : f.horaires[j]) +
        "</span></div>"
      );
    }).join("\n");

    var apercuHoraires = JOURS.filter(function (j) {
      return !estFerme(f.horaires[j]);
    })
      .map(function (j) {
        return JOURS_COURT[JOURS.indexOf(j)] + " " + f.horaires[j];
      })
      .join("<br>");

    var contact = [];
    if (f.telephone)
      contact.push(
        '            <div class="c"><div class="lab">Téléphone</div><a href="tel:' +
          esc(telHref) +
          '">' +
          esc(f.telephone) +
          "</a></div>"
      );
    if (f.email)
      contact.push(
        '            <div class="c"><div class="lab">E-mail</div><a href="mailto:' +
          esc(f.email) +
          '">' +
          esc(f.email) +
          "</a></div>"
      );
    if (f.adresse || f.ville)
      contact.push(
        '            <div class="c"><div class="lab">Adresse</div>' +
          esc([f.adresse, f.ville].filter(Boolean).join(", ")) +
          (cart ? ' — <a href="' + esc(cart) + '" target="_blank" rel="noopener">voir sur la carte</a>' : "") +
          "</div>"
      );

    var html = [
      "<!doctype html>",
      '<html lang="fr">',
      "<head>",
      '  <meta charset="utf-8">',
      '  <meta name="viewport" content="width=device-width, initial-scale=1">',
      "  <title>" + esc(nom) + " — " + esc(f.metierLabel) + (f.ville ? " à " + esc(f.ville) : "") + "</title>",
      '  <meta name="description" content="' +
        esc((f.accroche || nom + ", " + f.metierLabel).slice(0, 150)) +
        '">',
      '  <meta name="theme-color" content="' + esc(f.couleur) + '">',
      inline ? "  <style>\n" + feuille + "\n  </style>" : '  <link rel="stylesheet" href="style.css">',
      "</head>",
      "<body>",
      f.demo
        ? '  <div class="demo">Exemple de démonstration — <b>données fictives</b>, pas un vrai commerce</div>'
        : "",
      '  <a class="skip" href="#contact">Aller au contact</a>',
      "  <header class=\"bar\">",
      '    <div class="wrap bar-in">',
      '      <div class="brand">',
      '        <div class="brand-mark" aria-hidden="true">' + esc(initiale) + "</div>",
      '        <div class="brand-t"><div class="brand-n">' + esc(nom) + '</div><div class="brand-m">' + esc(f.metierLabel) + "</div></div>",
      "      </div>",
      telHref ? '      <a class="tel" href="tel:' + esc(telHref) + '">📞 ' + esc(f.telephone) + "</a>" : "",
      "    </div>",
      "  </header>",
      "",
      '  <main>',
      '    <section class="hero">',
      '      <div class="wrap hero-in">',
      "        <div>",
      '          <span class="eyebrow">' + esc(f.metierLabel) + (f.ville ? " · " + esc(f.ville) : "") + "</span>",
      "          <h1>" + esc(accroche) + "</h1>",
      f.presentation ? '          <p class="lead">' + esc(f.presentation) + "</p>" : "",
      '          <div class="cta">',
      telHref ? '            <a class="btn btn-main" href="tel:' + esc(telHref) + '">Appeler maintenant</a>' : "",
      '            <a class="btn btn-ghost" href="#services">Voir les prestations</a>',
      "          </div>",
      "        </div>",
      '        <aside class="card-side">',
      "          <h2>Informations</h2>",
      (f.adresse || f.ville
        ? '          <div class="kv"><span>Adresse</span><b>' + esc([f.adresse, f.ville].filter(Boolean).join(", ")) + "</b></div>"
        : ""),
      (f.telephone ? '          <div class="kv"><span>Téléphone</span><b>' + esc(f.telephone) + "</b></div>" : ""),
      (apercuHoraires ? '          <div class="kv"><span>Horaires</span><b>' + apercuHoraires + "</b></div>" : ""),
      (f.email ? '          <div class="kv"><span>E-mail</span><b>' + esc(f.email) + "</b></div>" : ""),
      "        </aside>",
      "      </div>",
      "    </section>",
      "",
      lignesServices
        ? '    <section id="services">\n      <div class="wrap">\n        <div class="sec-head"><h2>Prestations</h2><p>Ce que nous faisons, et le prix.</p></div>\n        <div class="grid">\n' +
          lignesServices +
          "\n        </div>\n      </div>\n    </section>"
        : "",
      "",
      '    <section class="band" id="horaires">',
      '      <div class="wrap">',
      '        <div class="sec-head"><h2>Horaires et accès</h2><p>Les horaires affichés ici sont ceux qui font foi.</p></div>',
      '        <div class="hours">',
      '          <div class="hours-list">',
      lignesHoraires,
      "          </div>",
      '          <div class="contact-card" id="contact">',
      '            <div class="c"><div class="lab">Nous joindre</div></div>',
      contact.length ? contact.join("\n") : '            <div class="c">Ajoutez un téléphone ou un e-mail.</div>',
      "          </div>",
      "        </div>",
      "      </div>",
      "    </section>",
      "  </main>",
      "",
      "  <footer>",
      '    <div class="wrap foot">',
      "      <span>" + esc(nom) + (f.ville ? " · " + esc(f.ville) : "") + "</span>",
      "      <span>Page générée avec Montaj" + (f.demo ? " — exemple" : "") + "</span>",
      "    </div>",
      "  </footer>",
      "</body>",
      "</html>",
    ]
      .filter(function (l) {
        return l !== "";
      })
      .join("\n");

    return { html: html, css: feuille };
  }

  root.MontajVitrine = { construireSite: construireSite, normaliser: normaliser, JOURS: JOURS };
  if (typeof module !== "undefined" && module.exports) module.exports = root.MontajVitrine;
})(typeof globalThis !== "undefined" ? globalThis : this);
