# Où mettre le site en ligne

Trois hébergeurs possibles pour un site en HTML, CSS et un petit JS, sans serveur
et sans base de données. Le commerçant choisit, paie et envoie les fichiers
lui-même.

**Prix vérifiés le 13 décembre 2026.** Les pages lues sont nommées à côté de
chaque prix. Un prix affiché hors taxes est dit « HT » ; le prix toutes taxes
comprises dépend du pays et n'apparaît qu'à la commande.

Un prix que je n'ai pas pu lire est écrit **à vérifier**.

Dans la fiche, la question « Hébergeur prévu pour le site » propose quatre
choix : o2switch, Infomaniak, Cloudflare Pages, autre (à préciser). **o2switch
Grow est la proposition de départ**, pas une obligation : le commerçant décide.
Le choix « autre » ouvre trois champs libres : nom, adresse et téléphone.

---

## 1. o2switch — Grow : le plus simple et le moins cher

7,00 € HT par mois, soit **84,00 € HT par an**. Avec 20 % de TVA, cela fait
**100,80 € TTC par an, environ 8,40 € TTC par mois** (mon calcul, pas un prix
affiché).

- **Domaine** : offert la première année, puis payant au renouvellement sur Grow.
- **Ce qu'on a** : un panneau cPanel, un gestionnaire de fichiers, l'envoi par
  FTP, l'usage de `.htaccess`. Pas de constructeur imposé : notre HTML reste
  intact.
- **Support** : téléphone 04 44 44 60 40, du lundi au vendredi de 9 h à 18 h ;
  ticket et e-mail 24 h/24. Lignes en France, à Clermont-Ferrand.
- **Prix affichés le 13/12/2026** sur `o2switch.fr/hebergement-illimite/` et
  `o2switch.fr/support-hebergeur/`.
- **Attention** : la page pousse aussi une remise « Cloud à 0,99 € HT par mois la
  première année », puis 16,00 € HT par mois au renouvellement. Ce n'est pas
  l'offre que je recommande.

## 2. Infomaniak — Hébergement Web : européen, support téléphonique

**Environ 5,75 € HT par mois**, au même tarif au renouvellement, vu depuis la
France. La page officielle affiche en francs suisses « dès CHF 10,91 HT par
mois » : le prix en euros **est à vérifier au moment de la commande**.

- **Domaine** : non inclus. Il s'achète à côté, chez Infomaniak ou ailleurs.
- **Essai** : 30 jours gratuits, carte bancaire demandée.
- **Ce qu'on a** : une console maison (pas cPanel), l'accès FTP et SSH,
  250 Go, 20 sites. Pas de constructeur imposé.
- **Support** : téléphone en français du lundi au vendredi de 9 h à 18 h, e-mail
  7 jours sur 7. Serveurs en Suisse.
- **Prix et support lus le 13/12/2026** sur `infomaniak.com/fr/hebergement/hebergement-web`
  et la page d'aide « Support Premium ». Le prix en euros vient d'un relevé du
  23/11/2026 fait depuis la France : il peut avoir bougé.

## 3. Cloudflare Pages — gratuit pour commencer

**0 €.** Les demandes de fichiers statiques sont gratuites et sans limite sur
toutes les offres.

- **Domaine** : non inclus. Le site sort d'abord sur une adresse gratuite en
  `.pages.dev` ; pour son nom, le commerçant achète un domaine ailleurs et le
  branche ici.
- **Limites du plan gratuit** : 500 envois par mois, 1 000 fichiers par envoi
  par glisser-déposer, 25 Mo par fichier, 20 000 fichiers par site. Aucune
  facture au-delà d'un quota de visites : il n'y a pas de quota de visites.
- **Ce qu'on a** : un tableau de bord, un envoi par glisser-déposer, les
  fichiers `_headers` et `_redirects` lus nativement.
- **Support** : pas de téléphone. Aide écrite et forum seulement.
- **Limites et en-têtes lus le 13/12/2026** sur
  `developers.cloudflare.com/pages/platform/limits` (mise à jour du 19/11/2026),
  `developers.cloudflare.com/pages/platform/headers` (12/11/2026) et
  `developers.cloudflare.com/pages/get-started/direct-upload/`.

