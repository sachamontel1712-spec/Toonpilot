# Sources publiques — étude avant tout appel

Date de l'étude : 2026-12-13. **Étape 1 seulement : aucune ligne de code, aucun appel réseau,
aucun compte créé, aucune clé demandée.** Chaque affirmation ci-dessous vient d'une page lue
ce jour-là ; le lien et la date sont donnés. Ce document attend la validation de Claude puis
celle de Sacha avant la moindre implémentation.

Complément : `SOURCES_PUBLIQUES.txt` dit ce qu'on utilise déjà à la main. Ce fichier-ci
étudie ce qu'une machine pourrait pré-remplir, et à quelles conditions.

## 1. Les règles qui ne bougent pas

- Aucune donnée d'un client réel dans le dépôt. Les essais se font sur des noms inventés.
- Aucun compte, aucune clé, aucun service payant sans accord écrit de Sacha.
- Aucun robot ne visite un site marchand, un annuaire privé ou un réseau social.
- Une valeur pré-remplie n'est jamais « vraie » : elle est **« public, à confirmer »**,
  avec sa source et sa date. Sacha confirme champ par champ.
- Un entrepreneur individuel est une personne physique. On ne garde que ce qu'il publie
  à titre professionnel, et on respecte son droit d'opposition (voir § 6).

## 2. Synthèse

| Source | Ce qu'elle donne | Licence | Compte / clé | Verdict |
|---|---|---|---|---|
| API Recherche d'entreprises | nom, adresse, SIREN/SIRET, code NAF, état | identité : SIRENE, Licence Ouverte 2.0 ; agrégat dont les licences par source ne sont pas détaillées | non | **à retenir** |
| API Sirene (Insee) | les mêmes faits, à jour au jour près | Licence Ouverte 2.0 | **oui** (compte + souscription) | à retenir si besoin de fraîcheur |
| Annuaire des entreprises (DINUM) | les mêmes faits, en ligne, export de listes | Licence Ouverte 2.0 | non | à retenir (repli manuel) |
| OpenStreetMap / Nominatim | adresse géocodée, coordonnées | ODbL | non | **à retenir, à dose minime** |
| OpenStreetMap / Overpass | commerces d'une zone, horaires parfois | ODbL | non | à retenir, requête unique |
| Google Maps / Places | tout, très à jour | propriétaire | **oui**, facturé | **écarté** |
| Pages Jaunes | téléphone, activité | propriétaire (base de données) | non | **écarté** |
| Facebook, Instagram | activité, horaires, photos | propriétaire | oui | **écarté** |
| Scraping en général | n'importe quoi | — | — | **écarté** |
| Photos et avis d'autres sites | images, citations | droit d'auteur | — | **écarté** |
| Gemini (palier gratuit) | reformulation | conditions Google | clé | **jamais source de faits** |

## 3. Sources retenues

### 3.1 API Recherche d'entreprises (api.gouv.fr / DINUM)

Page lue : https://recherche-entreprises.api.gouv.fr/docs (2026-12-13).

- **Ce qu'elle donne** : dénomination, adresse de l'établissement, SIREN/SIRET, code NAF,
  date de création, catégorie, état administratif ; aussi les dirigeants et des finances.
- **Accès** : « L'API étant totalement ouverte d'accès » — pas de compte, pas de clé.
- **Limites, citées** : « L'API accepte au maximum 7 requêtes par seconde par adresse IP.
  Une limite de 30 requêtes par seconde par ASN est aussi en place. » Au-delà : HTTP 429,
  avec `Retry-After`. « Il est recommandé d'inclure un en-tête `User-Agent` explicite. »
- **Données exclues, citées** : « les entreprises non-diffusibles ». La mention `[PROTÉGÉ]`
  signale les dirigeants qui « se sont opposé(e)s à la diffusion de leurs informations
  personnelles ».
- **Licence** : la page de documentation affiche « License: MIT License » — c'est la licence
  de la spécification OpenAPI, **pas** celle des données. Les données d'identité viennent de
  SIRENE, publiée par l'Insee sous Licence Ouverte 2.0 (voir 3.2). L'API agrège aussi
  d'autres sources publiques, et sa page ne détaille pas la licence de chacune : c'est une
  raison de plus pour ne demander que les champs d'identité, et de citer SIRENE.
