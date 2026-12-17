# Essai de bout en bout — mode d'emploi court

But : vérifier qu'un sujet neuf traverse toute la chaîne (script → vidéo → voix Edge → rendu → planches) sans appel manuel au fournisseur. **Ne lance l'essai réel qu'avec l'accord de Sacha (quota Gemini).** Aucune clé n'est écrite ni affichée dans ce document.

## 1. Sujet

1. Ouvre **Vidéos → Créer une vidéo**.
2. Choisis le style **Roblox** (ou le style de l'essai) et laisse le format **1 min 30**.
3. Dans **2. Ton sujet**, écris un sujet court et concret (un lieu, un personnage, un objet, une règle).
4. Dans **Voix de cette vidéo**, choisis la voix gratuite **Edge** (`fr-homme`) pour l'essai. L'estimation doit rester dans la fenêtre de la voix (Edge : 362–396 mots, 86–94 s).

## 2. Tester le fournisseur

1. Ouvre **Réglages → Fournisseur compatible OpenAI**.
2. Clique **Tester le fournisseur**.
3. Si la réponse est bonne, clique **Utiliser ce fournisseur pour écrire les scripts**.
4. Ne copie jamais la clé dans un document, une capture ou un message.

## 3. Génération

1. Retourne dans **Créer** et clique **✨ Générer le script** (ou la flèche d'envoi du sujet).
2. La génération fait **au plus 34 appels** (`MAX_APPELS = 34`) : plan, scènes, corrections ciblées, relecture. Le compteur `stats.calls` ne doit pas dépasser 34.
3. **429 / quota** :
   - débit court avec délai : la tâche attend le délai puis reprend seule à la scène suivante ;
   - quota journalier (429 sans délai) : la tâche s'arrête et attend le renouvellement. **Ne relance pas en boucle.** Ne clique **Reprendre** qu'après le renouvellement ou avec l'accord de Sacha.
4. Vérifie le script : 18 scènes, titres courts en majuscules, plafond des prénoms (8 héros / 5 secondaire / 3 central), lieux et objets du catalogue.

## 4. Import / passage en vidéo

- Script généré : dans **Créer**, vérifie la voix Edge puis clique **🎙 Créer la vidéo + voix**.
- Script déjà écrit (JSON ou texte structuré) : dans **Créer**, section **Importer un script déjà écrit**, choisis le fichier ou colle le texte, puis clique **Importer**. Aucun appel IA n'est fait ; le serveur contrôle les six temps et la durée (86–94 s). Ouvre ensuite **Bibliothèque**.

## 5. Voix Edge

1. Vérifie que la voix de la vidéo est la voix gratuite **Edge** (`fr-homme`), pas ElevenLabs.
2. Lance la voix depuis **Créer → Créer la vidéo + voix** (ou la route voix de la vidéo si tu pars d'un import).
3. Attends la fin : chaque scène doit avoir son audio. Aucun crédit ElevenLabs n'est consommé.

## 6. Rendu

1. Dans **Créer → 4. Le dessin animé**, clique **🎬 Rendre la vidéo** (ou **Bibliothèque → Rendre**).
2. Garde l'onglet visible pendant le rendu. Le MP4 reste hors Git (`data/` ou `C:\Sauvegardes\Montaj_rendus`).
3. Vérifie que le rendu se termine sans erreur et que la durée est proche de 1 min 30.

## 7. Planches et contrôle

1. Planches de contrôle : capture les instants utiles (toutes les 3 s ou 6 s) avec le script local de planches, puis ouvre-les une par une.
2. Contrôle automatique après génération / voix / rendu :

```bash
bun outils/controle_essai_bout_en_bout.ts <id_video>
```

Le script lit `/api/state` et `/media`, dessine la timeline dans un Chrome headless local (aucun appel IA, aucune clé) et affiche un résumé **OK / KO** pour :
- prénoms (plafond 8 / 5 / 3) ;
- mots (fenêtre de la voix) ;
- lieux et objets dans le catalogue ;
- un personnage par plan ;
- `dans_cadre_id >= 0,98` ;
- 0 bande hors décor.

## Checklist finale (sans clé)

- [ ] Sujet écrit, style et voix Edge choisis.
- [ ] **Tester le fournisseur** : réponse OK, fournisseur utilisé pour les scripts.
- [ ] Génération terminée : `stats.calls <= 34`, aucun 429 relancé en boucle.
- [ ] Script relu : 18 scènes, titres valides, prénoms sous plafond, lieux/objets du catalogue.
- [ ] Vidéo créée / script importé sans erreur.
- [ ] Voix Edge générée sur toutes les scènes (aucun crédit ElevenLabs).
- [ ] Rendu MP4 terminé, durée ≈ 1 min 30.
- [ ] Planches ouvertes une par une.
- [ ] `bun outils/controle_essai_bout_en_bout.ts <id_video>` : **RÉSULTAT : OK**.
- [ ] Aucune clé dans les fichiers, les captures ou les messages.