---

## Tableau comparatif

| | o2switch Grow | Infomaniak Hébergement Web | Cloudflare Pages |
|---|---|---|---|
| Prix | 7,00 € HT/mois, 84 € HT/an (≈ 8,40 € TTC/mois) | ≈ 5,75 € HT/mois, à vérifier | 0 € |
| Domaine | offert 1 an, puis payant | non inclus | non inclus (adresse `.pages.dev` gratuite) |
| `_headers` | non lu ; `.htaccess` à la place | non lu ; `.htaccess` à la place | **lu nativement** |
| Support | téléphone 5 j/7, ticket 24/7 | téléphone 5 j/7, e-mail 7 j/7 | écrit seulement |
| Difficulté | 2 sur 5 | 3 sur 5 | 3 sur 5 |
| Pays des serveurs | France | Suisse | mondial |
| Vérifié le | 13/12/2026 | 13/12/2026 | 13/12/2026 |

---

## Avant de commencer : trois questions au commerçant

1. **Quel nom de domaine veut-il ?** Le nom et l'extension (`dupain.fr`,
   `dupain-boulangerie.com`). S'il en a déjà un, on le garde et on le branche.
2. **Quelle adresse e-mail de contact ?** Celle qui recevra les messages de
   l'hébergeur et du registrar. Une adresse qu'il lit vraiment.
3. **A-t-il déjà un nom de domaine ailleurs ?** Si oui : chez qui, et peut-il
   donner les accès DNS ou déléguer les serveurs de noms ? Sans cela, le site
   reste sur une adresse provisoire.

Noter aussi : qui paie (carte du commerce, pas la nôtre) et qui garde les accès.

---

## Ce que nous remettons au commerçant

Toujours le même paquet, une fois pour toutes :

- `index.html`, `mentions-legales.html`, `confidentialite.html`, `404.html`,
  `cgv.html` s'il vend en ligne, `style.css`, `etat.js`, `robots.txt`,
  `sitemap.xml` ;
- le dossier `images/` avec les photos qu'il a fournies ;
- `_headers` (en-têtes de sécurité) ;
- `_redirects` : aucun, le site n'a pas d'ancienne adresse à rediriger ;
- un zip portant le nom du commerce.

---

## Les en-têtes de sécurité, hébergeur par hébergeur

Notre fichier `_headers` demande : politique de sécurité du contenu, HSTS,
`X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`,
`Permissions-Policy`, `Cross-Origin-Opener-Policy`, et un cache d'une heure pour
le CSS.

| Hébergeur | `_headers` | Ce qu'il faut faire |
|---|---|---|
| Cloudflare Pages | **lu** | Envoyer le dossier tel quel. Rien à configurer. |
| o2switch | non lu | Déposer un fichier `.htaccess` à la racine, à côté de `index.html`. o2switch autorise `.htaccess`. |
| Infomaniak | non lu | Même fichier `.htaccess` (serveur Apache), **à essayer** : si les en-têtes n'apparaissent pas, demander au support ou accepter de perdre HSTS et `frame-ancestors`. |

Le contenu du `.htaccess` à déposer :

```apache
<IfModule mod_headers.c>
  Header always set Strict-Transport-Security "max-age=31536000"
  Header always set X-Content-Type-Options "nosniff"
  Header always set X-Frame-Options "DENY"
  Header always set Referrer-Policy "strict-origin-when-cross-origin"
  Header always set Permissions-Policy "camera=(), microphone=(), geolocation=(), payment=(), usb=()"
  Header always set Cross-Origin-Opener-Policy "same-origin"
  Header always set Content-Security-Policy "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' data:; font-src 'self'; connect-src 'none'; form-action 'none'; base-uri 'none'; object-src 'none'; frame-ancestors 'none'; upgrade-insecure-requests"
</IfModule>
<IfModule mod_expires.c>
  ExpiresByType text/css "access plus 1 hour"
</IfModule>
```

