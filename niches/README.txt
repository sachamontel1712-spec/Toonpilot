[AGENT: NICHES] — README du dossier niches/
Branche : niches-proto. Date : 2026-12-13 (v5 : matiere, suivi de lecture, palettes par metier).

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
- Les photos viennent du commercant. Six au plus par site, un role par photo
  dans cet ordre : facade, interieur, produit ou prestation, equipe, detail,
  avant/apres. La premiere est produite en 1600 px, les autres en 900 px, en
  WebP quand c'est plus leger, en JPEG sinon. 20 Mo au plus par fichier, refuse
  par le navigateur ET par le serveur local (/api/photo). Une photo sans
  description reste sur la page avec la phrase neutre de son role. Les photos
  sont ecrites dans images/ : la page reste sous ses plafonds.
- Aucune donnee client reelle dans ce dossier : les trois exemples sont fictifs et
  le disent a l'ecran.

CONTENU
- ETUDE.txt      comparaison de 5 metiers. Hypotheses signalees, aucun chiffre invente.
- QUESTIONS.txt  8 questions pour 8 entretiens reels (15 min chacun).
- generateur/    l'outil : formulaire, moteur de generation, palette (aucune dependance).
- controle/      page de test : lance le controle des 20 regles sur chaque site genere.
- audit/         script d'audit d'une page publique (une page, une requete).
- captures/      captures d'ecran des trois exemples, a 375 px et en ordinateur.
                 Les captures « sans-photos » datent d'avant le 2026-12-13 : un
                 site livre sans photo ne montre plus la section.
- mesure/        mesure des couleurs d'une capture : outil et resultats.
- SKILLS.txt     inventaire des skills disponibles, et ce qu'ils apportent.
- REFERENCE_FREEBUFF_SITES.md  note de Sacha sur Freebuff Sites (templates, publication).
- COMPARAISON_SAAS_LANDING.txt nos templates face a la forme saas-landing, et ce
                               que la note change pour nous.
- EXEMPLES_GITHUB.txt        depots GitHub retenus (pages de sujets), tries par usage.
- VIDEOS_EXEMPLES.txt  analyse de 4 videos de createurs (lecture locale, sans son).
- videos_exemples/     une planche de 12 images par video analysee. Non versionnee
                       (le .gitignore du depot ignore les .jpg) : elle reste locale.
- exemples/      trois sites generes : boulanger, artisan et coiffeur (fictifs).

UTILISER LE GENERATEUR
1. Ouvrir niches/generateur/index.html dans Chrome, Edge ou Firefox.
   Deux facons, meme page :
   - double-clic : rien a installer, aucun serveur. La page interroge la source
     elle-meme, donc avec l'en-tete du navigateur ;
   - bun run niches/generateur/serveur.ts, puis http://127.0.0.1:4173/ : la
     requete part du serveur Bun, signee « Montaj/1.0 », et rien ne sort du
     navigateur. C'est la facon propre pour le pre-remplissage.
   Aucune requete ne part tant que le bouton « Chercher les informations
   publiques » n'est pas clique.
2. Choisir l'offre, remplir les champs. L'apercu se met a jour tout seul.
3. « Verifier les 20 regles » : affiche reussi / rate / non verifie pour la fiche
   en cours. Le telechargement est refuse si une regle verifiable echoue.
4. « Telecharger le site » :
   - Chrome / Edge : choix du dossier, le site est ecrit en index.html,
     style.css, etat.js, mentions-legales.html, 404.html, robots.txt,
     _headers et, si l'adresse est renseignee, sitemap.xml.
   - Autres navigateurs : un seul fichier .html, CSS et script inclus (sans la
     page de mentions legales, qui demande un dossier).
5. Le dossier obtenu s'ouvre en local (double-clic sur index.html) et se depose tel
   quel sur n'importe quel hebergement statique. La feuille de style se charge
   aussi en local : la politique de securite n'y bloque rien (verifie dans Chrome).

INFORMATIONS PUBLIQUES (pre-remplissage, 2026-12-13)
Un seul champ a remplir : le nom du commerce. « Chercher » lance une requete a
  l'API Recherche d'entreprises (DINUM). Jamais a la frappe, jamais
  d'autocompletion : un clic = une requete. La commune est facultative ; si elle
  est la, elle affine la recherche, sinon elle n'est pas demandee.
Jusqu'a 10 enregistrements s'affichent : nom, commune, SIREN, activite en
  toutes lettres. Sacha en choisit un, et la fiche se remplit avec celui-la
  seulement. Un seul enregistrement : il est pris directement, sans deuxieme
  clic.
Une requete OpenStreetMap en plus, seulement si l'adresse manque. Une par
  seconde au plus, cache local de sept jours.
Aucun enregistrement : message clair (entrepreneur individuel souvent
  introuvable ou non diffusible), et rien n'est rempli.
