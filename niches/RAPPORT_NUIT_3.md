# Rapport de la nuit du 15/12 — vérification et rangement (agent NICHES)

Branche `niches-proto`, non fusionnée dans `main`. Session sans surveillance.
Aucune publication, aucun envoi, aucun compte, aucune installation, aucun appel réel.

## Point par point

| Point | État | Commit | Vérification |
| --- | --- | --- | --- |
| N1 – Relancer app et écran | fait | aucun (vérification) | `bun run niches/generateur/essais-app.ts` : 144 essais, 0 échec ; `bun run niches/generateur/essais-ecran.ts` : 116 essais, 0 échec. Après `git fetch` de la correction HISTOIRES (`f6e700c`) ; `bun build web/js/app.js` sort sans erreur |
| N2 – Marge de contraste | fait | `3141508` | `essais-contraste.ts` : 39 contrôles, 0 échec ; marge la plus faible 0,31 (4,81:1) ; preuve d'échec à 4,78:1 refusée |
| N3 – Images alt réelles | fait | `1d43859`, `686e129` | `server/__tests__/photos-alt.test.ts` : 4 tests verts ; `essais-photos` : 35/0 ; `securite` : 258/0 ; `photos-test.ts` génère 2 PNG synthétiques |
| N4 – Relecture des textes | fait | `a7af815`, `1d43859` | `essais-textes.ts` : 31 contrôles, 0 échec ; 8 preuves d'échec (une par mot interdit) ; corrections ci-dessous |
| N5 – Documentation | fait | `80985b2` | `essais-doc.ts` : 50 libellés vérifiés dans l'écran, 0 introuvable ; PDF Chrome 1 page, 868 px de contenu, 72 lignes |
| N6 – Passage final | fait | ce rapport | 15 scripts, 0 en échec ; 1 808 vérifications vertes ; parcours « Aucun problème. » |

## N1 — Les deux suites qui plantaient

- `git fetch` a récupéré `f6e700c` (HISTOIRES a corrigé son `catch (err: any)` dans
  `web/js/views/settings.js`). Je n'ai pas touché à ce fichier.
- `bun build web/js/app.js --target=browser` : OK (1,49 Mo).
- `essais-app` : 144 essais, 0 échec. `essais-ecran` : 116 essais, 0 échec.

## N2 — Marge de contraste de l'artisan

L'accent visait 4,6:1 ; il vise 4,8:1 (4,5 + marge 0,3), en mode clair
(`accentLisible`) et en mode sombre (`sombre`). Seule la clarté change : la
teinte et la saturation restent celles calculées, la saturation de l'accent
reste sous 0,57 et l'aplat sous 0,70 (vérifié par `essais-contraste.ts`).
La règle du lot (`palettes.js`) et le contrôle du mode sombre (`essais-app.ts`)
exigent 4,8 sur les quatre couples.

Neuf palettes proposées — avant → après (accents qui changent : Prune, Fuchsia
en clair ; Fournil, Seigle, Verger, Lagune, Prune, Fuchsia, Ambre, Olive,
Ardoise en sombre) :

| Palette | accent clair | texte/fond clair | accent/fond clair | bouton clair | accent/fond sombre | bouton sombre |
| --- | --- | --- | --- | --- | --- | --- |
| Fournil | `#3567b6` | 14,90 | 5,14 → 5,14 | 5,57 | 4,60 → 4,96 | 5,37 → 5,79 |
| Seigle | `#3b3bb0` | 13,40 | 8,07 → 8,07 | 8,61 | 4,81 → 4,81 | 5,76 → 5,76 |
| Verger | `#aa416b` | 13,73 | 5,33 → 5,33 | 5,71 | 4,66 → 5,03 | 5,54 → 5,98 |
| Lagune | `#b03a3a` | 14,46 | 5,55 → 5,55 | 5,98 | 4,78 → 5,16 | 5,62 → 6,06 |
| Prune | `#4d7831` → `#4b742f` | 15,92 | 4,74 → 5,00 | 5,19 → 5,47 | 4,68 → 4,86 | 5,38 → 5,59 |
| Fuchsia | `#297a5a` → `#287757` | 15,37 | 4,79 → 4,98 | 5,22 → 5,43 | 4,66 → 4,94 | 5,39 → 5,72 |
| Ambre | `#4034b6` | 13,74 | 8,22 → 8,22 | 8,81 | 4,70 → 5,16 | 5,61 → 6,16 |
| Olive | `#7641aa` | 13,71 | 6,31 → 6,31 | 6,76 | 4,86 → 4,86 | 5,78 → 5,78 |
| Ardoise | `#a44775` | 13,62 | 5,25 → 5,25 | 5,62 | 4,77 → 5,11 | 5,68 → 6,09 |

