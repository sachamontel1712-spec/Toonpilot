# Catalogue des décors, objets et états dessinables (série 23)

Ce document dit ce que le moteur 3D (`web/js/scene3d.js`, `web/js/sets.js`,
`server/catalogue.ts`) sait réellement dessiner. Le plan du générateur choisit
un identifiant dans les listes ci-dessous ; le validateur refuse tout lieu ou
tout objet hors catalogue (avertissement + réécriture ciblée).

## 1. Décors dessinables (35 identifiants `SET_IDS`)

| Identifiant | Mots-clés déclencheurs | Repères visuels réels |
|---|---|---|
| `street` | rue, trottoir, quartier, place, cour, porche, devanture | gazon, trottoir, route à ligne jaune et passage piéton, maisons colorées (ou école de brique si thème école), voitures, lampadaires, arrêt de bus, banc, feu tricolore, arbres |
| `shopfront` | devanture de boutique, vitrine | vitrine, auvent rayé, enseigne, ville au fond |
| `bakery` | boulangerie, pain, baguette | comptoir vitré, étagères de baguettes, four, ardoise |
| `shop` | boutique, magasin, vitrine, commerce, épicerie | rayonnages colorés, étals garnis, caisse, chariot, panier |
| `workshop` | atelier, établi, réparation, bricolage | établi avec étau, mur d'outils (marteau, clé), planches, scie, rideau de fer |
| `garage` | garage, voiture, parking | porte relevée, voiture sur cale, outils au mur, établi, pneus empilés, jerrican |
| `market` | marché, étal, primeur | étals à rayures, cageots, poissonnerie, enseigne peinte, guirlande d'ampoules |
| `kitchen` | cuisine | plans de travail, frigo, table, carrelage, casseroles suspendues, horloge, suspension |
| `bedroom` | chambre, maison, appartement | lit, table, cadre, étagère à livres, canapé, fenêtre sur le ciel, tapis, suspension |
| `hallway` | couloir | murs rapprochés, portes, appliques, tapis, mur du fond ouvert sur la cabine d'ascenseur |
| `landing` | palier, étage, couloir d'immeuble | escalier qui descend à droite, portes des voisins, boîtes aux lettres, fenêtre, applique, plante |
| `stairs` | escalier, cage d'escalier | volée de marches grise, palier, rambarde, fenêtre, panneaux de sens, boîte aux lettres |
| `elevator` | ascenseur | cabine métal étroite, portes à deux battants, miroir, afficheur d'étage lumineux, boutons |
| `bathroom` | salle de bain, salle d'eau | carrelage, meuble + lavabo, miroir, baignoire, serviettes, étagère à produits, tapis |
| `classroom` | classe, école, salle de classe | tableau à craie, bureaux, horloge, fenêtre, affiches, plante, globe |
| `library` | bibliothèque, livres | rayonnages pleins, table de lecture, lampe |
| `office` | bureau | tableau blanc, deux bureaux, écrans, plante, corbeille |
| `townhall` | mairie, hôtel de ville | dalles claires, colonnes et fronton, portrait et plaque dorée, statue sur socle, grand bureau, drapeaux, bancs |
| `postoffice` | poste, bureau de poste | guichet à grille, casiers jaunes, colis empilés, balance, affiche tarifs |
| `station` | gare, quai, train | quai surélevé, rails, rame arrêtée, marquise, tableau des départs, horloge, bancs, valises |
| `bus` | bus | intérieur, vitres latérales, banquettes bleues, barres, boîte de tickets, plafonniers |
| `restaurant` | restaurant, café, brasserie | deux tables dressées, chaises, comptoir et banquettes, tasses et machine à café, suspensions |
| `pharmacy` | pharmacie | comptoir en L, croix verte, étagères de boîtes de médicaments, balance, chaises |
| `hospital` | hôpital, clinique | lit médicalisé, perfusion, croix rouge, rideau |
| `pool` | piscine | bassin bleu, lignes de nage, échelle, plongeoir, bouée, casiers, banc |
| `gym` | salle de sport, gymnase | miroirs, rack d'haltères, tapis de course, tapis de sol |
| `cinema` | cinéma | salle sombre, grand écran lumineux, fauteuils rouges, machine à pop-corn, affiches, cabine de projection |
| `museum` | musée | parquet, colonnes, tableaux dorés, statue sur socle, cordon rouge, vitrine, banc |
| `park` | parc, jardin | pelouse, allée, arbres et buissons, banc, lampadaire, bassin de fontaine avec jet |
| `forest` | forêt, bois | troncs et feuillage denses, chemin de terre, sous-bois (champignons, fleurs, rochers), lune |
| `rooftop` | toit, terrasse | garde-corps, cheminées, antennes, château d'eau, ville au loin |
| `basement` | cave, sous-sol | murs de béton, tuyaux, chaudière, compteurs, étagères de cartons et bocaux, ampoule nue |
| `attic` | grenier | poutres du toit, lucarne ronde, cartons empilés, malles, vieux fauteuil, lampe à huile, ampoule nue |
| `laundry` | laverie | rangée de machines à hublot, paniers de linge, étagère à lessive, banc d'attente |
| `cour_ecole` | cour d'école, cour de récréation, préau | sol de cour sable/ocre avec marquage blanc, mur de briques avec fenêtres, porte et horloge, fissure, portail à deux piliers et grille sombre, banc en bois, deux arbres |

