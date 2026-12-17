/**
 * Série 22 : titre court par scène.
 * Chaque scène porte un titre [TITRE] : 4 mots maximum, en majuscules, sans
 * prénom répété trois fois d'affilée. Un titre manquant est créé depuis le
 * verbe joué et le lieu (non bloquant) ; un titre invalide est signalé.
 */
import { decorPhrase } from "./decors";

export const TITRE_MAX_MOTS = 4;

export type TitreCheck = {
  ok: boolean;
  titre: string;
  problemes: string[];
};

/** Nettoie un titre : crochets retirés, espaces simples, majuscules. */
export function normaliserTitre(brut: unknown): string {
  return String(brut ?? "")
    .replace(/[\[\]{}«»"]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/^[.,;:!?…-]+|[.,;:!?…-]+$/g, "")
    .replace(/\s+/g, " ")
    .toUpperCase();
}

export function motsDuTitre(titre: unknown): string[] {
  return normaliserTitre(titre).split(" ").filter(Boolean);
}

/** Vérifie un titre brut : 4 mots max, majuscules, pas de mot x3 d'affilée. */
export function validerTitre(brut: unknown): TitreCheck {
  const original = String(brut ?? "").replace(/[\[\]]/g, " ").replace(/\s+/g, " ").trim();
  const titre = normaliserTitre(original);
  const problemes: string[] = [];
  if (!titre) return { ok: false, titre: "", problemes: ["titre vide"] };
  const mots = titre.split(" ").filter(Boolean);
  if (mots.length > TITRE_MAX_MOTS) {
    problemes.push(`trop de mots (${mots.length}, ${TITRE_MAX_MOTS} maximum)`);
  }
  if (/[a-zà-öø-ÿ]/.test(original)) {
    problemes.push("pas en majuscules");
  }
  for (let i = 2; i < mots.length; i++) {
    if (mots[i] === mots[i - 1] && mots[i] === mots[i - 2]) {
      problemes.push(`mot répété trois fois d'affilée : ${mots[i]}`);
      break;
    }
  }
  return { ok: problemes.length === 0, titre, problemes };
}

const VERBES_TITRE: Record<string, string> = {
  poser: "POSE",
  prendre: "PREND",
  donner: "DONNE",
  tendre: "TEND",
  pousser: "POUSSE",
  tirer: "TIRE",
  ouvrir: "OUVRE",
  fermer: "FERME",
  frapper: "FRAPPE",
  appeler: "APPELLE",
  parler: "PARLE",
  montrer: "MONTRE",
  regarder: "REGARDE",
  chercher: "CHERCHE",
  trouver: "TROUVE",
  porter: "PORTE",
  marcher: "MARCHE",
  courir: "COURT",
  sauter: "SAUTE",
  rouler: "ROULE",
  reparer: "RÉPARE",
  casser: "CASSE",
  bruler: "BRÛLE",
  brûler: "BRÛLE",
  cuisiner: "CUISINE",
  manger: "MANGE",
  boire: "BOIT",
  jouer: "JOUE",
  lancer: "LANCE",
  rattraper: "RATTRAPE",
  attendre: "ATTEND",
  partir: "PART",
  revenir: "REVIENT",
  entrer: "ENTRE",
  sortir: "SORT",
  monter: "MONTE",
  descendre: "DESCEND",
  emmener: "EMMÈNE",
  retenir: "RETIENT",
  ecrire: "ÉCRIT",
  lire: "LIT",
  cacher: "CACHE",
  allumer: "ALLUME",
  eteindre: "ÉTEINT",
  sonner: "SONNE",
  répondre: "RÉPOND",
  aider: "AIDE",
  sauver: "SAUVE",
  proteger: "PROTÈGE",
  finir: "FINIT",
};

/** Verbe du plan → mot de titre à l'impératif/présent (3e personne). */
export function verbeTitre(action: unknown): string {
  const a = String(action || "").toLowerCase().trim();
  if (VERBES_TITRE[a]) return VERBES_TITRE[a];
  const mot = a.split(/\s+/)[0] || "";
  if (!mot) return "MARCHE";
  return mot.toUpperCase();
}

/** Crée un titre à partir du verbe + lieu : « POSER » + « la cuisine » → « POSE DANS LA CUISINE ». */
export function titreDepuisVerbeLieu(action: unknown, lieu: unknown): string {
  const verbe = verbeTitre(action);
  const phrase = decorPhrase(String(lieu || "")).toLowerCase();
  let lieuTitre = "";
  const mLa = phrase.match(/^la\s+(.+)$/);
  const mLe = phrase.match(/^le\s+(.+)$/);
  const mL = phrase.match(/^l['’]\s*(.+)$/);
  if (mLa) lieuTitre = `DANS LA ${mLa[1]}`;
  else if (mLe) lieuTitre = `AU ${mLe[1]}`;
  else if (mL) lieuTitre = `DANS L'${mL[1]}`;
  else if (phrase) lieuTitre = `À ${phrase}`;
  const essai = normaliserTitre(lieuTitre ? `${verbe} ${lieuTitre}` : verbe);
  if (validerTitre(essai).ok) return essai;
  // Trop de mots (ex. « DANS LA SALLE DE CLASSE ») : on garde le nom principal.
  const mots = lieuTitre
    .replace(/^DANS\s+|^AU\s+|^À\s+/i, "")
    .split(" ")
    .filter((m) => m && !["LA", "LE", "LES", "L'", "DE", "DU", "DES", "D'"].includes(m));
  const court = normaliserTitre(`${verbe} ${mots[mots.length - 1] || ""}`);
  if (validerTitre(court).ok) return court;
  return verbe;
}

/**
 * Garantit un titre valide pour une scène.
 * - valide : conservé ;
 * - manquant : créé depuis verbe + lieu (non bloquant) ;
 * - invalide : normalisé s'il ne reste que la casse/ponctuation, sinon créé.
 */
export function garantirTitre(scene: { titre?: unknown; action?: unknown; lieu?: unknown }): {
  titre: string;
  cree: boolean;
  corrige: boolean;
  problemes: string[];
} {
  const brut = scene?.titre;
  const check = validerTitre(brut);
  if (check.ok) return { titre: check.titre, cree: false, corrige: false, problemes: [] };
  if (!String(brut ?? "").trim()) {
    return { titre: titreDepuisVerbeLieu(scene?.action, scene?.lieu), cree: true, corrige: false, problemes: [] };
  }
  const normal = normaliserTitre(brut);
  const checkNormal = validerTitre(normal);
  if (checkNormal.ok) {
    return { titre: checkNormal.titre, cree: false, corrige: true, problemes: check.problemes };
  }
  return {
    titre: titreDepuisVerbeLieu(scene?.action, scene?.lieu),
    cree: true,
    corrige: true,
    problemes: check.problemes,
  };
}
