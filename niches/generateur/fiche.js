/*
 * La fiche du commerçant — Montaj / outil « Niches ».
 *
 * Un seul document porte tout ce que le site affichera. Il est organisé dans
 * l'ordre d'un rendez-vous téléphonique, et chaque question porte son état :
 *
 *   public_sur   trouvé, vérifié, ou répondu par le commerçant : la valeur sert
 *   a_demander   il faut la demander : la valeur NE sert PAS, même si une
 *                ancienne saisie traîne dans le fichier
 *   manquant     personne ne l'a : la valeur ne sert pas non plus
 *
 * Règle absolue : rien n'est inventé. Une question sans état « public_sur » ne
 * sort jamais dans la page. Le contrôle le vérifie sur une fiche vide.
 *
 * Ce fichier ne dépend de rien. Il sert dans le navigateur (global
 * MontajFiche) et dans Bun (module.exports), comme palette.js et moteur.js.
 */
(function (root) {
  "use strict";

  var ETATS = {
    public_sur: "Public et sûr",
    saisi: "Saisi par toi",
    a_demander: "À demander",
    manquant: "Manquant",
    /* Deux marques d'appel : la question ne bloque pas, elle revient après. */
    ne_sait_pas: "Il ne sait pas",
    a_rappeler: "À rappeler",
  };

  /* Deux états ouvrent la porte de la page : la valeur publique confirmée, et
     la valeur que Sacha a tapée lui-même. */
  var REPONDU = { public_sur: true, saisi: true };

  var METIERS = [
    ["boulanger", "Boulanger / restaurateur"],
    ["artisan", "Artisan du bâtiment"],
    ["coiffeur", "Coiffeur / esthéticienne"],
    ["association", "Association"],
    ["coach", "Coach / professeur"],
  ];

  /* Une question de liste porte des sous-champs. Le nombre est plafonné : une
     page de commerce local n'a pas besoin de vingt prestations. */
  var GROUPES = [
    {
      id: "identite",
      titre: "Identité du commerce",
      quand: "Avant l'appel, avec des sources publiques",
      aide: "Ce qui se voit déjà en ligne. À vérifier, jamais à supposer.",
      questions: [
        {
          id: "nom",
          question: "Nom exact du commerce",
          aide: "Déjà connu : on ne le demande pas au téléphone. À vérifier en ligne.",
          genre: "texte",
          max: 80,
          champ: "nom",
          defaut: "public_sur",
          feuille: false,
          pour: "titre de page, en-tête, pied de page, données de commerce",
        },
        {
          id: "metier",
          question: "Activité principale",
          aide: "Déjà connue (boulangerie, restaurant, artisan…). On ne la demande pas.",
          genre: "choix",
          options: METIERS,
          champ: "metier",
          defaut: "public_sur",
          feuille: false,
          pour: "titre, premier titre, mise en page",
        },
        {
          id: "ville",
          question: "Dans quelle commune se trouve le commerce ?",
          aide: "La commune du local, pas celle du siège.",
          genre: "texte",
          max: 46,
          champ: "ville",
          pour: "titre de page, premier titre, données de commerce",
        },
        {
          id: "accroche",
          question: "En une phrase, que fait le commerce ?",
          aide: "Déjà connue : on ne pose pas la question dont on a la réponse.",
          genre: "texte",
          max: 160,
          champ: "accroche",
          defaut: "public_sur",
          feuille: false,
          pour: "phrase sous le premier titre",
        },
        {
          id: "activite",
          question: "Que fait l'entreprise, en une phrase ?",
          court: "Activité de l'entreprise — visible sur le site",
          aide:
            "Ce que l'entreprise fait vraiment, au registre. Visible sur le site : cette phrase entre dans la description de la page. Une seule phrase courte.",
          genre: "texte",
          max: 120,
          champ: "activite",
          feuille: true,
          pour: "description de page : la phrase du site, jamais dans le corps",
        },
        {
          id: "specialite",
          question: "Qu'est-ce qui vous distingue d'un autre commerce du même métier ?",
          court: "Spécialité",
          aide: "Une phrase courte, avec les mots du commerçant. Ce qui se voit, se goûte ou se mesure : la matière, la méthode, le délai, le geste.",
          genre: "texte",
          max: 120,
          champ: "specialite",
          feuille: false,
          pour: "description de page, accroche, ligne sous le titre"
        },
        {
          id: "presentation",
          question: "Trois phrases pour présenter le commerce et la personne.",
          court: "Présentation (3 phrases)",
          aide: "Depuis quand, pour qui, ce qui distingue. Le client dicte.",
          genre: "long",
          max: 400,
          champ: "presentation",
          pour: "section « Qui je suis »",
        },
      ],
    },
    {
      id: "contact",
      titre: "Contact et accès",
      quand: "Avant l'appel, puis confirmation",
      aide: "Un numéro faux coûte une vente. On le fait confirmer à voix haute.",
      questions: [
        {
          id: "telephone",
          question: "Quel numéro doit-on appeler ?",
          court: "Téléphone",
          aide: "Celui qui sonne vraiment, pas le numéro du répondeur.",
          genre: "tel",
          max: 24,
          champ: "telephone",
          pour: "bouton d'appel, bande d'appel, contact, données de commerce",
        },
        {
          id: "email",
          question: "Quelle adresse e-mail pour les demandes ?",
          court: "E-mail",
          aide: "Une adresse lue souvent. Facultatif.",
          genre: "email",
          max: 80,
          champ: "email",
          pour: "contact, données de commerce",
        },
        {
          id: "interlocuteur",
          question: "Qui décroche ?",
          court: "Qui décroche",
          aide: "Le prénom de la personne au bout du fil.",
          genre: "texte",
          max: 40,
          champ: "interlocuteur",
          pour: "rien dans la page : pour rappeler la bonne personne",
        },
        {
          id: "rdv_jour",
          question: "Quel jour pour le rendez-vous ?",
          court: "Jour du rendez-vous",
          aide: "Le jour où tu passes au commerce.",
          genre: "texte",
          max: 30,
          champ: "rdvJour",
          pour: "rien dans la page",
        },
        {
          id: "rdv_heure",
          question: "Quelle heure pour le rendez-vous ?",
          court: "Heure du rendez-vous",
          aide: "Une heure précise, pas « vers midi ».",
          genre: "texte",
          max: 12,
          champ: "rdvHeure",
          pour: "rien dans la page",
        },
        {
          id: "adresse",
          question: "Quelle est l'adresse du local ?",
          court: "Adresse du local",
          aide: "Numéro et rue, comme sur la boîte aux lettres.",
          genre: "texte",
          max: 80,
          champ: "adresse",
          pour: "contact, itinéraire, données de commerce",
        },
        {
          id: "codePostal",
          question: "Quel code postal ?",
          court: "Code postal",
          aide: "Cinq chiffres.",
          genre: "texte",
          max: 8,
          champ: "codePostal",
          pour: "contact, itinéraire",
        },
        {
          id: "domaine",
          question: "Quelle adresse pour le site ?",
          court: "Adresse du site",
          aide: "Le domaine du commerce, ou une adresse libre. Facultatif.",
          genre: "texte",
          max: 80,
          champ: "domaine",
          pour: "plan de site, robots.txt, données de commerce",
        },
      ],
    },
    {
      id: "horaires",
      titre: "Horaires",
      quand: "À demander pendant le rendez-vous",
      aide: "Un horaire faux fait perdre un client qui trouve porte close.",
      questions: [
        { id: "hlundi", question: "Lundi", genre: "horaire", max: 40, champ: "horaires", jour: "lundi", pour: "premier écran, tableau des horaires, questions" },
        { id: "hmardi", question: "Mardi", genre: "horaire", max: 40, champ: "horaires", jour: "mardi", pour: "premier écran, tableau des horaires, questions" },
        { id: "hmercredi", question: "Mercredi", genre: "horaire", max: 40, champ: "horaires", jour: "mercredi", pour: "premier écran, tableau des horaires, questions" },
        { id: "hjeudi", question: "Jeudi", genre: "horaire", max: 40, champ: "horaires", jour: "jeudi", pour: "premier écran, tableau des horaires, questions" },
        { id: "hvendredi", question: "Vendredi", genre: "horaire", max: 40, champ: "horaires", jour: "vendredi", pour: "premier écran, tableau des horaires, questions" },
        { id: "hsamedi", question: "Samedi", genre: "horaire", max: 40, champ: "horaires", jour: "samedi", pour: "premier écran, tableau des horaires, questions" },
        { id: "hdimanche", question: "Dimanche", genre: "horaire", max: 40, champ: "horaires", jour: "dimanche", pour: "premier écran, tableau des horaires, questions" },
      ],
    },
    {
      id: "prestations",
      titre: "Prestations et prix",
      quand: "À demander pendant le rendez-vous",
      aide: "Six au plus. Un prix se donne à l'euro près ou pas du tout.",
      questions: [
        {
          id: "services",
          question: "Quelles prestations propose le commerce, et à quel prix ?",
          court: "Prestations et prix",
          aide: "Nom, description courte, prix. Le prix est facultatif.",
          genre: "liste",
          max: 6,
          champ: "services",
          pour: "section prestations, premier écran",
        },
        {
          id: "produits",
          question: "Quels produits peut-on commander ?",
          court: "Produits à commander",
          aide:
            "Douze produits au plus. Nom, prix TTC obligatoire, description courte. « Disponible » décoché = épuisé. « Sur commande » = préparé à la demande. Visible sur le site, dans la page Produits.",
          genre: "liste",
          max: 12,
          champ: "produits",
          pour: "page produits.html, liée au menu",
        },
      ],
    },
    {
      id: "formules",
      titre: "Formules",
      quand: "À demander pendant le rendez-vous",
      aide: "Trois paliers au plus, une seule mise en avant. Facultatif.",
      questions: [
        {
          id: "formules",
          question: "Y a-t-il des formules ou des forfaits ?",
          court: "Formules et forfaits",
          aide: "Un nom, un prix, ce qui est compris. Une seule formule en avant.",
          genre: "liste",
          max: 3,
          champ: "formules",
          pour: "section formules",
        },
      ],
    },
    {
      id: "paiement",
      titre: "Paiement",
      quand: "À demander pendant le rendez-vous",
      aide: "Beaucoup de clients demandent avant de venir.",
      questions: [
        {
          id: "paiements",
          question: "Quels moyens de paiement sont acceptés ?",
          court: "Moyens de paiement",
          aide: "Carte, espèces, chèque, virement, titres restaurant.",
          genre: "texte",
          max: 118,
          champ: "paiements",
          pour: "contact, questions fréquentes",
        },
      ],
    },
    {
      id: "services_en_plus",
      titre: "Services en plus",
      quand: "Pendant le rendez-vous, en une phrase chacun",
      aide: "On note seulement ce que le commerce a déjà, ou pas. Rien ne se construit ici, et rien ne part sur le site.",
      horsSite: true,
      questions: [
        {
          id: "svc_reservation",
          question: "Prend-il des réservations ?",
          aide: "Oui, non, ou seulement le soir. Une phrase suffit.",
          genre: "texte",
          max: 80,
          horsSite: true,
          pour: "note interne : petit outil de réservations à étudier plus tard",
        },
        {
          id: "svc_emporter",
          question: "Fait-il de la commande à emporter ?",
          aide: "À emporter, ou sur place seulement.",
          genre: "texte",
          max: 80,
          horsSite: true,
          pour: "note interne, pas sur le site",
        },
        {
          id: "svc_click",
          question: "Propose-t-il le click and collect ?",
          aide: "Commander en ligne et venir chercher.",
          genre: "texte",
          max: 80,
          horsSite: true,
          pour: "note interne, pas sur le site",
        },
        {
          id: "svc_fidelite",
          question: "A-t-il une carte de fidélité ?",
          aide: "Papier, application, ou aucune.",
          genre: "texte",
          max: 80,
          horsSite: true,
          pour: "note interne, pas sur le site",
        },
        {
          id: "svc_rdv",
          question: "Prend-il les rendez-vous lui-même ?",
          aide: "Par téléphone, par agenda en ligne, ou sans rendez-vous.",
          genre: "texte",
          max: 80,
          horsSite: true,
          pour: "note interne, pas sur le site",
        },
      ],
    },
    {
      id: "vente_en_ligne",
      titre: "Vente en ligne",
      quand: "Pendant le rendez-vous",
      aide:
        "Si le commerce ne vend rien en ligne, la page dit « aucune vente en ligne » et les conditions générales de vente n'existent pas. Si la réponse est oui, elles deviennent une page du site. Modèle de départ à relire par le commerçant, ne tient pas lieu de conseil juridique.",
      questions: [
        {
          id: "v_vente",
          question: "Le commerce vend-il en ligne ?",
          court: "Vente en ligne",
          genre: "choix",
          options: [["", "À poser"], ["non", "Non"], ["oui", "Oui"]],
          champ: "vente",
          cle: "enLigne",
          pour: "décide si une page CGV existe",
        },
        {
          id: "v_clients",
          question: "À qui vend-il en ligne ?",
          court: "Clients",
          genre: "choix",
          options: [["", "À poser"], ["particuliers", "Particuliers"], ["professionnels", "Professionnels"], ["les deux", "Les deux"]],
          champ: "vente",
          cle: "clients",
          pour: "conditions générales de vente",
        },
        {
          id: "v_livraison",
          question: "Le client est-il livré, ou vient-il chercher ?",
          court: "Livraison ou retrait",
          genre: "choix",
          options: [["", "À poser"], ["livraison", "Livraison"], ["retrait", "Retrait sur place"], ["les deux", "Les deux"]],
          champ: "vente",
          cle: "livraison",
          pour: "conditions générales de vente",
        },
        {
          id: "v_frais",
          question: "Frais et délai annoncés (livraison ou retrait)",
          court: "Frais et délai",
          genre: "texte",
          max: 80,
          champ: "vente",
          cle: "frais",
          pour: "conditions générales de vente",
        },
        {
          id: "v_retractation",
          question: "Droit de rétractation de 14 jours",
          court: "Rétractation 14 jours",
          genre: "case",
          champ: "vente",
          cle: "retractation",
          pour: "conditions générales de vente",
        },
        {
          id: "v_retractationComment",
          question: "Comment le client exerce-t-il ce droit ?",
          court: "Comment exercer",
          genre: "texte",
          max: 160,
          champ: "vente",
          cle: "retractationComment",
          pour: "conditions générales de vente",
        },
        {
          id: "v_mediateur",
          question: "Quel médiateur de la consommation est inscrit ?",
          court: "Médiateur",
          genre: "texte",
          max: 100,
          champ: "vente",
          cle: "mediateur",
          pour: "conditions générales de vente",
        },
        {
          id: "v_mediateurContact",
          question: "Coordonnées du médiateur",
          court: "Contact médiateur",
          genre: "texte",
          max: 120,
          champ: "vente",
          cle: "mediateurContact",
          pour: "conditions générales de vente",
        },
        {
          id: "v_paiement",
          question: "Quels moyens de paiement en ligne ?",
          court: "Paiement en ligne",
          genre: "texte",
          max: 80,
          champ: "vente",
          cle: "paiement",
          pour: "conditions générales de vente",
        },
      ],
    },
    {
      id: "etapes",
      titre: "Comment ça se passe",
      quand: "À demander pendant le rendez-vous",
      aide: "Trois étapes, dans les mots du commerçant. C'est ce qui rassure.",
      questions: [
        { id: "etape1", question: "Première étape, quand un client appelle", genre: "texte", max: 118, champ: "etapes", pour: "section comment ça se passe" },
        { id: "etape2", question: "Deuxième étape", genre: "texte", max: 118, champ: "etapes", pour: "section comment ça se passe" },
        { id: "etape3", question: "Troisième étape", genre: "texte", max: 118, champ: "etapes", pour: "section comment ça se passe" },
      ],
    },
    {
      id: "photos",
      titre: "Photos",
      quand: "À demander, puis fournies par le commerçant",
      aide: "Les photos viennent du commerçant, jamais d'ailleurs. Une description par photo.",
      questions: [
        {
          id: "photos",
          question: "Quelles photos le commerce peut-il fournir ?",
          court: "Photos à demander",
          aide: "Devanture, produits, atelier. Une description écrite par lui.",
          genre: "photos",
          max: 6,
          champ: "photos",
          exemples: [
            ["Restaurant", "plats, salle, terrasse"],
            ["Boulangerie", "vitrine, pains, pâtisseries"],
            ["Artisan", "chantiers ou réalisations, atelier"],
            ["Coiffeur", "salon, réalisations"],
          ],
          pour: "section photos",
        },
      ],
    },
    {
      id: "avis",
      titre: "Avis",
      quand: "À demander pendant le rendez-vous",
      aide: "Deux avis au plus, avec un prénom et une date. Jamais recopiés d'un autre site.",
      questions: [
        {
          id: "avis",
          question: "Quels avis des clients peut-on citer ?",
          court: "Avis citables",
          aide: "Une citation reçue par le commerçant, avec prénom et date.",
          genre: "liste",
          max: 2,
          champ: "avis",
          pour: "section avis",
        },
      ],
    },
    {
      id: "zone",
      titre: "Zone d'intervention",
      quand: "À demander pendant le rendez-vous",
      aide: "Utile pour un artisan ou un service qui se déplace.",
      questions: [
        {
          id: "zone",
          question: "Dans quelles communes le commerce intervient-il ?",
          court: "Communes desservies",
          aide: "Quatre communes suffisent. Une par ligne.",
          genre: "liste-simple",
          max: 6,
          maxItem: 40,
          champ: "zone",
          pour: "contact, données de commerce",
        },
      ],
    },
    {
      id: "mentions",
      titre: "Mentions légales",
      quand: "À demander pendant le rendez-vous",
      aide: "Sans ces réponses, la page affiche « À COMPLÉTER ». Aucun nom n'est inventé.",
      questions: [
        { id: "m_editeur", question: "Raison sociale de l'éditeur", court: "Raison sociale", genre: "texte", max: 80, champ: "mentions", cle: "editeur", pour: "mentions légales" },
        { id: "m_forme", question: "Forme juridique et capital", court: "Forme et capital", genre: "texte", max: 60, champ: "mentions", cle: "forme", pour: "mentions légales" },
        { id: "m_siret", question: "Numéro SIRET", court: "SIRET", genre: "texte", max: 24, champ: "mentions", cle: "siret", pour: "mentions légales" },
        { id: "m_rcs", question: "Numéro d'immatriculation au RCS ou SIREN", court: "RCS ou SIREN", genre: "texte", max: 40, champ: "mentions", cle: "rcs", pour: "mentions légales" },
        { id: "m_dispense", question: "Dispensé d'immatriculation (micro-entrepreneur)", court: "Dispense d'immatriculation", genre: "case", champ: "mentions", cle: "dispense", pour: "mentions légales" },
        { id: "m_tva", question: "Numéro de TVA intracommunautaire", court: "TVA", genre: "texte", max: 30, champ: "mentions", cle: "tva", pour: "mentions légales" },
        { id: "m_nonAssujetti", question: "Non assujetti à la TVA", court: "Non assujetti à la TVA", genre: "case", champ: "mentions", cle: "nonAssujetti", pour: "mentions légales" },
        { id: "m_exploitantNom", question: "Nom de l'exploitant", court: "Nom de l'exploitant", genre: "texte", max: 60, champ: "mentions", cle: "exploitantNom", pour: "mentions légales" },
        { id: "m_exploitantPrenom", question: "Prénom de l'exploitant", court: "Prénom", genre: "texte", max: 60, champ: "mentions", cle: "exploitantPrenom", pour: "mentions légales" },
        { id: "m_ei", question: "Entrepreneur individuel (mention EI)", court: "Entrepreneur individuel (EI)", genre: "case", champ: "mentions", cle: "ei", pour: "mentions légales" },
        { id: "m_siege", question: "Adresse du siège", court: "Siège", genre: "texte", max: 120, champ: "mentions", cle: "siege", pour: "mentions légales" },
        { id: "m_directeur", question: "Responsable de la publication", court: "Responsable de publication", genre: "texte", max: 60, champ: "mentions", cle: "directeur", pour: "mentions légales" },
        { id: "m_duree", question: "Durée de conservation des échanges", court: "Durée de conservation", genre: "texte", max: 80, champ: "mentions", cle: "duree", pour: "mentions légales et page des données" },
        /* Le commerçant décide. o2switch est une proposition, pas une obligation ;
           « autre » ouvre les trois champs libres qui suivent. */
        { id: "m_hebergeurChoix", question: "Hébergeur prévu pour le site", court: "Hébergeur prévu", genre: "choix", options: [["o2switch", "o2switch Grow"], ["Infomaniak", "Infomaniak"], ["Cloudflare Pages", "Cloudflare Pages"], ["autre", "Autre (à préciser)"]], propose: "o2switch", feuille: false, champ: "mentions", cle: "hebergeurChoix", pour: "proposition de départ ; le commerçant décide" },
        { id: "m_hebergeur", question: "Nom ou dénomination de l'hébergeur", court: "Hébergeur", genre: "texte", max: 60, champ: "mentions", cle: "hebergeur", pour: "mentions légales" },
        { id: "m_hebergeurAdresse", question: "Adresse de l'hébergeur", court: "Adresse hébergeur", genre: "texte", max: 120, champ: "mentions", cle: "hebergeurAdresse", pour: "mentions légales" },
        { id: "m_hebergeurTel", question: "Téléphone de l'hébergeur", court: "Téléphone hébergeur", genre: "texte", max: 30, champ: "mentions", cle: "hebergeurTel", pour: "mentions légales" },
      ],
    },
  ];

  /* Genres lisibles par l'app et par le generateur : court, long, liste.
     `saisie` dit quel champ dessiner ; `champs` decrit les sous-champs d'une
     liste. Un nom lisible accompagne chaque sous-champ : l'app n'a pas a
     traduire un identifiant technique. */
  var GENRES = ["court", "long", "liste"];

  var CHAMPS = {
    services: [
      { cle: "nom", nom: "Nom de la prestation", genre: "court", max: 60 },
      { cle: "prix", nom: "Prix", genre: "court", max: 24 },
      { cle: "description", nom: "Détail", genre: "long", max: 118 },
    ],
    formules: [
      { cle: "nom", nom: "Nom de la formule", genre: "court", max: 40 },
      { cle: "prix", nom: "Prix", genre: "court", max: 24 },
      { cle: "detail", nom: "Ce qui est compris", genre: "long", max: 118 },
      { cle: "elue", nom: "Mise en avant", genre: "case" },
    ],
    avis: [
      { cle: "texte", nom: "Citation", genre: "long", max: 200 },
      { cle: "nom", nom: "Prénom", genre: "court", max: 40 },
      { cle: "date", nom: "Date", genre: "court", max: 20 },
    ],
    zone: [{ cle: "nom", nom: "Commune", genre: "court", max: 60 }],
    /* Un produit : un nom, un prix TTC obligatoire, une phrase, et deux cases.
       Pas de photo pour l'instant : la photo d'un produit n'est pas branchée. */
    produits: [
      { cle: "nom", nom: "Nom du produit", genre: "court", max: 60 },
      { cle: "prix", nom: "Prix TTC", genre: "court", max: 24 },
      { cle: "description", nom: "Description courte", genre: "long", max: 160 },
      { cle: "disponible", nom: "Disponible", genre: "case" },
      { cle: "surCommande", nom: "Sur commande", genre: "case" },
    ],
    /* Une photo = un fichier du commerce + une description. Jamais une image
       reprise d'un autre site, jamais une image generique inventee. */
    photos: [
      { cle: "src", nom: "Fichier de la photo", genre: "fichier" },
      { cle: "alt", nom: "Ce qu'on voit", genre: "court", max: 118 },
      { cle: "metier", nom: "Métier concerné", genre: "court", max: 40 },
    ],
  };

  GROUPES.forEach(function (g) {
    g.questions.forEach(function (q) {
      var ancien = q.genre;
      if (ancien === "photos") {
        q.genre = "liste";
        q.saisie = "photos";
        q.champs = CHAMPS.photos;
      } else if (ancien === "liste-simple") {
        q.genre = "liste";
        q.saisie = "liste-simple";
        q.champs = CHAMPS[q.id] || CHAMPS.zone;
      } else if (ancien === "liste") {
        q.genre = "liste";
        q.saisie = "liste";
        q.champs = CHAMPS[q.id];
      } else if (ancien === "long") {
        q.genre = "long";
        q.saisie = "texte";
      } else if (ancien === "choix") {
        q.genre = "court";
        q.saisie = "choix";
      } else if (ancien === "case") {
        q.genre = "court";
        q.saisie = "case";
      } else if (ancien === "horaire") {
        q.genre = "court";
        q.saisie = "horaire";
      } else {
        q.genre = "court";
        q.saisie = "texte";
      }
      delete q.sous;
    });
  });

  function question(id) {
    for (var g = 0; g < GROUPES.length; g++) {
      var qs = GROUPES[g].questions;
      for (var i = 0; i < qs.length; i++) if (qs[i].id === id) return qs[i];
    }
    return null;
  }

  function toutes() {
    var out = [];
    GROUPES.forEach(function (g) {
      g.questions.forEach(function (q) {
        out.push({ groupe: g, question: q });
      });
    });
    return out;
  }

  /* Une fiche vide : toutes les questions « à demander », aucune valeur. */
  /* Le fichier ecrit reprend la source a l'identique : l'app ne devine rien.
     Chaque question garde son genre, sa saisie, ses sous-champs, son drapeau
     horsSite, ses options, sa limite, son etat par defaut et sa presence sur
     la feuille. Chaque groupe garde son quand et son aide. */
  var CLES_QUESTION = ["genre", "saisie", "horsSite", "options", "max", "defaut", "feuille", "court", "propose", "aide"];

  function metaQuestion(q) {
    var o = { horsSite: q.horsSite === true, defaut: q.defaut || "a_demander" };
    CLES_QUESTION.forEach(function (k) {
      if (q[k] !== undefined && k !== "horsSite" && k !== "defaut") o[k] = q[k];
    });
    if (q.champs) {
      o.champs = q.champs.map(function (c) {
        var champ = { cle: c.cle, nom: c.nom, genre: c.genre };
        if (c.max !== undefined) champ.max = c.max;
        return champ;
      });
    }
    return o;
  }

  function vide() {
    var f = { version: 1, etats: ETATS, groupes: [] };
    GROUPES.forEach(function (g) {
      var groupe = { id: g.id, titre: g.titre, quand: g.quand, aide: g.aide, horsSite: g.horsSite === true };
      groupe.questions = g.questions.map(function (q) {
        var o = { id: q.id, question: q.question };
        Object.assign(o, metaQuestion(q));
        o.etat = q.defaut || "a_demander";
        o.valeur = q.genre === "liste" ? [] : q.propose || "";
        return o;
      });
      f.groupes.push(groupe);
    });
    return f;
  }

  function valeur(f, id) {
    if (!f || !f.groupes) return "";
    for (var g = 0; g < f.groupes.length; g++) {
      var qs = f.groupes[g].questions || [];
      for (var i = 0; i < qs.length; i++) {
        if (qs[i].id === id) {
          /* Seuls « public_sur » et « saisi » ouvrent la porte. Une valeur qui
             traîne avec l'état « à demander » ne sert jamais. */
          if (!REPONDU[qs[i].etat]) return "";
          return qs[i].valeur == null ? "" : qs[i].valeur;
        }
      }
    }
    return "";
  }

  function texte(f, id) {
    var v = valeur(f, id);
    return typeof v === "string" ? v.trim() : "";
  }

  function liste(f, id) {
    var v = valeur(f, id);
    if (!Array.isArray(v)) return [];
    return v.filter(function (x) {
      if (typeof x === "string") return x.trim() !== "";
      if (!x) return false;
      return Object.keys(x).some(function (k) {
        return k !== "elue" && String(x[k] || "").trim() !== "";
      });
    });
  }

  /* Fiche groupée -> objet plat attendu par le moteur. */
  function depuisFiche(f) {
    var o = {
      nom: texte(f, "nom"),
      metier: texte(f, "metier"),
      ville: texte(f, "ville"),
      accroche: texte(f, "accroche"),
      activite: texte(f, "activite"),
      specialite: texte(f, "specialite"),
      presentation: texte(f, "presentation"),
      telephone: texte(f, "telephone"),
      email: texte(f, "email"),
      adresse: texte(f, "adresse"),
      codePostal: texte(f, "codePostal"),
      domaine: texte(f, "domaine"),
      paiements: texte(f, "paiements"),
      services: liste(f, "services").slice(0, 6),
      formules: liste(f, "formules").slice(0, 3),
      avis: liste(f, "avis").slice(0, 2),
      zone: liste(f, "zone").slice(0, 6),
      photos: liste(f, "photos").slice(0, 6),
      /* Tous les produits passent : le moteur publie les douze premiers et
         refuse le treizième avec un message, au lieu de le tronquer en silence. */
      produits: liste(f, "produits"),
      etapes: ["etape1", "etape2", "etape3"].map(function (id) { return texte(f, id); }),
      horaires: {},
      mentions: {},
    };
    ["lundi", "mardi", "mercredi", "jeudi", "vendredi", "samedi", "dimanche"].forEach(function (j) {
      o.horaires[j] = texte(f, "h" + j);
    });
    var cles = {
      m_editeur: "editeur",
      m_forme: "forme",
      m_siret: "siret",
      m_rcs: "rcs",
      m_tva: "tva",
      m_exploitantNom: "exploitantNom",
      m_exploitantPrenom: "exploitantPrenom",
      m_siege: "siege",
      m_directeur: "directeur",
      m_duree: "duree",
      m_hebergeur: "hebergeur",
      m_hebergeurAdresse: "hebergeurAdresse",
      m_hebergeurTel: "hebergeurTel",
    };
    Object.keys(cles).forEach(function (id) {
      o.mentions[cles[id]] = texte(f, id);
    });
    /* Cases : « oui » quand elles sont cochées avec l'état public et sûr. */
    o.vente = { enLigne: "" };
    [
      ["v_vente", "enLigne"],
      ["v_clients", "clients"],
      ["v_livraison", "livraison"],
      ["v_frais", "frais"],
      ["v_retractationComment", "retractationComment"],
      ["v_mediateur", "mediateur"],
      ["v_mediateurContact", "mediateurContact"],
      ["v_paiement", "paiement"],
    ].forEach(function (p) {
      o.vente[p[1]] = texte(f, p[0]);
    });
    o.vente.retractation = texte(f, "v_retractation") !== "";

    o.mentions.ei = texte(f, "m_ei") !== "";
    o.mentions.dispense = texte(f, "m_dispense") !== "";
    o.mentions.nonAssujetti = texte(f, "m_nonAssujetti") !== "";
    return o;
  }

  /* Objet plat (anciennes fiches, exemples) -> fiche groupée. Ce qui est rempli
     est marqué « public et sûr » ; ce qui est vide reste « à demander ». */
  function versFiche(plat) {
    var f = vide();
    var p = plat || {};
    var poser = function (id, v) {
      for (var g = 0; g < f.groupes.length; g++) {
        for (var i = 0; i < f.groupes[g].questions.length; i++) {
          var q = f.groupes[g].questions[i];
          if (q.id !== id) continue;
          q.valeur = v == null ? "" : v;
          var plein = Array.isArray(v) ? v.length > 0 : String(v == null ? "" : v).trim() !== "";
          q.etat = plein ? "public_sur" : "a_demander";
          return;
        }
      }
    };
    poser("nom", p.nom);
    poser("metier", p.metier);
    poser("ville", p.ville);
    poser("accroche", p.accroche);
    poser("presentation", p.presentation);
    poser("telephone", p.telephone);
    poser("email", p.email);
    poser("adresse", p.adresse);
    poser("codePostal", p.codePostal);
    poser("domaine", p.domaine);
    poser("paiements", p.paiements);
    poser("services", p.services || []);
    poser("formules", p.formules || []);
    poser("avis", p.avis || []);
    poser("zone", p.zone || []);
    poser("photos", p.photos || []);
    poser("etape1", (p.etapes || [])[0] || "");
    poser("etape2", (p.etapes || [])[1] || "");
    poser("etape3", (p.etapes || [])[2] || "");
    ["lundi", "mardi", "mercredi", "jeudi", "vendredi", "samedi", "dimanche"].forEach(function (j) {
      poser("h" + j, (p.horaires || {})[j] || "");
    });
    var cles = {
      m_editeur: "editeur",
      m_forme: "forme",
      m_siret: "siret",
      m_rcs: "rcs",
      m_tva: "tva",
      m_exploitantNom: "exploitantNom",
      m_exploitantPrenom: "exploitantPrenom",
      m_siege: "siege",
      m_directeur: "directeur",
      m_duree: "duree",
      m_hebergeur: "hebergeur",
      m_hebergeurAdresse: "hebergeurAdresse",
      m_hebergeurTel: "hebergeurTel",
    };
    var m = p.mentions || {};
    Object.keys(cles).forEach(function (id) {
      poser(id, m[cles[id]] || "");
    });
    var ve = p.vente || {};
    [["v_vente", "enLigne"], ["v_clients", "clients"], ["v_livraison", "livraison"], ["v_frais", "frais"], ["v_retractationComment", "retractationComment"], ["v_mediateur", "mediateur"], ["v_mediateurContact", "mediateurContact"], ["v_paiement", "paiement"]].forEach(function (pr) {
      poser(pr[0], ve[pr[1]] || "");
    });
    poser("v_retractation", ve.retractation ? "oui" : "");
    poser("m_ei", m.ei ? "oui" : "");
    poser("m_dispense", m.dispense ? "oui" : "");
    poser("m_nonAssujetti", m.nonAssujetti ? "oui" : "");
    f.reglages = {
      template: p.template || "",
      couleur: p.couleur || "",
      couleur2: p.couleur2 || "",
      offre: p.offre || "neuf",
      demo: !!p.demo,
    };
    return f;
  }

  /* Les questions sans réponse, avec leur état. Sert au bandeau « à compléter »
     et à la feuille de rendez-vous. */
  function ouvertes(f) {
    var out = [];
    if (!f || !f.groupes) return out;
    f.groupes.forEach(function (g) {
      (g.questions || []).forEach(function (q) {
        if (!REPONDU[q.etat]) out.push({ groupe: g.titre, id: q.id, question: q.question, etat: q.etat });
      });
    });
    return out;
  }

  /* Les questions qui restent à poser au rendez-vous : tout ce qui est ouvert,
     sauf ce que le registre public remplit déjà. Une ligne par question. */
  var IDS_PREFILL = ["nom", "adresse", "codePostal", "ville", "m_siret", "m_rcs", "m_siege", "activite"];
  function aCompleter(f) {
    return ouvertes(f).filter(function (q) {
      return IDS_PREFILL.indexOf(q.id) < 0;
    });
  }


  /* ---- La feuille d'appel -------------------------------------------
     Quatre blocs, dans l'ordre d'un appel. Chaque bloc nomme ses questions :
     une question qui vit dans deux blocs n'existe jamais deux fois.
     Les questions déjà répondues dans la fiche ne sont pas posées. */

  var BLOCS_APPEL = [
    {
      id: "ouverture",
      titre: "Ouverture",
      aide: "Bonjour, se nommer, dire pourquoi on appelle. Le nom du commerce est déjà connu.",
      dit: [
        "Bonjour, je vous appelle au sujet de la page de {nom}. Vous avez deux minutes ?",
        "Je ne vends rien au téléphone : je vérifie deux ou trois choses avec vous.",
      ],
      questions: ["interlocuteur", "telephone"],
      photos: false,
    },
    {
      id: "site",
      titre: "Ce qu'il faut pour le site",
      aide: "Ce que la page ne peut pas inventer : horaires, prix, étapes, spécialité, photos, mentions.",
      dit: [],
      questions: [
        "hlundi", "hmardi", "hmercredi", "hjeudi", "hvendredi", "hsamedi", "hdimanche",
        "services", "specialite", "etape1", "etape2", "etape3",
        "photos", "adresse", "codePostal", "m_editeur", "m_forme", "m_siret",
      ],
      photos: true,
    },
    {
      id: "absent",
      titre: "Ce qu'il n'a pas",
      aide: "Quatre services qu'un client demande souvent. Un « non » suffit, et il ne revient pas.",
      dit: ["Vous ne faites pas ça ? Très bien, je le note : la page ne le proposera pas."],
      questions: ["svc_reservation", "svc_click", "svc_fidelite", "v_livraison"],
      photos: false,
    },
    {
      id: "rdv",
      titre: "Pour le rendez-vous",
      aide: "Le jour, l'heure, et par où on se rappelle.",
      dit: ["On se voit {rdvJour} à {rdvHeure}. Je vous envoie un message la veille."],
      questions: ["rdv_jour", "rdv_heure", "email"],
      photos: false,
    },
  ];

  /* Ce que le site ne peut pas attendre. Une essentielle manquante est nommée
     en clair sur la feuille, pas seulement comptée. */
  var ESSENTIELLES = [
    "hlundi", "hmardi", "hmercredi", "hjeudi", "hvendredi", "hsamedi", "hdimanche",
    "services", "specialite", "etape1", "etape2", "etape3",
    "photos", "m_editeur", "m_siret",
  ];

  /* Trois à cinq photos par métier, nommées simplement, et la phrase à dire. */
  var PHRASE_PHOTOS = "Je prends trois photos avec mon téléphone, ça suffit : pas besoin de photographe.";
  var PHOTOS_METIER = {
    boulanger: {
      phrase: PHRASE_PHOTOS,
      photos: [
        "La vitrine, vue de la rue",
        "Le fournil, pendant la cuisson",
        "Le pain de près, sur l'étal",
        "L'équipe derrière le comptoir",
      ],
    },
    coiffeur: {
      phrase: PHRASE_PHOTOS,
      photos: [
        "Le salon, vu de l'entrée",
        "Une coupe avant et après",
        "Les produits utilisés",
        "Le coin couleur, propre",
      ],
    },
    artisan: {
      phrase: "Je prends trois photos avec mon téléphone : sur un chantier, ça suffit.",
      photos: [
        "Le véhicule, avec le nom dessus",
        "Un chantier en cours",
        "Les outils, posés propres",
        "Avant et après une intervention",
      ],
    },
  };

  /* Les photos à demander pour un métier. Un métier inconnu ne propose rien :
     mieux vaut aucune liste qu'une liste fausse. */
  function photosMetier(metier) {
    return PHOTOS_METIER[metier] || { phrase: "", photos: [] };
  }

  /* Un bloc de la feuille, rempli avec l'état réel de la fiche :
     - `posees` : les questions encore ouvertes, une par ligne ;
     - `repondues` : celles qu'on ne redemande pas, comptées pour la jauge ;
     - `essentielles` : celles qui manquent et que le site attend. */
  function feuilleAppel(f) {
    var parId = {};
    var groupeDe = {};
    ((f && f.groupes) || []).forEach(function (g) {
      (g.questions || []).forEach(function (q) {
        parId[q.id] = q;
        groupeDe[q.id] = g.titre;
      });
    });
    var blocs = BLOCS_APPEL.map(function (b) {
      var dedans = b.questions
        .filter(function (id) {
          return parId[id];
        })
        .map(function (id) {
          var q = parId[id];
          return {
            id: id,
            question: q.question,
            court: String(q.court || q.question)
              .replace(/\{m[ée]tier\}/gi, "votre métier")
              .replace(/\{nom\}/gi, "votre commerce"),
            etat: q.etat || "a_demander",
            valeur: q.valeur,
            genre: q.genre || "texte",
            groupe: groupeDe[id] || "",
            essentielle: ESSENTIELLES.indexOf(id) >= 0,
            repondue: REPONDU[q.etat] === true && !listeVide(q.valeur),
            /* « Il ne sait pas » et « à rappeler » sortent de la feuille : la
               question ne bloque pas l'appel, elle revient plus tard. */
            marquee: q.etat === "ne_sait_pas" || q.etat === "a_rappeler",
          };
        });
      return {
        id: b.id,
        titre: b.titre,
        aide: b.aide,
        dit: b.dit,
        photos: b.photos === true,
        posees: dedans.filter(function (q) {
          return !q.repondue && !q.marquee;
        }),
        marquees: dedans.filter(function (q) {
          return q.marquee;
        }),
        repondues: dedans.filter(function (q) {
          return q.repondue;
        }).length,
        total: dedans.length,
      };
    });
    var toutes = blocs.reduce(function (n, b) {
      return n + b.total;
    }, 0);
    var faites = blocs.reduce(function (n, b) {
      return n + b.repondues;
    }, 0);
    /* Une essentielle ne quitte pas la liste parce qu'elle est marquée : le
       site l'attend toujours. Elle n'est simplement plus posée pendant l'appel. */
    var marquees = blocs.reduce(function (n, b) {
      return n + b.marquees.length;
    }, 0);
    var essentielles = [];
    blocs.forEach(function (b) {
      b.posees.concat(b.marquees).forEach(function (q) {
        if (q.essentielle) essentielles.push(q);
      });
    });
    return {
      blocs: blocs,
      repondues: faites,
      total: toutes,
      essentielles: essentielles,
      marquees: blocs.reduce(function (n, b) {
        return n + b.marquees.length;
      }, 0),
      ligneProgression:
        faites +
        " / " +
        toutes +
        " répondu · " +
        essentielles.length +
        (essentielles.length === 1 ? " essentielle manquante" : " essentielles manquantes") +
        (marquees ? " · " + marquees + " marquée" + (marquees > 1 ? "s" : "") : ""),
    };
  }

  /* Les questions qui s'impriment : celles des quatre blocs, et elles seules. */
  var IDS_FEUILLE = [];
  BLOCS_APPEL.forEach(function (b) {
    b.questions.forEach(function (id) {
      if (IDS_FEUILLE.indexOf(id) < 0) IDS_FEUILLE.push(id);
    });
  });

  function listeVide(v) {
    if (v === null || v === undefined) return true;
    if (typeof v === "string") return v.trim() === "";
    if (Array.isArray(v)) return v.length === 0;
    if (typeof v === "object") return Object.keys(v).every(function (k) { return listeVide(v[k]); });
    return false;
  }

  var api = {
    ETATS: ETATS,
    BLOCS_APPEL: BLOCS_APPEL,
    ESSENTIELLES: ESSENTIELLES,
    PHOTOS_METIER: PHOTOS_METIER,
    photosMetier: photosMetier,
    feuilleAppel: feuilleAppel,
    IDS_FEUILLE: IDS_FEUILLE,
    REPONDU: REPONDU,
    GENRES: GENRES,
    CHAMPS: CHAMPS,
    GROUPES: GROUPES,
    METIERS: METIERS,
    question: question,
    toutes: toutes,
    vide: vide,
    valeur: valeur,
    depuisFiche: depuisFiche,
    versFiche: versFiche,
    ouvertes: ouvertes,
    aCompleter: aCompleter,
    IDS_PREFILL: IDS_PREFILL,
  };

  root.MontajFiche = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
