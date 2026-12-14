# Rapport de la nuit du 15/12 — agent NICHES (branche `niches-proto`)

Session sans surveillance. Un commit par point. Aucune publication, aucun envoi,
aucune installation, aucun compte, aucun appel réel (faux serveur seulement).

## Tableau point par point

| Point | État | Commit | Vérification |
| --- | --- | --- | --- |
| N1 – Budgets de poids | fait | `dbaed24` | `essais-poids` : 49 contrôles, 0 échec ; budgets dans `BUDGETS.md` et dans `BUDGETS` du code ; preuve d'échec dans le script |
| N2 – Boutique sans paiement | fait | `55b3a5f`, `93be32f` | `server/__tests__/produits.test.ts` : 7 tests verts ; `essais-poids` : produits 4 433 o ≤ 20 000 o ; `securite` 258/0 ; CSP dans la page ; captures 375 et 1280 regardées |
| N3 – Feuille d'entretien A4 | fait | `c6040dc` | `feuille-entretien` : 4 contrôles, 0 échec ; PDF Chrome 1 page ; contenu 663 px pour 1 123 px ; capture regardée |
| N4 – Offre d'entretien | fait | `5a2c220` | `grep` : aucun `€`, aucun « euro » ; 70 lignes ; deux formules, prix en cases vides |
| N5 – Accessibilité | fait | `0e55014`, `3c3f499` | `essais-accessibilite` : 147 contrôles, 0 échec, mode clair et sombre ; preuve d'échec et de réussite ; `ACCESSIBILITE.md` |
| N6 – Passage final | partiel | ce rapport | voir « Totaux » ci-dessous : `essais-app` et `essais-ecran` en échec au dernier passage, à cause d'un fichier d'un autre agent |

## N1 — Budgets de poids

- Budgets : accueil ≤ 15 000 o, page produits ≤ 20 000 o, pages légales
  ≤ 12 000 o, CSS commun ≤ 14 000 o, photo principale ≤ 300 ko, copie 900 px
  ≤ 150 ko. Écrits dans `niches/BUDGETS.md` et dans `BUDGETS` (`essais-poids.ts`),
  avec `dansBudget(taille, budget)` strict (égalité refusée).
- Pour passer le CSS commun de 14 194 à 13 933 o, cinq détails décoratifs ont
  été retirés, listés dans `BUDGETS.md` : couleur de `.marque-m`, `color` de
  `.btn-secondaire`, `color` de `.fiche-l b`, seconde ombre de `.barre`,
  `-webkit-font-smoothing`. Rien d'autre n'a été retiré.
- Page produits : 4 433 o pour l'épicerie (budget 20 000 o).
- Preuve d'échec : `dansBudget(budget + 1, budget)` renvoie faux, et le contrôle
  du script échoue.

## N2 — Boutique simple, sans paiement

- Fiche : question `produits` (liste, 12 au plus) avec nom, prix TTC,
  description courte, disponible, sur commande. Le prix est obligatoire.
- Moteur : `produits.html` liée au menu et au plan du site ; un bouton
  « Commander » par produit ; lien `mailto:` avec sujet et corps encodés
  (repli `tel:`, `sms:`, sinon `index.html#contact`) ; aucun panier, aucun
  paiement, aucun JavaScript obligatoire, rien d'externe.
- Dès qu'il y a un produit, `vente.enLigne` passe à « oui » et la CGV est
  produite (avec rétractation et médiateur). « Modèle de départ à relire par le
  commerçant » est présent sur la page. Le mot « conforme » n'apparaît nulle part.
- Quatrième démo « épicerie » : 6 produits (dont un épuisé sur commande, un sur
  commande), métier `epicerie` ajouté au moteur, palette propre (barre brune,
  accent dérivé bleu-violet par le générateur de palette, vérifiée en contraste).
- Tests `produits.test.ts` : 0 produit (ni page ni lien), 1 produit, 12 produits,
  13 produits (12 publiés, message clair « 13 produits … le maximum est 12 »),
  produit sans prix refusé et dit, `<script>` et guillemets inertes dans la page
  et encodés dans le lien `mailto:`, CGV produite, page < 20 000 o avec CSP.
- Captures regardées : `montaj-produits-375.jpg`, `montaj-produits-1280.jpg`
  (6 cartes, prix TTC, bouton Commander pleine largeur, 0 débordement),
  `montaj-epicerie-375.jpg`, `montaj-epicerie-1280.jpg`, `montaj-entretien.jpg`.
  Les captures sont dans le dossier local `niches/captures/` (hors dépôt) et
  dans le dossier de travail, pas dans le commit.

## N3 — Feuille d'entretien

