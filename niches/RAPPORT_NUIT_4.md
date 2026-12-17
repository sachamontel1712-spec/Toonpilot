# Rapport de la nuit du 17/12 — retouches et vérifications (agent NICHES)

Branche `niches-proto`, non fusionnée dans `main`. Départ : `599fc66` (= `origin/niches-proto`).
Session sans surveillance. Aucune publication, aucun envoi, aucun compte, aucun payant,
aucune installation. Aucune nouvelle fonction, aucune décision produit.

## Point par point

| Point | État | Commit | Vérification |
| --- | --- | --- | --- |
| N1 – Bouton « Site à jour » de l'app | fait | `6ce4234` | `server/__tests__/boutons-app.test.ts` : 4 tests verts ; `essais-ecran` : « le bouton « Site à jour » pulse au succès » (123 essais, 0 échec) ; Chrome : pressé `matrix(0.96…)` en 0.06 s, succès `succes` 0.34 s, réduit `none/0s/0s` |
| N2 – Scripts servis : plus aucun oubli | fait | `6f4df0e` | `server/__tests__/fichiers-servis.test.ts` : 2 tests verts ; preuve d'échec : retirer `photos.js` de `FICHIERS_PREFILL` → 1 fail ; `essais-app` : 151 essais, 0 échec (chaque script comparé au fichier réel, app et serveur du générateur) |
| N3 – Passe visuelle et réglages | fait | `90bdfe6` | Captures Chrome générateur + aperçu, clair/sombre, 375/1280, mouvement réduit : aucun débordement, aucun texte coupé après correction ; 1 défaut corrigé (titre d'aperçu tronqué à 375 px) |
| N4 – Passage final et rapport | fait | ce rapport | `bun test` : 716 tests, 715 pass, 1 fail (préexistant) ; `tout.sh` : 1 script en échec (le même), 14/15 verts |

## N1 — Retour immédiat et pulsation sur « Site à jour »

- `web/app.css` : `.btn:active:not(:disabled)` passe à `transition-duration: 60ms` ;
  `.btn.succes` joue `succes 340ms ease` (`@keyframes succes` : 1 → 1,06 → 1) ;
  `@media (prefers-reduced-motion: reduce)` coupe `transition` et `animation` du bouton.
- `web/js/views/clients.js` : `pulsationSucces(el)` (retire `succes`, force le reflow,
  repose la classe, retire après 380 ms). Appelée dans `mettreAJour` **après** le POST
  `/site` réussi et le rafraîchissement de l'aperçu, jamais dans le `catch`. Les deux
  boutons qui passent par `mettreAJour` (`#maj-site` et `#barre-maj`) en bénéficient.
- Rien d'autre changé dans l'app ni dans le générateur pour ce point.
- Mesure Chrome (générateur, même geste) : `mousePressed` → `matrix(0.96, 0, 0, 0.96, 0, 0)`
  avec `transition-duration: 0.06s` ; en mouvement réduit, classe `succes` posée →
  `animationName: none`, `animationDuration: 0s`, `transitionDuration: 0s`.

## N2 — Scripts et feuilles servis

Inventaire de toutes les pages HTML sous `niches/` :

| Page | Références locales | Servi par |
| --- | --- | --- |
| `niches/generateur/index.html` | 10 scripts : `fiche.js`, `recherche.js`, `palette.js`, `palettes.js`, `reglages.js`, `moteur.js`, `photos.js`, `regles.js`, `donnees-demo.js`, `formulaire.js` | app : `/niches/pre-remplissage/<fichier>` (`FICHIERS_PREFILL`) ; générateur : `serveur.ts` sert tout son dossier |
| `niches/exemples/*/{index,mentions-legales,confidentialite,cgv,404,produits}.html` | `style.css`, `etat.js` | copiés dans le site livré / servis par `/sites/<id>/…` |
| `niches/controle/index.html` | `../generateur/{palette,moteur,regles,donnees-demo}.js` | page de contrôle locale, non servie par l'app ni par `serveur.ts` |
| `niches/rendez-vous/*.html`, `niches/fiches/*` | aucune | — |

- Aucun fichier référencé ne manque sur le disque. `photos.js` était déjà dans
  `FICHIERS_PREFILL` (commit `1e2ea6d`) : aucun oubli réel à corriger.
- `server/__tests__/fichiers-servis.test.ts` : (1) chaque `<script src>` et
  `<link rel="stylesheet" href>` local de toutes les pages de `niches/` existe ;
  (2) les scripts du générateur sont exactement la liste `FICHIERS_PREFILL` (ni oubli,
  ni surplus). Preuve d'échec : retirer la ligne `"photos.js"` → échec
  `le générateur charge exactement les scripts servis par l'app` (1 pass / 1 fail) ;
  ligne remise aussitôt.
- `niches/generateur/essais-app.ts` : la page réelle est lue, puis chaque script est
  téléchargé depuis l'app (`/niches/pre-remplissage/<script>`) et depuis le serveur
  du générateur (port libre) ; statut 200, type JavaScript, et contenu identique au
  fichier (un fichier absent renverrait la page HTML de l'app en 200 : la comparaison
  le rejette). 151 essais, 0 échec.

## N3 — Passe visuelle (Chrome sans fenêtre, captures regardées)

Conditions : générateur (`file:///C:/Montaj/niches/generateur/index.html`) et aperçu
autonome du moteur (données de démonstration, CSS inclus), thèmes clair et sombre,
largeurs 375 × 812 et 1280 × 900 (le générateur mesure 1265 px de contenu à cause de
sa barre de défilement), `prefers-reduced-motion: reduce`.

- **Générateur** : aucun débordement horizontal (`largeurDoc == largeur vue`),
  aucun texte coupé, contrastes lisibles dans les deux thèmes. À 375 px, le titre de
  la barre d'aperçu était coupé en « Aperçu — Le site de Boulangerie des Quat… » :
  corrigé dans `niches/generateur/index.html` (sous 640 px, la barre passe à la ligne :
  titre sur toute la largeur, boutons Ordinateur/Téléphone en dessous ; le nom du
  commerce est entier). Après correction : `coupes: []`, captures clair et sombre
  revérifiées. Sans changement à 1280 px.
- **Aperçu** : aucun débordement à 375 et 1280, thèmes clair et sombre, aucun texte
  coupé. En-tête, formules, photos, pied de page lisibles ; contrastes vérifiés à
  l'œil et par `essais-contraste.ts` (39/0).
- **Boutons** : état pressé immédiat mesuré (`matrix(0.96…)`, 0,06 s) et mouvement
  réduit qui annule transitions et pulsation (`none/0s/0s`). Cliquer « Vérifier les
  20 règles » sur la démo montre « 17 réussi · 1 raté · 2 non vérifié — B1 : 8 bloc(s)
  de plus de 120 caractères » : constaté, non corrigé (contenu de la démo, hors
  retouche visuelle) ; à valider.
- Observation non modifiée : à 375 px, le formulaire du générateur est très long
  (~14 900 px) et l'aperçu est en bas de page (mise en page existante, `45dvh`).

## N4 — Totaux (avant → après)

Avant (début de session, `599fc66`) : `bun test` 710 tests, 709 pass, **1 fail**
(`lien.test.ts` : « le binaire du tunnel reste hors du dépôt », `.gitignore` contient
`outils/*` et non `outils`) ; début de `tout.sh` : tests serveur 1 fail, photos 0,
exemples 243, poids 49, sécurité 258.

Après :

| Contrôle | Total | Échec |
| --- | --- | --- |
| `bun test` (tout le dépôt) | 716 tests / 715 pass | 1 (préexistant) |
| `bun test server/__tests__` | inclus dans `bun test` | 1 (préexistant) |
| photos | 35 | 0 |
| exemples | 243 | 0 |
| poids | 49 | 0 |
| sécurité | 258 | 0 |
| écran | 123 (avant 122) | 0 |
| app | 151 (avant 148) | 0 |
| recherche | 77 | 0 |
| fiche | 55 | 0 |
| accessibilité | 147 | 0 |
| contraste | 39 | 0 |
| textes | 35 | 0 |
| doc | code 0 | 0 |
| feuille entretien | 4 | 0 |
| parcours | code 0 | 0 |

`niches/generateur/tout.sh` : 14 scripts verts, 1 en échec (tests serveur, à cause du
test préexistant ci-dessus). Les 4 `niches/exemples/*/index.html` régénérés par
`exemples.ts` (jour de la semaine) ont été remis en état avant commit.

## Ce qui reste ouvert

- **Test préexistant en échec** : `server/__tests__/lien.test.ts` attend la ligne
  `outils` dans `.gitignore`, qui contient `outils/*`. Hors `niches/` : non modifié.
  À valider / corriger par l'agent en charge de `.gitignore`.
- **B1 sur la démo** du générateur : « Vérifier les 20 règles » signale 8 blocs de plus
  de 120 caractères. Contenu de `donnees-demo.js` / `donnees-*.json`, non modifié ici.
- `niches/controle/index.html` (page de contrôle manuelle) n'est servi ni par l'app ni
  par le serveur du générateur ; ses scripts existent et sont contrôlés.
- Idées « à étudier » (OKLCH, `mailto:`/`wa.me`) et vidéo : non touchées.

## Ce que je n'ai pas pu vérifier

- Safari, Firefox, vrai iPhone : non testés ; mesures et captures faites dans Chrome
  sans fenêtre, largeurs 375 et 1280 émulées.
- Mouvement réduit réel d'un système (réglage iOS/Windows) : émulé par
  `prefers-reduced-motion`.
- Lecteur d'écran réel, zoom 200 %, navigation clavier complète.
- Les captures sont restées dans le dossier temporaire et n'ont pas été commitées.

## À faire valider par Sacha ou Claude

- Le comportement du bouton « Site à jour » dans la vraie app (toast + pulsation sur
  `#barre-maj` et `#maj-site`), non cliqué sur une vraie fiche client.
- Le retour de la démo « Vérifier les 20 règles » (règle B1).
- Le correctif `.gitignore` pour `lien.test.ts`.
