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

/* ------------------------------------------------------------------------
   Série 27 : un titre sans prénom, sauf s'il est indispensable (première
   apparition d'un personnage, ou chute). Cible : au plus 1 titre sur 6
   contient un prénom. Sinon : le rôle, l'objet, l'action ou la règle.
   Règle NON bloquante : on réécrit le titre seulement, jamais la narration.
   ------------------------------------------------------------------------ */

const MOTS_VIDES = new Set([
  "LE", "LA", "LES", "UN", "UNE", "DES", "DE", "DU", "D", "L", "AU", "AUX", "ET", "OU", "A", "EN",
  "DANS", "SUR", "SOUS", "POUR", "PAR", "AVEC", "SANS", "CE", "CET", "CETTE", "CES", "SON", "SA", "SES",
  "MON", "MA", "MES", "TON", "TA", "TES", "QUI", "QUE", "QUOI", "DONT", "NE", "PAS", "PLUS", "BIEN",
  "TOUT", "TOUS", "TOUTE", "TOUTES", "IL", "ELLE", "ILS", "ELLES", "ON", "SE", "SA", "EST", "SONT",
]);

function nomPropreNormalise(nom: string): string {
  return normaliserTitre(nom);
}

/** Le titre contient-il un des prénoms de la distribution (mot entier) ? */
export function titreContientPrenom(titre: unknown, noms: string[]): string {
  const t = " " + normaliserTitre(titre) + " ";
  for (const n of noms || []) {
    const nn = nomPropreNormalise(n);
    if (!nn) continue;
    if (t.includes(" " + nn + " ")) return nn;
  }
  return "";
}

/** Rôle lisible pour remplacer un prénom : « LA VOISINE », « LE GARDIEN »… */
export function roleTitre(role: string, distribution?: any, scene?: any): string {
  const trait = String(distribution?.[role]?.trait || "").toLowerCase();
  const pour = (m: string, f: string) => (String(distribution?.[role]?.genre || "").toLowerCase() === "f" ? f : m);
  if (/\b(voisin|voisine)\b/.test(trait)) return pour("LE VOISIN", "LA VOISINE");
  if (/\b(gardien|gardienne)\b/.test(trait)) return pour("LE GARDIEN", "LA GARDIENNE");
  if (/\b(boulanger|boulangère|boulangere)\b/.test(trait)) return pour("LE BOULANGER", "LA BOULANGÈRE");
  if (/\b(facteur|factrice)\b/.test(trait)) return pour("LE FACTEUR", "LA FACTEURE");
  if (/\b(voisine|voisin)\b/.test(trait)) return "LE VOISIN";
  if (role === "central") {
    if (distribution?.central?.genre === "f") return "L'INCONNUE";
    return "LE REVENANT";
  }
  if (role === "secondaire") return pour("LE SECONDAIRE", "LA SECONDAIRE");
  return pour("LE HÉROS", "L'HÉROÏNE");
}

/**
 * Réécrit un titre qui contient un prénom : remplace le prénom par le rôle
 * s'il reste ≤ 4 mots, sinon par l'objet nommé (objet de la scène) ou par
 * « VERBE + LIEU ». Renvoie le titre réécrit, ou "" si aucun remplacement
 * valide n'est trouvé (l'appelant garde alors le titre et le signale).
 */
export function titreSansPrenom(titre: unknown, noms: string[], opts: { role?: string; distribution?: any; scene?: any; objet?: string } = {}): string {
  const brut = normaliserTitre(titre);
  if (!brut) return "";
  const mots = brut.split(" ").filter(Boolean);
  const remplacements: string[] = [];
  const nomTrouve = titreContientPrenom(brut, noms);
  if (!nomTrouve) return brut;
  // 1) remplacement par le rôle du personnage cité
  if (opts.role) {
    const role = roleTitre(opts.role, opts.distribution, opts.scene);
    const essai = normaliserTitre(mots.map((m) => (m === nomTrouve ? role : m)).join(" "));
    if (validerTitre(essai).ok && !titreContientPrenom(essai, noms)) remplacements.push(essai);
  } else {
    for (const role of ["heros", "secondaire", "central"]) {
      const nom = normaliserTitre(String(opts.distribution?.[role]?.nom || ""));
      if (!nom || nom !== nomTrouve) continue;
      const roleMot = roleTitre(role, opts.distribution, opts.scene);
      const essai = normaliserTitre(mots.map((m) => (m === nomTrouve ? roleMot : m)).join(" "));
      if (validerTitre(essai).ok && !titreContientPrenom(essai, noms)) remplacements.push(essai);
    }
  }
  if (remplacements.length) return remplacements[0];
  // 2) objet nommé dans la scène / le plan : « LE BALLON ROULE »
  const objet = String(opts.objet || opts.scene?.objet || "").trim();
  if (objet) {
    const action = verbeTitre(opts.scene?.action);
    const essaiObjet = normaliserTitre(`LE ${objet.toUpperCase()} ${action}`);
    if (validerTitre(essaiObjet).ok) return essaiObjet;
  }
  // 3) action + lieu, sans le prénom (titre déjà créé par le générateur)
  const essaiAction = titreDepuisVerbeLieu(opts.scene?.action, opts.scene?.lieu);
  if (validerTitre(essaiAction).ok && !titreContientPrenom(essaiAction, noms)) return essaiAction;
  return "";
}

