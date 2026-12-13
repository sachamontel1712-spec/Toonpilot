# Palettes proposées par métier

Quand la marque n'a pas de couleurs utilisables — pas de logo, ou deux teintes qui
se battent — le générateur ne subit pas la marque : il propose trois palettes
cohérentes pour le métier. Le commerçant choisit, le choix est enregistré dans la
fiche (`reglages.palette`), et la feuille de rendez-vous imprime les trois
propositions à entourer.

Fichier qui fait foi : `generateur/palettes.js`. Ce document le décrit ; les
valeurs sont recopiées de son exécution.

## Méthode en cinq étapes

1. **Identité** — trois adjectifs et le public, avant toute couleur.
2. **Principale** — une seule teinte, portée par l'en-tête une seule fois.
3. **Secondaires** — une seule : voisine de la principale (analogue) ou sa version
   claire (monochromatique). Jamais deux teintes qui se battent.
4. **Fond** — clair, très légèrement teinté, jamais du gris plat.
5. **Texte** — sombre, 4,5:1 au moins sur le fond.

Méthode lue sur shopify.com/fr/blog/palette-de-couleur-pour-site-web (lecture
seule). Les couleurs de cet article sont des exemples de son auteur : aucun hex,
aucun nom repris.

## Schémas retenus et écartés

- Retenus : **monochromatique** (une teinte, deux valeurs), **analogue** (écart de
  10 à 30°), **complémentaire divisée** (l'accent prend la teinte voisine du
  complémentaire, à 162° de la principale).
- Écartés : triadique, tétradique et carré (trop de teintes sur une page de
  commerce local), et le néon (une couleur très vive et claire, refusée par le
  contrôle).

## Les neuf palettes

Chaque palette suit la règle du lot : un seul grand aplat de marque, accent au
bouton principal, contraste ≥ 4,5:1, plafond de 12 % de pixels très saturés, blanc,
gris et noir admis, identité visible.

### Boulanger (commerce de bouche)

| Nom | Schéma | Principale | Version claire | Accent | Fond | Texte | Texte/fond | Texte/aplat | Texte/accent |
|---|---|---|---|---|---|---|---|---|---|
| Fournil | monochromatique | `#7a3f14` | `#c49877` | `#3257b9` | `#fdf8f2` | `#2b1a0e` | 15,82 | 8,24 | 6,56 |
| Seigle | analogue | `#5f4526` | `#7c3f22` | `#4151aa` | `#fbf6ee` | `#251a10` | 15,82 | 8,88 | 7,04 |
| Cuite et cuivre | complémentaire divisée | `#8a4a16` | `#caa383` | `#297799` | `#fdf9f3` | `#2a1a10` | 15,97 | 6,84 | 5,01 |

### Coiffeur (service à rendez-vous)

| Nom | Schéma | Principale | Version claire | Accent | Fond | Texte | Texte/fond | Texte/aplat | Texte/accent |
|---|---|---|---|---|---|---|---|---|---|
| Prune | monochromatique | `#5e2745` | `#b0829b` | `#2e7a67` | `#fdf7fa` | `#2a1320` | 16,38 | 11,34 | 5,13 |
| Terre rosée | analogue | `#a13b52` | `#8f3a63` | `#307e55` | `#fdf7f6` | `#2c1417` | 16,25 | 6,44 | 4,95 |
| Sauge et prune | complémentaire divisée | `#3f6b58` | `#a0b8ad` | `#aa414e` | `#f7fbf9` | `#10201a` | 16,18 | 6,08 | 5,87 |

### Artisan du bâtiment

| Nom | Schéma | Principale | Version claire | Accent | Fond | Texte | Texte/fond | Texte/aplat | Texte/accent |
|---|---|---|---|---|---|---|---|---|---|
| Ardoise | monochromatique | `#2f4257` | `#8999aa` | `#aa5841` | `#f7fafc` | `#101820` | 17,07 | 10,31 | 5,02 |
| Brique | analogue | `#8a3b26` | `#7a4a10` | `#2e7a74` | `#fdf7f3` | `#2a140d` | 16,42 | 7,68 | 5,06 |
| Terre de chantier | complémentaire divisée | `#6b3a20` | `#ba937f` | `#377590` | `#fbf7f2` | `#241a12` | 15,99 | 9,33 | 5,11 |

La version foncée n'est pas dans le tableau : elle est calculée (même teinte,
clarté − 0,13) et sert au dégradé de l'en-tête. L'accent est calculé, jamais choisi
à la main : sa clarté est réglée jusqu'à 4,5:1 sur le fond et sous le texte du
bouton.

## Où on les voit

- **Application** (`generateur/index.html`, groupe « Mise en forme ») : trois
  cartes avec pastilles, nom, schéma et contrastes, un bouton « Choisir », et
  l'aperçu du site à droite qui se met à jour. Le choix s'affiche à côté de la
  liste (« Palette choisie ») et part dans la fiche.
- **Feuille A4** (`rendez-vous/questions-boulanger.html`, `-coiffeur.html`,
  `-artisan.html`) : trois lignes de cinq pastilles à entourer pendant l'appel.
  Une feuille par métier, une page chacune (vérifié à l'impression PDF).
- **Fiche** : `reglages.palette` garde l'identifiant (`boulanger-fournil`, …).
  Changer une couleur à la main retire la palette choisie.

## Contrôle

`generateur/securite.ts` vérifie les neuf palettes : trois par métier, identifiants
uniques, et pour chacune les contrastes, l'écart de teinte, la saturation de
l'accent, l'absence de plage olive et l'absence d'alerte. Il construit aussi trois
sites avec une palette choisie et vérifie que les couleurs sortent telles quelles
dans le CSS livré. Preuves d'échec : accent néon, seconde teinte à 150°, texte de
palette trop clair, site à palette illisible — les quatre échouent comme prévu.

Limite : le plafond de 12 % se mesure sur des captures, pas sur une palette.
Trois des neuf propositions ont été posées sur une page de démonstration et
mesurées ; les six autres sont vérifiées en contraste et en teinte seulement.
Une palette posée sur d'autres contenus reste à capturer.
