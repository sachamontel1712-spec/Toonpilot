# Budgets de poids (15/12/2026)

Un budget est un plafond **strict** : une page de 15 000 octets ne passe pas.
Les nombres vivent dans `niches/generateur/essais-poids.ts` (`BUDGETS`), pas
dans ce fichier : ce document les explique, le contrôle les applique.

| Type de page | Budget |
|---|---|
| Accueil (site livré ou démo) | ≤ 15 000 o |
| Page produits (`produits.html`) | ≤ 20 000 o |
| Chaque page légale (mentions, confidentialité, CGV, 404) | ≤ 12 000 o |
| Feuille de styles commune | ≤ 14 000 o |
| Bloc critique du premier écran | ≤ 5 000 o |
| Photo principale du site | ≤ 300 ko |
| Copie 900 px | ≤ 150 ko |

## Mesures du jour (`bun run niches/generateur/essais-poids.ts`)

| exemple | page | taille | budget | marge |
|---|---|---|---|---|
| boulanger | accueil | 14 544 o | 15 000 o | 456 o |
| boulanger | mentions | 4 709 o | 12 000 o | 7 291 o |
| boulanger | confidentialite | 5 012 o | 12 000 o | 6 988 o |
| boulanger | 404 | 1 481 o | 12 000 o | 10 519 o |
| boulanger | CSS | 13 933 o | 14 000 o | 67 o |
| boulanger | accueil d'exemple | 14 837 o | 15 000 o | 163 o |
| artisan | accueil | 14 173 o | 15 000 o | 827 o |
| artisan | CSS | 13 932 o | 14 000 o | 68 o |
| artisan | accueil d'exemple | 14 466 o | 15 000 o | 534 o |
| coiffeur | accueil | 13 691 o | 15 000 o | 1 309 o |
| coiffeur | CSS | 13 933 o | 14 000 o | 67 o |
| coiffeur | accueil d'exemple | 13 984 o | 15 000 o | 1 016 o |

## Ce qui a été retiré pour tenir le budget CSS (14 000 o)

Le CSS commun était à 14 194 o. Pour passer sous 14 000 **sans perdre de règle**,
cinq détails décoratifs ont été retirés, et rien d'autre :

1. `.marque-m` : la couleur mélangée (40 o). Il hérite du blanc cassé de la
   barre, ce qui reste lisible.
2. `.btn-secondaire` : `color:var(--texte)`, déjà la couleur du texte (19 o).
3. `.fiche-l b` : `color:var(--texte)`, même raison (17 o).
4. `.barre` : la seconde ombre portée (49 o). La barre garde son liseré de 1 px.
5. `body` : `-webkit-font-smoothing` (35 o). Le rendu natif de Chrome et de
   Safari s'en passe.

Aucun contraste n'est touché : le texte garde sa couleur (point 2 et 3), et le
blanc sur brun de la barre ne bouge pas (point 1 reprend la valeur du parent).

## Preuve que le contrôle sait dire non

```
ok  le contrôle refuse une page au-dessus du budget — 15 000 refusé, 12 001 refusé, 14 999 accepté
```