export type ReecritureTitres = {
  scenes: any[];
  avant: string[];
  apres: string[];
  reecrits: number[];
  avertissements: string[];
  prenoms: string[];
};

/**
 * Applique la règle à tout un script : au plus 1 titre sur 6 contient un
 * prénom (arrondi au plus petit entier, minimum 1). Les titres conservés en
 * priorité sont la première apparition (scène 1) et la chute (dernière scène).
 * Les titres réécrits le sont par la même fonction `titreSansPrenom`.
 * `noms` absent : on déduit les prénoms des titres (mots en majuscules hors
 * mots vides qui reviennent dans la narration) — utilisé par l'import.
 */
export function reecrireTitresSansPrenoms<T extends { titre?: string; narration?: string; text?: string; action?: string; lieu?: string; objet?: string }>(
  scenes: T[],
  distribution?: any,
  nomsFournis?: string[],
): ReecritureTitres {
  const list = Array.isArray(scenes) ? scenes : [];
  const n = list.length || 1;
  let noms: string[] = [];
  if (Array.isArray(nomsFournis) && nomsFournis.length) noms = nomsFournis.map((x) => normaliserTitre(x)).filter(Boolean);
  else if (distribution) {
    for (const role of ["heros", "secondaire", "central"]) {
      const nom = normaliserTitre(String(distribution?.[role]?.nom || ""));
      if (nom && nom !== "LE HEROS" && !/^(LE |LA |L )/.test(nom)) noms.push(nom);
    }
  } else {
    // Import : prénoms = mots en majuscules des titres qui ne sont pas des mots
    // courants et qui apparaissent aussi comme mot dans la narration.
    const communs = new Set([
      "MARCHE", "DONNE", "PREND", "POSE", "PARLE", "REGARDE", "TIENT", "TROUVE", "OUVRE", "FERME", "APPELLE",
      "ARRIVE", "PART", "RESTE", "TOMBE", "SAUTE", "COURT", "LANCE", "CASSE", "PORTE", "TEND", "MONTRE",
      "DANS", "SUR", "SOUS", "POUR", "AVEC", "SANS", "ENTRE", "SORT", "MONTE", "DESCEND", "REVIENT",
    ]);
    const vus = new Map<string, number>();
    for (const sc of list) {
      const t = normaliserTitre(sc?.titre || "");
      for (const m of t.split(" ")) {
        if (m.length < 3 || communs.has(m) || MOTS_VIDES.has(m)) continue;
        if (/\d/.test(m)) continue;
        const re = new RegExp("(^|[^\p{L}])" + m + "([^\p{L}]|$)", "iu");
        const dansNar = list.some((s) => re.test(String(s?.narration || "")));
        if (dansNar) vus.set(m, (vus.get(m) || 0) + 1);
      }
    }
    noms = [...vus.entries()].filter(([, c]) => c >= 1).map(([m]) => m);
  }
  const maxAvecPrenom = Math.max(1, Math.floor(n / 6));
  const porteurs = list.map((sc, i) => ({ i, nom: titreContientPrenom(sc?.titre, noms) })).filter((x) => x.nom);
  const garder = new Set<number>();
  // priorité : chute (dernière scène), puis première scène, puis les suivantes
  const ordre = [...porteurs].sort((a, b) => {
    const pa = (a.i === n - 1 ? 0 : a.i === 0 ? 1 : 2);
    const pb = (b.i === n - 1 ? 0 : b.i === 0 ? 1 : 2);
    return pa - pb || a.i - b.i;
  });
  for (const p of ordre) {
    if (garder.size >= maxAvecPrenom) break;
    garder.add(p.i);
  }
  const avant = list.map((s) => String(s?.titre || ""));
  const apres = [...avant];
  const reecrits: number[] = [];
  const avertissements: string[] = [];
  const out = list.map((sc, i) => {
    if (!porteurs.some((p) => p.i === i) || garder.has(i)) return sc;
    const role = (() => {
      for (const r of ["heros", "secondaire", "central"]) {
        const nom = normaliserTitre(String(distribution?.[r]?.nom || ""));
        if (nom && titreContientPrenom(sc?.titre, [nom])) return r;
      }
      return "";
    })();
    const nouveau = titreSansPrenom(sc?.titre, noms, { role, distribution, scene: sc, objet: sc?.objet });
    if (nouveau && nouveau !== sc?.titre && !titreContientPrenom(nouveau, noms)) {
      apres[i] = nouveau;
      reecrits.push(i + 1);
      return { ...sc, titre: nouveau };
    }
    avertissements.push(`Titre ${i + 1} « ${sc?.titre} » : prénom répété, aucun remplacement valide trouvé.`);
    return sc;
  });
  if (porteurs.length > maxAvecPrenom) {
    avertissements.push(
      `Prénom dans les titres : ${porteurs.length} titres sur ${n} (cible au plus ${maxAvecPrenom}) ; ${reecrits.length} réécrit(s).`,
    );
  }
  return { scenes: out, avant, apres, reecrits, avertissements, prenoms: noms };
}
