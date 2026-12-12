# STYLE.md — mesurer les références, corriger le moteur

Analyse faite sur les vidéos du dossier `vidéo_exemple/` (6 exemples variés) et sur un
rendu de l'app, tous en 1080 × 1920 (9:16).

## 1. Méthode (reproductible)

Aucun `ffmpeg` sur ce poste : l'extraction est faite dans Chromium (la même chaîne que le
moteur de rendu de l'app), via un serveur local hors projet (port 4411/4412) et une page
de test (`probe.html`, `rt.html`) :

- **Images** : une vignette par seconde au minimum (24 par vidéo en planche, plus des
  images pleine résolution pour les visages, la typo et les décors) ;
- **Coupes** : échantillonnage à 4 images/s en lecture accélérée (×6), différence moyenne
  sur une vignette 64 × 36 en niveaux de gris, seuil = 2,2 × la médiane des différences
  (plancher 12/255) ;
- **Audio** : décodage `decodeAudioData`, enveloppe RMS par 20 ms, segments de parole et
  silences (seuil = 1,8 × la médiane du niveau) ;
- **Métadonnées** : `videoWidth/videoHeight`, durée, images/s via `requestVideoFrameCallback`.

Corpus mesuré :

| Repère | Fichier (raccourci) | Durée | Images/s |
|---|---|---|---|
| A | « le soleil se gagne avec une corde » | 129,7 s | 30 |
| B | « on vit dans la bouche d'un crocodile géant » | 139,4 s | 29 |
| C | « COINCÉ 16H dans un ASCENSEUR » | 275,8 s | 29 |
| D | « 1 % de la force de SAITAMA » | 192,3 s | 30 |
| E | « Un homme dort ton lit depuis 5 jours » | 85,6 s | 29 |
| F | « Cé vré » | 67,5 s | 50 |
| APP | rendu de l'app (`v_mxb1bf4egkao`) | 95,1 s | 30 |

## 2. Rythme des plans (mesuré)

| Repère | Coupes | Plans/min | Plan médian | 25 % | 75 % | Plan mini |
|---|---|---|---|---|---|---|
| A | 80 | 37 | 2,07 s | 1,23 s | 2,60 s | 0,33 s |
| B | 35 | 15 | 2,90 s | 1,46 s | 5,10 s | 0,60 s |
| C | 210 | 46 | 1,25 s | 0,88 s | 2,00 s | 0,36 s |
| D | 150 | 47 | 1,47 s | 0,90 s | 2,23 s | 0,37 s |
| E | 68 | 48 | 1,66 s | 1,26 s | 2,33 s | 0,37 s |
| F | 47 | 42 | 1,50 s | 1,17 s | 2,08 s | 0,58 s |
| **APP (avant)** | 80 | 50 | **1,87 s** | 1,43 s | **2,07 s** | 0,53 s |

Deux constats :

1. **La cadence globale est bonne** (50 coupes/min contre 15 à 48 chez les références) :
   le nombre de plans n'était pas le problème.
2. **La variété manque** : 75 % des plans de l'app tiennent entre 1,43 s et 2,07 s, soit
   ±0,3 s autour de la médiane, quand les références vont de 0,9 s à 5,1 s. Un montage qui
   découpe toujours à la même longueur donne une impression mécanique, même au bon tempo.

## 3. Cadrage

- **Formats de plan** : gros plan visage (la tête occupe 40 à 60 % de la hauteur), plan
  taille (personnage 55 à 70 %), plan large avec le décor et des figurants (personnage
  20 à 35 %), insert sur un objet, deux-personnages côte à côte.
- Les références **ne coupent jamais la tête** : quand le cadre serre, c'est le buste qui
  sort, jamais le crâne ni l'épaule.
- Les personnages **se déplacent dans le cadre** (entrée par le côté, marche, arrêt) mais
  la caméra les garde entiers.
- Alternance systématique : un plan large qui situe le lieu, puis un plan serré sur la
  réaction ; jamais deux fois le même cadrage d'affilée.

## 4. Décors et lumière

- **Densité** : chaque image contient un premier plan (objet, plante, banc, foule), un
  plan moyen (le personnage et son décor) et un arrière-plan (rue, bâtiments, ciel avec
  dégradé et brume). Une image avec un seul personnage sur un fond uni n'existe pas.
