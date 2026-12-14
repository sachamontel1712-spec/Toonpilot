/*
 * Le formulaire suit la fiche, il ne la double pas.
 *
 * Une seule source : MontajFiche.GROUPES. Chaque question du modèle devient un
 * contrôle, avec son état à côté (« Public et sûr », « À demander »,
 * « Manquant »). Dès qu'on écrit une réponse, l'état passe à « Public et sûr » :
 * la réponse vient du commerçant. On peut le remettre à « À demander » à la
 * main, et la valeur cesse alors de sortir dans la page.
 *
 * Aucune donnée n'est inventée ici : un champ vide reste vide.
 */
(function (root) {
  "use strict";

  var F = root.MontajFiche;

  function el(tag, attrs, kids) {
    var n = document.createElement(tag);
    if (attrs)
      for (var k in attrs) {
        if (k === "text") n.textContent = attrs[k];
        else if (k === "html") n.innerHTML = attrs[k];
        else if (attrs[k] !== null && attrs[k] !== undefined) n.setAttribute(k, attrs[k]);
      }
    (kids || []).forEach(function (c) {
      n.appendChild(c);
    });
    return n;
  }

  function questionDe(fiche, id) {
    for (var g = 0; g < fiche.groupes.length; g++) {
      var qs = fiche.groupes[g].questions;
      for (var i = 0; i < qs.length; i++) if (qs[i].id === id) return qs[i];
    }
    return null;
  }

  /* Une valeur tapée à la main vient de Sacha, pas d'une source : elle passe
     « Saisi par toi » et perd son badge de provenance. Elle reste modifiable, et
     ne se mélange jamais avec une valeur publique dans la même ligne. Le bouton
     Confirmer d'une proposition ne s'affiche que s'il y a une provenance. */
  function marquerSaisi(q, fiche) {
    if (fiche && fiche.provenance && fiche.provenance[q.id]) delete fiche.provenance[q.id];
    var plein = Array.isArray(q.valeur)
      ? q.valeur.some(function (x) {
          return typeof x === "string" ? x.trim() : x && String(x.nom || x.texte || x.alt || "").trim();
        })
      : String(q.valeur || "").trim() !== "";
    if (plein && q.etat !== "saisi") q.etat = "saisi";
    if (!plein && q.etat === "saisi") q.etat = "a_demander";
    /* Le selecteur d'état est déjà dessiné : on le met à jour sans redessiner
       tout le formulaire, qui ferait perdre le curseur. */
    if (typeof document !== "undefined") {
      var entree = document.getElementById("q_" + q.id);
      var ligne = entree && entree.closest ? entree.closest(".q") : null;
      var sel = ligne ? ligne.querySelector(".etat-sel") : null;
      if (sel) {
        sel.value = q.etat;
        sel.setAttribute("data-etat", q.etat);
      }
    }
  }

  /* Ancien nom, gardé pour les appels existants. */
  function marquerPublic(q, fiche) {
    marquerSaisi(q, fiche);
  }

  function selecteurEtat(fiche, q, surChangement) {
    var s = el("select", { class: "etat-sel", "aria-label": "État de la question : " + q.question });
    Object.keys(F.ETATS).forEach(function (k) {
      s.appendChild(el("option", { value: k, text: F.ETATS[k] }));
    });
    s.value = q.etat;
    s.setAttribute("data-etat", q.etat);
    s.onchange = function () {
      q.etat = s.value;
      s.setAttribute("data-etat", q.etat);
      surChangement();
    };
    return s;
  }

  function champSimple(fiche, quest, surChangement) {
    var q = questionDe(fiche, quest.id);
    var entree;
    if (quest.saisie === "choix") {
      entree = el("select", { id: "q_" + quest.id });
      (quest.options || []).forEach(function (o) {
        entree.appendChild(el("option", { value: o[0], text: o[1] }));
      });
      entree.value = q.valeur || (quest.options && quest.options[0] && quest.options[0][0]) || "";
      entree.onchange = function () {
        q.valeur = entree.value;
        marquerPublic(q, fiche);
        surChangement();
      };
    } else if (quest.saisie === "case") {
      entree = el("input", { id: "q_" + quest.id, type: "checkbox" });
      entree.checked = (q.valeur || "") !== "";
      entree.onchange = function () {
        q.valeur = entree.checked ? "oui" : "";
        marquerPublic(q, fiche);
        surChangement();
      };
    } else if (quest.genre === "long") {
      entree = el("textarea", { id: "q_" + quest.id, maxlength: quest.max || 400 });
      entree.value = q.valeur || "";
      entree.oninput = function () {
        q.valeur = entree.value;
        marquerPublic(q, fiche);
        surChangement();
      };
    } else {
      entree = el("input", {
        id: "q_" + quest.id,
        type: quest.saisie === "tel" ? "tel" : quest.saisie === "email" ? "email" : "text",
        maxlength: quest.max || 80,
        placeholder: quest.saisie === "horaire" ? "8h–12h, 14h–18h, ou fermé" : "",
      });
      entree.value = q.valeur || "";
      entree.oninput = function () {
        q.valeur = entree.value;
        marquerPublic(q, fiche);
        surChangement();
      };
    }
    return entree;
  }

  function champListe(fiche, quest, surChangement) {
    var q = questionDe(fiche, quest.id);
    if (!Array.isArray(q.valeur)) q.valeur = [];
    var boite = el("div", { class: "liste-q" });
    var lignes = [];

    function ligne(i) {
      while (q.valeur.length <= i) q.valeur.push({});
      if (!q.valeur[i] || typeof q.valeur[i] !== "object") q.valeur[i] = {};
      var item = q.valeur[i];
      var row = el("div", { class: "lst" });
      var cols = el("div", { class: "cols" });
      row.appendChild(cols);
      (quest.champs || []).forEach(function (sous) {
        if (sous.genre === "case") {
          var lab = el("label", { class: "check" });
          var c = el("input", { type: "radio", name: "elue_" + quest.id, value: String(i) });
          c.checked = !!item.elue;
          c.onchange = function () {
            q.valeur.forEach(function (x, j) {
              if (x && typeof x === "object") x.elue = j === i;
            });
            surChangement();
          };
          lab.appendChild(c);
          lab.appendChild(document.createTextNode(" " + sous.nom));
          cols.appendChild(lab);
          return;
        }
        var inp = el("input", {
          type: "text",
          maxlength: sous.max || 60,
          placeholder: sous.nom,
          "aria-label": sous.nom + " " + (i + 1),
        });
        var cle = sous.cle;
        inp.value = item[cle] || "";
        inp.oninput = function () {
          item[cle] = inp.value;
          marquerPublic(q, fiche);
          surChangement();
        };
        cols.appendChild(inp);
      });
      var del = el("button", { type: "button", class: "del", title: "Effacer cette ligne" }, [document.createTextNode("×")]);
      del.onclick = function () {
        q.valeur[i] = {};
        surChangement();
        remplir();
      };
      row.appendChild(del);
      return row;
    }

    function remplir() {
      boite.innerHTML = "";
      lignes = [];
      for (var i = 0; i < quest.max; i++) {
        var r = ligne(i);
        lignes.push(r);
        boite.appendChild(r);
      }
    }

    remplir();
    return boite;
  }

  function champListeSimple(fiche, quest, surChangement) {
    var q = questionDe(fiche, quest.id);
    if (!Array.isArray(q.valeur)) q.valeur = [];
    var boite = el("div", { class: "liste-simple" });
    for (var i = 0; i < quest.max; i++) {
      (function (i) {
        var inp = el("input", {
          type: "text",
          maxlength: quest.maxItem || 40,
          placeholder: "Commune " + (i + 1),
          "aria-label": quest.question + " " + (i + 1),
        });
        inp.value = q.valeur[i] || "";
        inp.oninput = function () {
          q.valeur[i] = inp.value;
          marquerPublic(q, fiche);
          surChangement();
        };
        boite.appendChild(inp);
      })(i);
    }
    return boite;
  }

  /* Construit tous les groupes dans l'ordre du modèle. */
  function construire(options) {
    var fiche = options.fiche;
    var hote = options.hote;
    var surChangement = options.surChangement || function () {};
    var surPhotos = options.surPhotos || {};
    var refs = {};

    hote.innerHTML = "";

    fiche.groupes.forEach(function (g) {
      var modele = F.GROUPES.filter(function (m) {
        return m.id === g.id;
      })[0];
      var fs = el("fieldset");
      fs.appendChild(el("legend", { text: g.titre }));
      fs.appendChild(el("p", { class: "hint", text: (modele ? modele.quand : "") + (modele ? " — " + modele.aide : "") }));

      g.questions.forEach(function (q) {
        var quest = F.question(q.id);
        if (!quest) return;
        var box = el("div", { class: "q" });
        var tete = el("div", { class: "q-tete" });
        tete.appendChild(el("label", { text: quest.question, for: "q_" + q.id }));
        tete.appendChild(selecteurEtat(fiche, q, surChangement));
        box.appendChild(tete);

        if (quest.saisie === "photos") {
          var zone = el("div", { class: "photos-q" });
          zone.id = "photos";
          var input = el("input", { type: "file", id: "fichiers", accept: "image/*", multiple: "multiple", style: "display:none" });
          var bouton = el("button", { type: "button", class: "depot", id: "addPhoto" });
          bouton.appendChild(el("span", { class: "depot-t", text: "Ajouter les photos du commerce" }));
          bouton.appendChild(el("span", { class: "depot-d", text: "Cliquez ici, ou glissez les photos. Six vont sur la page ; les autres restent dans la fiche." }));
          box.appendChild(zone);
          box.appendChild(input);
          box.appendChild(bouton);
          box.appendChild(
            el("p", {
              class: "hint",
              text: "Six photos au plus. Chaque photo a un rôle que vous choisissez : façade, intérieur, produit ou prestation, équipe, détail, avant/après. Une photo sans rôle est « à classer » : elle s'affiche quand même, après les autres. L'ordre se change avec les flèches : la façade passe en premier, puis les rôles dans leur ordre. Deux photos sur le même rôle ne cassent rien : la première est utilisée. La première photo est produite en 1 600 px, les autres en 900 px, en WebP quand c'est plus léger. 20 Mo au plus par fichier.",
            })
          );
          refs.photos = { zone: zone, input: input, bouton: bouton };
        } else if (quest.saisie === "liste") {
          box.appendChild(champListe(fiche, quest, surChangement));
        } else if (quest.saisie === "liste-simple") {
          box.appendChild(champListeSimple(fiche, quest, surChangement));
        } else {
          box.appendChild(champSimple(fiche, quest, surChangement));
        }
        /* La provenance d'une valeur pré-remplie se lit sous le champ, jamais
           ailleurs : source, date, et le bouton qui confirme. */
        box.appendChild(el("p", { class: "prov-l", "data-prov": q.id }));
        fs.appendChild(box);
      });

      if (refs.photos && g.id === "photos") {
        refs.photos.input.addEventListener("change", function (e) {
          if (surPhotos.ajouterFichiers) surPhotos.ajouterFichiers(e.target.files);
          e.target.value = "";
        });
        refs.photos.bouton.onclick = function () {
          if (surPhotos.ouvrir) surPhotos.ouvrir();
        };
        ["dragenter", "dragover"].forEach(function (nom) {
          refs.photos.bouton.addEventListener(nom, function (e) {
            e.preventDefault();
            refs.photos.bouton.classList.add("sur");
          });
        });
        ["dragleave", "dragend", "drop"].forEach(function (nom) {
          refs.photos.bouton.addEventListener(nom, function (e) {
            e.preventDefault();
            refs.photos.bouton.classList.remove("sur");
          });
        });
        refs.photos.bouton.addEventListener("drop", function (e) {
          var liste = e.dataTransfer && e.dataTransfer.files;
          if (liste && liste.length && surPhotos.ajouterFichiers) surPhotos.ajouterFichiers(liste);
        });
      }

      hote.appendChild(fs);
    });

    return refs;
  }

  /* Remplit les lignes de provenance : « public, à confirmer — source, date ».
     Appelée à chaque rendu ; une ligne sans provenance reste masquée. */
  function majProvenances(fiche, hote, surConfirmer) {
    if (!hote) return;
    var lignes = hote.querySelectorAll("[data-prov]");
    for (var i = 0; i < lignes.length; i++) {
      (function (ligne) {
        var id = ligne.getAttribute("data-prov");
        var p = fiche && fiche.provenance ? fiche.provenance[id] : null;
        ligne.innerHTML = "";
        if (!p) {
          ligne.style.display = "none";
          return;
        }
        /* La classe seule ne suffit pas : la ligne est cachée par défaut en CSS. */
        ligne.style.display = "block";
        ligne.className = "prov-l" + (p.etat === "confirme" ? " prov-ok" : "");
        ligne.appendChild(
          document.createTextNode(
            (p.etat === "confirme" ? "public et confirmé — " : "public, à confirmer — ") + p.source + ", " + p.date
          )
        );
        if (p.etat !== "confirme") {
          var b = document.createElement("button");
          b.type = "button";
          b.className = "prov-b";
          b.textContent = "Confirmer";
          b.setAttribute("aria-label", "Confirmer la valeur proposée pour " + id);
          b.onclick = function () {
            if (surConfirmer) surConfirmer(id);
          };
          ligne.appendChild(b);
        }
      })(lignes[i]);
    }
  }

  root.MontajFormulaire = { construire: construire, questionDe: questionDe, majProvenances: majProvenances };
})(typeof globalThis !== "undefined" ? globalThis : this);
