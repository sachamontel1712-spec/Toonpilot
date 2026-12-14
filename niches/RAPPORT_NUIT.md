# Rapport de la nuit — 14 → 15/12/2026

Branche `niches-proto`, un commit par point, aucun push forcé, aucune fusion
dans `main`. `main` n'a pas bougé : `c559233`.

## Point par point

| # | Point | État | Commit | Vérification faite |
|---|---|---|---|---|
| N1 | PNG transparent → jamais de fond noir | fait | `e8d2b08` | 5 tests : logo 640 px gardé en PNG, coin (0,0) alpha = 0, PNG trop lourd (1600 px de bruit) gardé en PNG, photo opaque toujours en JPEG. Le décodage PNG est lu par `server/png.ts` (aucune bibliothèque nouvelle). |
| N2 | HEIC refusé, phrase claire | fait | `e574904` | 3 tests avec un en-tête `ftyp` + marque HEIF : refus avec la phrase exacte, refus même sans type MIME, aucun fichier écrit. **Non vérifié : aucun vrai HEIC d'iPhone.** |
| N3 | Baisse de largeur déclenchée pour de vrai | fait | `cff6c8b` | Image 6000 × 6000 de bruit : 1600 px qualité 80 → 693 ko, 75 → 574, 70 → 496, 65 → 431, 60 → 382 ; puis 1400 px 80 → 474, 75 → 392, 70 → 336, 65 → **289 ko** (retenu). Copie 900 px : **129 ko**. Tableau imprimé par le test. |
| N4 | Réordonner + persistance | fait | `06f081b` | Test A,B,C → C,A,B relu depuis le disque **et depuis un second processus** (redémarrage simulé), façade en tête. Boutons ↑ ↓ déjà présents : 44 × 44 px, `<button>` donc clavier, `aria-label`. Capture de l'écran photo à 390 px regardée dans la série navigateur. |
| N5 | Photo principale dans le premier écran | fait | `f2b3c58` | Mesuré à 375 × 812 : photo 388 → 610 px, bouton d'appel 233 → 284, titre 137 → 172, aucun débordement. À 1280 × 800 : photo 128 → 438, titre 104 → 214, bouton 276 → 327. Captures `niches/captures/nuit-heros-375.jpg` et `-1280.jpg` regardées. HTML du site : 11 400 o. Accueil d'exemple boulanger : 14 953 o (plafond 15 000). |
| N6 | og:image seulement avec un domaine | fait | `a658130` | 2 tests : sans domaine aucune balise (et jamais d'adresse relative), avec domaine une adresse absolue. Sécurité : 258 contrôles, 0 échec. Le champ « domaine » existait déjà dans la fiche. |
| N7 | Survol, focus, zones 44 px | fait | `9638c93` | 4 contrôles ajoutés à `essais-ecran` : 0 `:hover` hors `@media (hover:hover)` (les blocs imbriqués sont retirés avant lecture), `:focus-visible{outline:3px solid}`, 2 Tab réels → contour `solid 3px` sur le premier lien, 14 zones tactiles ≥ 44 px. Capture du focus regardée (`niches/captures/nuit-focus-390.jpg`). |
| N8 | Règle C4 | fait | `4ab44ec` | C4 exige : si un élément apparaît avec une animation, 150 à 250 ms, sans rebond. Le contrôle attrape 400 ms, accepte 200 ms, et dit « aucune apparition animée » quand il n'y en a pas — nos pages n'ont que des transitions. Fiche de 2 minutes dans `niches/REGLES_A_VERIFIER_A_LA_MAIN.md`. |
| N9 | Question « activité » | fait | `037368c` | « visible sur le site » dans la fiche (`modele.json`, `fiche.js`) et sur la feuille (`feuille: true`), 120 caractères au plus, et un texte `<script>` + guillemets sort échappé (`&lt;script&gt;`) sans balise exécutable. |
| N10 | Dossier iPhone | fait | `9589386` | `niches/TEST_IPHONE.md`, 8 cases à cocher, 30 lignes. **Non mesuré en impression** : le fichier tient sur une A4 à 11 pt d'après sa longueur, pas après un vrai passage en PDF. |
| N11 | Entretien commerçant 1 page | partiel | `9589386` | `niches/ENTRETIEN_1PAGE.md` : phrase d'entrée, 10 questions tirées de `QUESTIONS.txt`, quoi noter, 3 critères de besoin, règle « ni promesse ni prix ». **La feuille A4 générée par le mécanisme maison n'est pas faite** (`essais-feuille` n'a pas été étendu). |
| N12 | Plan de fusion, sans fusion | fait | `9589386` | `niches/PLAN_FUSION.md` : 56 commits, 32 fichiers hors `niches/`, essai à blanc `git merge-tree` → **0 conflit**, `main` inchangé (`c559233` avant et après), commande proposée et retour arrière. |
| N13 | Passage final | fait | ce commit | Voir les totaux ci-dessous. |

## Totaux avant / après

| Série | Avant la nuit | Après |
|---|---|---|
| `bun test server/__tests__` | 520 tests / 39 fichiers | **539 tests / 45 fichiers, 0 échec** |
| `essais-photos.ts` | 35 | 35 |
| `exemples.ts` | 216 | 216 |
| `essais-poids.ts` | 33 | 33 |
| `securite.ts` | 258 | 258 |
| `fiche.ts` | 54 | 54 |
| `essais-app.ts` | 144 | 144 |
| `essais-recherche.ts` | 77 | 77 |
| `essais-ecran.ts` | 112 | **116** |
| `essais-photos-ecran.ts` | 18 | 18 |
| `parcours.ts` | 0 problème | 0 problème |
| **Total** | **1 467** | **1 490** |

## Captures regardées

Elles restent sur le poste (`niches/captures/` est dans `.gitignore`) :
`nuit-heros-375.jpg`, `nuit-heros-1280.jpg`, `nuit-focus-390.jpg`.

- **heros-375** — photo dans le premier écran, titre et bouton d'appel
  intacts, rien ne dépasse.
- **heros-1280** — la même à 1280 px.
- **focus-390** — le contour blanc de 3 px sur le premier lien au clavier.

Ce que j'ai vu : la photo occupe la carte de droite, le titre et les deux
boutons restent au-dessus de la ligne de flottaison, et le contour du focus se
détache nettement sur la barre brune.

## Ce qui reste ouvert

1. **N11 : la feuille A4 imprimée** de l'entretien n'existe pas. Le Markdown est
   prêt, le gabarit maison (comme `essais-feuille`) reste à faire.
2. **Les feuilles d'exemple sont à 14 953 o** (boulanger) : 47 octets de marge.
   La prochaine règle CSS ajoutée fera échouer le contrôle de poids — c'est
   voulu, mais il faudra faire de la place.
3. **Le PNG transparent peut dépasser le plafond** (300 ko) quand il est trop
   lourd : on préfère un PNG lourd à un fond noir. L'app le dit « au plafond ».
4. `web/js/scene3d.js` reste modifié et non commité : décision de Sacha.

## Ce que je n'ai pas pu vérifier

- **Safari**, **Firefox** : aucun des deux n'a été lancé. Tout est mesuré dans
  Chrome, en mode émulation.
- **Un vrai iPhone** : le fichier `TEST_IPHONE.md` attend ses réponses.
- **Une vraie 4G** : les poids sont mesurés en octets, pas en secondes.
- **Un vrai HEIC** : seulement un en-tête fabriqué.
- **`.htaccess` chez o2switch** et **`_headers` chez Cloudflare Pages** : les
  fichiers sont écrits, aucun hébergement n'a été contacté (interdit).
- **L'impression A4** des deux fiches : aucun PDF n'a été produit.
