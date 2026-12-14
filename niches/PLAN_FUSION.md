# Plan de fusion `niches-proto` → `main` (rien n'est fusionné)

État au 15/12/2026, aucun merge effectué : `main` reste à `c559233`.

## 1. Ce que la branche apporte

**56 commits** que `main` ne contient pas (42 au moment du brief : les 14
derniers sont ceux de cette nuit).

Par thème :

| Thème | Ce que ça change | Où |
|---|---|---|
| Photos du commerce | rôles, ordre, copies 1 600 / 900 px, plafonds de poids, repli WebP + JPEG, transparence gardée, HEIC refusé | `server/clients.ts`, `server/png.ts`, `server/index.ts`, `web/js/views/clients.js` |
| Fiches clients | questions, réponses, export, archive, livraison, domaine, og:image | `server/clients.ts`, `server/feuille.ts`, `server/index.ts` |
| Moteur du site | photo principale dans le premier écran, survol sous `(hover:hover)`, contour clavier 3 px, zones 44 px | `niches/generateur/moteur.js` |
| Accès et lien public | code d'entrée, tunnel, téléphone | `server/acces.ts`, `server/audioDuration.ts` |
| Outils | zip d'export, durée audio | `server/zip.ts`, `server/audioDuration.ts` |
| Contrôles | 520 tests serveur, 12 séries de contrôles navigateur, exemples, poids, sécurité | `server/__tests__/*`, `niches/generateur/essais-*.ts` |
| Application | écran clients, réglages, création | `web/js/views/clients.js`, `settings.js`, `create.js`, `web/app.css`, `web/js/render.js` |
| Documentation | dossiers, méthode, hébergeurs | `niches/*.md`, `docs/PREMIER_LANCEMENT.md` |

## 2. Fichiers touchés hors `niches/` (le vrai risque)

```
docs/PREMIER_LANCEMENT.md
package.json
server/__tests__/*.test.ts   (25 fichiers)
server/acces.ts
server/audioDuration.ts
server/clients.ts
server/feuille.ts
server/index.ts
server/png.ts
server/zip.ts
web/app.css
web/js/render.js
web/js/scene3d.js
web/js/views/clients.js
web/js/views/create.js
web/js/views/settings.js
```

`web/js/scene3d.js` est **modifié mais non commité** : il ne partira pas dans la
fusion. Décider avant la fusion s'il doit être gardé, corrigé ou abandonné.

## 3. Conflits probables

Essai à blanc fait sans rien modifier :

```
git merge-tree --write-tree main niches-proto
→ arbre écrit, 0 conflit
```

`main` n'a pas bougé depuis la naissance de la branche : la fusion est
**linéaire**, aucun conflit attendu. Le risque n'est pas le conflit, c'est le
comportement : `package.json` et `server/index.ts` changent ensemble.

## 4. Tests à relancer après la fusion

```bash
cd C:/Montaj
bun test server/__tests__                      # 520 tests
bun test ./niches/generateur/essais-photos.ts  # 35
bun run niches/generateur/exemples.ts           # 216
bun run niches/generateur/essais-poids.ts       # 33
bun run niches/generateur/securite.ts           # 258
bun run niches/generateur/fiche.ts              # 54
bun run niches/generateur/essais-app.ts         # 144
bun run niches/generateur/essais-recherche.ts   # 77
bun run niches/generateur/essais-ecran.ts       # 116
bun run niches/generateur/essais-photos-ecran.ts # 18
bun run niches/generateur/parcours.ts           # 0 problème
```

Puis, à la main : ouvrir l'app, créer une fiche, ajouter deux photos, vérifier
que la photo principale est dans le premier écran.

## 5. La commande proposée (à lancer par Sacha, pas par moi)

```bash
cd C:/Montaj
git switch main
git merge --no-ff niches-proto -m "Fusion de niches-proto : fiches clients et sites vitrines"
# puis la série de tests ci-dessus, sans rien pousser avant qu'elle soit verte
```

Retour arrière si un test casse : `git merge --abort` (avant le commit) ou
`git reset --hard c559233` (après, et seulement si rien n'est poussé).
