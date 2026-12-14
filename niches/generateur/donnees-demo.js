/* FICHIER GENERE — NE PAS MODIFIER A LA MAIN.
 * Ecrit par niches/generateur/exemples.ts a chaque execution.
 * Pour changer les exemples : editez donnees-boulanger.json ou
 * donnees-artisan.json, puis lancez : bun run niches/generateur/exemples.ts
 * Toute modification faite dans ce fichier est perdue au prochain lancement.
 */
window.DEMOS = [
  {
    "demo": true,
    "domaine": "https://boulangerie-des-quatre-coins.example",
    "paiements": "Carte bancaire, espèces, chèques",
    "formules": [
      {
        "nom": "Petit-déjeuner",
        "prix": "4,50 €",
        "detail": "Un croissant, un pain au chocolat et un café.",
        "elue": true
      },
      {
        "nom": "Panier du midi",
        "prix": "8,90 €",
        "detail": "Deux sandwichs, une boisson et un dessert."
      },
      {
        "nom": "Commande de fête",
        "prix": "sur devis",
        "detail": "Bûche ou buffet salé, à réserver 48 h à l'avance."
      }
    ],
    "offre": "neuf",
    "contenuFourni": true,
    "template": "bouche",
    "metier": "boulanger",
    "nom": "Boulangerie des Quatre Coins",
    "activite": "Pain et viennoiseries cuits sur place",
    "specialite": "Levain gardé huit ans, farines de deux moulins.",
    "accroche": "Le pain cuit ici, chaque matin, dès 6 h 30.",
    "presentation": "Farines de deux moulins, levain gardé depuis huit ans. Viennoiseries au beurre, cuites sur place. Les commandes de fêtes se passent 48 h à l'avance, par téléphone.",
    "adresse": "12 rue des Tanneurs",
    "codePostal": "37000",
    "ville": "Exemple-sur-Loire",
    "telephone": "01 23 45 67 89",
    "email": "contact@exemple-boulangerie.fr",
    "couleur": "#1f7a4d",
    "horaires": {
      "lundi": "Fermé",
      "mardi": "6h30–13h, 15h30–19h30",
      "mercredi": "6h30–13h, 15h30–19h30",
      "jeudi": "6h30–13h, 15h30–19h30",
      "vendredi": "6h30–13h, 15h30–19h30",
      "samedi": "6h30–13h, 15h30–19h30",
      "dimanche": "7h–13h"
    },
    "services": [
      {
        "nom": "Baguette de tradition",
        "description": "Pétrie et façonnée sur place, cuisson toutes les 90 minutes.",
        "prix": "1,30 €"
      },
      {
        "nom": "Pain au levain",
        "description": "Miche de 800 g, croûte épaisse, conservation 3 jours.",
        "prix": "4,20 €"
      },
      {
        "nom": "Viennoiseries au beurre",
        "description": "Croissants, pains au chocolat, chaussons aux pommes.",
        "prix": "à partir de 1,20 €"
      },
      {
        "nom": "Commandes de fêtes",
        "description": "Bûches, tartes et buffets salés. Réservation 48 h à l'avance.",
        "prix": "sur devis"
      }
    ],
    "mentions": {
      "editeur": "",
      "forme": "",
      "siret": "",
      "rcs": "",
      "dispense": false,
      "tva": "",
      "nonAssujetti": false,
      "exploitantNom": "",
      "exploitantPrenom": "",
      "ei": false,
      "siege": "",
      "directeur": "",
      "duree": "trois mois après le dernier échange",
      "hebergeur": "",
      "hebergeurAdresse": "",
      "hebergeurTel": ""
    },
    "vente": {
      "enLigne": "non"
    }
  },
  {
    "demo": true,
    "domaine": "https://plomberie-exemple.example",
    "paiements": "Carte bancaire, chèque, virement",
    "formules": [
      {
        "nom": "Dépannage simple",
        "prix": "dès 89 €",
        "detail": "Recherche de fuite et réparation, déplacement compris.",
        "elue": true
      },
      {
        "nom": "Ballon d'eau chaude",
        "prix": "sur devis",
        "detail": "Fourniture et pose, évacuation de l'ancien appareil."
      },
      {
        "nom": "Entretien annuel",
        "prix": "129 €",
        "detail": "Contrôle de la chaudière, attestation remise sur place."
      }
    ],
    "offre": "refonte",
    "accordEcrit": true,
    "contenuFourni": true,
    "template": "artisan",
    "metier": "artisan",
    "nom": "Atelier Morel",
    "activite": "Dépannage plomberie et chauffage",
    "specialite": "Devis écrit avant chaque intervention.",
    "accroche": "Une fuite, un ballon mort : on intervient dans la journée.",
    "presentation": "Artisan installé depuis 2009, deux salariés, interventions dans un rayon de 25 km. Le devis est gratuit après visite, et le brouillon est remis le soir même.",
    "adresse": "4 impasse des Faubourgs",
    "codePostal": "37000",
    "ville": "Exemple-sur-Loire",
    "telephone": "01 23 45 67 90",
    "email": "atelier@exemple-morel.fr",
    "couleur": "#1d4ed8",
    "couleur2": "#3b82f6",
    "horaires": {
      "lundi": "8h–12h, 14h–18h",
      "mardi": "8h–12h, 14h–18h",
      "mercredi": "8h–12h, 14h–18h",
      "jeudi": "8h–12h, 14h–18h",
      "vendredi": "8h–12h, 14h–17h",
      "samedi": "9h–12h",
      "dimanche": "Fermé"
    },
    "services": [
      {
        "nom": "Dépannage fuite",
        "description": "Recherche de fuite, réparation, remise en eau. Déplacement compris.",
        "prix": "dès 89 €"
      },
      {
        "nom": "Remplacement de ballon",
        "description": "Dépose, fourniture et pose d'un chauffe-eau de 100 à 200 L.",
        "prix": "sur devis"
      },
      {
        "nom": "Rénovation de salle de bain",
        "description": "Plomberie, sanitaires et raccordements, avec le carreleur.",
        "prix": "sur devis"
      },
      {
        "nom": "Entretien annuel",
        "description": "Chaudière gaz, contrôle et attestation d'entretien.",
        "prix": "129 €"
      }
    ],
    "mentions": {
      "editeur": "",
      "forme": "",
      "siret": "",
      "rcs": "",
      "dispense": false,
      "tva": "",
      "nonAssujetti": false,
      "exploitantNom": "",
      "exploitantPrenom": "",
      "ei": false,
      "siege": "",
      "directeur": "",
      "duree": "trois mois après le dernier échange",
      "hebergeur": "",
      "hebergeurAdresse": "",
      "hebergeurTel": ""
    },
    "vente": {
      "enLigne": "non"
    }
  },
  {
    "demo": true,
    "domaine": "https://studio-neuf.example",
    "paiements": "Carte bancaire, espèces, chèques",
    "formules": [
      {
        "nom": "Coupe",
        "prix": "34 €",
        "detail": "Diagnostic, shampoing, coupe et finition.",
        "elue": true
      },
      {
        "nom": "Couleur végétale",
        "prix": "dès 62 €",
        "detail": "Pose, temps de pause et rinçage."
      },
      {
        "nom": "Forfait mariage",
        "prix": "sur devis",
        "detail": "Essai, coiffure du jour et retouches."
      }
    ],
    "offre": "neuf",
    "contenuFourni": true,
    "template": "rdv",
    "metier": "coiffeur",
    "nom": "Studio Neuf",
    "activite": "Coupe, couleur et soins",
    "specialite": "Produits sans silicone, diagnostic offert.",
    "accroche": "Coupe, couleur et soins, sur rendez-vous du mardi au samedi.",
    "presentation": "Deux fauteuils, une équipe de trois. On prend le temps du diagnostic avant la coupe, et on note la formule pour la fois suivante. Le rendez-vous se prend par téléphone ou en passant.",
    "adresse": "8 place du Marché",
    "codePostal": "37000",
    "ville": "Exemple-sur-Loire",
    "telephone": "01 23 45 67 91",
    "email": "bonjour@exemple-studio.fr",
    "couleur": "#c2410c",
    "horaires": {
      "lundi": "Fermé",
      "mardi": "9h–19h",
      "mercredi": "9h–19h",
      "jeudi": "9h–20h",
      "vendredi": "9h–20h",
      "samedi": "9h–17h",
      "dimanche": "Fermé"
    },
    "services": [
      {
        "nom": "Coupe et brushing",
        "description": "Diagnostic, shampoing, coupe et finition. 45 minutes.",
        "prix": "34 €"
      },
      {
        "nom": "Couleur végétale",
        "description": "Pose, temps de pause et rinçage. 1 heure 30.",
        "prix": "dès 62 €"
      },
      {
        "nom": "Coupe enfant",
        "description": "Jusqu'à 10 ans, sans rendez-vous le mercredi matin.",
        "prix": "18 €"
      },
      {
        "nom": "Soin du cuir chevelu",
        "description": "Masque et massage, 20 minutes, à ajouter à une coupe.",
        "prix": "12 €"
      }
    ],
    "mentions": {
      "editeur": "",
      "forme": "",
      "siret": "",
      "rcs": "",
      "dispense": false,
      "tva": "",
      "nonAssujetti": false,
      "exploitantNom": "",
      "exploitantPrenom": "",
      "ei": false,
      "siege": "",
      "directeur": "",
      "duree": "trois mois après le dernier échange",
      "hebergeur": "",
      "hebergeurAdresse": "",
      "hebergeurTel": ""
    },
    "vente": {
      "enLigne": "non"
    }
  },
  {
    "demo": true,
    "domaine": "https://epicerie-du-canal.example",
    "paiements": "Carte bancaire, espèces",
    "offre": "neuf",
    "contenuFourni": true,
    "template": "bouche",
    "metier": "epicerie",
    "nom": "Épicerie du Canal",
    "activite": "Produits de producteurs et épicerie fine",
    "specialite": "Six producteurs à moins de 40 km, au poids et sans emballage.",
    "accroche": "Les produits des producteurs du canal, servis sans emballage.",
    "presentation": "Une épicerie de quartier qui travaille avec six producteurs à moins de 40 km. Bocaux consignés, commande par message et retrait le lendemain.",
    "adresse": "4 quai des Marins",
    "codePostal": "44000",
    "ville": "Exemple-sur-Loire",
    "telephone": "01 23 45 67 90",
    "email": "contact@exemple-epicerie.fr",
    "couleur": "#8a5a2b",
    "couleur2": "#2f6b4f",
    "photos": [
      {
        "fichier": "devanture.png",
        "alt": "Devanture de l'épicerie : vitrine, cageots de légumes et porte vitrée",
        "role": "facade",
        "largeur": 1200,
        "hauteur": 900
      },
      {
        "fichier": "comptoir.png",
        "alt": "Étagères du comptoir : bocaux et sacs de produits",
        "role": "interieur",
        "largeur": 1200,
        "hauteur": 900
      }
    ],
    "produits": [
      {
        "nom": "Miel de châtaignier",
        "prix": "7,50 €",
        "description": "Pot de 500 g, récolte de l'année, producteur de la vallée.",
        "disponible": true
      },
      {
        "nom": "Farine de petit épeautre",
        "prix": "3,20 €",
        "description": "Sac de 1 kg, moulue sur meule de pierre.",
        "disponible": true
      },
      {
        "nom": "Confiture de rhubarbe",
        "prix": "4,80 €",
        "description": "Pot de 320 g, cuite au chaudron, sans pectine ajoutée.",
        "disponible": true
      },
      {
        "nom": "Lentilles vertes du canal",
        "prix": "2,90 €",
        "description": "Sachet de 500 g, récolte locale.",
        "disponible": true
      },
      {
        "nom": "Panier de saison",
        "prix": "18,00 €",
        "description": "Cinq légumes du moment, contenu annoncé le matin.",
        "disponible": true,
        "surCommande": true
      },
      {
        "nom": "Bocal de conserve maison",
        "prix": "6,40 €",
        "description": "Bocal consigné de 500 g, retour du bocal repris à la boutique.",
        "disponible": false,
        "surCommande": true
      }
    ],
    "horaires": {
      "lundi": "Fermé",
      "mardi": "9h–13h, 15h–19h",
      "mercredi": "9h–13h, 15h–19h",
      "jeudi": "9h–13h, 15h–19h",
      "vendredi": "9h–13h, 15h–19h",
      "samedi": "9h–13h",
      "dimanche": "Fermé"
    },
    "services": [
      {
        "nom": "Vrac au poids",
        "prix": "au kilo",
        "description": "Riz, lentilles, farines : vous apportez votre bocal."
      },
      {
        "nom": "Panier de saison",
        "prix": "18,00 €",
        "description": "Cinq légumes du moment, à retirer le lendemain."
      },
      {
        "nom": "Commande par message",
        "prix": "",
        "description": "Vous écrivez, on prépare, vous passez chercher."
      }
    ],
    "etapes": [
      "Choisissez sur la page Produits, ou passez à la boutique.",
      "Envoyez votre liste par message ou par téléphone.",
      "Passez chercher le lendemain, aux horaires affichés."
    ],
    "zone": [
      "Exemple-sur-Loire",
      "Sainte-Rive",
      "Le Port"
    ],
    "mentions": {
      "editeur": "Épicerie du Canal",
      "forme": "SARL au capital de 5 000 €",
      "siret": "000 000 000 00000",
      "rcs": "RCS Nantes 000 000 000",
      "tva": "FR 00 000000000",
      "siege": "4 quai des Marins, 44000 Exemple-sur-Loire",
      "directeur": "Camille Exemple",
      "hebergeur": "Hébergeur d'exemple",
      "hebergeurAdresse": "1 rue de l'Exemple, 75000 Paris",
      "hebergeurTel": "01 00 00 00 00"
    },
    "vente": {
      "enLigne": "oui",
      "clients": "particuliers",
      "livraison": "retrait",
      "frais": "retrait à la boutique, sous 24 h",
      "retractation": true,
      "retractationComment": "un message ou un e-mail avant le retrait ; les produits frais ne sont pas repris",
      "mediateur": "Médiateur de la consommation d'exemple",
      "mediateurContact": "1 rue de l'Exemple, 75000 Paris — 01 00 00 00 00",
      "paiement": "au retrait à la boutique"
    }
  }
];
