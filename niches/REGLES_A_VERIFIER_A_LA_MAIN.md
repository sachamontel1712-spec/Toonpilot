# Règles à vérifier à la main (2 minutes)

## C4 — « Apparitions douces (bonus) » — non vérifiée : c'est normal

**Ce qu'elle exige.** Si un élément apparaît avec une animation, la durée doit
être de 150 à 250 ms, sans rebond. Les transitions (survol, barre de lecture)
ne comptent pas.

**Pourquoi elle est « non vérifiée ».** Nos pages n'ont aucune animation
d'apparition : les sections se montrent avec une transition de 300 ms (opacité
et déplacement), pas avec une animation programmée. Le contrôle lit donc zéro
durée `animation` et le dit honnêtement, au lieu d'inventer un « réussi ».
Le contrôle a été essayé sur deux pages fausses : 400 ms est refusé, 200 ms est
accepté (test automatique `server/__tests__/regle-c4.test.ts`).

**Vérifier en 2 minutes, dans Chrome sur le PC :**

1. Ouvrir une page du site (par exemple `niches/exemples/boulanger/index.html`).
2. Faire `Ctrl+U` (code source), puis `Ctrl+F`, et chercher `animation:`.
   Résultat attendu : **aucune trouvaille**. Chercher `@keyframes` : aucune
   trouvaille non plus.
3. Chercher `transition:`. Résultat attendu : quelques lignes, dont
   `opacity .3s` — c'est la transition douce des sections, pas une animation.
4. Si un jour une animation est ajoutée : elle doit durer entre `150ms` et
   `250ms`, sans `bounce` / `elastic` / rebond, et la règle C4 le mesurera
   toute seule.

**Si ça ne correspond pas :** envoyer une capture du résultat de `Ctrl+F` sur
`animation:`. C'est tout.
