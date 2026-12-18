# Catalogue des actions — V1 (série 28)

Source unique : `server/actions.ts` (`ACTIONS_V1`). Le générateur est contraint par
ce catalogue, comme pour les décors et les objets. Un verbe hors catalogue n'est
jamais bloquant : repli « marcher + geste de bras » **et** avertissement
(`resoudreAction` renvoie `repli: true` + `avertissement`). Jamais un personnage figé.

| id | action | animation (scene3d.js) | synonymes (extraits) |
|---|---|---|---|
| marcher | marcher | marcher | marche, avance, traverse, arrive, revient, entre, sort |
| courir | courir | courir (run) | court, courent, se précipite, galope |
| courir_reculer | courir en reculant | courir_reculer | recule en courant, part en courant |
| arreter | s'arrêter net | arreter | s'arrête net, se fige, pile |
| manger | manger | manger | mange, déguste, croque |
| boire | boire | boire | boit, sirote |
| couper_cheveux | couper les cheveux | couper_cheveux | coupe les cheveux, coiffeur, tond |
| donner | donner / recevoir | donner / recevoir | donne, tend, offre, reçoit |
| frapper | frapper (avec objet) | frapper | frappe, cogne, assomme |
| serrer_main | serrer la main | serrer_main | serre la main, se serrent la main |
| embrasser | embrasser | embrasser | embrasse, s'embrassent, bise |
| tomber | tomber | tomber | tombe, chute, s'écroule |
| ramasser | ramasser | ramasser | ramasse, récupère, se baisse |
| ranger | ranger | ranger | range, met dans sa poche, remballe |
| ouvrir | ouvrir une porte | ouvrir | ouvre, entrebâille |
| fermer | fermer une porte | fermer | ferme, referme, claque |
| sonner | sonner | sonner | sonne, appuie sur la sonnette |
| asseoir | s'asseoir | s_asseoir (sit) | s'assoit, s'assied |
| dormir | dormir | dormir (sleep) | dort, s'endort |
| pleurer | pleurer | pleurer (cry) | pleure, sanglote |
| sourire | sourire | sourire | sourit, rit |
| applaudir | applaudir | applaudir | applaudit, claque des mains |
| crier | crier (bouche ouverte, bras levés) | crier | crie, hurle, s'écrie |
| pointer | pointer du doigt | pointer (point) | pointe, désigne, montre |
| parler | parler | parler | parle, dit, raconte, répond |
| regarder | regarder | regarder | regarde, observe, fixe |
| reparer | réparer | reparer | répare, démonte, visse |
| pousser | pousser | pousser | pousse, appuie |
| rouler | rouler à vélo | rouler | roule, pédale |
| barriere | lever une barrière | barriere | barrière, lève la barre |
| poser | poser un objet | poser | pose, dépose, laisse |
| appeler | téléphoner | appeler | téléphone |
| montrer | montrer | montrer | montre, exhibe |
| emmener | emmener | emmener | emmène, entraîne |

## Verbes sans animation

Aucun verbe du catalogue V1 n'est sans animation (`actionsSansAnimation()` = []).
Pour un verbe inconnu du script (ex. « slalome », « improvise ») :
repli « marcher + geste de bras » + avertissement listé dans le rapport d'import.

## Correspondance R1 (tests)

- `marcher` → marcher
- `frapper` → frapper
- `crier` → crier
- `serrer` → serrer_main
- `regarder` → regarder
- `tomber` → tomber
- `ramasser` → ramasser
- `donner` → donner
- `sourire` → sourire
- `parler` → parler
- `applaudir` → applaudir
