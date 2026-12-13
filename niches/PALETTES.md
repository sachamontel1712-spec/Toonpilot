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
gris et noir admis, identité visible. Depuis le 2026-12-13, l'aplat de marque
plafonne à **0,70** de saturation (teinte et clarté inchangées) et l'accent garde
la saturation de l'aplat à **0,15** près.

La colonne « Principale » donne l'aplat, c'est-à-dire la couleur déclarée après
ce plafond. Le plafond ne mord que sur une couleur déjà très saturée : la marque
`#b45309` devient `#a1561c` ; une couleur déclarée sous 0,70 est reprise telle
quelle. La couleur déclarée reste dans le CSS (`--marque`) et sur les petits
traits.

Deux réglages du 2026-12-13, après les captures : **Fournil** passe d'un brun
franc à un brun plus mat (`#7a3f14` → `#6f4a2d`), pour que son accent bleu
suive et descende de 0,57 à 0,42 de saturation ; **Terre de chantier** quitte
l'analogue à trois teintes (brun, ocre, bleu) pour une complémentaire divisée
brun et gris-bleu (`#4c7399`, saturation 0,34) — une seule teinte froide,
discrète, et plus d'ocre.

### Boulanger (commerce de bouche)

| Nom | Schéma | Principale | Version claire | Accent | Fond | Texte | Texte/fond | Texte/aplat | Texte/accent |
|---|---|---|---|---|---|---|---|---|---|
| Fournil | monochromatique | `#6f4a2d` | `#baa290` | `#445ea7` | `#fdf8f2` | `#2b1a0e` | 15,82 | 7,8 | 6,17 |
| Seigle | analogue | `#5f4526` | `#7c3f22` | `#33787f` | `#fbf6ee` | `#251a10` | 15,82 | 8,88 | 5,08 |
| Cuite et cuivre | complémentaire divisée | `#884a18` | `#caa383` | `#2a7798` | `#fdf9f3` | `#2a1a10` | 15,97 | 6,91 | 5,01 |

### Coiffeur (service à rendez-vous)

| Nom | Schéma | Principale | Version claire | Accent | Fond | Texte | Texte/fond | Texte/aplat | Texte/accent |
|---|---|---|---|---|---|---|---|---|---|
| Prune | monochromatique | `#5e2745` | `#b0829b` | `#337b69` | `#fdf7fa` | `#2a1320` | 16,38 | 11,34 | 5,03 |
| Terre rosée | complémentaire divisée | `#a13b52` | `#d4b6bd` | `#357992` | `#fdf7f6` | `#2c1417` | 16,25 | 6,44 | 4,88 |
| Sauge et prune | complémentaire divisée | `#3f6b58` | `#a0b8ad` | `#94575f` | `#f7fbf9` | `#10201a` | 16,18 | 6,08 | 5,54 |

### Artisan du bâtiment

| Nom | Schéma | Principale | Version claire | Accent | Fond | Texte | Texte/fond | Texte/aplat | Texte/accent |
|---|---|---|---|---|---|---|---|---|---|
| Ardoise | monochromatique | `#2f4257` | `#8999aa` | `#986252` | `#f7fafc` | `#101820` | 17,07 | 10,31 | 5 |
| Brique | complémentaire divisée | `#8a3b26` | `#c8a096` | `#297794` | `#fdf7f3` | `#2a140d` | 16,42 | 7,68 | 5,05 |
| Terre de chantier | complémentaire divisée | `#6b4a35` | `#b7a396` | `#4c7399` | `#fbf7f2` | `#241a12` | 15,99 | 7,91 | 4,98 |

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
l'accent **contre celle de l'aplat**, l'absence de plage olive et l'absence
d'alerte. Il construit les neuf sites avec leur palette et vérifie que les
couleurs sortent telles quelles dans le CSS livré, que l'aplat ne dépasse pas
0,70, que l'accent reste à 0,15 et que l'accent ne porte pas le texte courant.
Preuves d'échec : accent néon, seconde teinte à 150°, aplat à 0,78, accent à 1,00
contre un aplat à 0,43, page dont un lien prend l'accent, page dont l'aplat
dépasse 0,70 — toutes échouent comme prévu.

Le cas mesuré du site Frangins (`#b45309` + `#3b5a72`) est un contrôle à lui
seul : aplats `#a1561c`, accent `#3256b8` (224°), seconde `#dab090`, et la note
« couleur adoucie pour la lisibilité ». Le marine n'est plus dans la page.

Limite : le plafond de 12 % se mesure sur des captures, pas sur une palette.
Les neuf propositions ont été posées sur la page de démonstration et capturées
à 375 px, haut et milieu ; Fournil et Terre de chantier ont en plus été
regardées en entier (bas) le 2026-12-13. Une palette posée sur d'autres
contenus reste à capturer.
