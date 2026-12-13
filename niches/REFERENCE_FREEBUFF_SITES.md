# Ce que Freebuff (More > Sites) apporte au projet Montaj
Source : docs.freebuff.page (templates, sites, publish, project-rules), lues le 2026-12-13.

## 1. Ce que Sites fait
- Un projet du workspace se publie en site a l'adresse `ton-nom.freebuff.page`.
- Deux environnements : Preview (lien de test) et Production (visible par tous).
- Ressources au besoin : base D1 (SQLite), stockage de fichiers R2, secrets, connexion des visiteurs, temps reel.
- 20 sites publies gratuits (50 en payant). Hebergement sur Cloudflare Workers + fichiers statiques.
- Un site statique (HTML + CSS, ce que notre generateur produit) se publie sans configuration.

## 2. Adresse et domaine
- Chaque site a une adresse `freebuff.page`.
- Domaine propre : onglet Domains, entrer le sous-domaine, "Connect domain", ajouter le CNAME indique chez le registrar, puis "Check connection". Delai DNS/HTTPS : jusqu'a 24-48 h.
- Un seul sous-domaine propre par site ; domaines racine et jokers refuses.

## 3. Templates disponibles
| template | ce que c'est | ce qu'il demande |
|---|---|---|
| saas-landing | page de vente / atterrissage | rien |
| store | boutique avec paiement de demonstration | rien pour demarrer ; vrai paiement a brancher |
| portfolio | portfolio personnel | rien |
| study | fiches d'apprentissage | comptes, base, stockage |
| ai-chat | assistant | comptes, base, cle de modele |
| crm | contacts et affaires | comptes, base, stockage |
| chess, bedwars, bedwars-lite, crosscut, orbit | jeux | variable, parfois temps reel ou serveur propre |
Le plus proche de nos sites de commercants : `saas-landing` (sections, prix, appel a l'action), puis `portfolio` (page simple, une activite) et `store` (si le commercant vend en ligne).
Un template qui demande sa propre serveur ou du temps reel ne se publie pas sur Sites.

## 4. Methode d'adoption (a reprendre pour nos propres templates)
1. Prendre la forme la plus proche, pas la plus belle : on va supprimer la plupart des parties.
2. Lire le README avant le code : il dit ce qu'il faut configurer.
3. Renommer, remplacer les textes, les couleurs, les donnees, supprimer les sections inutiles.
4. Un template est un point de depart, pas une dependance : sa mise a jour ne change pas notre projet.
5. Limites d'installation : archive compressee 64 Mio, decompressee 512 Mio, 20 000 fichiers, telechargement 60 s. Refus si les fichiers de tete existent deja.

## 5. Avertissement a garder en tete
- Preview n'est pas prive : une fois publie, son adresse est joignable depuis internet. Ne jamais y mettre de vraies donnees de client, de vraie cle, ou une fonction inachevee.
- Un site en Preview peut donc etre vu par n'importe qui. Pour montrer un exemple a Sacha, utiliser une capture d'ecran, pas une adresse publique.

## 6. Regles utiles pour nos propres instructions d'agents
- Le fichier d'instructions d'un projet (AGENTS.md) est coupe au-dela de 64 000 caracteres, sans avertissement. Autant dire : court et verifiable.
- A garder dedans : commande de build, commande de test, conventions, chemins a ne pas toucher. Pas de philosophie du produit.
- Dans Freebuff Desktop, la lecture des instructions de projet est desactivee par defaut : si un agent semble les ignorer, verifier ce reglage avant de reecrire le fichier.

## 7. Ce que ca change pour la vente de sites
- Nos sites sont statiques : on peut les publier gratuitement sur Freebuff Sites, avec une adresse, puis brancher le domaine du commercant s'il en a un.
- Pas d'hebergement a payer pour demarrer, donc pas de cout avant la vente.
- La publication reste une etape manuelle : aucun site ne part en ligne sans l'accord ecrit de Sacha.
