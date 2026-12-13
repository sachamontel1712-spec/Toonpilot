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

  function marquerPublic(q) {
    var plein = Array.isArray(q.valeur)
      ? q.valeur.some(function (x) {
          return typeof x === "string" ? x.trim() : x && String(x.nom || x.texte || x.alt || "").trim();
        })
      : String(q.valeur || "").trim() !== "";
    if (plein && q.etat !== "public_sur") q.etat = "public_sur";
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
        marquerPublic(q);
        surChangement();
      };
    } else if (quest.saisie === "case") {
      entree = el("input", { id: "q_" + quest.id, type: "checkbox" });
      entree.checked = (q.valeur || "") !== "";
      entree.onchange = function () {
        q.valeur = entree.checked ? "oui" : "";
        marquerPublic(q);
        surChangement();
      };
    } else if (quest.genre === "long") {
      entree = el("textarea", { id: "q_" + quest.id, maxlength: quest.max || 400 });
      entree.value = q.valeur || "";
      entree.oninput = function () {
        q.valeur = entree.value;
        marquerPublic(q);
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
        marquerPublic(q);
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
          marquerPublic(q);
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
          marquerPublic(q);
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
          bouton.appendChild(el("span", { class: "depot-d", text: "Cliquez ici, ou glissez les photos. 6 au plus." }));
          box.appendChild(zone);
          box.appendChild(input);
          box.appendChild(bouton);
          box.appendChild(
            el("p", {
              class: "hint",
              text: "Chaque photo est réduite à 1 200 px dans le navigateur. Sans description, elle n'entre pas dans la page.",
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

  root.MontajFormulaire = { construire: construire, questionDe: questionDe };
})(typeof globalThis !== "undefined" ? globalThis : this);