- **Lumière** : soleil franc, ombres douces portées au sol, ciel bleu dégradé, brume
  légère au fond (profondeur), couleurs saturées (rouge/jaune/vert francs).
- **Intérieurs** : murs colorés, fenêtre éclairée, meubles nombreux, objets au mur,
  tapis ; la pièce se lit en une image.
- La ville reste présente en arrière-plan des histoires urbaines (immeubles, enseignes,
  voitures, foule).

## 5. Personnages

- Proportions « blocs » : grosse tête cubique, buste étroit, bras fins, grosses chaussures
  (style Roblox), ou cartoon 2D à grosse tête dans les repères C/D/E.
- **Visages expressifs** : sourcils mobiles, yeux qui s'écarquillent, bouche ouverte sur
  la parole, joues roses quand le personnage sourit.
- **Identité stable** : même coiffure, même tenue, même teint du début à la fin.
- Gestes liés à l'action (montrer, attraper, se cacher, courir, tomber), pas une
  gesticulation permanente.

## 6. Sous-titres et titres

- **Sous-titres** : bas de cadre (78 à 88 % de la hauteur), 1 à 3 mots, blanc gras avec un
  contour noir épais, **mot-clé en jaune** (#ffd23f), taille 6 à 7 % de la largeur.
- **Titre de scène** : petit (6 à 7 % de la largeur), blanc, en haut du cadre, jamais un
  bandeau qui mange le visage.
- Repères D/E/C : cartouche de titre discret en haut, badge « Partie 1 » en bas.

## 7. Son

| Repère | Segments de parole | Silence médian |
|---|---|---|
| A | 91 sur 129,7 s | 0,88 s |
| B | 82 sur 139,4 s | 0,76 s |
| APP (avant) | 152 sur 95,1 s | 0,28 s |

La voix de l'app est **plus hachée** : un silence court toutes les 0,6 s environ, contre
1,4 à 1,7 s chez les références. Cause identifiée : un blanc de 0,3 s entre chaque scène
(`GAP`) plus des phrases courtes.

## 8. Structure des histoires

- Accroche en une phrase, énoncée dans les 3 premières secondes, sur un plan qui montre
  déjà le phénomène.
- Puis une règle du monde par scène, chacune avec un exemple concret et un personnage.
- Chute en boucle : la dernière scène rappelle l'accroche et pose une question.

## 9. Écarts constatés (rendu de l'app avant corrections), du plus gros au plus petit

| # | Écart | Constat mesuré | Note /10 |
|---|---|---|---|
| 1 | **Cadrage** | personnages coupés par le bord (tête et épaule), plan serré sur un fond vide | 3 |
| 2 | **Décors** | fond uni (bande de couleur + ciel), aucun premier plan, aucun figurant hors rue | 4 |
| 3 | **Sous-titres / titre** | titre géant en haut (10 % de la largeur) qui écrase le visage ; sous-titres petits (5,8 %) sans mot-clé coloré | 4 |
| 4 | **Rythme** | plans trop réguliers (P75 = 2,07 s pour une médiane de 1,87 s) | 6 |
| 5 | **Lumière** | éclairage plat, peu d'ombres portées, couleurs délavées au fond | 6 |
| 6 | **Personnages** | proportions correctes, mais peu d'expressions et gestes rares | 7 |
| 7 | **Son / voix** | voix hachée (silence toutes les 0,6 s), pas de respiration entre les scènes | 6 |
| 8 | **Script** | phrases longues, pas d'accroche « dans cette ville », chute faible | 6 |

Les corrections sont appliquées dans cet ordre, puis mesurées à nouveau (voir la section
« Contrôle » en fin de fichier, mise à jour après chaque rendu).

## 10. Contrôle — rendu complet de l'app après corrections

Vidéo rendue par l'app (`data/media/test_style_v3.mp4`, 90,7 s, 1080 × 1920, 30 im/s,
94 Mo, avec voix et effets), comparée à la même chaîne de mesure que les références.

### Rythme des plans (mesuré sur le rendu)

| Version | Coupes | Plans/min | Médiane | 25 % | 75 % | Mini | Maxi |
|---|---|---|---|---|---|---|---|
| Avant | 80 | 50 | 1,87 s | 1,43 s | 2,07 s | 0,53 s | 1,87 s |
| Après | 61 | 40 | **1,46 s** | 1,13 s | **2,44 s** | 0,50 s | **5,67 s** |
| Références | 35-210 | 15-48 | 1,25-2,90 s | 0,88-1,46 s | 2,00-5,10 s | 0,33 s | — |