- **Limites d'usage pour nous** : une requête par commerce cherché, mise en cache dans la
  fiche, jamais de balayage d'une ville entière. Les champs `dirigeants` et `finances` ne
  sont **pas** demandés : ce sont des données personnelles ou sans usage pour un site vitrine.

### 3.2 Base et API Sirene (Insee)

Pages lues : https://www.insee.fr/fr/information/3591226 et
https://www.data.gouv.fr/fr/datasets/base-sirene-des-entreprises-et-de-leurs-etablissements-siren-siret/
(2026-12-13).

- **Ce qu'elle donne** : identité de l'entreprise et de l'établissement, adresse, activité,
  état, depuis 1973 ; mise à jour quotidienne.
- **Licence** : « Licence Ouverte / Open Licence version 2.0 » (producteur : Insee).
  Réutilisation libre, y compris commerciale, avec mention de la source et de la date.
- **API** : « vous devez d'abord créer un compte sur le portail des API de l'Insee, puis
  souscrire à l'API » ; l'accès se fait ensuite avec une clé. Gratuit.
- **Compte ou clé** : **oui**. C'est la seule source retenue qui en exige une.
- **Point décisif, cité** : « La base Sirene contenant des données à caractère personnel,
  l'Insee attire votre attention sur les obligations légales qui en découlent » (RGPD, loi
  78-17). Et : « il est de votre responsabilité de tenir compte du statut de diffusion le
  plus récent de chaque personne physique ».
- **Conclusion** : l'API Sirene ne se justifie que si l'API Recherche d'entreprises ne suffit
  pas (fraîcheur au jour près). On ne crée pas de compte sans l'accord de Sacha.

### 3.3 Annuaire des entreprises (DINUM)

Page lue : https://www.insee.fr/fr/information/3591226 (renvoi officiel, 2026-12-13).