Avant : minimum 4,60. Après : minimum 4,81 (marge 0,31).
Exemples régénérés : artisan 4,58 → 5,12 (sur-accent 5,90), coiffeur 5,04,
boulanger 5,06, épicerie 5,21 (`ACCESSIBILITE.md` mis à jour).
Preuve d'échec : un accent à 4,78:1 (`#376cbe`) est refusé par `verifier()` —
« accent sur le fond à 4,78:1, marge sous 0,3 ».

## N3 — Images alt réelles

- `niches/generateur/photos-test.ts` dessine deux PNG synthétiques (1200 × 900,
  aplats, aucun téléchargement, aucune photo de personne) :
  `photos-test/devanture.png` (23,8 ko) et `photos-test/comptoir.png` (27,7 ko).
- La démo « épicerie » les porte : `donnees-epicerie.json` (`photos` avec
  `fichier`, `alt`, `role`, dimensions) ; `exemples.ts` lit les octets pour la
  construction et écrit `images/devanture.png` et `images/comptoir.png`.
  Page livrée : 2 `<img>` avec un `alt` non vide (la description écrite), la
  première en `loading="eager" fetchpriority="high"`.
- Règle : la description est obligatoire et devient l'alt. `ajouterPhoto`
  refuse déjà moins de 3 caractères (« Il faut écrire ce qu'on voit sur la
  photo »). Le moteur ne publie plus une photo sans description (même avec un
  rôle) et `photosBloquants` le dit : « N photo(s) sans description : écris ce
  qu'on voit sur la photo, ce sera son texte alternatif. » (bloquant et
  miseEnLigne).
