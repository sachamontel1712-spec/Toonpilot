[AGENT: NICHES] — README du dossier niches/
Branche : niches-proto. Date : 2026-12-13 (v2 : 20 regles).

Ce dossier contient le premier outil vendable de Montaj : un generateur de site
vitrine statique pour professionnels, plus l'etude qui choisit le metier a viser.

DEUX OFFRES, PAS TROIS
- « Site neuf » : le commerce n'a pas de site, ou un site mort.
- « Refonte faite par nous » : le commerce a un site, on le refait.
L'audit n'est PAS un produit. C'est un argument de vente : il montre au commercant
ce qui cloche, puis on vend le site neuf ou la refonte.

REGLE DE CONTENU (a lire avant toute refonte)
Contenu fourni par le client, accord ecrit avant toute reprise.
- On n'utilise jamais les textes, les photos, les logos ou les codes d'un ancien
  site sans que le commercant les ait fournis lui-meme.
- Une refonte demande deux cases cochees dans le formulaire : « textes et photos
  fournis par le commercant » et « accord ecrit avant toute reprise ».
- Sans ces deux cases, le generateur refuse de telecharger le site.
- Les photos viennent du commercant. Elles sont reduites a 1200 px et compressees
  dans le navigateur. Sans description ecrite par le client, la photo n'entre pas
  dans la page (regle A4).
- Aucune donnee client reelle dans ce dossier : les deux exemples sont fictifs et
  le disent a l'ecran.

CONTENU
- ETUDE.txt      comparaison de 5 metiers. Hypotheses signalees, aucun chiffre invente.
- QUESTIONS.txt  8 questions pour 8 entretiens reels (15 min chacun).
- generateur/    l'outil : formulaire + moteur de generation (aucune dependance).
- controle/      page de test : lance le controle des 20 regles sur chaque site genere.
- audit/         script d'audit d'une page publique (une page, une requete).
- exemples/      deux sites generes : boulanger et artisan (donnees fictives).

UTILISER LE GENERATEUR
1. Ouvrir niches/generateur/index.html dans Chrome, Edge ou Firefox
   (double-clic suffit : rien a installer, aucun serveur, aucune requete reseau).
2. Choisir l'offre, remplir les champs. L'apercu se met a jour tout seul.
3. « Verifier les 20 regles » : affiche reussi / rate / non verifie pour la fiche
   en cours. Le telechargement est refuse si une regle verifiable echoue.
4. « Telecharger le site » :
   - Chrome / Edge : choix du dossier, le site est ecrit en index.html,
     style.css et mentions-legales.html.
   - Autres navigateurs : un seul fichier .html, CSS inclus (sans la page de
     mentions legales, qui demande un dossier).
5. Le dossier obtenu s'ouvre en local (double-clic sur index.html) et se depose tel
   quel sur n'importe quel hebergement statique.

LES 20 REGLES (le chapitre 14 du rapport, avec les changements demandes)
A. Etre trouve sur Google
 A1  Titre de page : 60 caracteres au plus, avec le metier et la ville.
 A2  Description de page : une phrase, 160 caracteres au plus.
 A3  Un seul h1, et il contient le metier.
 A4  Un texte de remplacement sur chaque image.
 A5  Donnees de commerce local en JSON-LD : nom, adresse, horaires, telephone.
 A6  Vitesse : plus grand element <= 2,5 s, decalage <= 0,1, reactivite <= 200 ms,
     images compressees, aux bonnes dimensions, en chargement differe.
     Ces trois cibles sont marquees « a mesurer » : l'outil ne les mesure pas.
B. Faire rester
 B1  Trois lignes par bloc de texte (120 caracteres, coupe a 3 lignes en CSS).
 B2  Aucun paragraphe de plus de 60 mots.
 B3  Cinq entrees de menu au plus, nommees par ce que le client cherche.
 B4  Une seule action principale par ecran.
 B5  Horaires et prix visibles en haut, apres le nom et le metier.
 B6  Etats visibles : le bouton montre qu'il travaille, le resultat s'ecrit a l'ecran.
C. Mise en forme
 C1  Un fond, un texte, un accent : trois couleurs, pas plus.
 C2  Une ou deux polices.
 C3  Images grandes et regulieres : cadre 4/3 commun, largeur et hauteur declarees.
 C4  Apparitions douces de 150 a 250 ms. BONUS : facultatif.
D. Ajouts
 D1  Telephone et adresse cliquables (lien tel: et lien vers la carte).
 D2  Page de mentions legales : modele a completer, sans conseil juridique.
 D3  Contraste du texte calcule : 4,5 au moins.
 D4  Nom, adresse et telephone identiques dans le titre, le JSON-LD et la page.

L'outil applique ces regles par construction : le titre est coupe a 60, le h1 est
compose avec le metier, l'accent est assombri jusqu'a 4,5:1, le menu a 4 entrees,
un seul bouton principal par section. Le controle le reverifie apres coup.

REGENERER LES EXEMPLES (apres une modification du moteur)
    bun run niches/generateur/exemples.ts
Le script ecrit donnees-demo.js, les deux dossiers de exemples/ (index.html,
style.css, mentions-legales.html), puis lance les 20 controles sur chaque site.
Code de sortie 1 si une regle verifiable echoue.

VERIFIER LES REGLES DANS LE NAVIGATEUR
    ouvrir niches/controle/index.html (double-clic)
La page genere les deux exemples avec le moteur, puis affiche un tableau
reussi / rate / non verifie pour chaque regle. Deux sites, 40 controles.

AUDITER UN SITE PUBLIC (argument de vente, pas un produit)
    bun run niches/audit/audit.ts https://exemple.fr
    bun run niches/audit/audit.ts https://exemple.fr --fichier page.html   (essai hors ligne)
Une page, une seule requete, aucun cookie, aucune relance. Aucune protection
controunee : si le site repond 403 ou 429, le script le dit et s'arrete. Rien n'est
enregistre, rien n'est publie, aucune capture. Les regles qui demandent une mesure
ou un coup d'oeil sortent en « non verifie », avec une phrase par defaut pour le
commercant.

Resultat garde : audit/resultats/patisserie-lbh.txt (2026-12-13, accueil seule,
3 reussi, 11 rate, 6 non verifie). Le fichier reste dans niches/, il n'est envoye
a personne.

FICHIERS
- generateur/moteur.js        source unique du HTML, du CSS et des mentions legales.
- generateur/regles.js        les 20 regles et leur controle (navigateur et Bun).
- generateur/donnees-*.json   fiches d'exemple (fictives, marquees demo:true).
- generateur/donnees-demo.js  GENERE : ne pas modifier a la main.
                             Pour changer les exemples, editez donnees-*.json puis
                             relancez le script ci-dessus. Toute modification faite
                             dans donnees-demo.js est perdue au prochain lancement.
- generateur/exemples.ts      script de generation et de controle.
- controle/index.html         page de test des 20 regles.
- audit/audit.ts              audit d'une page publique.
- audit/resultats/            resultats gardes, un fichier par site (rien n'est envoye).

CE QUE L'OUTIL NE FAIT PAS (volontairement)
- Pas de publication, pas de compte, pas d'hebergement, pas de formulaire qui envoie
  un message : le site est statique.
- Pas de reservation, pas de paiement, pas de connexion a Google.
- Pas de mesure de vitesse, pas de mesure de contraste sur un site tiers : ces points
  restent « non verifie » et demandent un outil de mesure.
- Pas de conseil juridique : la page de mentions legales est un modele a completer.
- Pas de donnee client reelle. Les deux exemples sont fictifs et le disent a l'ecran.
