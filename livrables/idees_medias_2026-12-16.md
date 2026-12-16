# Idées tirées des vidéos de `medias/` — 16/12/2026

Agent NICHES. Lecture seule sur `C:\Montaj\medias` : aucun fichier n'a été
déplacé, renommé ni supprimé. Aucune vidéo ni aucun son n'entre dans Git.

## 1. Comment j'ai travaillé

- Inventaire : 31 MP4 à la racine (dont un doublon exact, `Video by
  dorian.coquard (1).mp4` = même SHA-256 que `Video by dorian.coquard.mp4`), 5
  MP3 à la racine (les mêmes 5 sons que 5 MP4 : 0xloucash, adrienn.md,
  arty_ecom, benjamin.gads, benjaminpecqueron), et 2 MP3 dans
  `exemples_videos/` (`demo-outil-v3.mp3`, `leo-face-cam-v5.mp3`).
  Total utile : **30 vidéos + 2 démos = 32 sons transcrits**.
- Audio : les 5 MP3 de la racine et les 2 MP3 d'exemples vont directement à
  whisper. Pour les 25 MP4 sans MP3, la piste audio est décodée par Chrome
  (headless, `decodeAudioData`) puis écrite en WAV 16 kHz mono. Tout est dans le
  dossier temporaire du système (`%TEMP%\medias_audio`), rien dans le projet.
- Transcription : `whisper-cli.exe` déjà installé dans `C:\Outils\whisper`
  (modèle `ggml-base`, langue détectée automatiquement, aucune donnée envoyée en
  ligne). 0 appel payant.
- Limites à connaître : le modèle « base » est le plus léger. Les transcriptions
  sont en anglais (la détection automatique a choisi l'anglais pour presque
  toutes, même quand le créateur parle français : le sens reste lisible mais des
  mots sont mangés). Chaque fiche signale ce qui est sûr et ce qui est douteux.
  Les transcriptions brutes restent hors dépôt si besoin de relire.

## 2. Fiches par vidéo

### v01 — 0xloucash — 0:56 — « Collecter des e-mails, et la réponse qui protège la délivrabilité »
Sujet : liste e-mail et délivrabilité.
Idées clés : collecter des e-mails reste le meilleur canal ; offre simple
« réponds bonjour pour recevoir le modèle » ; une réponse à un e-mail est un bon
signal de confiance pour Gmail et améliore la chance d'atteindre la boîte
principale ; automatisation Claude + connecteur e-mail (MCP) pour écrire et
envoyer à chaque inscription.
Pour Montaj : hors générateur de sites. Utile si un jour on ajoute une lettre
d'information ou des demandes de devis par e-mail.

### v02 — adrienn.md — 1:00 — « Structure narrative moderne : démarrer à 70/100 »
Sujet : storytelling vidéo (hooks).
Idées clés : la structure en 5 actes (montée lente) ne marche plus sur les
réseaux ; la narration moderne démarre déjà à 70/100 de tension dans les 5
premières secondes ; pic à 90/100 entre 5 et 10 s, puis détente 20–30 s, puis
nouveau pic, en dents de scie jusqu'à la fin ; pas un seul climax au milieu.
Pour Montaj : pour l'app vidéo. La règle de script de NICHES/HISTOIRES (hook,
scènes courtes) peut reprendre l'idée « commencer à 70 » et « un pic toutes les
20–30 s ».

