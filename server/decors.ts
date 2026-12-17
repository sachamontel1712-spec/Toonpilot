/**
 * La liste des décors qui existent VRAIMENT dans le moteur 3D, côté serveur.
 *
 * Pourquoi : le plan envoyait au modèle des lieux inventés (« quai », « cour
 * de l'école ») que le rendu remplaçait par une rue. Le plan doit choisir dans
 * une liste fermée. La source de vérité reste `web/js/sets.js` : on la lit une
 * fois au chargement du serveur, sans jamais la modifier.
 */
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

/** Repli : si le fichier n'est pas lisible (build, test isolé), ces décors suffisent. */
const FALLBACK = [
  "street",
  "shop",
  "workshop",
  "garage",
  "market",
  "kitchen",
  "bedroom",
  "landing",
  "classroom",
  "townhall",
  "station",
  "park",
];

/** Mots français utiles au modèle, pour chaque décor du moteur. */
const LABELS: Record<string, string> = {
  street: "rue, trottoir, porche",
  shopfront: "devanture de boutique",
  bakery: "boulangerie",
  shop: "boutique, vitrine, magasin",
  workshop: "atelier, établi",
  garage: "garage, cour",
  market: "marché, étal",
  kitchen: "cuisine",
  bedroom: "chambre",
  hallway: "couloir",
  landing: "palier d'immeuble",
  stairs: "escalier",
  elevator: "ascenseur",
  bathroom: "salle de bain",
  classroom: "classe, école",
  library: "bibliothèque",
  office: "bureau",
  townhall: "mairie",
  postoffice: "bureau de poste",
  station: "gare, quai",
  bus: "bus, arrêt",
  restaurant: "restaurant",
  pharmacy: "pharmacie",
  hospital: "hôpital, accueil",
  pool: "piscine",
  gym: "salle de sport",
  cinema: "cinéma",
  museum: "musée",
  park: "parc",
  forest: "forêt",
  rooftop: "toit, terrasse",
  basement: "cave",
  attic: "grenier",
  laundry: "laverie",
  cour_ecole: "cour d'école, cour de récréation, préau",
};

function candidates(): string[] {
  const here = dirname(fileURLToPath(import.meta.url));
  return [
    join(here, "..", "web", "js", "sets.js"),
    join(process.cwd(), "web", "js", "sets.js"),
    // Dernier recours seulement : le dossier du projet est lu par chemins
    // relatifs au-dessus. Ancien nom `Autotoons` gardé le temps que Sacha
    // confirme que rien d'autre ne l'utilise.
    "C:/Montaj/web/js/sets.js",
    "C:/Autotoons/web/js/sets.js",
  ].filter((p, i, all) => all.indexOf(p) === i);
}

/** Lit `export const SET_IDS = [...]` une fois, sans exécuter le fichier navigateur. */
function readSetIds(): string[] {
  for (const file of candidates()) {
    try {
      if (!existsSync(file)) continue;
      const src = readFileSync(file, "utf8");
      const m = src.match(/export const SET_IDS\s*=\s*\[([\s\S]*?)\];/);
      if (!m) continue;
      const ids = [...m[1].matchAll(/"([a-z_]+)"/g)].map((x) => x[1]);
      if (ids.length >= 10) return ids;
    } catch {
      // un fichier illisible ne doit pas empêcher le serveur de démarrer.
    }
  }
  return FALLBACK;
}

/** Les décors réels, dans l'ordre du moteur. */
export const SET_IDS_SERVER: string[] = readSetIds();

/** Vrai si le décor existe dans le moteur 3D. */
export function isDecor(raw: any): boolean {
  return SET_IDS_SERVER.includes(String(raw || "").trim().toLowerCase());
}

/**
 * Ramène un lieu écrit par le modèle à un décor réel.
 * « atelier » → workshop, « quai » → station, « inconnu » → rue.
 */
export function resolveDecor(raw: any): string {
  const t = String(raw || "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim();
  if (!t) return "street";
  if (SET_IDS_SERVER.includes(t)) return t;
  for (const id of SET_IDS_SERVER) {
    const label = (LABELS[id] || "").toLowerCase();
    if (!label) continue;
    for (const word of label.split(/,\s*/)) {
      if (word.length > 3 && t.includes(word)) return id;
    }
    if (t.includes(id)) return id;
  }
  const KEYWORDS: Record<string, string> = {
    atelier: "workshop",
    etabli: "workshop",
    reparation: "workshop",
    boutique: "shop",
    vitrine: "shop",
    magasin: "shop",
    mairie: "townhall",
    palier: "landing",
    porche: "landing",
    cour: "garage",
    marche: "market",
    cuisine: "kitchen",
    ecole: "classroom",
    classe: "classroom",
    quai: "station",
    gare: "station",
    parc: "park",
    rue: "street",
    quartier: "street",
    trottoir: "street",
  };
  for (const [k, v] of Object.entries(KEYWORDS)) if (t.includes(k)) return v;
  return "street";
}

/**
 * Le décor écrit en français, avec son article : « dans la rue », « dans
 * l'atelier ». Sert aux phrases de secours : impossible d'y laisser l'identifiant
 * anglais du moteur (« street »).
 */
const ARTICLES: Record<string, string> = {
  street: "la rue",
  shopfront: "la devanture",
  bakery: "la boulangerie",
  shop: "la boutique",
  workshop: "l'atelier",
  garage: "le garage",
  market: "le marché",
  kitchen: "la cuisine",
  bedroom: "la chambre",
  hallway: "le couloir",
  landing: "le palier",
  stairs: "l'escalier",
  elevator: "l'ascenseur",
  bathroom: "la salle de bain",
  classroom: "la classe",
  library: "la bibliothèque",
  office: "le bureau",
  townhall: "la mairie",
  postoffice: "le bureau de poste",
  station: "la gare",
  bus: "le bus",
  restaurant: "le restaurant",
  pharmacy: "la pharmacie",
  hospital: "l'hôpital",
  pool: "la piscine",
  gym: "la salle de sport",
  cinema: "le cinéma",
  museum: "le musée",
  park: "le parc",
  forest: "la forêt",
  rooftop: "le toit",
  basement: "la cave",
  attic: "le grenier",
  laundry: "la laverie",
  cour_ecole: "la cour d'école",
};

export function decorPhrase(raw: any): string {
  const id = resolveDecor(raw);
  return ARTICLES[id] || "la rue";
}

/**
 * Les identifiants qui ne sont pas des mots français : s'ils apparaissent dans
 * une phrase, c'est une fuite du moteur (« il traverse street »).
 */
export const IDS_ANGLAIS: string[] = [
  "street",
  "shopfront",
  "bakery",
  "shop",
  "workshop",
  "kitchen",
  "bedroom",
  "hallway",
  "landing",
  "stairs",
  "elevator",
  "bathroom",
  "classroom",
  "library",
  "office",
  "townhall",
  "postoffice",
  "station",
  "pharmacy",
  "hospital",
  "pool",
  "gym",
  "forest",
  "rooftop",
  "basement",
  "attic",
  "laundry",
];

/** Texte pour le prompt du plan : la liste fermée, avec un mot français par décor. */
export function decorsPrompt(): string {
  return SET_IDS_SERVER.map((id) => `${id} (${LABELS[id] || id})`).join(", ");
}
