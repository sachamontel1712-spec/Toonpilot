# Le lien public

## Éteint par défaut

Montaj démarre sans lien public. Le serveur n'écoute que sur le PC
(`127.0.0.1`), et aucune adresse n'est visible depuis l'extérieur.

Le lien s'ouvre seulement quand Sacha s'en sert :

- bouton **Ouvrir le lien** dans Réglages → carte **Accès par lien** ;
- ou `lancer-lien.cmd`, le secours en double-clic.

Il se coupe par **Couper le lien** (Montaj continue sur le PC), ou en fermant
la fenêtre du lanceur (lien et serveur s'arrêtent ensemble).

## Un code par session

- Chaque démarrage du serveur tire un code à six chiffres, en mémoire.
- Le code ne change pas pendant une session : il est affiché dans la carte
  des réglages (ou dans la fenêtre du lanceur).
- Il n'est jamais écrit dans un fichier, jamais dans une URL, jamais dans un
  journal.
- Toute page et toute adresse `/api/*` exigent le code. Sans lui : l'écran
  d'entrée (page) ou un refus 401 (API).
- Session : cookie httpOnly, SameSite=Strict, Secure en https, deux heures,
  révocable par **Fermer la session**.
- Trois codes faux d'affilée : l'adresse est bloquée une minute.
- Une seule adresse publique à la fois : un second clic réutilise le tunnel
  déjà ouvert.

## Le binaire du tunnel

`cloudflared` vient du dépôt officiel de Cloudflare. Le serveur lit la
dernière version publiée (`api.github.com/repos/cloudflare/cloudflared`),
télécharge `cloudflared-windows-amd64.exe`, puis compare son empreinte
SHA-256 avec celle publiée par Cloudflare. En cas d'écart, le fichier est
effacé, le téléchargement est refait une fois, puis abandonné : rien n'est
installé.

Le fichier vit dans `outils/cloudflared/`, hors du dépôt.
