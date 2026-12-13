# Règles d'écriture des sujets

Ce qui revient dans les 17 vidéos d'exemple, mis en règles de travail.
Source : `medias/exemples_videos/transcriptions/OBSERVATIONS.txt` (fichier
local, hors dépôt). Ces règles décrivent une façon d'écrire. Les textes des
créateurs ne sont jamais recopiés, ni en entier, ni en morceau.

## 1. L'accroche : « Dans cette ville, + règle absurde »

- Forme : « Dans cette ville, … » suivi d'une règle impossible, en une phrase.
- La règle vient avec sa conséquence dans la même respiration.
- 12 mots maximum, aucune description de décor, aucun « salut ».
- Variantes admises : « Et si … » (hypothèse), « J'ai … » (aveu), « Dans ce
  monde, … ». Une seule famille d'accroche par vidéo.
- Appliqué dans : `server/llm.ts` (consigne d'accroche, `houseRules`,
  `dateRule`), `server/storycheck.ts` (contrôle du sujet dans la scène 1).

## 2. Une image par phrase, 5 à 9 mots, avec un chiffre

- Une idée par phrase. Pas de subordonnées empilées.
- Chaque phrase montre une chose qu'on peut dessiner.
- Un chiffre concret rend la règle crédible : 3 essais, 8 ans, 25 kg,
  24 heures, 400 burgers.
- Appliqué dans : `server/llm.ts` (règles d'écriture, nombre de mots par
  scène), `server/sceneValidate.ts` (longueur, mots inventés, fin de phrase
  de remplissage), `server/scenePayload.ts` (texte à l'écran).

## 3. La règle montrée en action

- On ne l'explique pas : on la voit. Comptage, essais ratés, objets, file
  d'attente.
- La règle dure dans le temps : les repères (JOUR 12, MOIS 3) restent à
  l'écran, jamais répétés dans chaque phrase.
- Appliqué dans : `server/llm.ts` (six temps, paliers de temps), 
  `server/storycheck.ts` (étiquettes de temps qui reculent), 
  `server/obstacles.ts` (banque d'obstacles concrets).

## 4. Un personnage qui triche ou détourne la règle

- Quelqu'un contourne la règle : il cache l'objet, il triche au comptage, il
  passe trois fois par jour.
- La triche est découverte dans la tentative, en un fait concret.
- Appliqué dans : `server/llm.ts` (« retournement » du plan, `TRUCAGES` du
  mode hors-ligne), `server/storycheck.ts` (le fait doit rester sur le sujet).

## 5. La phrase d'ouverture reprise et retournée

- La dernière phrase reprend l'idée de l'accroche et la change de sens.
- Le twist tient en une phrase, souvent ironique.
- Appliqué dans : `server/llm.ts` (chute : 12 mots maximum, réponse à
  l'accroche), `server/storycheck.ts` (la chute répond au sujet).

## 6. Les séries finissent sur une question

- Pour une série en deux parties, la dernière phrase est une question au
  spectateur.
- La question ne remplace pas le twist : elle le relance.
- Appliqué dans : `server/llm.ts` (`serieBlock`, titre « Partie N »),
  `web/js/views/create.js` (série, partie, total).

## Ce que ces règles ne sont pas

- Pas une copie : aucun texte des 17 vidéos n'entre dans le code ou dans un
  prompt.
- Pas un gabarit figé : le sujet impose son histoire, les règles ci-dessus
  disent seulement comment la tenir.
- Pas une promesse de résultat : le contrôle de texte vérifie la forme
  (mots, chiffres, décors), pas le talent.