Le rendu entre désormais dans la fourchette des références, et surtout l'écart
médiane/75 % passe de +11 % (rythme mécanique) à +67 % (vraie variété).

### Notes par critère (0-10, référence = 8-9)

| Critère | Avant | Après | Reste à faire |
|---|---|---|---|
| 1. Personnages | 7 | 7,5 | visages encore peu expressifs dans les scènes calmes |
| 2. Décors | 4 | 5,5 | densité et échelle : les références inventent des décors surdimensionnés |
| 3. Lumière / couleurs | 6 | 6,5 | contraste et saturation encore en retrait |
| 4. Cadrage / mise en scène | 3 | 7 | plus aucun personnage coupé ; manque de très gros plans et de plans très larges |
| 5. Sous-titres | 4 | 7 | groupes découpés à la ponctuation, mot-clé jaune, taille 6,4 % |
| 6. Son / voix | 6 | 6,5 | voix toujours monocorde, silence médian 0,3 s contre 0,8 s |
| 7. Script | 6 | 6 (non revérifié) | prompt corrigé, mais aucun script régénéré (quota IA) |

Moyenne : **6,5/10** (avant : 5,1/10).

### Ce qui reste différent des exemples

1. **Échelle et fantaisie des décors.** Les références construisent un monde par
   histoire (ville en bonbon, monde géant, océan rose) ; le moteur réutilise 18 décors
   génériques. C'est le seul écart encore franchement visible.
2. **Densité du premier plan.** L'habillage ajoute lampadaire, banc, arbre, buissons et
   figurants, mais une image de référence contient 2 à 3 fois plus d'objets.
3. **Grain de la voix.** Même à 0,42 s de silence entre scènes, la voix reste plus
   hachée qu'un enregistrement continu.
4. **Script.** Les nouvelles règles (8-14 mots, accroche « Dans cette ville », une action
   visible par scène) n'ont pas pu être testées sur un script neuf sans consommer le
   quota d'IA.

## 11. Référence ciblée — « Dans cette ville, chaque fois que quelqu'un dit ton prénom, tu gagnes… »

Mesure : `data/ref81.mp4` (copie temporaire de la référence), **576 × 1024, 81,3 s**.
Lecture faite sur une planche de 24 images (une toutes les 3,4 s) et sur les images
pleine résolution des visages et des décors.

> Le détecteur de coupes automatique (seuil sur la différence de vignettes) sature sur
> cette vidéo : le mouvement permanent entre deux plans produit plus de différence qu'une
> vraie coupe, il annonce 130 « coupes » à 0,5 s d'intervalle. Les valeurs de découpage
> retenues ici sont donc celles fournies à la main : **81 s, 53 coupes, plans de 0,9 à
> 3,2 s** (≈ 39 plans/min).

### Ce que la référence fait, plan par plan