- `photos-alt.test.ts` : photo sans description refusée ; 2 photos décrites →
  alt non vide, `<picture><source … webp><img …>` (galerie tout de suite, les 2
  à l'export), poids livrés mesurés : `p-grand.png` 7 ko, `p-grand.webp` 5 ko,
  `p-900.png` 18 ko, `p-900.webp` 9 ko (plafonds 300 / 150 ko) ; photo sans
  description injectée dans la fiche → non publiée + bloquant ; démo épicerie
  livrée : 2 images avec alt non vide.
- `essais-photos` mis à jour pour la nouvelle règle (35/0) ; `fiche.ts` aussi
  (54/0) ; `securite` 258/0 ; `accessibilite` 147/0.
- Captures regardées : `montaj-epicerie-1280.jpg` et `montaj-epicerie-375.jpg`
  montrent la section « Le commerce en photos » avec les deux images (2
  colonnes à 1280, 1 colonne à 375), sans débordement.

## N4 — Relecture des textes générés

Textes relus : accueil, page produits, CGV modèle, mentions légales, données
personnelles, page 404 (les quatre exemples), feuille d'appel, feuille
d'entretien, `OFFRE.md`, `ENTRETIEN_1PAGE.md`.

Corrections :

| Fichier | Avant | Après |
| --- | --- | --- |
| `moteur.js` (CGV, Objet) | « les produits et services de Épicerie du Canal » | « d'Épicerie du Canal » (élision si le nom commence par une voyelle) |
| `moteur.js` (CGV, meta description et partage) | « Conditions générales de vente en ligne de Épicerie du Canal. » | « … en ligne d'Épicerie du Canal. » |
| `moteur.js` (CGV, Prix) | « indiqués en euros, toutes taxes comprises, sur la page d'accueil. » | « … sur les pages du site. » (les prix produits sont sur `produits.html`) |
| `moteur.js` (CGV, formulaire de rétractation) | `<p class="sous-sec bloc"><p class="sous-sec bloc">Adressé à …` (paragraphe imbriqué) | blocs HTML posés tels quels, sans `<p>` englobant |
| `donnees-epicerie.json` (vente) | `retractation` en texte libre, `clients` absent → CGV disait « Ce commerce vend à des professionnels » | `clients: "particuliers"`, `livraison: "retrait"`, `frais`, `retractation: true`, `retractationComment`, `mediateur`, `mediateurContact`, `paiement` → CGV : « Le client particulier dispose de 14 jours… » |

Aucune promesse de résultat, aucune tournure s'adressant mal au commerçant
trouvée dans les autres textes. Les mots « garantie légale de conformité » et
« garantie commerciale » restent : ce sont les termes légaux, pas une promesse
sur le site.

`essais-textes.ts` : 9 textes générés (accueil, produits, CGV, mentions,
confidentialité, 404 pour les 4 exemples) + feuille d'appel + feuille
d'entretien + `OFFRE.md` + `ENTRETIEN_1PAGE.md` relus par un contrôle de mots
interdits : `conforme`, `conformément`, `garanti`, `validé`, `certifié`,
`meilleur`, `n°1` / `numéro 1`, `promesse de résultat`. 31 contrôles, 0 échec ;
8 preuves d'échec (chaque mot injecté est refusé) et une phrase honnête qui passe.

## N5 — PREMIERE_FICHE.md pour Sacha

- `niches/PREMIERE_FICHE.md` : 72 lignes, 640 mots. Étapes : créer la fiche
  (`Créer la première` → `Nouveau commerce` → `Créer la fiche`), confirmer les
  champs en gris (`Chercher au registre`, `✓ Confirmer les N valeurs du
  registre`), palette (`Forme du site`, `Palette proposée`, `Couleur de marque
  1`), photos (`Ce qu'on voit sur la photo`, `＋ Ajouter la photo`), produits
  (`Quels produits peut-on commander ?`, `Prix TTC`) et vente en ligne
  (`Le commerce vend-il en ligne ?`), vérifier (`Vérifier les 20 règles`,
  `Ouvrir l'aperçu`, `Mettre le site à jour`), exporter (`⤓ Enregistrer le
  site`, `Ouvrir le dossier`), tableau des 11 messages d'erreur courants.
  Renvoie à `ENTRETIEN_1PAGE.md`, `Au rendez-vous (feuille)` et `TEST_IPHONE.md`.
- `essais-doc.ts` vérifie les libellés dans `clients.js`, `index.html`,
  `modele.json`, `clients.ts`, `api-photo.ts`, `moteur.js` : 50 libellés
  contrôlés, 0 introuvable. Liste : `Créer la première`, `Nouveau commerce`,
  `Nom du commerce`, `Activité (facultatif)`, `Créer la fiche`, `Fiche créée.
  Le site est en ligne en local : /sites/…`, `Le site d'exemple`,
  `Informations publiques`, `Chercher au registre`, `public, à confirmer`,
  `✓ Confirmer les N valeurs du registre`, `public et sûr`, `saisie par toi`,
  `Forme du site`, `Palette proposée`, `Couleur de marque 1`, `Quelles photos
  le commerce peut-il fournir ?`, `Ce qu'on voit sur la photo`, `＋ Ajouter la
  photo`, `Il faut écrire ce qu'on voit sur la photo`, `Quels produits
  peut-on commander ?`, `Prix TTC`, `Disponible`, `Sur commande`, `Le commerce
  vend-il en ligne ?`, `À qui vend-il en ligne ?`, `Droit de rétractation de
  14 jours`, `Quel médiateur de la consommation est inscrit ?`, `Vérifier les
  20 règles`, `Ouvrir l'aperçu`, `Mettre le site à jour`, `↻ Site à jour`,
  `Questions à poser`, `⤓ Enregistrer le site`, `Ouvrir le dossier`, `Donne le
  nom du commerce.`, `Ce format (HEIC) ne s'affiche pas sur tous les
  navigateurs…`, `Format refusé : prends un JPG, un PNG ou un WebP`, `Fichier
  vide ou trop petit`, `Photo trop lourde : X Mo. Le maximum est 20 Mo…`,
  `N produits : le maximum est 12. Retire-en K avant de publier.`, `N
  produit(s) sans prix : un prix TTC est obligatoire pour commander.`, `N
  photo(s) sans description : écris ce qu'on voit sur la photo…`, `Médiateur
  de la consommation non renseigné.`, `Vente aux particuliers sans droit de
  rétractation de 14 jours.`, `Nom de l'hébergeur non renseigné dans les
  mentions légales.` (Les mots isolés `boulanger, artisan, coiffeur…`, `Oui`,
  `Non` et les noms de fichiers ne sont pas comptés.)
- Une page A4 : le Markdown est mis en page à 10,5 px dans Chrome, mesuré en
  PDF : 1 page, 868 px de contenu, 69 687 o.

## N6 — Totaux (avant → après)

Avant : 1 409 verts ; `essais-app` 144 avec 7 échecs ; `essais-ecran` plantait.

Après (dernier passage, `bash niches/generateur/tout.sh`) :

| Contrôle | Commande | Total | Échec |
| --- | --- | --- | --- |
| tests serveur | `bun test server/__tests__` | 565 | 0 |
| photos | `bun test ./niches/generateur/essais-photos.ts` | 35 | 0 |
| exemples | `bun run niches/generateur/exemples.ts` | 238 | 0 |
| poids | `bun run niches/generateur/essais-poids.ts` | 49 | 0 |
| sécurité | `bun run niches/generateur/securite.ts` | 258 | 0 |
| écran | `bun run niches/generateur/essais-ecran.ts` | 116 | 0 |
| app | `bun run niches/generateur/essais-app.ts` | 144 | 0 |
| recherche | `bun run niches/generateur/essais-recherche.ts` | 77 | 0 |
| fiche | `bun run niches/generateur/fiche.ts` | 54 | 0 |
| accessibilité | `bun run niches/generateur/essais-accessibilite.ts` | 147 | 0 |
| contraste | `bun run niches/generateur/essais-contraste.ts` | 39 | 0 |
| textes | `bun run niches/generateur/essais-textes.ts` | 31 | 0 |
| doc | `bun run niches/generateur/essais-doc.ts` | 51 | 0 |
| feuille entretien | `bun run niches/generateur/feuille-entretien.ts` | 4 | 0 |
| parcours | `bun run niches/generateur/parcours.ts` | complet | « Aucun problème. » |

Total : 1 808 contrôles verts, 0 échec (1 409 avant). Les 399 de plus :
+18 tests serveur (4 photos-alt + 14 de l'agent HISTOIRES), +39 contraste,
+31 textes, +51 doc, +260 écran et app revenus au vert.

## Ce qui reste ouvert

- Rien de bloqué dans les points N1 à N6.
- `main` reste à `c559233` ; `niches-proto` n'y est pas fusionnée.

## Ce que je n'ai pas pu vérifier

- Safari et Firefox : non testés ; les captures et mesures viennent de Chrome.
- Vrai iPhone : non testé (largeurs 375 et 1280 émulées seulement) ; voir
  `TEST_IPHONE.md`.
- Vraie 4G et temps de chargement réel : non mesurés.
- Vrai HEIC d'iPhone : la règle de refus existe et est testée sur des octets
  synthétiques, pas sur un fichier sorti d'un iPhone.
- `.htaccess` chez o2switch et `_headers` chez Cloudflare : non déployés ici,
  donc non vérifiés en ligne.
- Lecteur d'écran réel, zoom 200 %, tabulation réelle touche par touche.
