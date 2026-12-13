# Mise en ligne d'un site Montaj — liste de contrôle

Ce document prépare la première mise en ligne. **Rien n'est publié ici.** Aucun
compte n'a été créé, aucun domaine réservé, aucun site envoyé.

Il ne remplace pas `HERBERGEURS.md` : les prix, les marches à suivre détaillées et
les phrases à dire au téléphone sont là-bas, datés du 13/12/2026.

## 1. Avant tout envoi : le paquet est complet

Le générateur produit ces fichiers, et rien d'autre :

| Fichier | Rôle | Toujours présent |
| --- | --- | --- |
| `index.html` | la page du commerce | oui |
| `style.css` | la feuille de style | oui |
| `etat.js` | le message sous le bouton d'appel | oui |
| `mentions-legales.html` | mentions légales | oui |
| `confidentialite.html` | données personnelles | oui |
| `cgv.html` | conditions générales de vente | seulement si le commerce vend en ligne |
| `_headers` | en-têtes de sécurité (Cloudflare Pages) | oui |
| `robots.txt` | autorise la visite | oui |
| `sitemap.xml` | plan de site | seulement si le domaine est connu |
| `404.html` | page introuvable | oui |

Si un fichier manque, ne pas envoyer : régénérer et recommencer.

## 2. Liste de contrôle avant publication

À cocher dans l'ordre. Une case vide arrête tout.

- [ ] **Contrôles à 0 échec.** `bun run niches/generateur/securite.ts` (186
      contrôles), `bun run niches/generateur/fiche.ts` (41), puis
      `bun run niches/generateur/exemples.ts` (112). Vérifié le 13/12/2026 :
      0 échec. Ne pas envoyer sur un chiffre d'échec.
- [ ] **Mise en ligne ouverte.** `paquet().miseEnLigne` est vide : l'hébergeur
      (nom, adresse, téléphone) et, si le commerce vend, le médiateur et le droit
      de rétractation sont renseignés.
- [ ] **Pages légales relues par le commerçant.** Les trois pages portent en tête
      « Modèle de départ à relire par le commerçant, ne tient pas lieu de conseil
      juridique. » Le commerçant a lu, corrigé et accepté le texte. Aucun champ
      « À COMPLÉTER » ne reste visible, sauf ce qui est volontairement inconnu.
- [ ] **Fiche complète.** `niches/fiches/modele.json` : 57 questions, 53 sur la
      feuille. Les réponses absentes restent marquées ; le site les affiche au lieu
      de les inventer.
- [ ] **Photos fournies.** Chaque photo du commerce a un fichier et une
      description écrite. Sans photo, la section photos et son lien de menu
      n'existent pas : aucun texte d'attente ne doit apparaître sur un site livré.
- [ ] **Hébergeur choisi par le commerçant.** C'est lui qui décide, pas nous. La
      fiche propose o2switch, Infomaniak, Cloudflare Pages, ou « autre ». Les trois
      champs de l'hébergeur restent libres et visibles, quelle que soit la réponse.
- [ ] **Nom de domaine au nom du commerçant.** Le domaine, le compte d'hébergement
      et le paiement sont à son nom. Nous ne gardons aucune clé.
- [ ] **Poids.** Page sous 30 Ko (HTML + CSS) : le contrôle le vérifie à chaque
      exécution.
- [ ] **Téléphone.** Un appel depuis un vrai téléphone, sur la page en ligne,
      ouvre bien le numéro du commerce.
- [ ] **Pas de bandeau de démonstration.** Le site livré ne porte pas la mention
      « Exemple de démonstration — données fictives ». Elle est réservée aux pages
      d'exemple.
- [ ] **Accord écrit** si c'est une refonte : deux cases cochées dans la fiche
      (textes et photos fournis, accord écrit avant reprise).
- [ ] **Aucun secret.** Aucune clé, aucun mot de passe, aucun chemin de la machine
      dans les fichiers envoyés. Le contrôle de sécurité le vérifie.

## 3. o2switch — ce que je sais, ce que je n'ai pas vérifié

Étapes, dans l'ordre :

1. Le commerçant ouvre son compte o2switch et son domaine. Il nous donne un accès
   à l'espace d'hébergement, ou il envoie les fichiers lui-même.
2. Envoyer les fichiers à la racine du site (`public_html` ou le dossier du
   domaine), en une seule fois, sans sous-dossier inutile.
3. Ajouter le fichier `.htaccess` fourni dans `HERBERGEURS.md`. Sur Apache, c'est
   lui qui pose les en-têtes de sécurité : `_headers` n'est **pas** lu.
4. Activer le certificat HTTPS (Let's Encrypt, fourni par l'hébergeur).
5. Ouvrir le site en HTTPS et vérifier les en-têtes (voir § 5).

Ce que je n'ai pas pu vérifier : o2switch lit bien ce `.htaccess` tel quel. Le
contenu est écrit d'après la documentation Apache, pas d'après un envoi réel. À
contrôler au premier envoi, et à corriger si un en-tête manque.

## 4. Cloudflare Pages — ce que je sais, ce que je n'ai pas vérifié

Étapes, dans l'ordre :

1. Le commerçant (ou nous, avec son accord écrit) crée le projet « Pages » sur son
   compte Cloudflare.
2. Choisir l'envoi direct d'un dossier, et déposer le dossier complet du site.
   `HERBERGEURS.md` note une limite de 1 000 fichiers par glisser-déposer : un site
   Montaj en contient une dizaine.
3. `_headers` reste à la racine du dossier. Cloudflare Pages le lit et applique les
   en-têtes, sans le servir comme une page.
4. Ajouter le domaine du commerçant dans le projet, puis suivre l'enregistrement
   DNS indiqué. HTTPS est fourni automatiquement.
5. Ouvrir le site en HTTPS et vérifier les en-têtes (voir § 5).

Ce que je n'ai pas pu vérifier : aucun envoi réel n'a été fait. Que `_headers` soit
lu par Cloudflare Pages vient de sa documentation, pas d'un test. Le jour du
premier envoi, vérifier les en-têtes avant de dire au commerçant que c'est fini.

## 5. Après l'envoi : cinq vérifications, sur le site en ligne

1. `https://` fonctionne, et `http://` renvoie bien vers `https://`.
2. Les en-têtes sont là : `Content-Security-Policy`, `Strict-Transport-Security`,
   `X-Content-Type-Options`, `X-Frame-Options`. Les lire dans l'onglet Réseau du
   navigateur, pas dans le code source de la page.
3. La page `404.html` s'affiche pour une adresse inventée, et ramène à l'accueil.
4. `mentions-legales.html` et `confidentialite.html` s'ouvrent, sans « À
   COMPLÉTER » oublié, et portent la ligne « modèle ».
5. Aucune photo cassée, aucun texte d'attente, et le bouton d'appel ouvre le bon
   numéro sur un téléphone.

Si une vérification échoue : ne rien annoncer au commerçant avant correction.

## 6. Ce qui n'est pas dans ce document, volontairement

- Aucun prix, aucune adresse, aucun téléphone d'hébergeur n'est répété ici : ils
  sont dans `HERBERGEURS.md`, datés, et à revérifier avant de les annoncer.
- Aucun compte n'est créé, aucun domaine réservé, aucun envoi préparé à la place de
  Sacha. Le premier client réel vient d'un entretien mené par Sacha, avec
  `QUESTIONS.txt`.
- Aucune donnée de client réelle dans les essais : seulement des commerces fictifs.