**À regarder après la première mise en ligne.** J'écris « à essayer » et non « ça
marche » : le `.htaccess` n'a pas encore été testé chez un vrai hébergeur. Sur le
site en ligne, ouvrir l'outil de développement du navigateur (F12), onglet
Réseau, recharger la page, cliquer la première ligne (le fichier HTML) et
regarder les en-têtes de la réponse : `Strict-Transport-Security`,
`Content-Security-Policy` et `X-Frame-Options` doivent s'y trouver. S'ils
manquent, l'hébergeur ignore le fichier : on le signale et on continue sans ces
deux protections.

Si l'hébergeur ignore ce fichier, la page reste lisible et sans script tiers : la
politique de sécurité écrite dans chaque page HTML continue de s'appliquer. On
perd seulement deux protections : HSTS (le navigateur ne force plus le HTTPS) et
`frame-ancestors` (le site peut être affiché dans un cadre ailleurs). Le HTTPS
lui-même reste actif grâce au certificat gratuit de l'hébergeur.

---

## Marche à suivre, étape par étape

### o2switch Grow — environ 20 minutes, 12 étapes

Ce que le commerçant fait :

1. Ouvrir `o2switch.fr`, cliquer « Commander ».
2. Choisir l'offre **Grow**. Surtout pas Cloud ni Pro : plus cher au
   renouvellement.
3. Taper le nom de domaine voulu dans le champ prévu. S'il l'a déjà ailleurs,
   choisir « transfert » ou « alias ».
4. Créer le compte client : nom, adresse, e-mail, mot de passe.
5. Choisir la durée (12 mois) et payer par carte.
6. Attendre l'e-mail d'activation, puis ouvrir `clients.o2switch.fr`.
7. Cliquer sur « cPanel », puis sur « Gestionnaire de fichiers ».
8. Ouvrir le dossier du site : `public_html`.
9. Cliquer « Téléverser », choisir le zip reçu, puis « Extraire ».
10. Vérifier que `index.html` est bien à la racine de `public_html`, pas dans un
    sous-dossier.
11. Activer le certificat gratuit : cPanel, « SSL/TLS Status », « Run AutoSSL ».
12. Ouvrir `https://le-nom-du-commerce.fr` et vérifier que la page s'affiche.

Puis, dans le formulaire de notre générateur, saisir le nom, l'adresse et le
téléphone d'o2switch pour les mentions légales.

### Infomaniak — environ 30 minutes, 14 étapes

1. Ouvrir `infomaniak.com`, cliquer « Essayer 30 jours gratuitement ».
2. Choisir « Hébergement Web ».
3. Créer le compte : e-mail, mot de passe, pays.
4. Donner la carte bancaire pour l'essai, valider.
5. Dans le Manager, cliquer « Créer un site » puis « Site existant ».
6. Taper le nom de domaine. S'il n'en a pas, en acheter un ici ou ailleurs.
7. Attendre la création de l'hébergement (quelques minutes).
8. Ouvrir « Gestion des fichiers » puis « FTP » : le dossier du site s'appelle
   souvent `sites/le-nom-du-commerce.fr`.
9. Envoyer le zip, puis l'extraire avec l'outil « Décompresser ».
10. Vérifier que `index.html` est à la racine de ce dossier.
11. Ajouter le fichier `.htaccess` au même endroit.
12. Activer le certificat SSL gratuit (menu « SSL »).
13. Attendre la propagation du domaine (de quelques minutes à 24 h).
14. Ouvrir le site et vérifier l'affichage.

### Cloudflare Pages — environ 25 minutes, 11 étapes

1. Ouvrir `dash.cloudflare.com` et créer un compte gratuit (e-mail + mot de
   passe).
2. Dans le menu de gauche, ouvrir « Workers & Pages », puis « Create ».
3. Choisir l'onglet « Pages », puis « Upload assets ».
4. Donner un nom au projet : le nom du commerce, sans espace.
5. Glisser le dossier du site (pas le zip : le dossier décompressé) dans la
   zone d'envoi. Attention : 1 000 fichiers au maximum par envoi.
