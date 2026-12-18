# Guide d'écriture des histoires — tour S2

Ce guide fixe la méthode pour écrire à la main un sujet court de 18 beats,
avec un enjeu réel, dans le format d'import « essai de style ».
Il ne remplace pas `docs/REGLES_SUJETS.md` : il le complète pour l'écriture manuelle.

## 1. Ce qui fait un vrai sujet

- **Un enjeu réel** : le héros peut perdre ou gagner quelque chose d'important
  (logement, argent, travail, honte, danger). L'enjeu est dit tôt et reste
  visible jusqu'à la fin.
- **Un narrateur « je »** : l'histoire est racontée par le héros.
  - La 1re phrase annonce la règle absurde du monde, sans description de décor.
    Exemple de forme : « Dans ma ville, dire “merci” fait tomber le ticket logement. »
  - « Moi, c'est X » apparaît **une seule fois**, avec un prénom rare
    (Gaspard, Anselme, Solange…), jamais répété comme un prénom courant.
- **Des rôles plutôt que des prénoms** : « ma voisine », « la boulangère »,
  « le maire », « l'employée ». Les prénoms communs sont évités.
- **Des gags concrets et visibles** : ce qui se voit à l'écran (ruban adhésif
  sur la bouche, ticket qui tombe, oranges ramassées en silence, ticket caché
  dans une chaussette). Pas de gag seulement expliqué par le texte.
- **Une escalade** : chaque tentative rend le risque plus grand ou plus drôle.
- **Un retournement** : à la fin, la règle se retourne contre celui qui
  l'utilise, ou change de camp. Le héros gagne ou perd pour une raison visible.
- **Une question finale au spectateur** : la dernière phrase s'adresse à lui
  et relance le retournement.

## 2. Règles de phrase

- **Au moins 1 verbe d'action du catalogue par phrase** (liste :
  `docs/CATALOGUE_ACTIONS.md`, source `server/actions.ts`).
  Le verbe peut être conjugué (« pose », « ramasse », « crie », « sourit ») ou
  à l'infinitif (« fait tomber », « sans parler »).
- Verbes préférés, tous dessinés par le moteur : marcher, courir, courir en
  reculant, s'arrêter net, donner/tendre, tomber, ramasser, ranger, ouvrir,
  fermer, s'asseoir, sourire, crier, pointer/montrer, parler/dire, regarder,
  poser, appeler, réparer, pousser, rouler, applaudir, emmener.
- Une image par phrase. Phrases courtes (5 à 15 mots). Un chiffre concret
  quand il rend la règle crédible.
- Aucun verbe hors catalogue dans la colonne action du beat : le champ action
  final doit être un identifiant de `ACTIONS_V1` (sinon repli « marcher +
  geste de bras » avec avertissement).
- Noms de lieux et d'objets uniquement dans le catalogue :
  `docs/CATALOGUE_DECORS_OBJETS.md` (`bakery`, `street`, `townhall`, `shop`,
  `miroir`, `baguette`, `ticket`, `orange`, `carnet`, `téléphone`…).

## 3. Structure en 18 beats (six temps)

| Temps | Scènes | Rôle |
|---|---|---|
| a — retour | 1–2 | règle absurde, narrateur, enjeu réel |
| b — ses 24 h | 3–7 | la règle en action, gags concrets, premières tentatives |
| c — le problème | 8–10 | l'obstacle concret, le risque monte |
| d — la tentative | 11–15 | le héros force le passage, la règle se retourne |
| e — le départ | 16–17 | conséquence visible, réaction du héros |
| f — la chute | 18 | retournement, gain ou perte, question au spectateur |

Le fichier suit le format de `docs/exemples_scripts/R1_bonjour.txt` :

```
SUJET : <règle absurde en une phrase>
PIPELINE : main (script écrit à la main par l'agent Buffy)

1. <narration>  [TITRE COURT] <lieu>/<heure> <action>
...
18. <narration>  [ET TOI ?] <lieu>/<heure> <action>

OBJECTIF : <ce que le héros veut obtenir>
```

- 18 lignes numérotées, une par beat.
- Titre de scène entre crochets : 4 mots maximum, en majuscules.
- `lieu/heure action` en fin de ligne ; `lieu` et `action` du catalogue.
- Dernière scène : chute + question finale au spectateur.
- Les titres de scène sont coupés au rendu (`titres: false`) mais restent
  nécessaires au parseur d'import.

## 4. Longueur

- **ElevenLabs** (voix posée) : **225–250 mots** au total, soit 85–94 s.
- **Essai Edge** (voix gratuite `fr-homme`, débit plus rapide) : cible de
  travail **261 mots** pour ce tour d'essai de style. L'import en mode
  `essaiStyle: true` accepte la durée hors fenêtre Edge (362–396 mots) avec
  un avertissement visible ; le texte n'est jamais réécrit.
- Compter tous les mots de narration, en-têtes exclus.

## 5. Import en essai de style

1. Envoyer le texte sur `POST /api/videos/import` avec :
   `title`, `styleId: "roblox"`, `voiceId: "fr-homme"`, `essaiStyle: true`.
2. Lire la réponse : `checks.temps` doit valoir `aabbccccc?` (ordre des six
   temps), `avertissements` doit contenir l'alerte de durée d'essai si hors
   fenêtre, `actionsRepli` doit être vide.
3. Lancer la voix Edge : `POST /api/videos/<id>/voice` (aucun appel LLM ni
   ElevenLabs ; la voix Edge est gratuite).
4. Contrôler : `bun outils/controle_essai_bout_en_bout.ts <id>`.
5. Écrire les 3 phrases du sens (règle / but + obstacle / ce que change la
   chute) et les joindre au rapport.

## 6. Checklist avant rendu

- [ ] 1re phrase = règle absurde ; « Moi, c'est X » une fois ; X rare.
- [ ] Enjeu réel identifiable (perte, danger, honte ou gain).
- [ ] Chaque phrase porte ≥ 1 verbe d'action du catalogue.
- [ ] Chaque ligne se termine par un lieu et une action du catalogue.
- [ ] Lieux et objets choisis dans le catalogue (0 hors-catalogue).
- [ ] Escalade (au moins 3 tentatives/gags visibles) et retournement.
- [ ] Question finale au spectateur.
- [ ] 18 beats, longueur cible respectée.
- [ ] Import essai de style accepté, 0 verbe en repli.
- [ ] Contrôle bout-en-bout OK.
- [ ] Rendu MP4 hors Git, planches toutes les 3 s ouvertes, INDEX une ligne
      par planche.

## 7. Exemples fournis

- `docs/exemples_scripts/R1_bonjour.txt` : **exemple de format seulement**.
  Enjeu faible (bonjour avant midi), style de référence, ne pas recopier.
- `docs/exemples_scripts/S2_ticket.txt` : script original du tour S2,
  enjeu réel (logement), 18 beats, 261 mots pour l'essai Edge.