- Recherche en ligne des mêmes données, et « constitution de listes d'établissements sur
  mesure » (jusqu'à 200 000 unités).
- Même licence, même source, pas de clé.
- **Usage pour nous** : repli manuel quand l'API ne répond pas. On n'exporte pas de listes.

### 3.4 OpenStreetMap — Nominatim (géocodage)

Page lue : https://operations.osmfoundation.org/policies/nominatim/ (2026-12-13).

- **Ce qu'il donne** : une adresse convertie en coordonnées, et l'inverse.
- **Règles, citées** :
  - « No heavy uses (an absolute **maximum of 1 request per second**). »
  - « Provide a valid HTTP Referer or User-Agent identifying the application. »
  - « Clearly display attribution », et « Data is provided under the ODbL license which
    requires to share alike (although small extractions are likely to be covered by fair
    usage / fair dealing). »
  - Interdits : « Auto-complete search », « Systematic queries » (grille, listes complètes
    de codes postaux, tous les points d'une zone), « Scraping of details ».
  - « Results must be cached on your side. »
  - Nouveau et important : « The public Nominatim API must not be built into, offered
    through, suggested by, or automatically generated by no-code, low-code, or vibe-coding
    platforms as a generic geocoding, address lookup, place search, or map search service. »
    Notre outil n'est pas une plateforme no-code, mais la règle dit aussi que le code
    généré par une IA doit respecter la politique : elle sera citée dans le code.
- **Pour nous** : au plus **une** requête par commerce, jamais d'autocomplétion, résultat
  mis en cache dans la fiche. Si un jour le volume monte : instance auto-hébergée ou
  fournisseur tiers, jamais l'API publique.

### 3.5 OpenStreetMap — Overpass (commerces d'une zone)

Pages lues : https://wiki.openstreetmap.org/wiki/Overpass_API et
https://www.openstreetmap.org/copyright (2026-12-13).

- **Ce qu'il donne** : les objets OSM d'une zone (nom, adresse, activité, parfois
  `opening_hours`), avec leur date de dernière modification.
- **Usage raisonnable, cité** : « You can safely assume that you don't disturb other users
  when you do less than 10,000 queries per day and download less than 1 GB data per day. »
- **Licence** : ODbL. Attribution obligatoire, et partage à l'identique si l'on redistribue
  une base dérivée. Afficher une carte OSM ou des données OSM sur un site client demande
  donc une mention « © OpenStreetMap contributors » et le lien vers la licence.
- **Pour nous** : une requête au moment de la prise de contact pour vérifier qu'un commerce
  existe à l'adresse donnée, pas pour constituer un fichier de prospection.

## 4. Sources écartées, avec la raison

### 4.1 Google Maps / Google Places

Page lue : https://cloud.google.com/maps-platform/terms (2026-12-13).

- Interdit, cité : « Customer will not export, extract, or otherwise scrape Google Maps
  Content for use outside the Services. » Et l'exemple explicite : « copy and save business
  names, addresses, or user reviews ». Plus : « No Caching ».
- Accès : clé d'API et compte de facturation (« Free Quota » puis frais).
- **Raison de l'exclusion** : les conditions interdisent exactement ce qu'on voudrait faire
  (garder nom, adresse, avis), et l'accès est facturé. Aucune exception pour un usage local.

### 4.2 Pages Jaunes (Solocal)

Page lue : https://www.pagesjaunes.fr/infoslegales/mentionslegales (2026-12-13).

- Cité : « l'accès au service de pagesjaunes.fr est limité à une utilisation manuelle et
  tout usage de robot est interdit. Sont notamment illégales l'utilisation automatique du
  service aux fins de constitutions de bases de données commerciales et de prospection. »
- Cité aussi : « vous vous interdisez notamment d'extraire, réutiliser, stocker, reproduire,
  représenter ou conserver […] tout ou partie qualitativement ou quantitativement
  substantielle du site ». Solocal est « producteur de sa base de données » (loi 98-536).
- **Raison de l'exclusion** : usage manuel seulement, et le droit du producteur de base de
  données interdit l'extraction, même d'une partie. Lire une fiche à la main pour préparer
  un appel reste possible ; la copier dans un fichier, non.

### 4.3 Facebook et Instagram

Pages lues : https://www.facebook.com/legal/terms et https://help.instagram.com/581066165581870
(2026-12-13).

- Facebook, cité : « You may not access or collect data from our Products using automated
  means (without our prior permission). »
- Instagram, cité : « You can't attempt to create accounts or access or collect information
  in unauthorized ways. This includes creating accounts or accessing or collecting
  information in an automated way without our express permission. »
- **Raison de l'exclusion** : collecte automatisée interdite sans accord écrit, et les
  contenus (photos, avis) appartiennent à leurs auteurs. Une page Facebook se lit à l'œil,
  pour préparer un appel ; rien n'en est copié.

### 4.4 Le scraping en général

- Les conditions d'usage des sites l'interdisent presque toujours (voir 4.1 à 4.3), et le
  droit du producteur de base de données (loi 98-536) protège l'extraction même quand la
  donnée est publique. S'y ajoutent les limites de `robots.txt` et le RGPD.
- **Raison de l'exclusion** : coût juridique et réputationnel pour un gain faible — les
  mêmes faits sont disponibles sous Licence Ouverte.

### 4.5 Photos et avis d'autres sites

- Une photo est protégée par le droit d'auteur, même sur une fiche publique ; un avis
  appartient à son auteur. Aucune des sources retenues ne donne de licence sur des photos
  ou des avis.
- **Raison de l'exclusion** : les photos et les avis viennent du commerçant, avec sa
  description et son accord écrit (règle déjà en place dans le générateur).

## 5. Gemini : jamais source de faits

Pages lues : https://ai.google.dev/gemini-api/terms (2026-12-13).

- **Rôle limité** : reformuler un texte **déjà extrait d'une source officielle**, jamais
  produire un fait. Le texte source et sa date restent attachés à la phrase obtenue.
- **Ce qu'on envoie** : le nom public du commerce et la ville. Rien d'autre. Pas de
  téléphone, pas d'adresse, pas de nom de personne.
- **Palier gratuit, cité** : « When you use Unpaid Services […] Google uses the content you
  submit to the Services and any generated responses to provide, improve, and develop
  Google products and services and machine learning technologies ». Et : « human reviewers
  may read, annotate, and process your API input and output ». Conclusion explicite des
  conditions : « Do not submit sensitive, confidential, or personal information to the
  Unpaid Services. »
- **Palier payant, cité** : « Google doesn't use your prompts […] or responses to improve
  our products ».
- **Point qui bloque aujourd'hui** : « You may use only Paid Services when making API
  Clients available to users in the European Economic Area, Switzerland, or the United
  Kingdom. » Un outil distribué à des utilisateurs en France devrait donc passer par le
  palier payant. Ce n'est pas le cas maintenant, et ce n'est pas demandé.
- **Autre limite, citée** : « The Services include experimental technology and may sometimes
  provide inaccurate or offensive content. » D'où la règle : un texte de Gemini n'entre
  jamais dans la fiche sans être comparé mot à mot au texte source.
- **Décision de Sacha (2026-12-13)** : Gemini est **retiré** du module sites. Aucune
  donnée de commerce ne lui est envoyée, ni le nom, ni la ville. Le bouton de
  reformulation n'est pas construit. Si l'idée revient, il faudra rouvrir ce point.

## 6. Entrepreneur individuel : une personne physique

- La base Sirene contient des données personnelles ; le RGPD s'applique même quand la
  donnée est publique (source : la fiche data.gouv citée en 3.2, qui renvoie à la CNIL).
- Droit d'opposition (article 21 du RGPD, article R123-232-1 du Code de commerce). Page
  lue : https://www.insee.fr/fr/information/7456564 (2026-12-13). Cité : pour une entreprise
  individuelle, l'opposition masque « les nom, prénoms, pseudonyme, enseigne et nom
  commercial […] ainsi que l'adresse exacte dans la commune » et la géolocalisation. Un
  statut de diffusion « P » signale une diffusion partielle.
- **Ce que ça impose** :
  - si le statut de diffusion est « P », aucune de ces valeurs n'est pré-remplie ;
  - on ne garde que ce qui est publié **à titre professionnel** : enseigne, adresse de
    l'établissement (si ce n'est pas le domicile), téléphone professionnel, activité ;
  - jamais : nom et prénom du dirigeant, date de naissance, adresse personnelle, téléphone
    ou courriel personnels, situation familiale, avis clients ;
  - une demande d'effacement du commerçant suffit à supprimer la fiche et les propositions.
- **Base légale** : intérêt légitime (proposer un service à un professionnel joignable),
  avec minimisation et information. À confirmer par Sacha ; ce n'est pas un avis juridique.

## 7. Ce qui peut être pré-rempli, et avec quel statut

| Champ de la fiche | Source | Statut proposé | Remarque |
|---|---|---|---|
| Nom / enseigne | API Recherche d'entreprises, OSM | public, à confirmer | tel quel, sans majuscules inventées |
| SIREN / SIRET | API Recherche d'entreprises | public, à confirmer | utile aux mentions légales |
| Adresse de l'établissement | API Recherche d'entreprises, OSM | public, à confirmer | masquée si statut « P » |
| Commune et code postal | les mêmes | public, à confirmer | recoupé avec l'adresse |
| Activité (code NAF) | API Recherche d'entreprises | public, à confirmer | sert à choisir le métier, pas à écrire une phrase |
| Téléphone | site du commerce, OSM | public, à confirmer | jamais depuis un annuaire privé |
| Coordonnées GPS | Nominatim, OSM | public, à confirmer | une requête, mise en cache |
| Horaires | site du commerce, OSM | **à demander** | jamais pré-rempli comme vrai : OSM vieillit |
| Photos, avis, prix, présentation | — | à demander | viennent du commerçant |

Chaque valeur porte : la source (nom + lien), la date de lecture, et l'état
« public, à confirmer ». Une valeur sans source n'entre pas.

## 8. Fonctionnement proposé dans la fiche

1. Sacha saisit **le nom** (la commune est facultative : si elle est là, elle affine).
   « Chercher » lance **une** requête à l'API Recherche d'entreprises. Jamais à la frappe,
   jamais d'autocomplétion.
2. Jusqu'à 10 enregistrements s'affichent : nom, commune, SIREN, activité en toutes
   lettres. Sacha en choisit un ; le pré-remplissage se fait sur ce seul candidat. Un seul
   enregistrement : il est pris directement. Une requête Nominatim en plus, seulement si
   l'adresse du siège manque.
3. Les champs choisis sont remplis en gris, avec un badge : `public, à confirmer — SIRENE,
   2026-12-13` (la source et la date restent visibles, jamais masquées).
4. L'état de la question reste `a_demander`. Rien ne sort dans la page tant que Sacha n'a
   pas cliqué « Confirmer ». Confirmer passe l'état à `public_sur` et note qui a confirmé
   et quand.
5. Un bouton « Effacer les propositions » retire tout ce qui n'a pas été confirmé. Un champ
   modifié à la main perd son badge et devient une réponse de Sacha.
6. Ce que le registre ne donne pas devient une question dans la fiche (adresse, code
   postal, commune, SIRET, SIREN, activité non traduite), avec le champ saisissable en
   dessous. L'activité est un champ à part : une phrase d'accroche déjà écrite ne la
   remplace pas. Téléphone, horaires, prix, photos, mentions restent groupés sous « À
   compléter au rendez-vous », une ligne par question. Aucune déduction depuis le nom.
7. Une valeur tapée par Sacha passe « Saisi par toi » : sans badge de source, modifiable.
8. La fiche garde un journal des sources : `{champ, valeur, source, url, date, confirme}`.
   Le site livré n'affiche jamais ce journal ; les mentions légales citent seulement
   l'origine des données si la loi l'exige.
9. Aucune requête ne part sans clic. Aucune requête en arrière-plan, aucun balayage de
   ville, aucun stockage de liste.

## 9. Ce qui a été décidé et construit (2026-12-13)

- **Sources validées** : API Recherche d'entreprises et Nominatim seulement (accord écrit
  de Sacha). Implémenté dans `generateur/recherche.js`.