| # | Trait | Détail observé |
|---|---|---|
| 1 | **Un seul monde dense** | Une place de village (mairie à fronton, colonnes, horloge, panneau lumineux), la rue qui y mène, des maisons à enseignes lisibles, des palmiers, des montagnes au fond. Toutes les scènes se passent dans ce même lieu, filmé sous des angles différents. |
| 2 | **Cycle du jour** | Ouverture en **plein jour** (ciel bleu, soleil franc), bascule en **soirée** (ciel orange, lampadaires allumés), fin en **nuit étoilée** avec **guirlandes** colorées tendues au-dessus de la rue. |
| 3 | **Sous-titre : un mot** | **Un seul mot à la fois**, centré horizontalement, à **≈ 60 % de la hauteur**, **jaune-vert vif** (#d4f23a), très gras, contour sombre épais, léger rebond à l'apparition. Le mot précédent disparaît, il n'y a jamais deux mots à l'écran. |
| 4 | **Voix continue** | Aucun silence audible entre les scènes : la phrase suivante démarre avant que la précédente ne retombe (léger chevauchement). |
| 5 | **Éléments à l'écran** | Pièces « **+1 €** » qui montent autour du personnage, éclats d'or, confettis, panneaux texte (prix, enseignes), lignes de vitesse sur les actions rapides. |
| 6 | **Visages** | Sourcils très mobiles, yeux écarquillés sur le choc, bouche en « O », joues roses, moue triste nette. Le visage porte l'émotion, pas seulement la pose. |
| 7 | **Foule** | Les plans larges et aériens contiennent **8 à 20 figurants** colorés (tee-shirts rouges, verts, jaunes, bleus), jamais une rue vide. |
| 8 | **Angles** | Vue **aérienne** de la ville, **plongée** depuis un balcon, **gros plan visage**, **héros qui marche vers la caméra**, **plan large avec foule**, insert sur un objet. |
| 9 | **Héros récurrent** | Même tenue, même coiffure, même teint du début à la fin : le spectateur le suit d'un plan à l'autre. |

### Écarts du moteur avant cette passe

| # | Écart | Conséquence à l'image |
|---|---|---|
| 1 | Sous-titres par groupes de 3-4 mots, blanc + mot-clé jaune, à 80 % de la hauteur | rythme de lecture différent, texte qui mange le bas du cadre |
| 2 | `GAP` positif de 0,12 s entre deux scènes | un blanc audible à chaque changement de scène, voix hachée |
| 3 | 18 décors génériques, un par scène | l'histoire saute d'un lieu à l'autre, aucune géographie |
| 4 | Lumière figée en plein jour | aucune progression, pas de nuit, pas d'enseignes allumées |
| 5 | Peu d'effets | rien ne « paie » à l'écran quand l'histoire dit qu'on gagne quelque chose |
| 6 | Visages peu expressifs, aucun figurant hors rue | images vides, émotions illisibles en gros plan |

## 12. Corrections apportées et contrôle du nouveau rendu

### Ce qui a changé dans le moteur

| # | Correction | Fichier | Détail |
|---|---|---|---|
| 1 | **Sous-titre : un seul mot** | `web/js/render.js` | `drawCaptions` réécrit. Un mot, centré, à **60 % de la hauteur**, `#d4f23a`, graisse 900 (Arial Black), contour sombre en deux passes, rebond `easeBack` à l'apparition. L'ancien `drawCaptionsToon` (groupes de 3-4 mots + mot-clé jaune) est supprimé. |
| 2 | **Voix continue** | `web/js/render.js` | `GAP = -0.22` : la scène suivante démarre **avant** la fin de la précédente, les voix se chevauchent de ~0,1 s. Plus de blanc entre les répliques. Les fenêtres de scène utilisent `s.start + s.dur + Math.max(0, GAP)`, donc un `GAP` négatif ne casse pas la recherche de scène courante. |
| 3 | **Un seul monde dense** | `web/js/scene3d.js` | `buildWorld()` construit un quartier complet : terrain, collines, 7 montagnes enneigées, rue avec passage piéton, place dallée, 12 maisons à fenêtres et enseignes lisibles, MAIRIE / ÉCOLE / HÔTEL DE VILLE à fronton, horloge, colonnes et drapeaux, palmiers, lampadaires, bancs, étals, panneau « DANS CETTE VILLE », guirlandes, voitures. `setId = api.forceSet || "world"` : toutes les scènes s'y filment. |
| 4 | **Cycle jour / nuit** | `web/js/scene3d.js` | Ciel en `CanvasTexture` dégradée repeinte par palier. `applyTime(t / total)` : jour 0-50 %, couchant 50-80 %, nuit 80-100 % (ciel, hémisphérique, soleil/lune qui descend, brouillard, exposition). Les **étoiles** apparaissent à partir de 74 %, et **fenêtres, enseignes, lampadaires et guirlandes** s'allument ensemble. |
| 5 | **Éléments à l'écran** | `scene3d.js` + `render.js` | Sprites « **+1 €** » (8), **confettis** (40), **éclats d'or** (28) dans un groupe dédié, déclenchés par des mots de la narration (argent/pièce/gagne → pièces ; fête/victoire → confettis ; magie/brille/plaque → éclats). Lignes de vitesse en 2D dans `drawOverlay`. Tout est **déterministe** (calculé depuis `t`), donc le rendu hors temps réel est identique au direct. |
| 6 | **Visages + foule** | `web/js/scene3d.js` | Joues toujours colorées (fortes quand il sourit), sourcils qui montent sur chaque syllabe d'une réplique, bouche en « O » rond sur un choc. **14 figurants** (4 files, 12 couleurs de tee-shirts, âges 12-52) qui parcourent toute la rue. |
| 7 | **Angles du monde** | `web/js/scene3d.js` | `planShotAt` renvoie une bague d'angles pour le monde : `walk` (marche vers la caméra), `wide`, `crowd` (foule), `medium`, `face` (gros plan visage), `top` (plongée), `aerial` (vue aérienne), plus `insert` quand la scène nomme un objet. Chaque scène garantit au moins un plan large ou aérien. |

### Rendu de contrôle (30 s)

- **`data/media/video_monde_30s.mp4`** : 1080 × 1920, **30,05 s**, 21 Mo, voix et effets compris. Encodé depuis le même moteur que l'app (5 premières scènes de l'histoire, `targetSeconds = 30`).
- **`data/media/planche_monde_v1.jpg`** : 24 images du rendu (une toutes les 1,24 s).
- **`data/media/planche_reference_81s.jpg`** : 24 images de la référence, même grille, pour comparer.