Champs proposes : nom, adresse, code postal, ville, SIRET, SIREN, adresse du siege.
Jamais : dirigeants, finances, telephone, e-mail, metier, horaires, avis.
Une valeur arrive en gris « public, a confirmer — source, date » ; l'etat reste
  « a demander » et rien ne sort dans la page avant le clic « Confirmer ».
Ce qui manque au registre devient une question, jamais un champ muet : adresse
  absente ou incomplete, code postal, commune, SIRET, SIREN, activite non
  traduite. « Le registre ne donne pas : » liste ces questions ; elles sont
  cliquees et le champ est juste en dessous. L'activite est son propre champ :
  une phrase d'accroche deja ecrite ne la remplace pas.
Le reste (telephone, horaires, prix, photos, mentions) est groupe sous « A
  completer au rendez-vous », une ligne par question, sous le titre du groupe.
Une valeur tapee a la main n'est plus publique : elle passe « Saisi par toi »,
  perd son badge de source et reste modifiable. Un champ saisie et un champ
  public ne se melangent jamais dans la meme ligne.
Statut de diffusion « P » (personne qui s'oppose) ou opposition commerciale :
  aucun pre-remplissage, message explicite. Une entreprise « cedee » aussi.
L'en-tete User-Agent « Montaj/1.0 » part du serveur local (serveur.ts), pas de la
  page : un navigateur interdit de le changer. Servie par le serveur, la page
  appelle les routes /api/recherche et /api/fiche ; ouverte par double-clic, elle interroge la
  source directement, avec l'en-tete du navigateur. Verifie : un clic sur la page
  servie fait un seul appel a la source, vu avec « Montaj/1.0 ».
Aucun balayage de ville, aucune seconde requete automatique : une recherche =
  un nom, une commune au plus, 10 enregistrements au plus. Aucune valeur n'est
  devinee a partir du nom : une ville, une adresse, une activite absentes
  restent des questions.

TROIS TEMPLATES (la forme du site, pas les regles)
- bouche : commerce de bouche. Cartes de produits, galerie, horaires et prix.
- artisan : artisan. Premier ecran pleine largeur, liste d'interventions avec le
  prix de depart, telephone en tete.
- rdv : service a rendez-vous. Premier ecran centre, prestations en liste avec le
  prix, la duree ou ce qui est compris.
Le template se choisit dans le formulaire. Les 20 regles sont les memes partout.

COULEURS DE LA MARQUE (remplace l'ancienne regle C1)
Entree : une ou deux couleurs donnees par le client (hex, ou lues dans son logo
par le navigateur ; le logo n'est ni garde ni envoye).
- Une teinte de marque, sa version claire, sa version foncee. Deux couleurs
  proches (30 degres au plus) sont gardees telles quelles.
- Deux couleurs a plus de 30 degres d'ecart se battent : on garde la plus
  soutenue, l'autre devient sa version claire (source « une-teinte »). Le site
  ne porte donc qu'une teinte, declinee. Avant, la seconde couleur etait tournee
  de 30 degres, ce qui donnait un voisin etranger : un vert virait au turquoise,
  un orange a l'olive. Mesure sur la page boulanger : 10,3 % de la surface en
  cyan avant, 0 % apres (le rose de l'accent fait 2,7 %).
- Aplat de marque : la teinte et la clarte de la marque, saturation plafonnee a
  0,70. Au-dela, l'aplat fatigue l'oeil et jure avec l'accent. Le logo et les
  petits traits gardent la couleur d'origine (--marque). Quand la couleur change,
  la fiche le dit : « Couleur adoucie pour la lisibilite : #b45309 (saturation
  0,90) devient #a1561c (0,70) dans les aplats. »
- Accent : trois candidats de la roue (complementaire, analogue decale, triade
  proche), gardes entre 150 et 210 degres de la dominante, puis tries par
  contraste, puis par distance de teinte la plus faible. Saturation calee sur
  celle de l'aplat, a 0,15 pres, et bornee a 0,57 : l'ecart reste a 0,13 au plus
  et l'accent ne franchit jamais 0,60. Plage 40-90 degres ramenee a 30 degres. La clarte est reglee jusqu'a
  4,5:1 sur le fond et sous le texte du bouton. L'accent tombe donc a 162 degres
  au lieu du complementaire exact a 180 degres.
- Repartition declaree 60/30/10 : dominante (en-tete, une seule fois en aplat
  plein), secondaire (carte « mise en avant »), accent (bouton, barre, puces
  numerotees, petits traits).
- L'accent ne porte jamais le texte courant : telephone, courriel, adresse, prix
  et etat d'ouverture restent en couleur de texte, les liens soulignes. Verifie
  par le controle « accent-pas-texte », et par une page d'essai dont un lien
  prend l'accent : elle est refusee. Bande d'appel, bande horaires et pied de page prennent une teinte tres
  claire de la dominante et un trait de 4 px : un seul grand aplat par page.
- Matiere : l'en-tete prend un degrade de la dominante vers sa version foncee
  (meme teinte), le fond de page 4 % de dominante, les surfaces 6 %, les cartes
  une ombre a deux couches, les rayons valent 14 px et 10 px.
- Marque grise ou noire : ses neutres sont gardes, l'accent vient de la teinte du
  secteur (orange pour la bouche, bleu pour l'artisanat, violet pour le rendez-vous).
- Le CSS ecrit la palette dans un commentaire @palette. Le controle la relit :
  ecart des teintes, fond neutre, 60/30/10, contraste du texte sur chaque couleur.
- Le logo du client est lu dans le navigateur (canvas 40 x 40, groupes de 15°).
  La fonction lireLogo est dans palette.js : elle est essayee sur un logo PNG
  fictif a deux couleurs, sans navigateur (mesure/essais.ts). Le logo n'est ni
  garde ni envoye.

SUIVI DE LECTURE ET ANIMATIONS (ajoute apres le retour « fade, ca ne bouge pas »)
- Menu d'ancres collant : il reste en haut, la section en cours est soulignee
  (aria-current), une barre de 3 px montre la progression du defilement en bas
  de l'en-tete. Les liens restent de vrais liens : sans JavaScript, le menu saute
  toujours aux sections.
- Saut direct : Prestations, Photos, Horaires, Contact. Le decalage d'ancre est
  mesure sur la hauteur reelle de l'en-tete (129 px a 375, 179 px a 320) : la
  section visee s'arrete 14 px sous l'en-tete.
- Apparition : fondu et glissement de 10 px, 420 ms, pose par etat.js a l'entree
  dans l'ecran. La classe n'est posee que si le navigateur accepte le mouvement :
  avec prefers-reduced-motion, rien ne s'anime et tout est visible. Sans JS, tout
  est visible aussi : aucune regle CSS ne cache un bloc.
- Survol des cartes (2 px), bouton qui s'enfonce, jamais de carrousel, jamais de
  son, aucun deplacement de la mise en page (les animations ne touchent que
  l'opacite et la transformation).

PALETTES PROPOSEES PAR METIER (quand la marque n'a rien d'utilisable)
- Trois palettes par metier (boulanger, coiffeur, artisan), chacune avec son nom
  et son schema : monochromatique, analogue, complementaire divisee. Fichier :
  generateur/palettes.js. Detail et valeurs : niches/PALETTES.md.
- Dans l'application : trois cartes avec pastilles, nom, schema et contrastes, un
  bouton « Choisir », et l'apercu du site a droite qui se met a jour. Le choix
  s'ecrit dans la fiche, champ reglages.palette ; changer une couleur a la main
  le retire.
- Sur la feuille A4 : trois lignes de cinq pastilles a entourer, une feuille par
  metier (rendez-vous/questions-boulanger.html, -coiffeur.html, -artisan.html),
  une page chacune a l'impression.
- Chaque palette passe les controles : contraste 4,5:1 sur les quatre couples,
  accent entre 150 et 210 degres, aplat sous 0,70, saturation de l'accent a 0,15
  de celle de l'aplat, une seule teinte, pas de neon. Preuves d'echec : accent
  neon, seconde teinte a 150 degres, aplat a 0,78, accent a 1,00, texte trop
  clair, lien en accent, site illisible.
- Le cas Frangins (#b45309 + #3b5a72) est un controle a lui seul : aplats
  #a1561c, accent #3256b8, seconde #dab090. Le marine sort de la page.
- Notes de lecture des sites de reference : niches/REFERENCES.md. Aucun texte,
  image, logo ni code repris.

SECURITE DES SITES LIVRES (2026-12-13)
Objectif : un site de commercant solide, pas une banque. Aucune dependance, aucun
service payant, aucune donnee de client sur une page publique.

CE QUE CONTIENT LE PAQUET (10 fichiers au plus, dont cgv.html si le commerce vend)
- index.html, style.css, etat.js, mentions-legales.html, confidentialite.html,
  404.html, robots.txt, _headers, et sitemap.xml quand l'adresse du site est
  renseignee.
- Aucune autre ressource : pas de police distante, pas de bibliotheque, pas de
  traceur, pas d'iframe. Le bloc JSON-LD est la seule balise script non
  executable. Verifie dans Chrome : la politique de securite ne le bloque pas.

LA POLITIQUE DE SECURITE (CSP)
default-src 'none' ; script-src 'self' ; style-src 'self' ; img-src 'self' data: ;
font-src 'self' ; connect-src 'none' ; form-action 'none' ; base-uri 'none' ;
object-src 'none' ; frame-ancestors 'none'.
- Le seul script est etat.js, servi par le site lui-meme, charge en defer. Il
  n'ecrit qu'un message dans une zone role=status. Il ne fait aucune requete et
  ne lit aucun cookie.
- Les motifs de demonstration sont des images data:, autorisees par img-src.
- Aucun attribut style= dans les pages : les marges sont passees en classes
  (.marge22, .marge26, .marge32, .page). C'est ce qui permet style-src 'self'
  sans 'unsafe-inline'.

LES EN-TETES (fichier _headers, a la racine du site)
Content-Security-Policy, Strict-Transport-Security: max-age=31536000,
X-Content-Type-Options: nosniff, X-Frame-Options: DENY, Referrer-Policy:
strict-origin-when-cross-origin, Permissions-Policy (camera, micro, geolocalisation,
paiement, usb fermes), Cross-Origin-Opener-Policy: same-origin.
- Le format _headers est celui des hebergements statiques Cloudflare (Workers et
  Pages) et Netlify. Freebuff Sites publie un Worker plus des fichiers statiques :
  le mecanisme existe donc, mais je ne l'ai pas verifie sur freebuff.page, parce
  que cela demande une publication. A confirmer sur une Preview, avec ton accord.
- HSTS ne vaut qu'en https, et sans includeSubDomains : un sous-domaine du
  commercant qui n'a pas de certificat ne casse pas.
- Sans en-tetes acceptes par l'hebergeur : la page reste correcte et lisible,
  mais frame-ancestors et HSTS ne peuvent pas voyager dans une balise meta. La
  meta CSP, elle, est presente dans chaque page et couvre le reste.

FORMULAIRES, LIENS, DONNEES
- Aucun formulaire : le contact passe par tel: et mailto:. Il n'y a donc ni
  longueur de champ, ni envoi repete, ni stockage cache a proteger. Un formulaire
  ajoute plus tard demandera une action serveur, un texte sur les donnees et un
  accord ecrit.
- Liens sortants : target=_blank toujours avec rel=noopener noreferrer. Un seul
  lien externe, celui de la carte.
- Mentions legales : les champs inconnus restent « A COMPLETER », dont le nom et
  l'adresse de l'hebergeur. Aucun hebergeur n'est invente.
- Pages juridiques (mentions, donnees personnelles, CGV) : chacune porte en tete
  « Modele de depart a relire par le commercant, ne tient pas lieu de conseil
  juridique. » La fiche et la feuille A4 portent la meme phrase. Le controle
  refuse une page juridique qui l'a perdue.
- Aucun secret, aucune cle, aucun chemin de la machine dans les fichiers. Le
  controle le verifie a chaque execution.

CONTROLE AUTOMATIQUE
    bun run niches/generateur/securite.ts
50 controles par template, plus 11 essais qui prouvent que le controle echoue
quand on glisse un script tiers, une image distante, un style en ligne, un
en-tete manquant, une politique affaiblie, un lien sans rel, un chemin de
machine, une page juridique sans la ligne « modele », une page qui se dit
conforme, ou un second aplat de marque. 8 controles de plus mesurent les 8
captures de niches/captures/ : echec au-dela de 12 % de pixels tres satures.
Code de sortie 1 des qu'un point casse. 255 controles au total, dont menu-ancres,
suivi-lecture, ancre-decalage, mouvement-reduit, sans-js, contraste-degrade,
contraste-palette et les palettes par metier, chacun avec une preuve qu'il sait
echouer.

LA FICHE DU COMMERÇANT (2026-12-13)
Une seule source pour le site : la fiche. Elle est organisee dans l'ordre d'un
rendez-vous telephonique, et chaque question porte son etat.
- public_sur : trouve, verifie, ou repondu par le commercant. La valeur sort.
- a_demander : il faut la poser pendant le rendez-vous. La valeur ne sort PAS,
  meme si une ancienne saisie traine dans le fichier.
- manquant : personne ne l'a. La valeur ne sort pas non plus.

LES GROUPES, DANS L'ORDRE (57 questions, 53 posees au telephone)
1. Identite : nom, activite, commune, accroche, presentation.
   Nom, activite et accroche sont « public et sur » par defaut et ne s'impriment
   pas : on ne pose pas une question dont on connait la reponse.
2. Contact et acces : telephone, e-mail, adresse, code postal, adresse du site.
3. Horaires : un champ par jour, « ferme » accepte.
4. Prestations et prix : six au plus, prix facultatif.
5. Formules : trois paliers, une seule mise en avant.
6. Paiement : moyens acceptes.
7. Services en plus : reservations, commande a emporter, click and collect,
   carte de fidelite, prise de rendez-vous. Un champ par service, une phrase.
   Ces notes ne sortent JAMAIS sur le site : elles servent a savoir ce qui
   manque, pas a construire quelque chose.
8. Vente en ligne (9 questions) : vend-il en ligne (oui / non), a qui
   (particuliers, professionnels, les deux), livraison ou retrait, frais et
   delai, droit de retractation de 14 jours et comment l'exercer, mediateur de
   la consommation et ses coordonnees, moyens de paiement en ligne.
   Non = pas de page CGV. Oui = une page CGV, et deux blocages possibles.
9. Comment ca se passe : trois etapes, dans les mots du commercant.
10. Photos : celles du commerce, une description par photo.
11. Avis : deux au plus, citation, prenom, date.
12. Zone d'intervention : six communes au plus.
13. Mentions legales (16 questions) : raison sociale, forme et capital, SIRET,
    RCS ou SIREN, case « dispense d'immatriculation », numero de TVA, case « non
    assujetti », nom et prenom de l'exploitant, case « entrepreneur individuel
    (EI) », siege, responsable de publication, duree de conservation, hebergeur
    (nom, adresse, telephone). Document de reference : mentions UPSME 2023.

CE QUE LA PAGE MONTRE QUAND UNE REPONSE MANQUE
- Le telephone absent s'ecrit « a completer » dans le contact, jamais un faux
  numero.
- Les horaires absents s'ecrivent « Aujourd'hui : a completer ».
- Une section « A completer avant la mise en ligne » liste ce qui manque
  (telephone, horaires, prestations, adresse), en clair.
- Les avis restent « a remplir par le commerce », avec deux exemples marques.
- Les mentions legales gardent « A COMPLETER ».
- Sans metier, les trois etapes sont neutres : aucune phrase propre a un trade.
- Le nom absent devient « Nom a completer », jamais un nom plausible.

OU VIVENT LES FICHIERS
- fiches/modele.json : la fiche vide, avec les trois etats et un mode d'emploi.
  Chaque question y garde ce que dit la source : genre, saisie, champs (cle et
  nom lisible), horsSite, options, max, defaut, feuille. Chaque groupe garde
  quand, aide et horsSite. Un controle compare le fichier ecrit a la source et
  echoue a la premiere cle perdue : l'app n'a rien a deviner.
- fiches/modele.md : a quoi sert chaque cle, pour que l'app et le generateur
  lisent la meme chose. Genre (court, long, liste), saisie, champs, horsSite,
  etats, groupes, compte des questions, regle des photos.
- Chaque question porte un genre : court (une ligne), long (plusieurs lignes)
  ou liste (sous-champs). Une liste declare ses champs avec une cle technique
  et un nom lisible : prestations (Nom de la prestation, Prix, Detail),
  formules (Nom de la formule, Prix, Ce qui est compris, Mise en avant),
  avis (Citation, Prenom, Date), zone (Commune), photos (Fichier de la photo,
  Ce qu'on voit, Metier concerne).
- Les cinq questions « Services en plus » portent horsSite: true. Elles sont
  pour Sacha, jamais pour la page. L'app lit le drapeau, elle ne devine plus
  d'apres le prefixe svc_.
- Une photo = un fichier du commerce + son role + une description ecrite par
  lui. Aucune image reprise d'un autre site, aucune image generique. Sans
  fichier, rien ne s'affiche ; sans description, la phrase du role prend la
  place (voir niches/generateur/photos.js).
- fiches/exemple-*.json : les trois exemples, etats compris.
- rendez-vous/questions.html : la feuille d'une page, imprimable, deux colonnes,
  avec les trois palettes du metier a entourer (une feuille par metier)
  en impression. Mesuree a 1 095 px de haut, sous la page A4 de 1 123 px.
  Les libelles longs ont une forme courte (champ « court » de la fiche) pour
  tenir sur une page. Elle porte 53 des 57 questions, une zone de notes libres, les types de photos
  utiles par metier (« s'il en a ») et un exemple de reformulation des trois
  etapes a lire au commercant.
- SOURCES_PUBLIQUES.txt : ce qu'on a le droit d'utiliser avant l'appel.
- SOURCES_PUBLIQUES.md : etude des sources API, licences et limites, a valider.

COMMANDES
    bun run niches/generateur/fiche.ts       ecrit fiches/ et la feuille, puis
                                             lance 36 controles de fiche.

LA VENTE EN LIGNE ET LES CGV (2026-12-13)
La fiche demande si le commerce vend en ligne. La reponse decide du reste.
- Non : aucune page CGV. Les mentions, la page des donnees et le pied de page
  gardent « aucune vente en ligne, donc pas de CGV ». Rien d'autre.
- Oui : cgv.html est generee et liee depuis le pied de page de l'accueil, les
  mentions et la page des donnees. Elle porte : objet, prix TTC, frais et
  delai, livraison ou retrait, execution, paiement, retractation de 14 jours et
  son formulaire type, garantie legale de conformite, autres garanties,
  reclamation et mediateur de la consommation, droit applicable.
- Le texte reprend les reponses, jamais un modele copie. Un champ sans reponse
  reste « A COMPLETER », et deux blocages empechent la mise en ligne :
  vente aux particuliers sans retractation de 14 jours ; mediateur absent.
- Controles : pas de CGV quand la reponse est non, CGV presente et liee quand
  elle est oui, blocages comptes, phrase « ne vend rien » retiree des pages.

EXEMPLES
La duree de conservation des trois exemples est « trois mois apres le dernier
change ». Le commercant peut la changer : c'est la reponse a la question
« Duree de conservation des echanges » de la fiche.

LA PAGE DES DONNEES PERSONNELLES (2026-12-13)
Chaque site recoit confidentialite.html, tiree de la fiche : responsable du
traitement, finalite (repondre a un appel ou a un e-mail), base legale,
caractere facultatif, destinataires, duree de conservation, droits et contact,
lien de reclamation CNIL, transfert hors d'Europe. Elle dit aussi, noir sur
blanc, qu'aucun temoin n'est pose, qu'il n'y a ni formulaire ni mesure
d'audience, et que le site ne vend rien (donc pas de CGV).
La page est liee depuis le pied de page de l'accueil, depuis les mentions et
depuis la page 404. Un champ absent reste « A COMPLETER ».
Hebergeur : trois choix pour le commercant, avec prix, marches a suivre et
en-tetes : voir niches/HERBERGEURS.md. Les mentions legales doivent nommer
l'hebergeur, son adresse et son telephone ; sans les trois, securite.ts bloque
la mise en ligne (blocages hebergeur, hebergeurAdresse, hebergeurTel).

Controle : securite.ts refuse un formulaire, un temoin, un script tiers ou une
page de donnees non liee. exemples.ts verifie les 7 rubriques des mentions,
la page de donnees, et qu'une fiche complete laisse 0 champ a completer.
Le formulaire du generateur (index.html) ne contient plus de champs ecrits a la
main : il est construit a partir de fiche.js (formulaire.js), avec le selecteur
d'Etat a cote de chaque question. Ecrire une reponse la passe a « Public et sur ».

CE QUE LA PAGE CONTIENT MAINTENANT (2026-12-13)
Ordre des sections, du haut vers le bas :
1. premier ecran : nom, metier, ville, horaires du jour, prix, un bouton principal ;
2. prestations (cartes pour la bouche, liste de prix pour l'artisan et le rendez-vous) ;
3. formules : trois paliers au plus, une seule mise en avant (teinte claire et
   trait de la seconde couleur, etiquette « Mise en avant », pas d'aplat plein) ;
4. comment ca se passe : trois etapes numerotees, mots propres au metier ;
5. bande d'appel : teinte tres claire, trait de marque, une phrase, un bouton ;
6. photos du commerce, six au plus ; sans photo, la section et son lien de menu
   disparaissent, sauf en demonstration ou un motif du metier tient la place ;
7. qui je suis : la presentation deja saisie, en trois blocs courts ;
8. avis des clients ;
9. questions frequentes : trois ou quatre, en details/summary, sans JavaScript ;
10. horaires, adresse, contact, moyens de paiement ;
11. pied de page et mentions legales.

CE QUI VIENT DES DEPOTS GITHUB (structure seulement, aucun code copie)
- curve et layer (uisual/freebies, MIT) : pricing, testimonials, faq, close. La bande
d'appel et la FAQ en viennent ; la grille de formules reprend l'idee du prix mis en
avant. Aucun de leurs textes ni de leurs feuilles de style n'est repris.
- responsive-website-restaurant (bedimcode, sans licence) : home, about, services,
menu, contact. La section « qui je suis » vient de son about. Lecture seule.
- clarity-template (CC0) : une seule colonne, texte calme. Rien de repris : nous
n'avons pas de page longue a presenter.

NOUVEAUX CHAMPS DE LA FICHE
- formules : trois objets {nom, prix, detail, elue}. Une seule elue ; sans elue,
la premiere est mise en avant.
- avis : deux objets {texte, nom}. Facultatif.
- paiements : une phrase courte, affichee dans le contact et dans les questions.
- domaine : « exemple.fr » ou « https://exemple.fr » donnent https://exemple.fr.
Sert au plan de site et a la ligne Sitemap de robots.txt.

AVIS CLIENTS : LA REGLE
- Aucun avis invente presente comme vrai. Sans avis fourni, le bloc affiche « A
remplir par le commerce » et deux exemples marques « exemple ».
- Avec des avis fournis, le bloc dit « Avis fournis par le commerce ». Aucune
mention d'avis verifie ou certifie n'existe, et le controle le verifie.

CE QUE J'AI REFUSE, ET POURQUOI
- Bandeau de logos clients : un commercant local n'en a pas, et un faux logo
serait un mensonge.
- Grille de fonctionnalites : nos prestations font deja ce travail.
- Bandeau d'application mobile : aucune application.
- Galerie avant / apres : demande deux photos appariees que le client n'a pas.
- Carte integree (iframe Google) : ressource d'un autre site, refusee par la CSP.
Le lien d'itineraire reste.
- Notes en etoiles : un chiffre invente. Remplace par des citations datees.
- Theme clair / sombre : une seule apparence, reglee pour le contraste.
- Carrousel : JavaScript, et il cache des photos.
- Compteur anime, son, curseur custom : bruit, ou dependance.
- Schema a plus de trois teintes (triadique, tetradique, carre) et neon : trop
  de couleurs pour une page de commerce local.

POIDS
Page boulanger : 16 413 o de HTML, 12 943 o de CSS, 2 113 o de script, soit
31 469 o au total, sous le plafond de 45 000 o. Artisan : 31 374 o. Coiffeur :
30 217 o. Le script est un fichier du site (script-src 'self'), jamais en ligne.
La page tient a 320 et 375 px sans debordement (largeur mesuree = largeur du
document), menu sur une seule ligne.

MESURE DES COULEURS (avant de fixer les seuils de la regle C1)
    bun run niches/mesure/palette.ts niches/captures/*.png
    bun run niches/mesure/palette.ts niches/captures/*.png --txt niches/mesure/RESULTATS.txt

Pour chaque capture, l'outil compte :
- les teintes dominantes, groupees par 30° (une teinte compte des 3 % des pixels
  colores) ;
- la saturation moyenne des pixels colores ;
- la part de pixels tres satures, texte exclu ;
- la part de surface de la 1re, de la 2e et de la 3e teinte ;
- la part de neutres (blanc, gris, noir).
« Colore » veut dire saturation >= 0,15 et clarte entre 0,12 et 0,94 : le texte
noir et le fond blanc sortent du compte. C'est une approximation, pas un masque de
texte, et le fichier de resultats le dit.

Resultats des captures actuelles : mesure/RESULTATS.txt (six captures plus la page
sans photo). Ils servent de point de depart. Les seuils de C1 ne changent pas tant
que Sacha n'a pas envoye ses exemples de sites : ils seront mesures de la meme
facon, et c'est cette mesure qui fixera les seuils, pas un chiffre devine.

CE QUI S'AFFICHE QUAND IL MANQUE QUELQUE CHOSE
- Sans photo du client, la section photos et son lien de menu ne s'affichent
  pas. Un site livre ne montre jamais de texte d'attente ; le controle refuse ce
  texte s'il revient.
- Le message d'etat sous le bouton d'appel est vide au depart : il n'apparait
  qu'apres une action. La zone role="status" aria-live existe des le chargement,
  donc un lecteur d'ecran annonce le message quand il arrive.
- Le vide sous le premier ecran passe d'environ 140 px a 44 px en ordinateur
  (mesure dans Chrome a 1280 px).

ZONES TACTILES ET SKILLS
Pour les zones tactiles, le complement est le skill apple-design, qui vise
44 x 44 pt par defaut et 28 x 28 pt au minimum. Il sert de repere : ses textes ne
sont pas recopies dans le produit, et la reference reste WCAG (contraste, taille
des zones, ordre de lecture).
Applique et verifie : boutons, menu, telephone et lien de marque font 44 px de
haut au moins (mesure dans Chrome a 375 et 1280 px).
Non tranche, a decider par Sacha : les liens de texte (adresse, contact, pied de
page) font 18 a 21 px de haut. Les passer a 44 px change la mise en page ; WCAG
2.2 demande 24 px au minimum.
Inventaire des skills, ce que chacun executerait et ce qu'il apporterait :
voir SKILLS.txt. Deux chemins ont ete verifies : C:\IA\skills est absent, et
skill_plugging (a la racine du depot) ne contient que quatre videos, sans une
ligne de documentation. Le skill apple-design du compte a ses instructions mais
pas ses pages HIG : aucune page n'a donc ete citee, et SKILLS.txt le dit.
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
 C1  Deux analogues (30 degres) et un accent complementaire (180), repartis
     60/30/10, plus des neutres pour le fond et le texte.
 C2  Une ou deux polices.
 C3  Images grandes et regulieres : cadre 4/3 commun, largeur et hauteur declarees.
 C4  Apparitions douces de 150 a 250 ms. BONUS : facultatif.
D. Ajouts
 D1  Telephone et adresse cliquables (lien tel: et lien vers la carte).
 D2  Page de mentions legales : modele a completer, sans conseil juridique.
 D3  Contraste du texte calcule : 4,5 au moins.
 D4  Nom, adresse et telephone identiques dans le titre, le JSON-LD et la page.

L'outil applique ces regles par construction : le titre est coupe a 60, le h1 est
compose avec le metier, la palette est deduite de la marque et l'accent assombri
jusqu'a 4,5:1, le menu a 4 entrees, un seul bouton principal par section. Le
controle le reverifie apres coup.

REGENERER LES EXEMPLES (apres une modification du moteur)
    bun run niches/generateur/serveur.ts
Sert le generateur sur http://127.0.0.1:4173/ et expose /api/recherche (un nom
-> des candidats) et /api/fiche (un candidat -> les sept champs) : la requete
publique part du serveur, avec User-Agent Montaj/1.0, une par seconde, cache en
memoire. C'est la seule route reseau. Variables d'essai : PORT, MONTAJ_API,
MONTAJ_OSM (les essais les pointent vers un faux serveur, jamais vers le vrai).

    bun run niches/generateur/exemples.ts
Le script ecrit donnees-demo.js, les trois dossiers de exemples/ (index.html,
style.css, mentions-legales.html), puis lance les 20 controles sur chaque site et
affiche la palette de chacun. Les motifs de demonstration se chargent tout de
suite : aucune capture ne montre de cadre vide. Il verifie aussi six points de
forme (pas de
« Pret. » affiche, zone de message vide, site livre sans photo (section et lien
retires), lien Photos quand une photo existe, pas d'annonce quand les photos
existent). Code de sortie 1 si une regle
verifiable echoue.

    bun run niches/generateur/essais-recherche.ts
46 essais avec un faux serveur local : cas normal, non diffusible, opposition
commerciale, entreprise cedee, 429, 500, adresse manquante et OpenStreetMap,
cache de sept jours, delai d'une seconde, dirigeant jamais copie. Aucun appel
reel : tout passe par 127.0.0.1.

    bun run niches/mesure/essais.ts
Trois essais hors navigateur : lecture d'un logo PNG fictif a deux couleurs,
marque a deux teintes eloignees (une seule teinte gardee, l'autre devient sa
version claire), marque grise (accent du secteur).

VERIFIER LES REGLES DANS LE NAVIGATEUR
    ouvrir niches/controle/index.html (double-clic)
La page genere les trois exemples avec le moteur, puis affiche un tableau
reussi / rate / non verifie pour chaque regle. Trois sites, 60 controles.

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
- generateur/palette.js       couleurs de la marque : une teinte, accent, 60/30/10.
- generateur/palettes.js      trois palettes proposees par metier, verifiees.
- generateur/regles.js        les 20 regles et leur controle (navigateur et Bun).
- generateur/fiche.js         la fiche : groupes, questions, etats, conversions.
- generateur/formulaire.js    construit le formulaire a partir de la fiche, et
                             affiche la provenance sous chaque champ pre-rempli.
- generateur/recherche.js     deux sources publiques, cache, delai, liste blanche
                             des champs (jamais de dirigeant).
- generateur/serveur.ts       sert la page en http et fait partir la requete du
                             serveur (User-Agent Montaj/1.0).
- generateur/essais-recherche.ts  46 essais du pre-remplissage, faux serveur local.
- generateur/fiche.ts         exemples JSON, feuilles par metier, 42 controles.
- fiches/                     GENERE : modele.json et exemple-*.json.
- rendez-vous/questions.html  GENERE : feuille imprimable d'une page (boulanger).
- rendez-vous/questions-*.html GENERE : une feuille par metier, avec les palettes.
- SOURCES_PUBLIQUES.txt       sources utilisables, et celles qu'on ecarte.
- generateur/securite.ts      controle des en-tetes, scripts, liens et fichiers servis.
- SOURCES_PUBLIQUES.md        etude des sources API (lecture 2026-12-13), a valider.
- HERBERGEURS.md              trois hebergeurs, prix verifie, marches a suivre.
- generateur/donnees-*.json   fiches d'exemple (fictives, marquees demo:true).
- generateur/donnees-demo.js  GENERE : ne pas modifier a la main.
                             Pour changer les exemples, editez donnees-*.json puis
                             relancez le script ci-dessus. Toute modification faite
                             dans donnees-demo.js est perdue au prochain lancement.
- generateur/exemples.ts      script de generation et de controle (77 controles).
- SKILLS.txt                  inventaire des skills et seuils retenus.
- mesure/png.ts               lecture et ecriture de PNG, sans dependance.
- mesure/palette.ts           mesure des couleurs d'une capture d'ecran.
- mesure/RESULTATS.txt        GENERE : tableau des captures mesurees.
- mesure/essais.ts            essais : logo PNG fictif, marque a deux teintes, marque grise.
- mesure/logo-fictif.png      GENERE : logo d'essai a deux couleurs (fabrique ici).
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
- Pas de donnee client reelle. Les trois exemples sont fictifs et le disent a l'ecran.