- Un seul champ : le nom. La commune est facultative. Un clic = **une** requête, une
  seconde entre deux, cache de sept jours. La liste affiche 10 enregistrements au plus
  (nom, commune, SIREN, activité en toutes lettres) ; Sacha en choisit un, et le
  pré-remplissage ne porte que sur celui-là. Nominatim seulement si l'adresse manque.
  Un enregistrement unique est pris directement. Double clic : une seule requête part.
- Champs pré-remplis : nom, adresse, code postal, ville, SIRET, SIREN, adresse du siège.
  Jamais : dirigeants, finances, téléphone, e-mail, métier, horaires, avis.
- Statut de diffusion « P », opposition commerciale, entreprise cessée : refus net,
  message à l'écran, aucune valeur.
- En-tête `User-Agent` : un navigateur interdit de le changer. Depuis `generateur/serveur.ts`
  (page servie en http://127.0.0.1:4173/), la requête part du serveur Bun avec
  « Montaj/1.0 » ; ouverte par double-clic, la page interroge la source avec l'en-tête du
  navigateur. Vérifié sur la page réelle : un clic fait un seul appel, reçu avec
  « Montaj/1.0 ».
- Essais : `generateur/essais-recherche.ts`, 77 essais avec un faux serveur local, aucun
  appel réel : aucun, un et plusieurs candidats, non diffusible, opposition, cessée, 429,
  500, double clic, délai, dirigeant jamais copié, et ce qui manque — adresse complète,
  absente ou incomplète, ville absente, activité non traduite, tout absent. Essais réels :
  « Maison Planchot » (autorisé), et une requête « Boulangerie Test » partie par erreur
  pendant une vérification de page : zéro résultat, rien de gardé.

## 10. Ce qui reste à décider (Claude et Sacha)

- Crée-t-on un compte Insee pour l'API Sirene ? Ce n'est pas nécessaire au début.
- Affiche-t-on un jour une carte OSM sur les sites clients (donc attribution ODbL visible) ?
- Garde-t-on les propositions non confirmées dans le fichier de fiche, ou les efface-t-on à
  la fermeture ?
- Qui répond d'une erreur de pré-remplissage : la source est citée, mais c'est Sacha qui
  confirme.

## 11. Sources lues ce jour

- API Recherche d'entreprises — https://recherche-entreprises.api.gouv.fr/docs
- Insee, base Sirene — https://www.insee.fr/fr/information/3591226
- data.gouv, jeu de données Sirene — https://www.data.gouv.fr/fr/datasets/base-sirene-des-entreprises-et-de-leurs-etablissements-siren-siret/
- Insee, statut de diffusion — https://www.insee.fr/fr/information/7456564
- Insee, catalogue des API (CGU) — https://portail-api.insee.fr/
- Nominatim, politique d'usage — https://operations.osmfoundation.org/policies/nominatim/
- OpenStreetMap, copyright et licence — https://www.openstreetmap.org/copyright
- Overpass API — https://wiki.openstreetmap.org/wiki/Overpass_API
- Gemini API, conditions — https://ai.google.dev/gemini-api/terms
- Google Maps Platform, conditions — https://cloud.google.com/maps-platform/terms
- Pages Jaunes, mentions légales et CGU — https://www.pagesjaunes.fr/infoslegales/mentionslegales
- Meta, conditions — https://www.facebook.com/legal/terms
- Instagram, conditions — https://help.instagram.com/581066165581870

Aucun de ces sites n'a été copié : les citations sont courtes, pour appuyer une règle.