Angles obtenus sur ces 24 images (mesurés, pas déclarés) :

| Temps | Angle | Temps | Angle |
|---|---|---|---|
| 0,6 s | medium | 15,5 s | medium |
| 1,9 s | medium | 16,8 s | medium |
| 3,1 s | wide | 18,0 s | face |
| 4,3 s | aerial | 19,2 s | face |
| 5,6 s | aerial | 20,5 s | insert |
| 6,8 s | crowd | 21,7 s | insert |
| 8,1 s | guest | 23,0 s | insert |
| 9,3 s | face | 24,2 s | aerial |
| 10,5 s | insert | 25,4 s | crowd |
| 11,8 s | wide | 26,7 s | medium |
| 13,0 s | wide | 27,9 s | medium |
| 14,3 s | wide | 29,2 s | two |

Sept types d'angle différents en 30 s, aucun cadrage répété plus de trois fois d'affilée.

### Comparaison point par point

| Trait de la référence | Nouveau rendu | Verdict |
|---|---|---|
| Un seul monde dense | Oui : mairie, rue, maisons à enseignes, palmiers, montagnes, 14 figurants | **acquis** |
| Cycle jour → soirée → nuit | Oui : couchant vers 26 s, nuit étoilée à 29 s, guirlandes allumées | **acquis** (visible en fin de vidéo) |
| Sous-titre : un mot, 60 %, jaune-vert | Oui, sur les 24 images | **acquis** |
| Voix continue | `GAP` négatif : plus de blanc entre les scènes | corrigé, à écouter |
| Pièces, confettis, éclats | Oui, pièces « +1 € » visibles aux 26-28 s sur « gagne » | **acquis** |
| Visages expressifs | Sourcils, joues, moue triste et bouche en O lisibles en gros plan | **acquis** |
| 8 à 20 figurants dans les plans larges | 14 figurants, visibles en `wide` / `crowd` / `aerial` | **acquis** |
| Angles variés | 7 types, voir tableau ci-dessus | **acquis** |
| Échelle et fantaisie des décors | Le monde reste un quartier « réaliste » (pas de ville en bonbon) | **écart assumé** |

### Ce qui reste différent

1. **Les inserts d'objet.** Les accessoires sont des blocs simples : cadrés de trop près, ils ressemblent à de gros objets sombres (photo, sac). La caméra a été reculée à 5,6 et l'échelle ramenée à 0,8, mais un accessoire modélisé en volume vaudrait mieux.
2. **La foule est encore clairsemée** dans les plans `medium` : elle n'existe que dans les plans larges.
3. **Le grain de la voix** n'a pas changé (même synthèse), seul le silence entre les scènes a disparu.
4. **Mesures de découpage** : le détecteur automatique sature sur cette référence (mouvement permanent). Le rendu a été vérifié à l'œil sur les 24 images, pas par le détecteur.
5. **Le rendu a été produit en Chrome headless** (GPU, ANGLE/D3D11), pas dans l'app : même code, mais la vidéo n'a pas été relue image par image, seulement la planche des 24 images.


## 13. Durée visée : cible, tolérance, journal des essais

