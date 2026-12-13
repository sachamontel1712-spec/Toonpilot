/**
 * La ligne « Téléphone » de l'accueil. Une seule source : ce module ne touche
 * ni au réseau ni à la page, donc le serveur peut le relire et les essais le
 * vérifier.
 *
 * Trois cas :
 * - la page est ouverte par l'adresse du réseau : on est déjà sur le téléphone,
 *   la ligne ne sert plus, elle le dit ;
 * - le serveur écoute sur le Wi-Fi : on donne l'adresse à taper ;
 * - le serveur n'écoute que sur ce PC : on donne la marche à suivre, jamais
 *   une adresse qui ne marcherait pas.
 *
 * @param {{ lan?: { enabled?: boolean, url?: string } | null, hote?: string, port?: number }} [options]
 * @returns {{ etat: "reseau" | "local" | "telephone", adresse: string, texte: string, rappel: string }}
 */
export function ligneTelephone({ lan, hote, port = 4399 } = {}) {
  const adresse = String(lan?.url || "").trim();
  const surLeReseau =
    !!lan?.enabled &&
    /^http:\/\/(\d{1,3}\.){3}\d{1,3}:\d+$/.test(adresse) &&
    !/^http:\/\/127\./.test(adresse);

  const nom = String(hote ?? "").trim().toLowerCase();
  const ouvertSurCePc = nom === "" || nom === "127.0.0.1" || nom === "localhost" || nom === "[::1]";

  if (!ouvertSurCePc) {
    return {
      etat: "telephone",
      adresse: "",
      texte: "Tu es sur le téléphone.",
      rappel: "Rien à taper : cette page est déjà ouverte depuis le réseau.",
    };
  }
  if (surLeReseau) {
    return {
      etat: "reseau",
      adresse,
      texte: "Téléphone :",
      rappel: "Même Wi-Fi. N'ouvre pas cet accès depuis un autre réseau.",
    };
  }
  return {
    etat: "local",
    adresse: "",
    texte: "Lance lancer-telephone.cmd pour ouvrir Montaj sur le téléphone.",
    rappel: "Le serveur n'écoute pour l'instant que sur ce PC.",
  };
}
