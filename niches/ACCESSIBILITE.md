# Accessibilité — ce qui est vérifié, et ce qui ne l'est pas

Contrôle : `bun run niches/generateur/essais-accessibilite.ts` — 147 contrôles,
0 en échec au 15/12. Il lit les pages livrées des quatre exemples (boulanger,
artisan, coiffeur, épicerie), page par page : accueil, produits, mentions,
données personnelles, CGV, 404. Les couples de couleurs sont mesurés en mode
clair et en mode sombre.

## Les règles vérifiées, page par page

| Règle | Comment | Résultat |
| --- | --- | --- |
| Un seul `h1` | compte des `<h1>` | 1 par page |
| Hiérarchie des titres sans saut | suite des `h1`…`h6` | aucun saut |
| Liens avec nom accessible | texte, sinon `aria-label` ou `title` | 0 lien sans nom |
| Boutons avec nom accessible | texte, sinon `aria-label` | 0 bouton sans nom |
| `alt` sur chaque image | attribut présent et non vide pour une vraie photo ; vide accepté pour un motif décoratif | 0 image sans `alt` ; épicerie : 2 photos décrites |
| Langue de la page | `<html lang="fr">` | présent partout |
| Ordre de tabulation | aucun `tabindex` positif (l'ordre suit le document) | 0 |
| Contraste ≥ 4,5:1 | couples réels : texte/fond, sur-dominante/dominante, sur-accent/accent, accent/fond, doux/fond | voir ci-dessous |

## Contraste mesuré (couples réellement employés)

| Exemple | texte/fond | sur-dominante/dominante | sur-accent/accent | accent/fond | doux/fond |
| --- | --- | --- | --- | --- | --- |
| boulanger | 15,56:1 | 8,33:1 | 6,02:1 | 5,06:1 | 7,71:1 |
| artisan | 15,88:1 | 14,14:1 | 5,90:1 | 5,12:1 | 7,78:1 |
| coiffeur | 15,69:1 | 11,81:1 | 5,89:1 | 5,04:1 | 7,77:1 |
| épicerie | 15,68:1 | 10,62:1 | 6,14:1 | 5,21:1 | 7,78:1 |

Le plus faible est `accent/fond` du coiffeur, à 5,04:1 (marge 0,54 au-dessus de
4,5:1). L'accent est calculé pour viser 4,8:1 au minimum, en mode clair comme en
mode sombre (`essais-contraste.ts` : 39 contrôles, marge la plus faible 0,31
sur les neuf palettes proposées).

En mode sombre, les mêmes couples sont mesurés sur les variables du bloc
`:root[data-mode="sombre"]` : le générateur de palette vise les mêmes seuils
dans les deux modes.

## La preuve d'échec

Le même contrôle tourne sur une page volontairement fautive, et sur une page
correcte :

- page fautive : `h2` sans `h1`, saut `h2 → h4`, lien sans texte autour d'une
  image sans `alt`, bouton vide, image sans `alt`, `lang` absent, `tabindex="3"`,
  gris `#999` sur blanc à 2,85:1 — les huit règles échouent, comme prévu ;
- page correcte : un `h1`, un `h2`, un lien nommé, un bouton nommé, une image
  avec `alt` et une image décorative à `alt=""` — les règles passent.

## Ce qui n'est PAS vérifié

- **Lecteur d'écran réel** (VoiceOver, NVDA, TalkBack) : non testé. Le contrôle
  lit le HTML, il n'écoute pas la page.
- **Safari et Firefox** : non testés. Les captures et les mesures viennent de
  Chrome seulement.
- **Vrai téléphone** : non testé. Les largeurs 375 et 1280 px sont émulées.
- **Zoom 200 % et texte agrandi** : non mesuré.
- **Navigation au clavier réelle** : l'ordre est déduit du document (aucun
  `tabindex` positif), il n'est pas parcouru touche par touche.
- **Mouvement réduit** : la feuille de styles ne pose pas d'animation, donc rien
  à couper ; ce n'est pas mesuré pour autant.
- **Les images des démos** : l'épicerie porte deux vraies photos synthétiques
  (`images/devanture.png`, `images/comptoir.png`) avec un `alt` non vide, et les
  trois autres démos gardent des motifs de fond CSS (`url(images/motif-*.svg)`),
  qui ne sont pas des `<img>`. La règle `alt` s'applique donc aux deux photos de
  l'épicerie et aux pages d'essai ci-dessus. Une photo sans description n'est
  pas publiée : voir `server/__tests__/photos-alt.test.ts`.
