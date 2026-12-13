# Ouvrir Montaj sur ton téléphone

Montaj s'ouvre sur l'iPhone, à la maison, sans rien installer sur le téléphone.

## 1. Double-clique sur `lancer-telephone.cmd`

Le fichier est à la racine du dossier Montaj. Il démarre Montaj pour le réseau
local, ouvre la page sur le PC, puis affiche l'adresse du téléphone. Garde les
deux fenêtres ouvertes : « Montaj - telephone » et « Montaj - serveur ».

## 2. Tape l'adresse affichée sur l'iPhone

Dans Safari, tape l'adresse que la fenêtre montre, par exemple :

    http://192.168.1.24:4399

C'est l'adresse du PC sur le Wi-Fi de la maison. Elle peut changer si le PC
change de réseau.

## 3. Le même Wi-Fi

Le téléphone et le PC doivent être sur le même Wi-Fi. Un téléphone en 4G, ou
sur le Wi-Fi des invités, ne voit pas le PC.

## 4. Si la page ne s'ouvre pas sur le téléphone

- **La fenêtre dit que le port est bloqué, ou la page tourne sans fin.**
  Windows bloque souvent la première écoute. Ouvre PowerShell **en
  administrateur** (clic droit sur le menu Démarrer, « Terminal (admin) »),
  puis colle cette ligne :

      netsh advfirewall firewall add rule name="Montaj 4399" dir=in action=allow protocol=TCP localport=4399 profile=private

  Elle autorise le port 4399 sur les réseaux **privés** seulement. Referme
  ensuite l'adresse sur le téléphone.

- **Le téléphone est sur un autre Wi-Fi.** Va dans Réglages, Wi-Fi, et choisis
  le même réseau que le PC. Recommence l'étape 2.

- **L'adresse a changé.** Ferme la fenêtre « Montaj - serveur », puis
  double-clique de nouveau sur `lancer-telephone.cmd` : la nouvelle adresse
  s'affiche.

- **Rien ne répond, même sur le PC.** Le port est peut-être déjà pris par un
  autre Montaj resté ouvert. Ferme les autres fenêtres « Montaj - serveur »,
  puis recommence.

## À ne pas faire

- N'ouvre pas ce port sur Internet : ni box, ni redirection de port, ni
  tunnel. Montaj sur le réseau local n'a pas de mot de passe.
- Ne lance pas `lancer-telephone.cmd` sur un Wi-Fi public (gare, hôtel, café) :
  les autres appareils du réseau pourraient voir tes fiches.
- Le serveur s'arrête quand tu fermes la fenêtre « Montaj - serveur ».

## Ce qui est stocké où

Les fiches, les photos et les sites restent dans le dossier `data/` du PC.
Rien ne part sur Internet, et le téléphone ne fait que lire et écrire ce que le
PC garde.