6. Cliquer « Deploy site ».
7. Attendre la fin de l'envoi ; le site est en ligne sur
   `nom-du-projet.pages.dev`.
8. Ouvrir cette adresse et vérifier l'affichage.
9. Pour son propre nom : acheter le domaine chez un registrar (prix **à
   vérifier** chez lui), puis dans Cloudflare, « Custom domains », « Set up a
   domain ».
10. Suivre les deux indications DNS affichées chez le registrar.
11. Attendre le certificat (quelques minutes) et ouvrir le domaine.

À chaque modification, il refait les étapes 2 à 6 : nouveau glisser-déposer,
nouvel envoi. Le site précédent reste en ligne jusqu'au nouvel envoi.

---

## Ce qu'il faut éviter

- **Un hébergeur qui impose son constructeur de site.** Le site serait remplacé
  par leurs pages et notre HTML perdu. C'est le cas de Wix, Squarespace, Jimdo,
  Webador, SiteW et des offres « site en 5 minutes » des hébergeurs. Si l'offre
  ne permet pas d'envoyer ses propres fichiers HTML par FTP, on refuse.
- **Un hébergeur qui facture au-delà d'un quota de visites sans le dire.** Lire
  la page « limites » avant de payer. Si le trafic est facturé à l'unité et que
  le prix du dépassement n'est pas écrit, on refuse.
- **Un hébergeur qui met sa publicité sur la page.** Aucun bandeau, aucune
  iframe, aucun script ajouté par l'hébergeur : cela casse notre politique de
  sécurité et la confiance du client.
- **Les offres gratuites sans nom de domaine ni HTTPS.** Une adresse en
  sous-domaine avec un certificat absent ne va pas pour un commerce.
- **Les hébergements « gratuits » qui ferment le compte après quelques mois
  sans visite.** Le site disparaît sans prévenir.

---

## Mentions légales : les trois champs de l'hébergeur

La loi impose de nommer l'hébergeur du site, avec son adresse et son téléphone
(article 6 de la loi pour la confiance dans l'économie numérique). Ces trois
informations vont dans les mentions légales, pas dans une note interne.

Dans la fiche, trois questions les recueillent : « Nom ou dénomination de
l'hébergeur », « Adresse de l'hébergeur », « Téléphone de l'hébergeur ». Elles
s'impriment aussi sur la feuille de rendez-vous.

Le contrôle de mise en ligne refuse une fiche où l'un des trois manque : il
renvoie `hebergeur`, `hebergeurAdresse` ou `hebergeurTel` et la page des
mentions affiche « À COMPLÉTER » à la place. Le site ne part pas tant que le
commerçant n'a pas donné ces trois réponses.

Valeurs à recopier, selon l'hébergeur choisi :

| Hébergeur | Nom | Adresse | Téléphone |
|---|---|---|---|
| o2switch | o2switch SARL | à vérifier sur la page « Mentions légales » d'o2switch | 04 44 44 60 40 |
| Infomaniak | Infomaniak Network SA | à vérifier sur la page « Mentions légales » d'Infomaniak | à vérifier |
| Cloudflare Pages | Cloudflare, Inc. | à vérifier sur la page « Mentions légales » de Cloudflare | pas de téléphone public : à vérifier |

Je n'écris pas ces adresses de mémoire : elles doivent être lues sur la page
officielle de l'hébergeur, au moment de la mise en ligne, et recopiées telles
quelles.

---

## Une phrase à dire au téléphone

« Pour mettre votre site en ligne, je vous propose trois formules : o2switch à
environ 8 euros par mois avec un numéro de téléphone en France, Infomaniak au
même ordre de prix avec un essai gratuit d'un mois, ou Cloudflare qui est gratuit
mais sans téléphone. Dans les trois cas, c'est vous qui ouvrez le compte et qui
payez, et je vous envoie les fichiers prêts à déposer. Vous choisissez ? »

Et une fois le compte ouvert : « Quand vous aurez votre hébergeur, envoyez-moi
une capture de sa page mentions légales, j'y prends le nom, l'adresse et le
téléphone. »
