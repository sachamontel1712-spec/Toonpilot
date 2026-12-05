# Autotoons — le studio qui anime et poste ta chaîne toute seule

Une app locale (ton ordinateur) qui fait tourner une chaîne de vidéos animées verticales :
**sujet → script → voix → dessin animé → publication → analyse de l'algo**.

Le même principe que Toon Pilot, mais **sans abonnement** : le rendu vidéo se fait sur ta machine,
et chaque brique a un chemin 100 % gratuit.

## Lancer l'app

Double-clique sur **`lancer.cmd`** (ou dans un terminal : `bun run server/index.ts`), puis ouvre
<http://127.0.0.1:4399>.

L'app a besoin de [Bun](https://bun.sh) (déjà fourni par Freebuff Desktop sur ce poste).
Rien à installer, aucune dépendance npm, aucun compte à créer pour démarrer.

## Ce qui est gratuit (par défaut)

| Brique | Ce qui est utilisé | Coût |
|---|---|---|
| Écriture des scripts | IA gratuite sans clé (Pollinations) | 0 € |
| Voix off | Voix neuronale gratuite (Google TTS, sans clé, sans quota de caractères) | 0 € |
| Animation / rendu | Moteur canvas maison + MediaRecorder, sur ta machine | 0 € |
| Montage, sous-titres, transitions | Inclus dans le moteur | 0 € |
| Analyse de l'algo | Moteur local + CSV TikTok/YouTube gratuits | 0 € |
| Publication YouTube | API officielle (plafond gratuit ~6 vidéos/jour) | 0 € |
| Publication TikTok | API officielle (envoi dans la boîte de réception) | 0 € |

## Ce qui demande une action de ta part (optionnel)

- **YouTube auto** : Google Cloud Console → activer *YouTube Data API v3* → identifiant OAuth
  « application de bureau » → coller l'ID client + le secret dans **Réglages → Comptes**, puis
  *Connecter*. Ajoute `http://127.0.0.1:4399/api/auth/youtube/callback` comme URI de redirection.
- **TikTok auto** : developers.tiktok.com → création d'app → scope `video.upload` → coller l'access token.
- **Instagram** : Meta n'autorise pas l'upload d'un fichier local sans URL publique. L'app prépare
  la vidéo + la description et ouvre la page d'upload (export assisté, 20 secondes).
- **Stats de la chaîne** : export CSV depuis TikTok Studio / YouTube Studio → **Analyse → Importer**,
  ou une clé API YouTube (gratuite) pour la synchro automatique.
- **ElevenLabs** (option) : pour cloner ta propre voix. Plan gratuit ≈ 10 000 caractères/mois.
  Si le quota est épuisé, l'app retombe automatiquement sur la voix gratuite.

## Les 6 styles prêts

`Histoires Roblox` (personnages en blocs) · `Dessin animé` (personnages ronds, lumière et ombres)
· `Cartoon 2D` (grosses têtes, séries à choix). Les vignettes de l'app sont dessinées par le
même moteur que les vidéos : ce que tu vois est ce que tu obtiens.

Chacun a sa direction artistique, sa voix, son ton et 15 sujets. L'autopilote les fait tourner
selon les créneaux que tu choisis.

## Le pipeline

1. **Sujet** — pris dans le vivier du style, ou généré par l'IA.
2. **Script** — hook, scènes de 8 à 16 mots, texte à l'écran, emoji, émotion.
3. **Voix** — un MP3 par scène (timings précis pour les sous-titres).
4. **Animation** — fond animé, personnage cartoon qui parle, titre, sous-titres mot par mot,
   barre de progression, carte finale.
5. **Publication** — YouTube / TikTok via API, sinon export assisté.
6. **Analyse** — carte des créneaux (jour × heure), détection des percées (≥ 3× ta médiane),
   format gagnant, style gagnant, recommandations actionnables.

## Autopilote

Active-le dans **Autopilote**, choisis les heures et les jours. L'app :

- prépare la vidéo 1 h avant le créneau (script + voix),
- rend la vidéo dès que l'onglet est ouvert,
- publie à l'heure dite.

> Le rendu utilise ton navigateur : laisse l'onglet ouvert pendant qu'il travaille.
> Compte environ la durée de la vidéo (une vidéo de 40 s se rend en ~40 s).

## Où sont mes fichiers

- `data/db.json` — réglages, vidéos, stats importées, tokens.
- `data/media/` — vidéos MP4/WebM, MP3 par scène, miniatures.
- `data/music/` — dépose ici des `.mp3` libres de droits pour la musique de fond.

## Limites honnêtes

- Aucune plateforme ne garantit des vues : l'app industrialise la production et la régularité.
- La publication Instagram reste assistée (contrainte Meta, pas de l'app).
- Le rendu est en temps réel : deux rendus ne tournent pas en parallèle.
- Les exports CSV varient selon les pays ; l'import reconnaît les colonnes usuelles, sinon il
  affiche les colonnes détectées pour que tu adaptes l'export.