### v03 — arty_ecom — 0:57 — « Micro-interactions : ce qui rend un site vivant »
Sujet : animations d'interface.
Idées clés : chaque action doit se voir (pas un petit changement, un vrai
retour) ; pour changer un élément, un fondu/flou plutôt qu'un saut brutal (un
saut = impression de bug) ; rebond léger en arrivant en bas de page ; une entrée
d'élément par masque/ligne ; une seule animation à la fois (les débutants en
mettent trop) ; loi de Fitts : un bouton important se voit et se touche de près
(« gros et proche », « petit et loin » = hésitation) ; répondre en moins d'une
seconde sinon on croit que c'est cassé.
Pour Montaj : déjà partiellement couvert (apparition douce 420 ms, survol,
bouton qui s'enfonce, mouvement réduit). À ajouter : retour < 1 s sur les
boutons de la fiche (état « en cours » immédiat), fondu/flou au changement
d'aperçu.

### v04 — benjamin.gads — 1:03 — « 100 visiteurs, 3 achats : corriger la page avant d'acheter du trafic »
Sujet : conversion d'une page de vente.
Idées clés : plus de trafic ne répare pas une page qui fuit ; le premier écran
doit répondre « qu'est-ce que j'y gagne ? » en 5 mots ; un menu de 9 entrées
fait hésiter, en garder 3 ; prix et conditions de retour à côté des photos ; ne
pas demander de créer un compte avant le paiement (le compte après).
Pour Montaj : le générateur ne fait pas de boutique. À reprendre comme
argument de relecture avec le commerçant : une phrase claire en tête de page,
menu court (le menu d'ancres a déjà 3–5 entrées), prix visibles sur la page
produits.

### v05 — benjaminpecqueron — 0:59 — « Détails de design : rayons, OKLCH, dark mode, mobile »
Sujet : finitions CSS / design system.
Idées clés : rayon interne = rayon externe − padding (sinon les coins ne sont
pas concentriques) ; la couleur d'une icône se règle sur son fond (bordures
transparentes) ; HSL n'est pas perceptuellement juste, utiliser OKLCH (surtout
pour les dégradés : en HSL un dégradé passe par du gris) ; icônes au trait plus
fin ; en mode sombre, surfaces plus claires pour créer la profondeur ; sur
mobile, `100vh` pose problème sur Safari, utiliser `100dvh` ; `mix-blend-mode`
pour fondre une image dans le fond.
Pour Montaj : `100dvh` = correctif facile, à vérifier dans le CSS des sites et
du générateur. OKLCH : les palettes sont calculées aujourd'hui en teinte /
saturation / clarté (HSL). Passer les dégradés de l'en-tête en OKLCH est
possible sans changer la teinte, mais demande de refaire `palette.js` et de
prouver que les contrastes restent ≥ 4,8:1 : nouveau, à étudier. Rayon
concentrique : facile à vérifier dans `style.css`.

### v06 — by.lps.studio — 0:56 — « La technique Apple Store : faire toucher avant de payer »
Sujet : parcours d'essai / freemium.
Idées clés : toucher un produit donne envie de le payer plus cher ; poser des
questions à l'entrant et lui dire que le résultat est pour lui, unique,
personnalisé ; mettre son nom, son logo dans l'écran ; montrer le résultat prêt
avant de demander le paiement.
Pour Montaj : l'aperçu en direct du générateur fait déjà cela (le commerçant
voit son site avant de payer). Facile : nommer son commerce dans le titre de
l'aperçu / de la fiche (« Le site de … ») dès le début.

### v07 — callum.theguy — 0:48 — histoire en anglais (moteur magique, tunnel, caillot)
Sujet : aucun rapport avec le web. Transcription courte et incertaine.
Rien à reprendre (hors sujet). À noter : c'est une vidéo de fiction, pas une
vidéo conseil.

### v08 — carlosgpt_ — 0:38 — promotion d'un abonnement vidéo à 49 $/mois
Sujet : publicité pour un outil concurrent tout-en-un (image, vidéo, synchro
labiale, musique, 800 modèles), « open source sur GitHub » d'après la
transcription (mot douteux).
Pour Montaj : veille seulement. Rien à copier. Rappelle l'argument de Montaj :
rendu local et gratuit contre abonnement.

### v09 — charles.unemployed — 0:26 — « 20 micro-animations à connaître »
Sujet : catalogue de micro-interactions (majoritairement en anglais, venant de
librairies de composants).
Idées clés : inclinaison 3D, compteur qui monte, onglets qui glissent, confettis
de succès, apparition « gooey », changement d'icône, avatar qui se lève,
carte de succès, secousse d'erreur, champ qui s'efface, squelette de chargement,
texte qui scintille, menu qui se morphe, toast, bouton « j'aime », « en savoir
plus », case à cocher.
Pour Montaj : garder comme liste de courses pour les états de l'app (chargement,
succès, erreur, enregistré). Voir v25 et v29 pour les plus utiles.