La durée vient de la voix, pas du montage : un script court donne une vidéo courte,
quels que soient les plans. Le script est donc écrit puis la voix est synthétisée et
**mesurée** (bout à bout des MP3, en-têtes de trames via `mp3Seconds`, jamais une
estimation par mots : la voix réelle tourne autour de 3,5 mots/s, pas 2,6).

- **Cible** : 90 s (plan de publication, `targetSeconds`), visée 88 à 92 s.
- **Tolérance** : ±4,5 %, soit **86 à 94 s**. Une première passe sous 86 s déclenche
  une rallonge (puis une seconde si besoin). La mesure porte sur la durée *attendue de la
  vidéo*, **carte de fin comprise** (`END_CARD = 1,6 s`) :
  `(voix MP3 − 0,65 s × 2 × scènes) / débit + 1,6 s`. La carte de fin est incluse parce
  que le spectateur la voit et qu'elle compte dans la durée publiée. Le **0,65 s** vient
  de quatre rendus mesurés : test 3 (131,02 s de voix, 16 scènes → 94,4 s), test 4
  (131,14 s, 13 scènes → 96,6 s), test 5 (141,10 s, 18 scènes → 103,0 s) et test 6
  (135,70 s, 18 scènes → 100,1 s), soit 0,62 à 0,84 s perdues par bout selon les blancs
  internes. La constante est volontairement un peu plus haute que la perte réelle :
  l'estimation est basse, donc la vidéo sort un peu courte plutôt que trop longue, et
  reste dans la tolérance. L'ancien 0,48 s, lui, ne comptait pas les blancs internes que
  `tightenSilence` coupe et surestimait de 8 s.
- **Trop court** : jusqu'à deux rallongements par l'IA (même histoire, mêmes scènes, plus
  de mots). **Trop long** : jusqu'à deux raccourcissements (« vise environ X mots, pas
  plus »), le second seulement si le premier essai laisse encore la vidéo hors
  tolérance.
- Un essai n'est gardé que s'il rapproche la durée de la cible de plus de 2 s ; sinon la
  version la plus proche reste en place et ses MP3 sont conservés, ceux de l'essai écarté
  supprimés. Chaque essai a ses propres fichiers MP3 (`…_s3_a2.mp3`), donc une version
  écartée ne casse pas la version gardée.
- **Journal** : une ligne par essai, dans le log de l'app et dans `video.durationLog` —
  mots lus, voix MP3 mesurée, durée vidéo attendue, version gardée ou écartée.
- L'IA gratuite n'accepte qu'un appel toutes les 45 s : `waitFreeSlot()` attend 46 s entre
  deux appels, sinon le deuxième essai reçoit un 402 et le script retombe en hors-ligne.

## 14. Preuves : `livrables/` est versionné

Chaque rendu de contrôle dépose ses preuves dans `livrables/`, commité sur `main`.

- **Textes** : `report_<test>.txt`, `script_<test>.txt`, `silences_<test>.txt`,
  `audio_<test>.txt` (niveau RMS de la piste du MP4 toutes les 0,5 s, en dB). Le rapport
  donne, scène par scène, le lieu choisi, l'objet nommé, l'objet réellement dessiné,
  l'action et l'humeur du héros, et les cadres vus.
- **Images** : `planche_<test>.png` (une image par scène, numérotée) et
  `still_<test>_{debut,25,60,fin}.png` à 720 px de large.
- **Vidéo légère** : `test<N>_leger.mp4`, 480 px, 15 i/s, moins de 15 Mo. `*.mp4` est
  ignoré : on l'ajoute avec `git add -f`. C'est un rendu de notre moteur, jamais un
  fichier d'exemple.
- Chaque fichier reste **sous 6 Mo** : une planche trop lourde se réduit (grille plus
  petite) plutôt que de sortir du dépôt. Jamais de `data/`, de clé ni de capture d'une
  vidéo d'exemple.

## 15. Mouvement et variété visuelle

Objectifs (pas des rigidités) : le héros bouge, la caméra change, les lieux se
reconnaissent.

- **Actions animées** (`web/js/sets.js`, `sceneAction`) : `run`, `walk`, `jump`,
  `hide`, `fall`, `point`, `dance`, `reach`, `look`, `sit`, `sleep`, `cry`, `laugh`,
  `carry` (porter), `throw` (lancer). Les verbes viennent du texte de la scène.
  Sans verbe, une rotation d'actions prend le relais (`walk`, `carry`, `point`,
  `look`, `jump`, `run`, `dance`) : aucune scène ne reste immobile. `reach` est
  plafonné au quart des scènes (`idx % 4`).
