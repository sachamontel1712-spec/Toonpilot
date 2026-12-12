[AGENT: NICHES] — README du dossier niches/
Branche : niches-proto. Date : 2026-12-12.

Ce dossier contient le premier outil vendable de Montaj : un générateur de site
vitrine statique pour professionnels, plus l'étude qui choisit le métier à viser.

CONTENU
- ETUDE.txt      comparaison de 5 métiers. Hypotheses signalees, aucun chiffre invente.
- QUESTIONS.txt  8 questions pour 8 entretiens reels (15 min chacun).
- generateur/    l'outil : formulaire + moteur de generation (aucune dependance).
- exemples/      deux sites generes : boulanger et artisan (donnees fictives).

UTILISER LE GENERATEUR
1. Ouvrir niches/generateur/index.html dans Chrome, Edge ou Firefox
   (double-clic suffit : rien a installer, aucun serveur, aucune requete reseau).
2. Remplir les champs. L'apercu se met a jour tout seul.
3. « Telecharger le site » :
   - Chrome / Edge : choix du dossier, le site est ecrit en index.html + style.css.
   - Autres navigateurs : un seul fichier .html, CSS inclus, pret a ouvrir.
4. Le dossier obtenu s'ouvre en local (double-clic sur index.html) et se depose tel
   quel sur n'importe quel hebergement statique.

REGENERER LES EXEMPLES (apres une modification du moteur)
    bun run niches/generateur/exemples.ts
Le script recalcule donnees-demo.js et les deux dossiers de exemples/, puis lance
des controles simples (langue, nom, horaires, services, taille). Code de sortie 1
si un controle echoue.

FICHIERS
- generateur/moteur.js        source unique du HTML et du CSS generes.
- generateur/donnees-*.json   fiches d'exemple (fictives, marquees demo:true).
- generateur/donnees-demo.js  GENERE : ne pas modifier a la main.
                             Pour changer les exemples, editez donnees-*.json puis
                             relancez le script ci-dessus. Toute modification faite
                             dans donnees-demo.js est perdue au prochain lancement.
- generateur/exemples.ts      script de generation et de controle.

CE QUE L'OUTIL NE FAIT PAS (volontairement)
- Pas de publication, pas de compte, pas d'hebergement, pas de formulaire qui envoie
  un message : le site est statique.
- Pas de reservation, pas de paiement, pas de connexion a Google.
- Pas de photo : le modele n'en affiche pas pour rester correct sans image.
- Pas de donnee client reelle. Les deux exemples sont fictifs et le disent a l'ecran.
