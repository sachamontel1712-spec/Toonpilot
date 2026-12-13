/**
 * Aucune clé, aucun jeton, aucun code de session ne sort de l'application.
 *
 * Trois garde-fous, dans cet ordre :
 * 1. Les réglages rendus à l'écran ne portent JAMAIS la valeur d'une clé :
 *    seulement un booléen « configurée ».
 * 2. Un enregistrement de réglages n'écrase jamais une clé existante avec une
 *    valeur vide ou masquée (« », « •••• », « configurée »).
 * 3. Tout texte qui part vers l'écran, un journal ou un fichier passe par
 *    `masquerTexte`, qui remplace les valeurs connues par « *** ».
 *
 * Rien ici ne lit le disque : les fonctions sont pures et testables.
 */

/** Les noms de champ qui portent un secret. */
export const CLES_SECRETES = new Set([
  "apikey",
  "elevenkey",
  "youtubeapikey",
  "clientsecret",
  "apisecret",
  "refreshtoken",
  "accesstoken",
  "accesskey",
  "secret",
  "token",
  "jeton",
  "cookie",
  "password",
  "motdepasse",
]);

/** Un champ porte-t-il un secret ? (comparaison sans casse ni souligné) */
export function cleSecrete(nom: string): boolean {
  const n = String(nom || "")
    .toLowerCase()
    .replace(/[_\-\s]/g, "");
  return CLES_SECRETES.has(n);
}

/** La valeur est-elle vide ou masquée ? Alors elle ne remplace rien. */
export function valeurMasquee(valeur: unknown): boolean {
  const s = String(valeur ?? "").trim();
  if (!s) return true;
  if (s === "configurée" || s === "configuree" || s === "masquée" || s === "masquee") return true;
  return /^[•*·.\s]+$/.test(s);
}

/** Copie d'un objet sans les secrets : chaque clé devient un booléen. */
function sansValeurs(obj: any, etat: Record<string, boolean>, prefixe = ""): any {
  if (Array.isArray(obj)) return obj.map((v) => sansValeurs(v, etat, prefixe));
  if (obj && typeof obj === "object") {
    const out: any = {};
    for (const [k, v] of Object.entries(obj)) {
      if (cleSecrete(k)) {
        etat[prefixe + k] = typeof v === "string" && v.trim().length > 0;
        continue;
      }
      out[k] = sansValeurs(v, etat, prefixe + k + ".");
    }
    return out;
  }
  return obj;
}

export type ReglagesPublics = {
  settings: any;
  /** Pour chaque clé : « configurée » (vrai) ou « absente » (faux). */
  cles: Record<string, boolean>;
};

/**
 * Les réglages tels qu'ils peuvent sortir : sans aucune valeur secrète, avec
 * un tableau de booléens. Pas de fin de clé, pas de longueur.
 */
export function masquerReglages(settings: any): ReglagesPublics {
  const cles: Record<string, boolean> = {};
  const sans = sansValeurs(structuredClone(settings ?? {}), cles);
  return { settings: sans, cles };
}

/** Le patch d'un enregistrement, nettoyé : aucune clé vidée par accident. */
export function sansSecrets(patch: any): any {
  if (Array.isArray(patch)) return patch.map((v) => sansSecrets(v));
  if (!patch || typeof patch !== "object") return patch;
  const out: any = {};
  for (const [k, v] of Object.entries(patch)) {
    // « cles » est une information d'affichage : elle ne s'enregistre pas.
    if (k === "cles") continue;
    if (cleSecrete(k)) {
      if (valeurMasquee(v)) continue; // on garde la clé déjà enregistrée
      out[k] = String(v).trim();
      continue;
    }
    out[k] = sansSecrets(v);
  }
  return out;
}

/** Toutes les valeurs secrètes d'un objet : elles ne doivent jamais sortir. */
export function valeursSecretes(obj: any, prefixe = ""): string[] {
  const trouvees: string[] = [];
  if (Array.isArray(obj)) {
    for (const v of obj) trouvees.push(...valeursSecretes(v, prefixe));
    return trouvees;
  }
  if (!obj || typeof obj !== "object") return trouvees;
  for (const [k, v] of Object.entries(obj)) {
    if (cleSecrete(k)) {
      const s = String(v ?? "").trim();
      // Une valeur courte ressemble à un mot : la masquer casserait le texte.
      if (s.length >= 8) trouvees.push(s);
      continue;
    }
    trouvees.push(...valeursSecretes(v, prefixe + k));
  }
  return [...new Set(trouvees)];
}

/** Remplace chaque valeur secrète connue par « *** ». */
export function masquerTexte(texte: string, valeurs: string[]): string {
  let out = String(texte ?? "");
  for (const v of valeurs) {
    if (!v || v.length < 8) continue;
    out = out.split(v).join("***");
  }
  return out;
}

/** Le masque d'une clé pour l'interface : rien de la valeur, juste l'état. */
export const LIBELLE_CONFIGUREE = "configurée";