- **Déplacement** (`web/js/scene3d.js`) : le héros traverse le décor. Un plan moyen
  va de x = 2,0 à −1,0 avec un trajet dans la profondeur (z −0,8 → 0,35) ; un plan
  large va de 2,2 à −1,0 ; le suivi en marche va de −2,4 à 2,4. `actMove` allonge le
  trajet de 70 % en course, 30 % en marche, et le raccourcit pour s'asseoir, dormir
  ou danser.
- **Cadres** : `close`, `face`, `medium`, `wide`, `track` (suivi en marche), `top`
  (plongée), `aerial`, `city`, `crowd`, `walk`, `two`, `guest`, `insert`. Trois plans
  ne se suivent jamais avec le même cadre : `shotHist` impose un autre cadre. Le
  troisième plan d'une scène est un suivi en marche en intérieur, une plongée dehors.
- **Tête ≤ 45 % de la largeur** : garde-fou mesuré à l'écran pour tous les cadres
  (il recule la caméra jusqu'à ce que le crâne tienne dans 45 % de la largeur).
  `aerial` sert d'ouverture de lieu dehors et `city` de plan large dans la rue,
  toujours sous la règle « jamais trois cadres identiques d'affilée ».
- **Lieux** : un lieu cité tôt dans la phrase (dans les 22 premiers caractères) passe
  devant le thème du sujet : « Dans la cuisine l'escalier… » se passe dans la cuisine.
  Un décor ne dépasse pas le tiers des scènes (`sceneSets` dans stage3D), sinon la
  scène prend un décor voisin. Le texte choisit le décor parmi 37 (`SET_LABEL`), dont
  pharmacie, laverie, cage d'escalier,
  école, cuisine,
  salon, imprimerie, salle des fêtes, gare/quai, bureau de poste, marché, toit,
  sous-sol, atelier, cinéma, piscine, musée, mairie, palier, grenier, laverie,
  garage, parc, bus… Les lieux dits explicitement (« à l'école », « dans la
  cuisine », « à la poste ») pèsent plus que les mots vagues (« livre », « table ») :
  `SET_WEIGHT`. Rue et devanture passent en dernier recours, et une scène sans
  indice prend un lieu du quotidien par rotation.
- **Doubles** : si l'histoire parle d'ombre, de reflet ou de double, une silhouette
  plate et sombre suit le héros avec un petit décalage (`hasDouble` dans stage3D).
  Un objet du titre revient aussi une scène sur deux (`keyPropEmoji`) : il reste
  visible dans au moins la moitié du film.
- **Caméra** : le premier plan d'une scène est large (ou aérien dehors) et situe le
  lieu ; les plans serrés viennent après. Pas de gros plan pile de face — la caméra se décale en trois-quarts
  (x ≈ 3,4) et glisse pendant le plan ; pendant une action qui déplace le héros,
  un plan moyen devient un plan de suivi. Le héros ne s'assied que si le texte
  dit qu'il s'assied (nommer un banc ne suffit plus).
- **Preuve de mouvement** : la planche montre **trois instants par scène**
  (20 %, 50 %, 80 %). Le diagnostic relève la position du héros aux trois instants :
  `moved` = amplitude en unités. Le rapport compte les scènes où il se déplace
  vraiment (≥ 0,5 unité).
- **Objets courants** : pain, baguette, chaussure, four, étiquette, enveloppe… ont
  leur modèle 3D (`🥖`, `👟`, `🔥`, `🏷`, `✉`) et sortent en nombre si le texte dit
  « sept ». L'emoji de scène ne remplace plus un objet nommé.
- **Second personnage** : un rôle nommé entre dans le champ en plan `guest`, `wide`,
  `medium` ou `two`. Sans objet nommé, la scène montre l'objet du lieu (`objectForSet`) :
  ticket au cinéma, lunettes à la piscine, clé sur le palier.
- **Volume de parole** : 18 à 22 mots par scène (`sceneBudget`, `wordsPerScene = 22`),
  pour que 18 scènes tiennent les 90 s sans dépendre d'un troisième rallongement.
