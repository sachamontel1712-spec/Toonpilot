/**
 * Ouvrir Montaj sur le téléphone : les petites décisions, sans réseau réel.
 * Ces fonctions ne parlent à personne : elles reçoivent ce que le poste sait
 * déjà (interfaces, réponses) et rendent le texte à afficher. Les essais les
 * vérifient sans Wi-Fi, sans port ouvert et sans toucher au pare-feu.
 */

export type InterfaceReseau = { nom: string; adresse: string };

/** Port par défaut de Montaj : le même partout. */
export const PORT_DEFAUT = 4399;

/** Les adresses IPv4 du poste qui peuvent servir au téléphone. */
export function adressesUtiles(reseaux: Record<string, unknown> | null | undefined): InterfaceReseau[] {
  const out: InterfaceReseau[] = [];
  for (const nom of Object.keys(reseaux || {})) {
    const liste = (reseaux as Record<string, unknown[]>)[nom];
    if (!Array.isArray(liste)) continue;
    for (const brut of liste) {
      const a = brut as { family?: string | number; address?: string; internal?: boolean };
      if (a?.family !== "IPv4" && a?.family !== 4) continue;
      if (a.internal) continue;
      const adresse = String(a.address || "").trim();
      if (!adresse || adresse.startsWith("169.254.")) continue;
      out.push({ nom, adresse });
    }
  }
  return out;
}

/** Le Wi-Fi d'abord, puis les autres cartes, puis rien. */
export function choisirAdresse(reseaux: Record<string, unknown> | null | undefined): string {
  const trouves = adressesUtiles(reseaux);
  if (!trouves.length) return "";
  const sansFil = trouves.find((t) => /wi-?fi|wlan|wireless|wifi/i.test(t.nom));
  return (sansFil || trouves[0]).adresse;
}

/** L'adresse à taper sur le téléphone. */
export function urlTelephone(adresse: string, port: number = PORT_DEFAUT): string {
  const propre = String(adresse || "").trim();
  if (!propre) return "";
  return `http://${propre}:${port}`;
}

/** La commande de pare-feu, telle qu'elle doit être tapée en administrateur. */
export function commandePareFeu(port: number = PORT_DEFAUT): string {
  return `netsh advfirewall firewall add rule name="Montaj ${port}" dir=in action=allow protocol=TCP localport=${port} profile=private`;
}

/**
 * La ligne « Téléphone » de l'accueil. Une seule source : web/js/telephone.js,
 * que la page charge directement (le navigateur ne peut pas lire server/).
 * Le serveur le relit, et les essais vérifient les deux.
 */
export { ligneTelephone } from "../web/js/telephone.js";

export type EtatEcoute = {
  /** Le serveur répond sur ce poste. */
  local: boolean;
  /** L'adresse réseau a été trouvée. */
  adresse: string;
  /** Le serveur répond aussi sur l'adresse réseau. */
  reseau: boolean;
  /** Le serveur a été démarré pour le réseau (MONTAJ_LAN=1). */
  ouvert: boolean;
  /** La règle de pare-feu existe : true, absente : false, pas vérifié : null. */
  regle?: boolean | null;
  port?: number;
};

/**
 * Ce qu'il faut dire à l'écran, dans l'ordre : d'abord ce qui bloque, ensuite
 * l'adresse. On n'affiche jamais une adresse qui ne répond pas.
 */
export function messageEcoute(etat: EtatEcoute): { adresse: string; lignes: string[]; bloque: boolean } {
  const port = etat.port || PORT_DEFAUT;
  const url = urlTelephone(etat.adresse, port);
  if (!etat.local) {
    return {
      adresse: url,
      bloque: true,
      lignes: [
        "Le serveur Montaj ne répond pas sur ce PC.",
        "Ferme cette fenêtre, puis double-clique de nouveau sur lancer-telephone.cmd.",
        `Si le port ${port} est déjà pris, ferme l'autre fenêtre de Montaj et recommence.`,
      ],
    };
  }
  if (!etat.ouvert) {
    return {
      adresse: url,
      bloque: true,
      lignes: [
        "Montaj tourne, mais seulement pour ce PC : le téléphone ne peut pas entrer.",
        "Ce fichier lance Montaj en mode réseau ; si tu as ouvert lancer.cmd, ferme-le et utilise lancer-telephone.cmd.",
      ],
    };
  }
  if (!etat.adresse) {
    return {
      adresse: "",
      bloque: true,
      lignes: [
        "Aucune adresse réseau trouvée : ce PC n'est pas connecté au Wi-Fi.",
        "Connecte le PC au Wi-Fi de la maison, puis recommence.",
      ],
    };
  }
  if (!etat.reseau) {
    return {
      adresse: url,
      bloque: true,
      lignes: [
        `Le PC accepte le port ${port} en local, mais pas encore depuis le réseau.`,
        "Windows bloque souvent la première écoute. Ouvre une fenêtre PowerShell en administrateur,",
        "puis colle cette ligne (elle autorise le port sur les réseaux privés seulement) :",
        "",
        "  " + commandePareFeu(port),
        "",
        "Ensuite, rouvre l'adresse sur le téléphone.",
      ],
    };
  }
  const lignes = [
    "Sur l'iPhone, ouvre Safari et tape cette adresse :",
    "",
    "  " + url,
    "",
    "Le téléphone doit être sur le même Wi-Fi que le PC.",
    "Laisse cette fenêtre ouverte pendant l'utilisation : elle tient le serveur.",
  ];
  // Le port répond sur ce PC, mais sans règle Windows le téléphone sera bloqué.
  if (etat.regle === false) {
    lignes.push(
      "",
      `Le pare-feu Windows n'a pas encore de règle pour le port ${port}. Si la page ne s'ouvre pas sur le téléphone,`,
      "ouvre une fenêtre PowerShell en administrateur et colle cette ligne :",
      "",
      "  " + commandePareFeu(port)
    );
  }
  return { adresse: url, bloque: false, lignes };
}
