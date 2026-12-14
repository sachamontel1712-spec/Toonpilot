# Premier lancement de Montaj

Une page, pour toi seul. Tout se passe sur ton PC : aucune vidéo ne part ailleurs.

## 1. Lancer Montaj

- Double-clique **lancer.cmd** (dans le dossier Montaj). Il ouvre ton navigateur sur
  **http://127.0.0.1:4399** et garde une fenêtre noire ouverte : c'est le serveur.
- Pour un lien public (à ne pas partager), double-clique **lancer-lien.cmd** : il
  affiche une adresse et un code. Le fichier lancé est server/lien.ts.
- Pour le téléphone sur le même Wi-Fi, double-clique **lancer-telephone.cmd** :
  il affiche l'adresse à taper sur le téléphone. Le fichier lancé est
  server/telephone_ecran.ts.
- Ne ferme pas la fenêtre noire pendant que tu travailles : elle tient le serveur.

## 2. Saisir ta clé (toi seul)

1. Ouvre **Réglages**, carte **Cerveau (écriture des scripts)**.
2. Colle ta clé dans le champ du fournisseur, puis **Enregistrer**.
3. Clique **Tester le fournisseur** : une phrase courte revient, la clé est bonne.
4. **Tester l'écriture** fait un vrai petit appel d'écriture.

La clé reste sur ton PC, dans le fichier .env du dossier Montaj. L'écran dit
seulement « configurée ». Ne la colle jamais dans un message, une capture ou un
commit.

## 3. Créer une vidéo

1. Onglet **Créer**.
2. Écris un sujet (une phrase), choisis le style et la voix, puis lance l'écriture.
3. Relis le script scène par scène. Une scène se modifie et se supprime sur place.
4. Clique **Rendre la vidéo**. Le rendu se fait dans ton navigateur, en temps réel :
   compte environ la durée de la vidéo.

## 4. Importer un script déjà écrit

1. Onglet **Créer**, carte **Importer un script déjà écrit**.
2. Colle le script entier (sujet, 18 scènes numérotées, objectif), puis **Importer**.
3. Le serveur vérifie les six temps et une durée de 86 à 94 s. Si un point manque,
   il le dit ligne par ligne et n'importe rien.

## 5. Où sont les rendus

- Les fichiers restent sur ton disque : **data/media/<id>.mp4** (dans le dossier Montaj).
- Dans la fiche de la vidéo, **Télécharger** enregistre une copie où tu veux.
- data/ est local : il n'est jamais versionné dans Git.

## 6. Arrêter proprement

- Ferme la fenêtre noire de Montaj (ou Ctrl+C dedans). Le serveur s'arrête.
- Pour le téléphone : ferme la fenêtre « Montaj - telephone ».
- Rien d'autre à faire : aucun service ne tourne en arrière-plan.

## 7. Ce qu'il ne faut jamais faire

- Publier sans avoir regardé la vidéo en entier.
- Partager le lien public ou son code : ils ouvrent ton studio.
- Montrer ta clé (message, capture, vidéo, commit).
- Mettre le fichier .env dans Git.
- Supprimer le dossier data/ : il contient tes vidéos, tes voix et ta base.