### v10 — clic.droit_ (1) — 0:37 — « DDoS expliqué »
Sujet : attaques par saturation.
Idées clés : 2 000 requêtes/s d'un client contre 5 000/s d'un pirate ; une
attaque simple se bloque sur l'adresse (plus de 20 requêtes/s), la vraie
attaque distribuée (DDoS) ne se bloque pas par adresse sans bloquer les clients ;
d'où un service devant le serveur (Cloudflare).
Pour Montaj : sites statiques chez un hébergeur mutualisé = surface faible ;
`_headers` Cloudflare déjà fourni. Intérêt : vérifier que le site Livré chez
o2switch ne met pas en avant le serveur nu. Pas de travail de code.

### v11 — clic.droit_ (2) — 0:38 — « Le formulaire de contact qui fait perdre des clients »
Sujet : friction du formulaire.
Idées clés : un formulaire à 5 champs (nom, e-mail, téléphone, adresse, message)
est abandonné en cours de route ; le remplacer par une question à la fois, une
réponse = un clic, et le résultat arrive directement sur le téléphone (message
pré-rempli).
Pour Montaj : le générateur n'a volontairement aucun formulaire (contact par
`tel:` et `mailto:`, expliqué dans le README). Piste nouvelle et originale :
générer un lien `https://wa.me/…?text=…` ou un `mailto:` avec le message déjà
écrit et le bouton « Demander un devis » = une question simple. Le téléphone
et l'adresse manquent souvent au rendez-vous : ne pas l'ajouter sans accord
écrit.

### v12 — clic.droit_ — 0:44 — Claude et hébergement gratuit
Sujet : outils IA et hébergements gratuits.
Transcription très dégradée : on comprend « VS Code / la version gratuite »,
Claude, limite de requêtes (100 000 visites/jour), « skills » pour Claude, et
« ton projet en ligne ». Les chiffres et le nom du service ne sont pas fiables.
Rien de solide à reprendre.

### v13 — clovis.apps — 0:59 — « La loi de Hick : une action principale par écran »
Sujet : design d'app.
Idées clés : Uber, Duolingo, TikTok ne laissent presque pas le choix ; plus de
choix = plus d'hésitation ; cinq règles : une seule action principale par
écran ; le bouton principal domine les autres ; cacher les options jusqu'au
moment où elles servent ; ne pas mettre d'options au même niveau ; enlever ce
qui ne sert pas ; une app peut être complexe à l'intérieur, l'écran doit
rester simple.
Pour Montaj : l'app vidéo (écran de création) et le générateur (un bouton
principal par écran : « Créer la fiche », « Vérifier les règles », « Mettre le
site à jour »). Bon à vérifier sur les captures : un seul bouton de couleur
d'accent par écran. Déjà cohérent avec l'usage de l'accent.

### v14 — dorian.coquard — 0:47 — « Signer son premier client pour créer un site »
Sujet : vente.
Idées clés : choisir une niche précise ; lister 100 prospects qui ressemblent
au premier client (ne pas passer par les plateformes de freelance avant d'avoir
un client) ; approche personnalisée, pas de message générique ; proposer un
prix    (500–800 € d'après la vidéo, chiffre à recroiser avec `OFFRE.md`) ;
surtout, apporter du trafic au site du client (SEO, Google Ads, Meta).
Pour Montaj : confirme l'offre de `niches/OFFRE.md` (site neuf / refonte, prix
après entretien, pas de promesse de place). La vidéo vante la publicité ; nous
ne la proposons pas (OFFRE le dit déjà). Règle « 100 prospects » = acheter une
liste ? Attention aux règles de prospection : ce n'est pas dans Montaj aujourd'hui.

### v15 — edmond.aouad.ia — 1:11 — « Pare-feu juridique RGPD avant de vendre un SaaS »
Sujet : obligations légales d'une app web.
Idées clés (transcription partielle, chiffres à vérifier) : bannière de
consentement et cookies ; pas de replay de session activé par défaut (les
enregistrements de visite/interaction sont très encadrés en France) ; e-mails
avec nom de l'expéditeur et description ; abonnement Stripe avec un bouton
d'annulation/pause en ligne (obligation en France) ; page de politique de
confidentialité ; « lettre à Claude » pour corriger la liste.
Pour Montaj : le générateur écrit déjà mentions légales, données personnelles,
CGV. Idée nouvelle et facile : ajouter à la page « données personnelles » un
paragraphe « ce site n'utilise aucun traceur » (c'est vrai : aucune autre
ressource). Pour l'app Montaj (si un jour payante) : bouton de résiliation en
ligne.