### Décors ajoutés en série 23

- `cour_ecole` (étape 3a) : sol de cour, mur d'école, portail, banc, arbre —
  remplace la rue pour C2.
- Le café de C1 utilise `restaurant` (comptoir, tables, tasses, machine à
  café, suspensions). L'alias français `café` est accepté par le validateur
  et donne `restaurant`.

## 2. Objets dessinables (modèles 3D réels dans `makeProp`)

Tous les objets ci-dessous ont un modèle en blocs 3D (pas d'emoji plat, pas
de cube gris). Le plan choisit l'identifiant ; la narration peut aussi nommer
l'objet.

| Identifiant | Emoji | Rendu 3D réel |
|---|---|---|
| `gateau` | 🎂 | gâteau d'anniversaire rose/crème en blocs (4 cerises, 2 bougies) |
| `lettre` | ✉️ | enveloppe crème en 3D (rabat, timbre rouge) |
| `sac` | 🎒 | sac à dos orange en blocs (poche avant, deux bretelles) |
| `tasse` | ☕ | tasse bleue 3D (anse, soucoupe blanche, café) — ajoutée série 23 |
| `ballon` | ⚽ | ballon sphérique rouge à panneaux crème (couleur fixe, pas de choix de couleur) |
| `cle` | 🔑 | clé dorée en blocs (anneau, tige, panneton) |
| `appareil_photo` | 📷 | appareil photo en blocs (boîtier, objectif, déclencheur jaune) |
| `telephone` | 📱 | téléphone en blocs (écran bleu clair, bouton) |
| `carnet` | 📕 | carnet rouge en blocs (pages, lignes) |
| `crayon` | ✏️ | crayon jaune en blocs (pointe bois, gomme rose) |
| `panneau` | 🪧 | panneau de rue vert sur poteau en blocs |
| `boite_aux_lettres` | 📮 | boîte aux lettres bleue sur poteau en blocs |
| `miroir` | 🪞 | miroir encadré en blocs (verre translucide) |
| `valise` | 🧳 | valise brune en blocs (poignée, coins dorés) |
| `parapluie` | ☂️ | parapluie en blocs (manche, toile) |
| `chaussette` | 🧦 | chaussette en blocs |
| `cerf_volant` | 🪁 | cerf-volant en blocs (toile, queue) |
| `craie` | 🖍️ | craie en blocs |
| `etiquette` | 🏷️ | étiquette en blocs |
| `chapeau` | 🎩 | chapeau sombre à ruban rouge en blocs |
| `argent` | 💰 | liasse de billets verts en blocs |
| `baguette` | 🥖 | baguette dorée en blocs (entailles) |
| `chaussure` | 👟 | chaussure bleue en blocs (semelle blanche, lacets jaunes) |
| `four` | 🔥 | four de boulanger en blocs (porte vitrée, lueur orangée) |
| `cadeau` | 🎁 | cadeau rouge à ruban jaune en blocs |
| `ordinateur` | 💻 | ordinateur portable gris en blocs (écran bleu) |
| `recu` | 🧾 | reçu en papier en blocs |
| `imprimante` | 🖨️ | imprimante sombre en blocs (feuille qui sort) |
| `cuillere` | 🥄 | cuillère métallique en blocs (manche, cuiller) |
| `couteau` | 🔪 | couteau en blocs (lame grise, manche brun) |
| `bouteille` | 🍾 | bouteille en blocs |
| `velo` | 🚲 | vélo rouge en blocs (roues, cadre, guidon, selle) |
| `barriere` | ⛔ | barrière à barre rayée rouge et blanc en blocs |
| `porte` | 🚪 | porte brune en blocs (poignée dorée) |
| `chaise` | 🪑 | chaise en bois en blocs |
| `maison` | 🏠 | petite maison beige à toit rouge en blocs |
| `bougie` | 🕯️ | bougie en blocs |
| `lampe_torche` | 🔦 | lampe torche en blocs |
| `feu` | 🚦 | feu tricolore en blocs |
| `ticket` | 🎟️ | ticket rouge en blocs |
| `tableau` | 🖼️ | tableau encadré en blocs |
| `parchemin` | 📜 | parchemin en rouleau avec sceau rouge |
| `outil` | 🔧 | clé plate métallique en blocs |

## 3. États d'objet : ce qui existe vraiment

**Aucun état d'objet n'existe aujourd'hui dans le moteur 3D.** `makeProp` ne
reçoit que l'emoji et la palette ; il n'y a pas de paramètre d'état.

- pas de gâteau brûlé, doré, fumant, avec fumée ou minuteur ;
- pas de tasse vide / pleine (la tasse bleue contient toujours du café) ;
- pas de lettre ouverte / fermée, pas de sac plein / vide, pas de ballon
  dégonflé, pas de clé cassée, pas d'appareil photo allumé / éteint ;
- seul le **gâteau** a une variante de **position** : tenu dans les mains
  (`api._gateauTenu`) ou posé au sol (`porte.pose`), et un effet scintillant
  déclenché par les mots « or / doré / brille » qui change la lumière, pas le
  modèle (le gâteau reste rose/blanc).

Conséquence pour C4 : « gâteau brûlé, fumée, minuteur » est **hors
catalogue** et n'est pas traité en série 23.