- `niches/generateur/feuille-entretien.ts` écrit `niches/rendez-vous/entretien.html`
  avec `htmlFeuille` et `CSS_FEUILLE` (le mécanisme de la feuille d'appel).
- Mesure Chrome en mode impression : 10 questions, encadré des notes, contenu
  663 px pour 1 123 px (A4), PDF Chrome de 1 page (54 125 o).
- Limite : c'est la même mesure que pour les autres feuilles (hauteur du
  contenu + nombre de pages du PDF), pas une vérification à l'imprimante.

## N4 — Offre

- `niches/OFFRE.md` : une page, deux formules (site neuf ; refonte faite par
  nous), ce qui est livré, ce qui est demandé (feuille d'appel, photos, accord
  sur les textes, informations légales), ce qui n'est pas inclus (publicité,
  paiement en ligne, rédaction sur mesure, référencement payant, photos pro),
  hébergement (le commerçant choisit ; o2switch suggéré), propriété (le
  commerçant).
- Prix : cases vides `[            ]`. Aucune somme en euros dans le fichier.
  Aucune promesse de résultat, de référencement ou de nombre de clients.

## N5 — Accessibilité

- `niches/generateur/essais-accessibilite.ts` : 147 contrôles, 0 échec.
  Règles : un seul `h1`, hiérarchie sans saut, lien et bouton avec nom
  accessible, `alt` sur chaque image (vide permis pour un motif), `lang="fr"`,
  aucun `tabindex` positif, contraste ≥ 4,5:1 sur les couples réels, en mode
  clair et en mode sombre.
- Preuve d'échec : une page fautive fait échouer les huit règles ; une page
  correcte les fait toutes passer.
- Non vérifié (écrit dans `ACCESSIBILITE.md`) : lecteur d'écran réel, Safari,
  Firefox, vrai téléphone, zoom 200 %, parcours clavier réel.
- Point faible mesuré : `accent/fond` de l'artisan à 4,58:1 (marge 0,08).
- Les démos n'ont pas de `<img>` (motifs de fond CSS) : la règle `alt` est
  prouvée sur les pages d'essai, pas sur une page livrée avec photo.

## Totaux des contrôles

Avant (nuit du 14/12) : 1 490 vérifications, 0 échec.

Au dernier passage complet :

| Contrôle | Total | Échec |
| --- | --- | --- |
| tests serveur (`bun test server/__tests__`) | 547 | 0 |
| photos (`essais-photos.ts`) | 35 | 0 |
| exemples | 238 | 0 |
| poids | 49 | 0 |
| sécurité | 258 | 0 |
| écran | 116 | **voir ci-dessous** |
| app | 144 | **7 au dernier passage** |
| recherche | 77 | 0 |
| fiche | 54 | 0 |
| accessibilité | 147 | 0 |
| feuille entretien | 4 | 0 |
| parcours | complet | « Aucun problème. » |

Somme des contrôles hors écran/app : 1 409, 0 échec.

### Échec de `essais-app` et `essais-ecran` au dernier passage

Au dernier passage complet, `essais-app` a 7 échecs sur 144 et `essais-ecran`
plante (`JSON Parse error: Unexpected identifier "ERREUR"`). Cause trouvée :
`web/js/views/settings.js` ne compile pas — il contient `catch (err: any)`,
une annotation TypeScript dans un fichier `.js`. Ce fichier n'est pas dans mon
périmètre : il est modifié et non commité par l'agent HISTOIRES, qui travaille
dans le même dossier au même moment (mtime 00:02:56, pendant ma série de
contrôles). Je ne l'ai pas touché.

- Avant cette modification (à 00:00, puis après la correction du modèle), les
  deux étaient verts avec mes changements : `app` 144 essais 0 échec, `ecran`
  116 essais 0 échec.
- Je n'ai pas pu les remettre au vert sans modifier un fichier d'un autre agent.
  **À relancer** dès que `web/js/views/settings.js` compile.

## Ce qui reste ouvert

- Relancer `essais-app` et `essais-ecran` quand `settings.js` compile (ci-dessus).
- La marge de contraste de l'artisan (4,58:1) reste faible.
- La règle `alt` attend une première photo de commerçant pour s'exercer sur une
  page livrée.
- Les budgets photo (300 ko) et copie 900 px (150 ko) sont dans `BUDGETS.md` et
  contrôlés par `essais-photos` (35/0) ; je ne les ai pas remesurés à la main.
- `web/js/scene3d.js` reste modifié et non commité par l'autre agent : jamais
  ajouté à mes commits.

## Ce que je n'ai pas pu vérifier

- Lecteur d'écran, Safari, Firefox, vrai téléphone, zoom 200 %, tabulation
  réelle touche par touche.
- `essais-app` et `essais-ecran` au dernier passage (raison ci-dessus).
- Les captures sont des rendus Chrome headless ; elles ne remplacent pas un
  essai sur un vrai téléphone.