### v16 — growwithmath — 0:49 — « Trois accroches dans les premières secondes »
Sujet : hook vidéo.
Idées clés : une seule accroche ne suffit pas ; 1) arrêter le scroll en moins
de 2 s ; 2) créer la curiosité (donner envie de la réponse) ; 3) montrer le
résultat / « ce que tu peux gagner » ; trois prompts à enchaîner.
Pour Montaj : app vidéo. Reprendre dans les règles de script : un hook stop,
un hook curiosité, un hook résultat sur les 3 premières secondes.

### v17 — kingarms.ai — 1:50 — « Un agent IA qui voit l'écran et agit »
Sujet : agent informatique (voix + souris).
Idées clés : l'agent parle, voit l'écran en direct, clique, dessine, écrit un
e-mail en moins d'une seconde ; utile aux personnes handicapées ;
transcription : « Skydive » (?), nom non fiable ; comparaison 11 min contre
1 min.
Pour Montaj : veille technique. Rappelle que nos scripts d'essai (Chrome piloté
par CDP) font déjà partie de cette famille. Rien à reprendre.

### v18 — leogrindars (1) — 0:41 — « Abonnement annuel : à éviter au début »
Sujet : abonnement SaaS.
Idées clés : l'engagement annuel est dur au début (le client exige que ce soit
remboursé, effet sur l'image) ; ajouter de la valeur/fonctions en continu ;
un compteur de ce que le client a gagné/économisé ; relances automatiques ;
mises à jour fréquentes (= preuve qu'il y a du travail derrière).
Pour Montaj : offre niches (pas d'abonnement, à voir). L'idée « compteur de ce
que le client a gagné » (temps gagné, visites) est nouvelle ; pas prioritaire.

### v19 — leogrindars — 0:24 — « Paywall et LCP : l'ordre des écrans »
Sujet : tunnel payant.
Transcription très abîmée. On retire : un paywall placé juste après le LCP
(le premier affichage, ou le bas de la lettre ? doute) casse la conversion ;
l'inscription doit venir avant le paywall ; un résultat affiché à 90 % puis
coupé ; description obligatoire ; lien de paiement.
Confiance faible : à revoir si ce point compte.

### v20 — lucas.toyes — 0:53 — matrice de priorités d'une page (promesse vs réalisation, SEO vs mobile…)
Sujet : choix des arguments d'une page.
Transcription très hachée (listes de paires « X ou Y »). On retient la
conclusion : « tu as beau avoir un bon site, du trafic et de la réassurance, si
ce n'est pas clair et ça ne donne pas envie, … ». Confiance faible sur le
détail. À retenir : la clarté de la promesse avant tout.

### v21 — maceoseen — 0:35 — checklist technique de mise en ligne
Sujet : à vérifier avant de livrer un site.
Idées clés : forcer HTTPS ; page 404 personnalisée ; politique de
confidentialité ; CGV ; responsive ; contraste ; images optimisées et
`loading="lazy"` ; title et meta description ; texte alternatif ; robots.txt ;
Search Console ; image de partage Open Graph ; liens ; anti-spam ; appel à
l'action clair.
Pour Montaj : c'est la liste des 20 règles du générateur. Déjà couvert :
HTTPS/HSTS, 404, confidentialité, CGV, responsive, contraste, alt, robots,
sitemap, partage Open Graph, `loading="lazy"`, sitemap, CTA. À ajouter à la
grille des 20 règles : Search Console ? (ça se fait chez l'hébergeur, pas dans
le fichier) et image de partage si le commerce a une photo.

### v22 — matteocourquin (1) — 0:20 — « Les 12 principes de Disney »
Sujet : animation (liste).
Idées clés : squash & stretch, anticipation, mise en scène, pose à pose,
enchaînement, entrée/sortie douce, arcs, action secondaire, rythme,
exagération, dessin solide, attrait (appeal).
Pour Montaj : app vidéo (dessin animé). Les personnages pourraient anticiper
avant un geste clé et suivre le mouvement (follow-through).

### v23 — matteocourquin (2) — 0:43 — checklist SEO complète
Sujet : référencement.
Idées clés : Search Console ; corriger l'indexation ; fil d'Ariane ;
canoniques ; Core Web Vitals ; maillage interne ; structure des titres H1/H2 ;
contenu original ; backlinks de qualité ; URL propres et descriptives ;
liens 404 ; rendu JavaScript ; cannibalisation ; mobile ; E-E-A-T ; titres
entre 50 et 60 caractères ; meta description ; texte alternatif des images ;
sitemap ; concurrence.
Pour Montaj : déjà : canonical, JSON-LD, titles, meta description, alt,
sitemap, 404, liens. Nouveau et facile : contrôle automatique de la longueur
du title (≤ 60) et de la meta description (≤ 160) dans les 20 règles et le
générateur ; un seul H1 par page (vérifier) ; fil d'Ariane absent (pages
multi-sections = une seule page, donc peu utile). E-E-A-T et backlinks : hors
de ce que le générateur peut promettre.

### v24 — matteocourquin (3) — 0:47 — « La règle 60/30/10 des couleurs »
Sujet : palettes.
Idées clés : 60 % fond neutre, 30 % une nuance du fond, 10 % couleur de marque
sur ce qu'on veut faire toucher ; test : plisser les yeux, si plus d'une chose
ressort, la couleur de marque est trop présente.
Pour Montaj : **déjà couvert** : la règle est déclarée et vérifiée par
`essais-contraste.ts` (60/30/10). La vidéo peut servir de référence dans
`niches/PALETTES.md`.

### v25 — matteocourquin (4) — 0:45 — « Micro-interactions et temps de réponse »
Sujet : animations d'interface (proche de v03).
Idées clés : confirmer un succès par une petite pulsation plutôt qu'un signe
(ou une coche ?) ; changer un élément par un fondu (avec du flou) plutôt qu'un
remplacement sec ; rebond élastique en fin de page ; entrée par masque ; une
seule chose animée à la fois ; moins animer ce qui est vu 100 fois par jour
(lassitude) ; loi de Fitts : gros et proche ; délai < 400 ms sinon impression de
bug.
Pour Montaj : déjà : apparition douce, survols, mouvement réduit. Facile à
ajouter : pulsation de succès sur le bouton « Vérifier les 20 règles » /
« Site à jour », et un état pressé immédiat (< 400 ms) sur tous les boutons de
l'app.

### v26 — matteocourquin — 0:36 — « SEO local gratuit »
Sujet : visibilité locale.
Idées clés : fiche Facebook complète (nom + ville) ; annuaires et articles
locaux ; forums du secteur ; Google Business Profile ; publications Facebook
avec la ville ; Medium (lent, faible impact) ; mentions Reddit fortes sur
Google et les réponses.
Pour Montaj : hors générateur. À mettre dans la feuille de rendez-vous ou
`OFFRE.md` comme conseil après la livraison : créer la fiche Google Business
(l'outil le plus utile, gratuit) — à proposer sans le faire à la place du
commerçant (compte).

### v27 — matthis.debar — 1:00 — « 3 galeries de sites pour s'inspirer »
Sujet : inspiration de design.
Idées clés : galeries de sections (captures de vrais sites, filtrables par
style) ; galerie de formulaires / blocs de newsletter ; galerie de blocs ;
prendre une capture d'un bloc et demander à Claude de le refaire avec ton
texte.
Pour Montaj : méthode de travail pour `niches/REFERENCES.md` (déjà des notes
de lecture de sites de référence, sans rien copier). Les noms des 3 sites ne
sont pas fiables dans la transcription.

### v28 — renaldvie_ — 0:55 — « 5 plugins pour un meilleur design assisté par IA »
Sujet : outils pour Claude Code (notre façon de coder).
Idées clés : un plugin qui cherche de vraies références de design ; « Web
Design Guidelines » (règles de design de Vercel / accessibilité ?) ; un design
system complet (couleurs, types, espaces, boutons) ; un « ImageToCode » ;
Playwright/CLI qui donne à Claude un navigateur pour prendre une capture et
corriger l'affichage avant livraison.
Pour Montaj : nos scripts `z-shot.ts` et les essais Chrome font déjà la
capture et la vérification. Les noms des plugins ne sont pas sûrs (whisper
« Teiskill », « PayWidesCLI ») : je ne les recommande pas sans les vérifier.
Aucune installation.

### v29 — shiv.remastered — 1:23 — « 13 animations qui donnent l'air d'un site cher »
Sujet : micro-interactions (liste).
Idées clés : bouton qui s'enfonce puis rebondit ; onglet actif qui glisse ;
compteur qui monte ; carte qui s'agrandit depuis sa place ; bouton qui suit un
peu la souris ; halo qui suit la souris ; icône qui se transforme ; bouton qui
s'étend ; entrée par la droite et qui repart par la gauche selon le sens de la
navigation ; tri animé ; glisser-déposer qui pousse les autres ; animation qui
peut s'interrompre ; annulé/« undo » animé.
Pour Montaj : déjà : onglet/section actif souligné, apparition douce, survols.
Facile et sans risque : l'indicateur de section qui glisse dans le menu
d'ancres du site (transition de 2 px), et la pulsation de succès dans l'app.
Le reste (bouton magnétique, halo, drag & drop) est trop pour un site vitrine
de commerce.

### v30 — titouann.ptr — 0:22 — « Deux couleurs suffisent »
Sujet : palettes simples.
Idées clés : noir et blanc + une touche de vert (ou de corail) ; bleu marine et
crème + corail ; vert forêt et beige + violet électrique ; 80 % du travail en
deux couleurs, la couleur « bizarre » sur 10 % et seulement sur le bouton sur
lequel on doit cliquer.
Pour Montaj : **déjà couvert** par la palette par métier (une teinte + un
accent sur le bouton, 60/30/10). Sert de second exemple pour `PALETTES.md`.

### v31 — `exemples_videos/demo-outil-v3.mp3` — 4:05 — démo de l'outil vidéo (voix de Sacha, « Louti » ?)
Sujet : démo d'une app qui programme et poste des vidéos courtes.
Idées clés : application simple avec un bouton « créer » ; programmation de
vidéos, historique, plusieurs chaînes, regroupement de toutes les vidéos ;
équipe d'agents (« radar ») qui regarde les chiffres, ce qui marche, les
concurrents, les sujets et les structures qui retiennent.
Pour Montaj : c'est le frère de l'app Montaj. Les noms exacts et le tour des
écrans ne sont pas fiables. Idées à retenir pour l'app : onglet « Radar »
(déjà l'Analyse), l'historique par chaîne, l'aperçu de ce qui a été programmé.

### v32 — `exemples_videos/leo-face-cam-v5.mp3` — 2:51 — démo face caméra (voix de Léo)
Sujet : présentation de l'outil de contenu automatisé (format, gratuit, 20 €
d'abonnement de départ, Discord, conseil « publie 10–20 vidéos par jour »).
Transcription très dégradée, beaucoup de tics de langage. Rien de concret à
reprendre pour le générateur de sites. Côté app : le format est déjà expliqué.

## 3. Synthèse par thème, et quoi reprendre

### A. Design de site
1. **Règle 60/30/10** (v24, v30) — déjà dans Montaj. Rien à faire.
2. **OKLCH au lieu de HSL pour les palettes et dégradés** (v05) — nouveau,
   moyen. Le dégradé de l'en-tête est aujourd'hui calculé en teinte/saturation/
   clarté ; en HSL deux teintes voisines peuvent griser au milieu. Refonte de
   `palette.js` à risque : chaque palette doit repasser le contrôle 4,8:1, la
   teinte ne doit pas bouger. À faire seulement si un retour montre un dégradé
   terne.
3. **`100dvh` au lieu de `100vh` sur mobile** (v05) — nouveau, facile. Je n'ai
   trouvé aucun `100vh` dans `moteur.js` ni dans `clients.js` aujourd'hui : à
   garder en tête pour le générateur lui-même (plein écran sur mobile). Gain :
   la barre d'adresse de Safari ne cache plus le bas du contenu.
4. **Rayon interne = rayon externe − padding** (v05) — facile. Vérifier les
   cartes (14 px / 10 px aujourd'hui) et les boutons ; aucun contrôle à
   inventer.
5. **Clarté avant tout dans le premier écran** (v04, v13, v20) — déjà
   l'esprit du template (métier, adresse, téléphone, une phrase). Piste :
   vérifier que l'accroche tient en cinq mots.
6. **Bouton unique par écran** (v13) — déjà par l'usage de l'accent (un seul
   bouton accent par page, vérifié par le contrôle). À rappeler au commerçant.
7. **Le nom du commerce visible dès le premier écran** (v06) — facile dans le
   générateur : « Aperçu — Le site de … », sans rien ajouter au site livré.

### B. Animations et micro-interactions
8. **Une seule animation à la fois, respecter le mouvement réduit** (v03, v25,
   v29) — déjà dans Montaj. Rien à faire.
9. **Retour immédiat < 400 ms sur chaque bouton** (v03, v25) — nouveau, facile :
   un état pressé et un état « en cours » dans l'app (Pas de délai perçu).
   Côté site : rien à ajouter, déjà léger.
10. **Pulsation de succès, indicateur d'onglet qui glisse, changement d'icône
    par fondu** (v03, v09, v25, v29) — nouveaux, faciles (CSS seul, 3–4 règles).
    Priorité : pulsation de succès de « Vérifier les 20 règles »/« Site à
    jour » ; le reste est du confort.
11. **Entrée par masque/flou au lieu d'un saut** (v03, v25) — l'apparition douce
    420 ms couvre déjà l'essentiel.
12. **Bouton magnétique, halo souris, drag & drop** (v29) — non retenu : trop
    d'effets pour un site de commerce, et alourdit `etat.js`.
13. **12 principes d'animation** (v22) — pour l'app vidéo (anticipation,
    enchaînement), pas pour les sites.

### C. SEO
14. **Checklist SEO** (v23, v21) — déjà couvert : canonical, title,
    meta description, alt, sitemap, robots, 404, Open Graph, JSON-LD, version
    mobile, poids. Nouveau et facile : ajouter au contrôle « title ≤ 60
    caractères », « meta description ≤ 160 caractères », « un seul H1 ».
15. **SEO local gratuit** (v26) — hors générateur : un encadré « après la mise
    en ligne » dans la feuille de rendez-vous (fiche Google Business, annuaire
    local, Facebook avec la ville). Facile, à faire.
16. **Backlinks, E-E-A-T, cannibalisation** (v23) — non retenu : hors de portée
    d'un site vitrine livré seul, et ne doit faire l'objet d'aucune promesse
    (OFFRE le dit).

### D. IA et outils
17. **Claude + MCP pour l'e-mail** (v01) — hors générateur ; piste si une
    lettre d'information voit le jour.
18. **Agent qui voit l'écran et clique** (v17) — veille ; nos essais Chrome le
    font déjà. Rien à changer.
19. **Plugins de design pour Claude Code** (v28) — méthode de travail ; noms
    non fiables, rien installé. La vérification par capture (Playwright/Chrome)
    existe déjà dans nos essais.
20. **Prendre une capture d'un bloc et demander à l'IA de le refaire** (v27) —
    méthode pour `REFERENCES.md` ; attention à ne rien copier d'un site
    existant (règle déjà écrite dans le README).
21. **Questionnaire en une question à la fois** (v11) — nouveau, mais le
    générateur n'a volontairement aucun formulaire. Piste sans serveur : un
    bouton « Demander un devis » qui ouvre `mailto:` ou `wa.me` avec le message
    déjà écrit. À faire seulement si un commerçant le demande.

### E. Légal et sécurité
22. **Pages juridiques** (v15, v21, v23) — déjà : mentions, données
    personnelles, CGV, bandeau « modèle à relire ». Nouveau et facile : une
    phrase sur la page « données personnelles » : ce site ne pose aucun
    traceur et n'utilise aucun service extérieur (c'est déjà vrai).
23. **DDoS, Cloudflare** (v10) — information ; le paquet `_headers` est déjà
    prévu pour Cloudflare. Rien à coder.
24. **Résiliation en ligne, Stripe** (v15) — concerne l'app si un jour elle est
    payante ; rien aujourd'hui.

### F. Business et astuces
25. **Niche précise, 100 prospects, prix 500–800 €, apporter du trafic** (v14) —
    déjà l'offre `OFFRE.md` (deux formules, prix après entretien, pas de
    promesse de référencement). À ne pas changer sans Sacha.
26. **Pas d'abonnement annuel au début, compteur de valeur** (v18) — pour
    l'offre future de l'app ; pas prioritaire.
27. **Hooks vidéo : démarrer à 70/100, un pic toutes les 20–30 s, trois
    accroches** (v02, v16) — **pour l'app vidéo** (règles de script), pas pour
    les sites. C'est l'idée la plus directement utile de ces vidéos pour le
    reste de Montaj.
28. **Concurrent SaaS vidéo à 49 $/mois** (v08) — veille, argument du 0 €.
29. **Démo outil vidéo et face caméra** (v31, v32) — pour l'app vidéo
    (historique par chaîne, radar) ; transcriptions peu fiables.

## 4. Tableau de décision

| Idée | Source | État dans Montaj | Effort | Décision |
| --- | --- | --- | --- | --- |
| 60/30/10, contraste, teinte unique | v24, v30, v21 | déjà couvert et contrôlé | — | garder |
| Animations douces + mouvement réduit | v03, v25, v29 | déjà couvert | — | garder |
| Pages juridiques + « modèle à relire » | v15, v21 | déjà couvert | — | garder |
| Canonical, OG, JSON-LD, sitemap, 404, alt | v23, v21 | déjà couvert | — | garder |
| Prompt d'aperçu (nom du commerce) | v06 | non | facile | **à faire** |
| `100dvh` mobile, rayon concentrique | v05 | à vérifier | facile | **à faire** |
| Retour < 400 ms + pulsation de succès | v03, v25, v29 | partiel | facile | **à faire** |
| Title ≤ 60, meta description ≤ 160, un seul H1 | v23 | non | facile | **à faire** |
| Phrase « aucun traceur » (données personnelles) | v15 | non | facile | **à faire** |
| Encadré SEO local après livraison (Google Business) | v26 | non | facile | **à faire** (doc) |
| OKLCH pour palette et dégradés | v05 | non (HSL) | moyen, risque | à étudier |
| Bouton `mailto:`/`wa.me` pré-écrit | v11 | non (aucun formulaire) | moyen | à étudier si demande |
| Hooks 70/100, pics toutes les 20–30 s, 3 accroches | v02, v16 | app vidéo | facile | **pour l'app** |
| 12 principes d'animation | v22 | app vidéo | facile | à voir |
| Historique par chaîne, radar | v31 | app vidéo (Analyse) | moyen | à voir |
| Effets souris, drag & drop | v29 | non | lourd | refusé |
| Backlinks, E-E-A-T | v23 | non | hors portée | refusé (pas de promesse) |
| Plugins Claude | v28 | veille | — | rien installé |

## 5. Ce que je n'ai pas vérifié, et ce dont j'ai besoin

- **Qualité des transcriptions** : modèle `base`, langue détectée
  automatiquement. v12, v19, v20, v31, v32 sont les plus abîmées. Si une de ces
  vidéos compte, il faut un modèle plus grand (non installé) ou me dire le nom
  de la vidéo à réécouter.
- **Titres et liens des vidéos** : seuls les noms de fichiers sont dispos. Les
  noms des 3 galeries (v27) et des plugins (v28) sont douteux. Je ne les ai pas
  cherchés sur le web et je ne les recommande pas sans vérification.
- **Aucune image regardée** : je n'ai lu que le son, pas le texte incrusté à
  l'écran (les vidéos montrent peut-être des exemples visuels de sites ou de
  plugins).
- **Aucun fichier de `medias/` modifié** : inventaire et audio copiés dans le
  dossier temporaire du système (`%TEMP%\medias_audio`), hors projet et hors
  Git.
- **Pour la suite** : rien de bloquant. Pour appliquer les 6 idées « à faire »,
  il faut un accord écrit (elles touchent `niches/generateur/` et les
  exemples). Pour l'app vidéo, les règles de script appartiennent à l'agent
  HISTOIRES : le brief v02/v16 lui revient.
