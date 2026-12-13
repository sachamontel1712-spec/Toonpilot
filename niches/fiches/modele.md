# Le modèle de fiche

`modele.json` décrit la fiche vide. L'app (écran de fiche) et le générateur
lisent ce même fichier, et rien d'autre. Une seule source, donc un seul compte.

## Les clés de la racine

- `_lisez_moi` : une phrase d'explication, pas une donnée.
- `_etats` : les trois états, avec leur libellé. `public_sur` est le seul qui
  sort dans la page ; `a_demander` et `manquant` restent dans la fiche.
- `_genres` : `court`, `long`, `liste`. Un seul de ces trois mots est valide.
- `_compte` : `questions` (les 57) et `feuille` (les 53 posées au téléphone).
- `propose` : valeur de départ d'une question à choix, quand il y en a une
  (`m_hebergeurChoix` propose `o2switch`). Les quatre choix de l'hébergeur sont
  `o2switch`, `Infomaniak`, `Cloudflare Pages`, `autre` ; « autre » ouvre les
  trois champs libres `m_hebergeur`, `m_hebergeurAdresse`, `m_hebergeurTel`.
  La différence est toujours de 3 : nom, activité et accroche sont connus.
- `_photos` : la règle des photos, en une phrase.
- `groupes` : les groupes, dans l'ordre d'un appel. Chaque groupe a un `titre`,
  un `quand`, une `aide`, et ses `questions`.

## Une question

- `id` : l'identifiant, stable. Les outils s'en servent, jamais l'écran.
- `question` : la phrase posée. `court` : la forme courte pour la feuille.
- `genre` : `court` (un champ d'une ligne), `long` (une zone de plusieurs
  lignes), `liste` (des sous-champs, répétés jusqu'à `max`).
- `saisie` : quel champ dessiner. `texte`, `email`, `tel`, `horaire`, `choix`
  (avec `options`), `case`, `liste`, `liste-simple`, `photos`.
- `champs` : pour une liste, la place de chaque sous-champ.
- `max` : le nombre de lignes ou de caractères autorisés.
- `horsSite` : vrai = note interne, jamais dans la page.
- `defaut` : l'état de départ, par exemple `public_sur` pour le nom.
- `feuille` : faux = ne s'imprime pas sur la feuille d'appel.
- `champ` et `pour` : le champ du site que la réponse alimente, et l'endroit
  où il sert. Utile pour vérifier qu'aucune question ne se perd.

## Un sous-champ

`champs` est une liste d'objets `{ cle, nom, genre, max }`.

- `cle` : la clé rangée dans la fiche (`nom`, `prix`, `detail`, `src`…).
- `nom` : le libellé lisible, celui que l'écran affiche. Jamais un identifiant.
- `genre` : `court`, `long`, `case` ou `fichier`.

Les sous-champs prévus :

- Prestations : `nom`, `prix`, `description` (détail).
- Formules : `nom`, `prix`, `detail`, `elue` (une seule mise en avant).
- Avis : `texte` (citation), `nom` (prénom), `date`.
- Zone : `nom` (commune).
- Photos : `src` (fichier), `alt` (ce qu'on voit), `metier` (métier concerné).

## Les photos

Une photo est un fichier fourni par le commerce, plus une description écrite
par lui, plus le métier concerné. Aucune image n'est copiée depuis un autre
site, d'un moteur d'images ou d'un réseau social. Aucune image générique n'est
créée pour remplir un manque : sans fichier ou sans description écrite,
la photo ne s'affiche pas, et la section photos dit qu'elles arriveront.

## Ce que le fichier ne contient pas

Aucune adresse, aucun téléphone, aucun prix, aucun avis : les valeurs sont
vides. Elles se remplissent à la main, pendant l'appel, ou par le commerçant.
