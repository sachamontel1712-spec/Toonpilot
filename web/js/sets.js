/**
 * Le lieu de chaque scène, déduit de ce qu'elle raconte.
 * Un même dessin animé change donc de décor : chambre, couloir, cuisine, rue…
 */

const RULES = [
  {
    id: "postoffice",
    words: [
      "poste", "bureau de poste", "postier", "postière", "postiere", "factrice", "facteur", "colis",
      "timbre", "timbres", "courrier", "guichet postal", "boîte aux lettres", "boite aux lettres", "envoi recommandé",
    ],
  },
  {
    id: "market",
    words: [
      "marché", "marché de", "étals", "etals", "étal", "etal", "poissonnier", "poissonnière",
      "poissonniere", "poissonnerie", "primeur", "cagette", "cageot", "balance", "marchand", "vendeuse",
      "fruits", "légumes", "legumes", "étalage", "etalage",
    ],
  },
  {
    id: "rooftop",
    words: [
      "toit", "toits", "terrasse", "cheminée", "cheminee", "cheminées", "antenne", "gouttière", "gouttiere",
      "panneaux solaires", "sur les toits", "au sommet de l'immeuble",
    ],
  },
  {
    id: "basement",
    words: [
      "sous-sol", "sous sol", "cave", "caveau", "cave à vin", "cave a vin", "chaudière", "chaudiere",
      "parking souterrain", "souterrain", "cellier",
    ],
  },
  {
    id: "workshop",
    words: [
      "atelier", "établi", "etabli", "bricolage", "menuiserie", "marteau", "scie", "visser", "visse",
      "rabot", "tournevis", "perceuse", "étagère à outils", "etagere a outils",
    ],
  },
  {
    id: "cinema",
    words: [
      "cinéma", "cinema", "ciné", "cine", "film", "films", "séance", "seance", "écran", "ecran",
      "pop-corn", "popcorn", "projection", "projecteur", "salle obscure", "cinéphile", "cinemascope",
      "théâtre", "theatre", "rideau", "scène", "scene", "spectacle", "comédien", "comedien", "paillettes", "acteur",
    ],
  },
  {
    id: "pool",
    words: [
      "piscine", "pool", "bassin", "nage", "nageur", "nageuse", "nageait", "maillot", "plongeoir",
      "bonnet de bain", "swim", "swimming", "ligne d'eau", "toboggan", "vestiaire de la piscine",
    ],
  },
  {
    id: "museum",
    words: [
      "musée", "musee", "museum", "exposition", "statue", "statues", "galerie", "peinture", "peintures",
      "toile", "toiles", "œuvre", "oeuvre", "collections", "antiquité", "antiquite", "vitrine du musée",
    ],
  },
  {
    id: "townhall",
    words: [
      "mairie", "hôtel de ville", "hotel de ville", "town hall", "maire", "édile", "edile",
      "conseil municipal", "bureau du maire", "mariage civil", "cérémonie officielle", "ceremonie officielle",
    ],
  },
  {
    id: "laundry",
    words: [
      "laverie", "lavomatic", "lavomatique", "laundromat", "machine à laver", "machine a laver",
      "lessive", "linge", "pressing", "sèche-linge", "seche-linge", "panier à linge", "panier a linge",
    ],
  },
  {
    id: "garage",
    words: [
      "garage", "mécanicien", "mecanicien", "mécanicienne", "mécanique", "mecanique", "moteur", "pneu",
      "pneus", "capot", "carrosserie", "réparation", "reparation", "outils", "voiture en panne", "dépannage",
      "établi du garage", "etabli du garage",
    ],
  },
  {
    id: "attic",
    words: ["grenier", "attic", "mansarde", "combles", "cartons", "toile d'araignée", "toile d'araignee", "poussière", "poussiere"],
  },
  {
    id: "landing",
    words: [
      "palier", "pallier", "cage d'escalier", "montée d'escalier", "montee d'escalier", "escalier de l'immeuble",
      // « mon immeuble » se filme dans le bâtiment (palier, cage d'escalier),
      // pas dans la rue : la façade ne raconte pas l'histoire du voisin.
      "immeuble", "mon immeuble", "l'immeuble", "hall de l'immeuble", "entrée de l'immeuble",
    ],
  },
  {
    id: "street",
    words: [
      "rue", "street", "avenue", "route", "road", "trottoir", "sidewalk", "voiture",
      "livraison", "camion", "truck", "taxi",
      "ville", "town", "city", "dehors", "outside", "pluie", "rain",
      "quartier", "neighbourhood", "feu", "traffic", "vélo", "trottoir",
      "village", "ruelle", "carrefour", "embouteillage", "klaxon", "panneau", "abribus",
      "port", "phare", "puits", "place", "pont", "kiosque",
    ],
  },
  {
    id: "elevator",
    words: [
      "ascenseur", "elevator", "lift", "cabine", "monte-charge", "bouton d'étage",
      "étage", "etage", "floor", "rez-de-chaussée", "rez-de-chaussee",
    ],
  },
  {
    id: "bakery",
    words: [
      "boulangerie", "bakery", "boulanger", "boulangère", "boulangere", "pâtisserie", "patisserie",
      "pain", "bread", "baguette", "croissant", "gâteau", "gateau", "cake", "four", "oven", "levain",
    ],
  },
  {
    id: "shop",
    words: [
      "magasin", "shop", "boutique", "supermarché", "supermarche", "supermarket", "courses",
      "rayon", "caisse", "client", "produit", "étagère", "etagere", "promotion", "prix",
      "épicerie", "epicerie", "centre commercial", "caissier", "caissière", "caissiere",
    ],
  },
  {
    id: "restaurant",
    words: [
      "restaurant", "bistrot", "cantine", "café", "cafe", "serveur", "serveuse", "menu",
      "commande", "repas", "pizzeria", "sandwich", "frites", "burger", "glace", "dessert",
      "salle des fêtes", "salle des fetes", "banquet", "réception", "reception", "buffet",
    ],
  },
  {
    id: "hospital",
    words: [
      "hôpital", "hopital", "hospital", "clinique", "médecin", "medecin", "docteur", "doctor",
      "infirmier", "infirmière", "infirmiere", "urgence", "ambulance", "patient", "pansement", "malade",
    ],
  },
  {
    id: "office",
    words: [
      "bureau", "office", "patron", "collègue", "collegue", "réunion", "reunion", "ordinateur",
      "computer", "dossier", "entreprise", "open space", "démission", "demission", "contrat",
      "imprimerie", "imprimeur", "encre", "tirages", "photocopie",
    ],
  },
  {
    id: "park",
    words: [
      "parc", "park", "jardin", "garden", "banc", "bench", "pelouse", "square", "fontaine",
      "allée", "pique-nique", "pique nique",
    ],
  },
  {
    id: "bus",
    words: [
      // le tram se prend de l'intérieur : il reste avec le bus
      "bus", "car", "tram", "arrêt de bus", "arret de bus", "conducteur", "chauffeur de bus",
    ],
  },
  {
    id: "pharmacy",
    words: [
      "pharmacie", "pharmacien", "pharmacienne", "médicament", "medicament", "sirop",
      "ordonnance", "comprimé", "comprime", "cachet", "antibiotique", "pharmacy",
    ],
  },
  {
    // la cage d'escalier : marches, rampe, palier, et le sens qui change.
    id: "stairs",
    words: [
      "escalier", "escaliers", "stairs", "staircase", "marches", "rampe", "volée", "volee",
      "cage d'escalier", "escalier de secours", "montée", "montee", "descente",
    ],
  },
  {
    // train, métro et gare se passent sur un quai : décor de gare.
    id: "station",
    words: [
      "gare", "station", "quai", "train", "wagon", "voie", "cheminot", "salle des pas perdus",
      "métro", "metro", "subway", "rame", "quai de gare",
      "billet de train", "horaire des trains", "tableau des départs", "tableau des departs",
    ],
  },
  {
    id: "library",
    words: [
      // « livre » est aussi le verbe livrer (« je livre des croissants ») : il
      // sortait une bibliothèque dans une scène de boulangerie.
      "bibliothèque", "bibliotheque", "library", "book", "lecture", "roman", "rayonnage",
      "rayonnage", "bibliothécaire", "bibliothecaire",
    ],
  },
  {
    id: "gym",
    words: [
      "salle de sport", "gym", "musculation", "fitness", "coach", "tapis de course", "haltère",
      "haltere", "poids", "entraînement", "entrainement", "vestiaire",
    ],
  },
  {
    id: "classroom",
    words: [
      "école", "school", "classe", "class", "classroom", "prof", "teacher", "élève", "student",
      "tableau", "blackboard", "récré", "cartable", "examen", "devoir", "homework",
    ],
  },
  {
    id: "kitchen",
    words: [
      "cuisine", "kitchen", "frigo", "fridge", "dîner", "dinner", "manger", "eat", "plat", "plate",
      "assiette", "casserole", "poêle", "poele", "évier", "evier",
    ],
  },
  {
    id: "bathroom",
    words: ["salle de bain", "bathroom", "miroir", "mirror", "douche", "shower", "lavabo", "sink", "bain", "bath"],
  },
  {
    id: "hallway",
    words: [
      "couloir", "hallway", "corridor", "porte", "door",
      "appartement", "apartment", "voisin", "neighbour", "neighbor", "ascenseur", "elevator", "palier",
    ],
  },
  {
    id: "forest",
    words: ["forêt", "forest", "bois", "woods", "arbre", "tree", "boue", "mud", "champ", "field", "rivière", "river"],
  },
  {
    id: "bedroom",
    words: [
      "chambre", "bedroom", "lit", "bed", "dormir", "sleep", "nuit", "night", "fenêtre", "window",
      "oreiller", "pillow", "rêve", "dream", "couverture", "blanket", "réveil", "wake", "armoire",
      // la maison : salon, famille, parents — les histoires de maison
      "maison", "salon", "canapé", "canape", "famille", "parents", "chez lui", "chez elle", "télévision", "television",
      // « chez moi » est la maison du héros : le décor est une pièce, pas la rue.
      "chez moi", "à la maison", "a la maison", "ma chambre", "mon salon", "mon appartement",
    ],
  },
];

const EMOJI_SETS = {
  "🚪": "hallway",
  "🪟": "bedroom",
  "🌙": "bedroom",
  "🕯": "bedroom",
  "🛗": "hallway",
  "🚌": "street",
  "🚦": "street",
  "🏢": "office",
  "🥐": "bakery",
  "🍞": "bakery",
  "🛒": "shop",
  "🎬": "cinema",
  "🍿": "cinema",
  "🎟": "cinema",
  "🏊": "pool",
  "🩱": "pool",
  "🥽": "pool",
  "🖼": "museum",
  "🏛": "townhall",
  "🧺": "laundry",
  "🧼": "laundry",
  "📮": "postoffice",
  "✉": "postoffice",
  "🏪": "market",
  "🥕": "market",
  "🏙": "rooftop",
  "🏚": "basement",
  "🗄": "basement",
  "🪚": "workshop",
  "🔨": "workshop",
  "🔧": "garage",
  "🚗": "garage",
  "🪜": "attic",
  "📦": "attic",
  "🏥": "hospital",
  "🏫": "classroom",
  "📚": "library",
  "🌳": "park",
  "🚌": "bus",
  "🚉": "station",
  "🚆": "station",
  "🛤": "station",
  "🧳": "station",
  "🪜": "stairs",
  "💊": "pharmacy",
  "🩹": "pharmacy",
  "🏋": "gym",
  "🏠": "bedroom",
  "🪞": "bathroom",
  "🐕": "street",
  "📱": "bedroom",
  "🔔": "hallway",
  "👣": "hallway",
};

export const SET_SIZE = 5;

const CACHE = new WeakMap();

/** Le décor d'une scène : mot-clé le plus fréquent dans la narration, le texte et l'emoji. */
export function sceneSet(scene, video, idx = 0) {
  if (!scene) return "bedroom";
  // Un lieu DÉCLARÉ par le plan fait foi : le décor affiché est exactement
  // celui-là. Avant, l'heuristique des mots remplaçait « atelier » par une rue
  // et le spectateur voyait un décor qui contredisait le texte.
  const declared = String(scene.lieu || "").trim();
  if (declared && SET_IDS.includes(declared)) return declared;
  const cached = CACHE.get(scene);
  if (cached) return cached;
  const id = pickSet(scene, video, idx);
  CACHE.set(scene, id);
  return id;
}

/**
 * Poids par lieu : à score égal, le lieu dit explicitement (« à l'école »,
 * « dans la cuisine ») passe devant un mot vague (« livre », « table »).
 * La rue et la boutique baissent, pour rester le dernier recours.
 */
const SET_WEIGHT = {
  classroom: 1.4, kitchen: 1.35, townhall: 1.25, cinema: 1.25, pool: 1.25,
  museum: 1.25, laundry: 1.25, garage: 1.25, attic: 1.25, landing: 1.25,
  postoffice: 1.3, market: 1.3, rooftop: 1.25, basement: 1.3, workshop: 1.3, station: 1.3,
  // Le décor du thème (l'escalier, la rue) ne prend pas le dessus sur un lieu
  // dit en clair : son poids reste dans la moyenne (voir bestRule).
  stairs: 1.0,
  pharmacy: 1.3,
  bakery: 1.15, library: 0.8, restaurant: 0.95, street: 0.85, shop: 0.9,
  bedroom: 0.95, hallway: 0.95,
};

/** Le décor qui correspond le mieux à un texte, ou "" si aucun mot ne parle d'un lieu. */
function bestRule(hay) {
  let best = "";
  let bestScore = 0;
  for (const rule of RULES) {
    let score = 0;
    // un lieu cité tôt dans la phrase est le décor de la scène : « Dans la
    // cuisine l'escalier… » se passe dans la cuisine, pas dans l'escalier.
    let early = false;
    for (const w of rule.words) {
      const re = new RegExp(`(^|[^a-zà-ÿ])${w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}([^a-zà-ÿ]|$)`, "g");
      const hits = hay.match(re) || [];
      score += hits.length;
      if (!early && hits.length) {
        const at = hay.search(re);
        if (at >= 0 && at <= 22) early = true;
      }
    }
    score *= SET_WEIGHT[rule.id] || 1;
    if (early) score *= 1.8;
    if (score > bestScore) {
      bestScore = score;
      best = rule.id;
    }
  }
  return best;
}

// Décors de secours quand deux scènes de suite réclament le même lieu.
// Chaque lieu propose des voisins plausibles : une histoire de rue montre le
// magasin du coin ou le parc, pas une chambre sans raison.
const ALT_BY_SET = {
  postoffice: ["street", "hallway", "shop"],
  station: ["street", "shopfront", "hallway"],
  stairs: ["hallway", "landing", "street"],
  pharmacy: ["shop", "street", "bathroom"],
  market: ["street", "shop", "park"],
  rooftop: ["street", "park", "hallway"],
  basement: ["garage", "attic", "hallway"],
  workshop: ["garage", "attic", "hallway"],
  cinema: ["street", "shopfront", "restaurant"],
  pool: ["gym", "park", "hallway"],
  museum: ["townhall", "library", "park"],
  townhall: ["street", "office", "museum"],
  laundry: ["shop", "street", "kitchen"],
  garage: ["street", "shop", "laundry"],
  attic: ["bedroom", "hallway"],
  landing: ["hallway", "elevator", "street"],
  street: ["shop", "park", "bus", "hallway"],
  hallway: ["bedroom", "shop", "park", "street"],
  bedroom: ["hallway", "kitchen", "street"],
  kitchen: ["bedroom", "shop", "restaurant", "street"],
  classroom: ["hallway", "park", "library"],
  bathroom: ["bedroom", "hallway"],
  forest: ["park", "street"],
  elevator: ["hallway", "office", "street"],
  bakery: ["shop", "street", "restaurant"],
  shop: ["street", "park", "office"],
  restaurant: ["kitchen", "street", "shop"],
  hospital: ["hallway", "street", "office"],
  office: ["hallway", "street", "shop"],
  park: ["street", "shop", "forest"],
  bus: ["street", "hallway", "shop"],
  library: ["classroom", "hallway", "shop"],
  gym: ["hallway", "park", "shop"],
  shopfront: ["street", "shop", "park"],
};
const ALT_SETS = ["shop", "park", "bus", "hallway"];
// Une boutique peut se montrer de dehors, mais seulement quand la scène ne
// raconte pas l'intérieur : une boulangerie ou un restaurant gardent leur salle.
const SHOPFRONT_FOR = new Set(["shop"]);
// Une histoire qui se passe dans une ville reste dans la ville : on ne remplace
// pas ses rues par une chambre ou un couloir sans rapport avec le sujet.
const CITY_RE = /\b(ville|city|cite|capitale|metropole|quartier|village|avenue|ruelle|carrefour)\b/;

function isCityStory(video) {
  const hay = `${video?.title || ""} ${video?.hook || ""}`
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
  return CITY_RE.test(hay);
}

// Ce que chaque vidéo a déjà reçu comme décor, pour éviter les répétitions.
const ASSIGN = new WeakMap();

/** Le décor que réclame la scène elle-même (sans regarder les voisines). */
function baseSet(scene, video, idx) {
  // 1. Ce que raconte la scène décide du décor. Avant, le titre et l'accroche
  //    étaient fusionnés avec le texte : toutes les scènes héritaient du lieu du
  //    titre (« la rue »), d'où des scènes identiques et un sujet jamais montré.
  const own = `${scene.narration || ""} ${scene.text || ""}`.toLowerCase();
  // Le premier lieu NOMMÉ dans la phrase passe avant le mot le plus fréquent :
  // « je livre des croissants au buffet » est une scène de boulangerie, pas de
  // bibliothèque.
  const mine = namedSet(scene);
  if (mine) return mine;

  // 2. L'emoji de la scène est un indice fort (croissant, lit, bus…).
  const emoji = String(scene.emoji || "");
  for (const [e, id] of Object.entries(EMOJI_SETS)) if (emoji.includes(e)) return id;

  // 3. Aucun lieu dans la scène : le titre donne le thème général.
  const context = `${video?.title || ""} ${video?.hook || ""}`.toLowerCase();
  const fromTitle = bestRule(context);
  if (fromTitle) return fromTitle;

  // 4. Vraiment aucun indice : un lieu du quotidien par rotation. La rue ne
  //    doit plus être le décor par défaut de toutes les scènes sans indice.
  const FALLBACK = ["hallway", "kitchen", "park", "street", "bedroom", "shop"];
  return FALLBACK[Math.abs(idx) % FALLBACK.length];
}

// Noms de lieu explicites : « à la boulangerie », « au cimetière », « à
// l'arrêt ». Le premier nommé dans la phrase est le décor de la scène, avant
// tout mot de nourriture ou d'objet (« buffet », « livrer »).
const PLACE_NOUNS = [
  ["boulangerie", "bakery"], ["mairie", "townhall"], ["hôtel de ville", "townhall"],
  ["marché", "market"], ["parc", "park"], ["jardin", "park"], ["square", "park"],
  ["cimetière", "park"], ["cimetiere", "park"], ["banc", "park"],
  ["arrêt", "bus"], ["arret", "bus"], ["bus", "bus"], ["tram", "bus"],
  ["rue", "street"], ["quartier", "street"], ["trottoir", "street"], ["avenue", "street"],
  ["café", "restaurant"], ["cafe", "restaurant"], ["restaurant", "restaurant"], ["bistrot", "restaurant"],
  ["magasin", "shop"], ["boutique", "shop"], ["épicerie", "shop"], ["epicerie", "shop"], ["supermarché", "shop"],
  ["couloir", "hallway"], ["cuisine", "kitchen"], ["chambre", "bedroom"], ["salon", "bedroom"],
  ["gare", "station"], ["quai", "station"], ["école", "classroom"], ["ecole", "classroom"],
  ["bibliothèque", "library"], ["bibliotheque", "library"], ["cinéma", "cinema"], ["cinema", "cinema"],
  ["musée", "museum"], ["musee", "museum"], ["piscine", "pool"], ["hôpital", "hospital"], ["hopital", "hospital"],
  ["pharmacie", "pharmacy"], ["ascenseur", "elevator"], ["cabine", "elevator"], ["étage", "elevator"], ["etage", "elevator"],
  ["escalier", "stairs"], ["palier", "landing"], ["porte", "hallway"],
  ["grenier", "attic"], ["bureau", "office"], ["atelier", "workshop"], ["garage", "garage"],
  ["laverie", "laundry"], ["sous-sol", "basement"], ["toit", "rooftop"], ["terrasse", "rooftop"],
];

/** Le lieu que la phrase nomme elle-même, ou "" si elle n'en nomme aucun. */
export function namedSet(scene) {
  if (!scene) return "";
  const own = `${scene.narration || ""} ${scene.text || ""}`.toLowerCase();
  let best = "";
  let bestAt = Infinity;
  for (const [word, id] of PLACE_NOUNS) {
    const re = new RegExp(`(^|[^a-zà-ÿ])${word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}([^a-zà-ÿ]|$)`);
    const at = own.search(re);
    if (at >= 0 && at < bestAt) {
      bestAt = at;
      best = id;
    }
  }
  return best || bestRule(own);
}

function pickSet(scene, video, idx) {
  let mine = baseSet(scene, video, idx);
  // Dans une histoire de ville, un trottoir, un voisin, un immeuble se montrent
  // depuis la rue : le sujet reste la ville, pas un couloir sans fenêtre. Une
  // maison, une porte ou un appartement restent à l'intérieur (c'est là que
  // l'histoire se passe : la cuisine, le couloir, la chambre).
  if (isCityStory(video) && (mine === "bedroom" || mine === "hallway")) {
    const own = `${scene?.narration || ""} ${scene?.text || ""}`.toLowerCase();
    // « mon immeuble » garde un décor d'immeuble (palier, couloir) : la rue
    // montrait une façade pendant que le texte parlait de l'intérieur.
    const atHome = /chez moi|maison|appartement|immeuble|escalier|palier|couloir/.test(own);
    if (!atHome && /voisin|dehors|rue|quartier|ville|trottoir/.test(own)) mine = "street";
  }
  // Deux scènes voisines dans le même décor = deux fois la même image. Une
  // histoire qui se passe dans la rue garde la rue une scène sur deux, et
  // montre un lieu voisin (magasin, parc, couloir…) entre les deux. Un décor
  // déjà vu deux fois laisse aussi sa place à un voisin : sur 10 scènes, on ne
  // voit plus 7 fois la même rue.
  const key = video && typeof video === "object" ? video : null;
  let m = null;
  if (key) {
    m = ASSIGN.get(key);
    if (!m) ASSIGN.set(key, (m = new Map()));
  }
  const at = (i) =>
    m && m.has(i) ? m.get(i) : key?.scenes?.[i] ? baseSet(key.scenes[i], key, i) : "";
  const prev = idx > 0 ? at(idx - 1) : "";
  // trois fois le même décor d'affilée = trois fois la même image : on regarde
  // aussi l'avant-dernière scène
  const prev2 = idx > 1 ? at(idx - 2) : "";
  const counts = new Map();
  if (m) for (const [i, v] of m) if (i < idx) counts.set(v, (counts.get(v) || 0) + 1);
  const times = counts.get(mine) || 0;

  // Le lieu nommé par la phrase est une consigne : le plafond de deux scènes
  // par décor ne le remplace plus. Un lieu qui revient change d'angle et
  // d'accessoires, il ne devient pas la boutique du coin à sa place.
  if (namedSet(scene)) {
    if (m) m.set(idx, mine);
    return mine;
  }

  let out = mine;
  // Une boutique peut se montrer de la rue : vitrine, auvent et enseigne, la
  // ville derrière. Deux scènes de rue de suite alternent avec elle plutôt que
  // de répéter exactement le même cadre.
  if (mine === "street" && prev === "street") {
    const pool = (ALT_BY_SET.street || []).filter((id) => id !== "street" && id !== prev);
    out = pool[(idx + times) % pool.length] || "shopfront";
  } else if (SHOPFRONT_FOR.has(mine) && (prev === mine || times >= 2)) out = "shopfront";
  // La rue n'est jamais remplacée par un décor voisin (chambre, couloir) :
  // sinon la ville disparaît de l'image (c'était le cas : 1 scène sur 16 en
  // rue sur la dernière histoire de la mer).
  // Un lieu ne tient jamais trois scènes de suite : dès que la scène d'avant et
  // celle d'avant-avant sont déjà ce lieu-là, on impose un voisin.
  const repeat3 = !!mine && prev === mine && prev2 === mine;
  // Un lieu nommé garde sa place : on ne le remplace qu'au troisième passage
  // (ou si la scène d'avant l'a déjà montré deux fois), pas dès la deuxième.
  if (out === mine && (repeat3 || (mine !== "street" && prev === mine && times >= 3))) {
    const pool = (ALT_BY_SET[mine] || ALT_SETS).filter((id) => id !== mine && id !== prev);
    // priorité aux décors pas encore montrés dans cette histoire
    const fresh = pool.filter((id) => !counts.has(id));
    const from = fresh.length ? fresh : pool;
    out = from.length ? from[(idx + times) % from.length] : mine;
  }
  if (m) m.set(idx, out);
  return out;
}

/* ------------------------------------------------------------------------
   L'action jouée par le personnage, déduite de ce que raconte la scène.
   Les références ne font pas que parler : elles regardent au loin, attrapent
   quelque chose, se cachent, s'asseyent, pleurent, dansent… Chaque action
   correspond à une pose tenue, pas à une gesticulation.
   ------------------------------------------------------------------------ */

/**
 * Les actions VISIBLES que le plan peut déclarer, une par scène.
 *
 * Un spectateur qui coupe le son doit voir ce que la phrase dit : réparer,
 * pousser un vélo, frapper une porte. Sans cette liste, le plan racontait des
 * actions et le moteur ne jouait qu'une marche ou une pose de face.
 * La liste est la seule source : le prompt du plan, la traduction des verbes
 * et les poses du moteur (scene3d.js) utilisent exactement ces identifiants.
 */
export const ACTIONS_PLAN = [
  { id: "reparer", fr: "réparer (penché sur l'objet, outil en main)" },
  { id: "pousser", fr: "pousser le vélo" },
  { id: "frapper", fr: "frapper à une porte" },
  { id: "rouler", fr: "rouler à vélo" },
  { id: "courir", fr: "courir" },
  { id: "barriere", fr: "lever ou baisser une barrière" },
  { id: "poser", fr: "poser un objet au sol et reculer" },
  { id: "donner", fr: "tendre un objet à quelqu'un" },
  { id: "appeler", fr: "téléphone à l'oreille" },
  { id: "parler", fr: "parler en gestes" },
  { id: "montrer", fr: "montrer du doigt" },
  { id: "emmener", fr: "emmener quelqu'un par la main" },
  { id: "regarder", fr: "regarder un objet de près" },
  { id: "marcher", fr: "marcher" },
  { id: "courir_reculer", fr: "courir en reculant" },
  { id: "arreter", fr: "s'arrêter net" },
  { id: "manger", fr: "manger" },
  { id: "boire", fr: "boire" },
  { id: "couper_cheveux", fr: "couper les cheveux" },
  { id: "serrer_main", fr: "serrer la main" },
  { id: "embrasser", fr: "embrasser" },
  { id: "tomber", fr: "tomber" },
  { id: "ramasser", fr: "ramasser" },
  { id: "ranger", fr: "ranger" },
  { id: "ouvrir", fr: "ouvrir une porte" },
  { id: "fermer", fr: "fermer une porte" },
  { id: "sonner", fr: "sonner" },
  { id: "asseoir", fr: "s'asseoir" },
  { id: "dormir", fr: "dormir" },
  { id: "pleurer", fr: "pleurer" },
  { id: "sourire", fr: "sourire" },
  { id: "applaudir", fr: "applaudir" },
  { id: "crier", fr: "crier (bouche ouverte, bras levés)" },
  { id: "pointer", fr: "pointer du doigt" },
];

const ACTIONS_PLAN_IDS = new Set(ACTIONS_PLAN.map((a) => a.id));

/** Verbes français → identifiant d'action visible. "" si le mot ne dit rien. */
export function resolveAction(mot) {
  const t = String(mot || "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
  if (!t.trim()) return "";
  // du plus précis au plus vague : « démonte la roue » est une réparation,
  // « tiré par la main » est un déplacement à deux.
  const TABLE = [
    [/repar|demonte|remonte|bricole|visse|boulon|soude|pench|inspect|etau/, "reparer"],
    [/pousse|pouss/, "pousser"],
    [/frappe|frapp|toque|sonne/, "frapper"],
    [/roule|pedale|enfourch/, "rouler"],
    [/cour|cours/, "courir"],
    [/barriere|leve|baisse|grille/, "barriere"],
    [/pose|depose/, "poser"],
    [/donne|tend|remet|rend/, "donner"],
    [/appelle|telephone|sonne/, "appeler"],
    [/parle|raconte|explique|crie/, "parler"],
    [/montre|designe|pointe/, "montrer"],
    [/emmene|tire|entraine/, "emmener"],
    [/regarde|cherche|fouille|voit/, "regarder"],
    [/marche|avance|traverse|arrive|revient/, "marcher"],
    [/applaudi/, "applaudir"],
    [/crie|hurle/, "crier"],
    [/ramasse/, "ramasser"],
    [/tombe|chute/, "tomber"],
    [/serre la main|serrent/, "serrer_main"],
    [/embrasse/, "embrasser"],
    [/mange/, "manger"],
    [/boit/, "boire"],
    [/sourit/, "sourire"],
  ];
  for (const [re, id] of TABLE) if (re.test(t)) return id;
  return "";
}

const ACTION_RULES = [
  {
    id: "run",
    words: ["court", "cours", "courais", "courait", "courent", "couru", "courir", "courrai", "courez", "fuis", "fuit", "s'enfuit", "sprint", "run", "runs", "ran", "chase", "chased"],
  },
  {
    id: "hide",
    words: ["cache", "caché", "cache-toi", "planque", "buisson", "buissons", "hiding", "hide", "hides", "hid", "bush", "bushes"],
  },
  {
    id: "sit",
    // « banc » n'est plus une action : nommer un banc ne veut pas dire que le
    // héros s'assied. Il ne s'assied que si le texte dit qu'il s'assied.
    words: ["assis", "assise", "assoit", "asseoir", "s'assied", "s'assoient", "sit", "sits", "sat", "seated"],
  },
  {
    id: "sleep",
    words: ["dort", "dormais", "dormait", "endormi", "endormir", "s'endort", "sleep", "sleeps", "asleep", "nap"],
  },
  {
    id: "cry",
    words: ["pleure", "pleurait", "pleurent", "pleurs", "larme", "larmes", "sanglote", "cry", "cries", "cried", "crying", "tears"],
  },
  {
    id: "laugh",
    words: ["rigole", "rigolait", "rit", "rire", "sourit", "sourire", "laugh", "laughs", "smile", "smiles", "giggle"],
  },
  {
    id: "dance",
    words: ["danse", "dansait", "dansent", "dansez", "dance", "dances", "dancing", "danced"],
  },
  {
    id: "point",
    words: ["pointe", "montre", "désigne", "point", "points at", "pointed", "signe", "bloque", "frappe", "ouvre", "ferme", "réclame", "reclame", "exige", "salue", "appelle", "sonne", "brandit", "présente", "presente"],
  },
  {
    id: "reach",
    words: ["attrape", "attrapé", "attraper", "prend", "prends", "saisit", "touche", "grab", "grabs", "grabbed", "take", "takes", "took", "hold", "holds", "tend", "vend", "vendre", "achète", "achete", "dépose", "depose", "ramasse", "reçoit", "recoit", "remet"],
  },
  {
    id: "look",
    words: ["regarde", "regardais", "regardait", "voit", "observ", "fixe", "cherche", "jumelles", "watch", "look", "stare", "see", "sees", "attend", "guette", "surveille", "épie", "epie"],
  },
  {
    id: "fall",
    words: ["tombe", "tombait", "tombent", "chute", "trébuche", "fall", "falls", "fell"],
  },
  {
    id: "jump",
    words: ["saute", "sautait", "sautent", "sauter", "saut", "sauts", "bondit", "bond", "sautille", "hop", "jump", "jumps", "jumped", "leap", "leaps"],
  },
  {
    id: "carry",
    words: ["porte", "portait", "portent", "porter", "transport", "transporte", "charg\u00e9", "charg\u00e9e", "charger", "soul\u00e8ve", "souleve", "carry", "carries", "carried", "hold", "holds", "tient", "tenait"],
  },
  {
    id: "throw",
    words: ["lance", "lan\u00e7ait", "lancent", "lancer", "jette", "jetait", "jettent", "jeter", "projette", "propulse", "envoie", "throw", "throws", "threw", "toss", "tosses"],
  },
  {
    // marcher : le verbe le plus courant d'une histoire. Il passe après les
    // actions fortes, mais il fait traverser le décor au héros.
    id: "walk",
    words: [
      "marche", "marchait", "marchent", "marcher", "avance", "avançait", "avancez", "traverse", "traversait",
      "file", "repart", "rentre", "rentrait", "arrive", "arrivait", "s'éloigne", "s'eloigne", "se dirige",
      "monte", "descend", "grimpe", "suit", "suivait", "cours", "walk", "walks", "walked", "cross", "crosses",
      "revient", "retourne", "sort", "entre", "approche", "s'approche", "arrête", "arrete", "traîne", "traine",
    ],
  },
  // ---- actions visibles du plan (voir ACTIONS_PLAN) ----
  // Elles passent devant « marcher » : « il pousse le vélo » ne doit pas
  // devenir une promenade. Le poids 1,15 les place devant walk (0,85).
  {
    id: "reparer",
    weight: 1.15,
    words: ["répare", "repare", "réparait", "reparent", "réparer", "démonte", "demonte", "démontait", "remonte", "remontait", "bricole", "visse", "boulon", "soude", "se penche", "penché", "penche", "inspecte", "étau", "etau"],
  },
  {
    id: "pousser",
    weight: 1.15,
    words: ["pousse", "poussait", "poussent", "pousser", "poussé", "pousse le vélo", "roule le vélo"],
  },
  {
    id: "frapper",
    weight: 1.15,
    words: ["frappe", "frappait", "frappent", "frapper", "frappé", "toque", "toquait", "cogne", "sonne", "sonnait"],
  },
  {
    id: "rouler",
    weight: 1.2,
    words: ["roule", "roulait", "roulent", "rouler", "pédale", "pedale", "enfourche", "enfourchait"],
  },
  {
    // Même geste que l'ancien « run », mais avec l'identifiant du plan :
    // le moteur n'a plus deux vocabulaires pour courir.
    id: "courir",
    weight: 1.3,
    words: ["court", "courait", "courent", "courir", "cours", "sprint", "galope"],
  },
  {
    id: "barriere",
    weight: 1.15,
    words: ["barrière", "barriere", "barrières", "barrieres", "lève la barre", "leve la barre", "baisse la barre", "grille", "rideau de fer"],
  },
  {
    id: "poser",
    weight: 1.15,
    words: ["pose", "posait", "posent", "poser", "posé", "dépose", "depose", "déposait"],
  },
  {
    id: "donner",
    weight: 1.15,
    words: ["donne", "donnait", "donnent", "donner", "tend", "tendait", "remet", "remettait", "rend", "rendait"],
  },
  {
    id: "appeler",
    weight: 1.15,
    words: ["appelle", "appelait", "appellent", "appeler", "téléphone", "telephone", "téléphonait"],
  },
  {
    id: "parler",
    weight: 1.0,
    words: ["parle", "parlait", "parlent", "parler", "raconte", "racontait", "explique", "expliquait", "crie", "criait"],
  },
  {
    id: "montrer",
    weight: 1.1,
    words: ["montre", "montrait", "montrent", "montrer", "désigne", "designe", "pointe", "pointait"],
  },
  {
    id: "emmener",
    weight: 1.15,
    words: ["emmène", "emmene", "emmenait", "emmener", "tire par la main", "tiré par la main", "entraîne", "entraine"],
  },
  {
    id: "regarder",
    weight: 0.9,
    words: ["regarde", "regardait", "regardent", "regarder", "fouille", "fouillait", "cherche", "cherchait", "inspecte"],
  },
  {
    id: "marcher",
    weight: 0.85,
    words: ["marche", "marchait", "marchent", "marcher", "avance", "avançait", "traverse", "arrive", "revient"],
  },
];

const ACTION_CACHE = new WeakMap();

/** L'action d'une scène : "run", "hide", "look"… ou "" si elle raconte juste. */
export function sceneAction(scene) {
  if (!scene) return "";
  // Action DÉCLARÉE par le plan : elle passe avant le cache et avant
  // l'heuristique. C'est la seule façon d'obtenir le geste qui était écrit
  // dans le fait de la scène (réparer, pousser, frapper…).
  const declared = String(scene.action || "").trim().toLowerCase();
  if (declared && ACTIONS_PLAN_IDS.has(declared)) return declared;
  const cached = ACTION_CACHE.get(scene);
  if (cached !== undefined) return cached;
  const hay = `${scene.narration || ""} ${scene.text || ""}`.toLowerCase();
  let best = "";
  let bestScore = 0;
  for (const rule of ACTION_RULES) {
    let score = 0;
    for (const w of rule.words) {
      const re = new RegExp(`(^|[^a-zà-ÿ])${w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}([^a-zà-ÿ]|$)`, "g");
      score += (hay.match(re) || []).length;
    }
    // « regarde » est partout et « banc » ne veut pas toujours dire s'asseoir :
    // les actions racontées fort (courir, se cacher, sauter, pleurer, rire)
    // passent devant, la marche reste le dernier recours.
    score *=
      rule.weight ??
      (rule.id === "look" ? 0.5
        : rule.id === "sit" ? 0.8
        : rule.id === "walk" ? 0.85
        : rule.id === "laugh" || rule.id === "cry" || rule.id === "run" || rule.id === "hide" || rule.id === "jump" ? 1.25
        : 1);
    if (score > bestScore) {
      bestScore = score;
      best = rule.id;
    }
  }
  ACTION_CACHE.set(scene, best);
  return best;
}

/* ------------------------------------------------------------------------
   Le personnage dont parle la scène : le gardien, le facteur, la sœur…
   S'il est nommé, il entre dans le champ et reçoit son propre plan.
   ------------------------------------------------------------------------ */

const GUEST_RULES = [
  // grand-mère avant « mère » : sinon « grand-mère » était lue comme la maman
  { role: "grandmere", words: ["grand-mère", "grand-mere", "mamie", "grandma", "grandmother"] },
  { role: "grandpere", words: ["grand-père", "grand-pere", "papi", "grandpa", "grandfather"] },
  { role: "gardien", words: ["gardien", "gardienne", "concierge", "guard"] },
  { role: "facteur", words: ["facteur", "postier", "postière", "mailman", "postman"] },
  { role: "maman", words: ["maman", "mère", "mom", "mum", "mother"] },
  { role: "papa", words: ["papa", "père", "dad", "father"] },
  { role: "soeur", words: ["sœur", "soeur", "sister"] },
  { role: "frere", words: ["frère", "frere", "brother"] },
  { role: "prof", words: ["prof", "professeur", "maîtresse", "teacher"] },
  { role: "voisin", words: ["voisin", "voisine", "neighbour", "neighbor"] },
  { role: "maire", words: ["maire", "édile", "edile", "mayor"] },
  { role: "enfant", words: ["enfants", "enfant", "gamin", "gamins", "kid", "kids", "child"] },
  { role: "boulanger", words: ["boulanger", "boulangère", "baker"] },
  { role: "marchand", words: ["marchand", "vendeur", "vendeuse", "shopkeeper", "clerk"] },
  { role: "policier", words: ["policier", "policière", "flic", "cop", "police"] },
  { role: "medecin", words: ["médecin", "docteur", "infirmier", "infirmière", "doctor", "nurse"] },
  { role: "jumeaux", words: ["jumeaux", "jumelles", "twins", "twin"] },
  { role: "ami", words: ["ami", "amie", "copain", "copine", "friend"] },
];

const GUEST_CACHE = new WeakMap();

// Mots capitalisés qui ne sont pas des prénoms : débuts de phrase, lieux,
// objets. Sans cette liste, « Dans » ou « Puis » devenaient des personnages.
const NAME_STOP = new Set([
  "dans", "puis", "et", "mais", "elle", "il", "ils", "elles", "je", "tu", "on", "nous", "vous",
  "le", "la", "les", "ce", "cette", "ces", "cet", "mon", "ma", "mes", "ton", "ta", "tes",
  "son", "sa", "ses", "notre", "votre", "leur", "leurs", "un", "une", "des", "du", "de",
  "au", "aux", "en", "pour", "avec", "sur", "par", "sans", "quand", "comme", "alors",
  "soudain", "chaque", "tout", "tous", "toute", "toutes", "personne", "rien", "encore",
  "après", "apres", "avant", "depuis", "pendant", "aujourd", "hier", "demain", "ici", "la-bas",
  "ville", "village", "mairie", "école", "ecole", "marché", "marche", "bus", "parc", "cuisine",
  "couloir", "rue", "maison", "porte", "magasin", "boulangerie", "restaurant", "hôpital", "hopital",
  "classe", "salle", "place", "gare", "jardin", "quartier", "immeuble", "appartement",
  "lundi", "mardi", "mercredi", "jeudi", "vendredi", "samedi", "dimanche",
  "jour", "jours", "mois", "an", "ans", "nuit", "matin", "soir", "sept", "cent", "mille",
  "mais", "donc", "or", "ni", "car", "si", "oui", "non", "merci", "attention",
]);

/**
 * Le prénom d'un second personnage : un mot capitalisé suivi de minuscules,
 * hors liste de faux amis. On préfère un prénom au milieu d'une phrase (un
 * premier mot est capitalisé par la grammaire) ; s'il n'y en a pas, on accepte
 * le premier mot quand il ressemble vraiment à un prénom (« Malo bloque la
 * porte »). Le texte affiché à l'écran n'est pas lu : « SAC VIDE » est une
 * étiquette, pas une personne.
 */
function namedGuest(narration) {
  const text = String(narration || "");
  if (!text) return "";
  const NAME_RE = /^[A-ZÀ-ÖØ-Þ][a-zà-öø-ÿ'’-]{2,}$/;
  const sentences = text.split(/(?<=[.!?…])\s+/);
  let firstWord = "";
  for (const sentence of sentences) {
    const words = sentence.split(/[^A-Za-zÀ-ÖØ-Þà-öø-ÿ'’-]+/).filter(Boolean);
    for (let i = 0; i < words.length; i++) {
      const w = words[i];
      if (!NAME_RE.test(w)) continue;
      if (NAME_STOP.has(w.toLowerCase())) continue;
      if (i > 0) return w;
      if (!firstWord) firstWord = w;
    }
  }
  return firstWord;
}

/** Le rôle secondaire nommé dans la scène, ou "" si elle ne parle que du héros. */
export function sceneGuest(scene) {
  if (!scene) return "";
  const cached = GUEST_CACHE.get(scene);
  if (cached !== undefined) return cached;
  const hay = `${scene.narration || ""} ${scene.text || ""}`.toLowerCase();
  let best = "";
  for (const rule of GUEST_RULES) {
    for (const w of rule.words) {
      const re = new RegExp(`(^|[^a-zà-ÿ])${w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}([^a-zà-ÿ]|$)`, "g");
      if (re.test(hay)) {
        best = rule.role;
        break;
      }
    }
    if (best) break;
  }
  // les rôles génériques passent devant ; un prénom seul suffit aussi, avec
  // une clé par prénom pour que le personnage garde la même apparence
  if (!best) {
    const name = namedGuest(scene.narration);
    if (name) best = "nom:" + name.toLowerCase();
  }
  GUEST_CACHE.set(scene, best);
  return best;
}

/* ------------------------------------------------------------------------
   L'objet précis nommé par la scène. « Il note chaque plaque dans son carnet
   rouge » : le carnet doit être à l'image, pas seulement raconté. Chaque
   scène qui nomme un objet le fait donc entrer en scène et reçoit un plan
   dessus (voir planShotAt).
   ------------------------------------------------------------------------ */

const OBJECT_RULES = [
  { emoji: "\u{1F4D5}", words: ["carnet", "cahier", "bloc-notes", "bloc notes", "calepin", "notebook"] },
  { emoji: "\u{1F4F7}", words: ["appareil photo", "appareil-photo", "photo", "photos", "photographie", "photographies", "polaroid", "camera"] },
  { emoji: "\u{1F4EE}", words: ["bo\u00eete aux lettres", "boite aux lettres", "bo\u00eete \u00e0 lettres", "boite a lettres", "mailbox"] },
  { emoji: "\u{1FAA7}", words: ["panneau", "panneaux", "plaque", "plaques", "\u00e9criteau", "ecriteau", "pancarte", "affiche"] },
  { emoji: "\u270F\uFE0F", words: ["crayon", "crayons", "stylo", "stylos", "plume", "bic", "pencil", "pen"] },
  { emoji: "\u2709\uFE0F", words: ["lettre", "lettres", "enveloppe", "enveloppes", "courrier", "letter", "letters", "envelope"] },
  { emoji: "\u{1FA9E}", words: ["miroir", "miroirs", "mirror"] },
  { emoji: "\u{1F4F1}", words: ["t\u00e9l\u00e9phone", "telephone", "portable", "smartphone", "phone"] },
  { emoji: "\u{1F511}", words: ["cl\u00e9", "cl\u00e9s", "clef", "clefs", "key", "keys"] },
  // les objets que les histoires nomment vraiment : chacun a son modèle en blocs
  // (la valise a sa propre règle AVANT le sac, sinon « valise » sortait en sac)
  { emoji: "\u{1F9F3}", words: ["valise", "valises", "suitcase"] },
  { emoji: "\u{1F392}", words: ["sac \u00e0 dos", "sac a dos", "cartable", "backpack", "sac"] },
  { emoji: "\u2602\uFE0F", words: ["parapluie", "parapluies", "umbrella"] },
  { emoji: "\u{1F9E6}", words: ["chaussette", "chaussettes", "sock", "socks"] },
  { emoji: "\u{1FA81}", words: ["cerf-volant", "cerfs-volants", "cerf volant", "kite"] },
  { emoji: "\u{1F58D}\uFE0F", words: ["craie", "craies", "chalk"] },
  { emoji: "\u{1F3F7}\uFE0F", words: ["\u00e9tiquette", "etiquette", "\u00e9tiquettes", "etiquettes", "label"] },
  { emoji: "\u{1F3A9}", words: ["chapeau", "chapeaux", "hat"] },
  { emoji: "\u{1F4B0}", words: ["argent", "billets", "portefeuille", "money", "wallet"] },
  // les objets du quotidien d'une histoire de ville : le pain, la chaussure,
  // le four, l'étiquette. Sans eux, la scène montrait l'objet du lieu.
  { emoji: "\u{1F956}", words: ["baguette", "baguettes", "pain", "pains", "brioche", "brioches", "croissant", "croissants"] },
  { emoji: "\u{1F413}", words: ["coq", "coqs", "poule", "poules", "rooster"] },
  { emoji: "\u{1F34A}", words: ["orange", "oranges"] },
  { emoji: "\u{1F45F}", words: ["chaussure", "chaussures", "basket", "baskets", "soulier", "souliers", "semelle", "semelles", "lacet", "lacets", "botte", "bottes"] },
  { emoji: "\u{1F525}", words: ["four", "fours", "fourneau", "grille-pain"] },
  { emoji: "\u{1F3F7}", words: ["\u00e9tiquette", "\u00e9tiquettes", "etiquette", "etiquettes", "label"] },
  { emoji: "\u{1F382}", words: ["g\u00e2teau", "gateau", "g\u00e2teaux", "gateaux", "cake"] },
  { emoji: "\u{1F381}", words: ["cadeau", "cadeaux", "gift"] },
  { emoji: "\u{1F4BB}", words: ["ordinateur", "laptop", "computer"] },
  { emoji: "\u26BD", words: ["ballon", "football", "ball"] },
  // Série 32 : le ticket doré de l'histoire a sa propre règle AVANT le reçu :
  // « ticket » ne doit plus sortir en 🧾 (reçu) mais en 🎟️ (modèle ticket doré).
  { emoji: "\u{1F39F}\uFE0F", words: ["ticket", "tickets"] },
  { emoji: "\u{1F9FE}", words: ["reçu", "recu", "reçus", "recus", "facture", "factures", "receipt"] },
  { emoji: "\u{1F5A8}\uFE0F", words: ["imprimante", "imprimantes", "photocopieur", "photocopieuse", "printer"] },
  { emoji: "\u{1F944}", words: ["cuillère", "cuillere", "cuillères", "cuilleres", "fourchette", "spoon"] },
  { emoji: "\u{1F52A}", words: ["couteau", "knife"] },
  { emoji: "\u{1F37E}", words: ["bouteille", "bouteilles", "bottle"] },
  { emoji: "\u2615", words: ["tasse", "tasses", "mug", "cup"] },
];

const OBJECT_CACHE = new WeakMap();

/** L'emoji de l'objet que la scène nomme, ou "" si elle ne nomme rien de précis. */
export function sceneProp(scene) {
  if (!scene) return "";
  const cached = OBJECT_CACHE.get(scene);
  if (cached !== undefined) return cached;
  const narration = String(scene.narration || "").toLowerCase();
  const label = String(scene.text || "").toLowerCase();
  let best = "";
  let bestScore = 0;
  let bestAt = Infinity;
  for (const rule of OBJECT_RULES) {
    let score = 0;
    let at = Infinity;
    for (const w of rule.words) {
      const re = new RegExp(`(^|[^a-z\u00e0-\u00ff])${w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}([^a-z\u00e0-\u00ff]|$)`, "g");
      const inNar = (narration.match(re) || []).length;
      const inLabel = (label.match(re) || []).length;
      // le texte affiché à l'écran nomme le sujet de la scène : il pèse double
      score += inNar + inLabel * 2;
      const pos = label.search(re);
      if (pos >= 0) at = Math.min(at, pos);
      else if (inNar) at = Math.min(at, narration.search(re));
    }
    if (score > bestScore || (score > 0 && score === bestScore && at < bestAt)) {
      bestScore = score;
      bestAt = at;
      best = rule.emoji;
    }
  }
  OBJECT_CACHE.set(scene, best);
  return best;
}

/* Un décor fermé : la caméra reste dans la pièce, la lumière intérieure
   reste allumée la nuit, les angles aériens sont interdits. */
const INDOOR_SETS = new Set([
  "bedroom", "hallway", "kitchen", "classroom", "bathroom", "office", "shop", "bakery",
  "restaurant", "library", "gym", "hospital", "elevator", "cinema", "pool", "museum",
  "townhall", "landing", "attic", "laundry", "garage", "postoffice", "basement", "workshop",
  // le bus est un hall fermé : plafond à 8 m, on ne le filme pas du ciel
  "stairs", "pharmacy", "bus",
]);

export function altSetsFor(id) {
  return ALT_BY_SET[id] || [];
}

export function isIndoorSet(id) {
  return INDOOR_SETS.has(String(id || ""));
}

/* Une scène qui ne nomme aucun objet mais qui a un emoji montre quand même un
   objet du lieu : un ticket au cinéma, un maillot à la piscine, une clé sur le
   palier. L'emoji de la scène ne sert donc plus de cube gris. */
const SET_OBJECT = {
  cinema: "🎟",
  pool: "🥽",
  museum: "🖼",
  townhall: "📜",

  attic: "🧳",
  laundry: "🧦",
  garage: "🔧",
  park: "⚽",
  cour_ecole: "⚽",
  // La rue et le palier n'ont pas d'objet à eux : avant, une clé jaune
  // apparaissait sur le trottoir alors que le plan parlait d'une lettre.
  street: "",
  shopfront: "",
  classroom: "✏",
  library: "📕",
  kitchen: "🥄",
  bakery: "🥖",
  office: "💻",
  hospital: "🏥",
  gym: "⚽",
  bedroom: "🕯",
  hallway: "✉",
  elevator: "🎒",
  restaurant: "🥄",
  shop: "🏷",
  bathroom: "🪞",
  postoffice: "✉",
  stairs: "🪜",
  pharmacy: "💊",
  station: "🧳",
  market: "🏷",
  rooftop: "🪁",
  basement: "🔦",
  workshop: "🔧",
  forest: "🌙",
  bus: "🎒",
};

/** L'objet à montrer quand la scène ne nomme rien : celui du lieu. */
/**
 * Le décor d'une scène d'après le lieu DÉCLARÉ par le plan.
 *
 * Règle : un lieu déclaré et connu du moteur donne exactement ce décor, sans
 * plafond ni remplacement par un voisin. Un lieu inconnu prend un décor de la
 * même famille (rue pour l'extérieur, couloir pour l'intérieur) et le rapport
 * reçoit un avertissement. Jamais un décor tiré au hasard.
 */
export function decorPourScene(scene) {
  const declare = String(scene?.lieu || "").trim().toLowerCase();
  if (!declare) return { id: "", declare: "", repli: false, avertissement: "" };
  const id = resolveLieu(declare);
  if (id) return { id, declare, repli: false, avertissement: "" };
  const dehors = /rue|place|parc|jardin|cour|toit|terrasse|quai|foret|bois|pont|trottoir|ville|marche|port|plage|champ|hangar|entrepot|parking|quai/.test(declare);
  const famille = dehors ? "street" : "hallway";
  return { id: famille, declare, repli: true, avertissement: `Décor « ${declare} » inconnu du moteur : repli ${famille}.` };
}

/** Identifiant du catalogue serveur (`server/catalogue.ts`) → emoji du modèle 3D. */
export const OBJET_EMOJI = {
  gateau: "\u{1F382}",
  lettre: "\u2709\uFE0F",
  sac: "\u{1F392}",
  tasse: "\u2615",
  ballon: "\u26BD",
  cle: "\u{1F511}",
  appareil_photo: "\u{1F4F7}",
  telephone: "\u{1F4F1}",
  carnet: "\u{1F4D5}",
  crayon: "\u270F\uFE0F",
  panneau: "\u{1FAA7}",
  boite_aux_lettres: "\u{1F4EE}",
  miroir: "\u{1FA9E}",
  valise: "\u{1F9F3}",
  parapluie: "\u2602\uFE0F",
  chaussette: "\u{1F9E6}",
  cerf_volant: "\u{1FA81}",
  craie: "\u{1F58D}\uFE0F",
  etiquette: "\u{1F3F7}\uFE0F",
  chapeau: "\u{1F3A9}",
  argent: "\u{1F4B0}",
  baguette: "\u{1F956}",
  coq: "\u{1F413}",
  chaussure: "\u{1F45F}",
  four: "\u{1F525}",
  cadeau: "\u{1F381}",
  ordinateur: "\u{1F4BB}",
  recu: "\u{1F9FE}",
  imprimante: "\u{1F5A8}\uFE0F",
  cuillere: "\u{1F944}",
  couteau: "\u{1F52A}",
  bouteille: "\u{1F37E}",
  velo: "\u{1F6B2}",
  barriere: "\u26D4",
  porte: "\u{1F6AA}",
  chaise: "\u{1FA91}",
  maison: "\u{1F3E0}",
  bougie: "\u{1F56F}\uFE0F",
  lampe_torche: "\u{1F526}",
  feu: "\u{1F6A6}",
  ticket: "\u{1F39F}\uFE0F",
  tableau: "\u{1F5BC}\uFE0F",
  parchemin: "\u{1F4DC}",
  outil: "\u{1F527}",
};

export function emojiObjet(id) {
  return OBJET_EMOJI[String(id || "").trim().toLowerCase()] || "";
}

export function objectForSet(id) {
  return SET_OBJECT[String(id || "")] || "";
}

export const SET_LABEL = {
  shopfront: "Rue · devanture",
  bedroom: "Chambre",
  hallway: "Couloir",
  kitchen: "Cuisine",
  street: "Rue",
  classroom: "Salle de classe",
  bathroom: "Salle de bain",
  forest: "Forêt",
  elevator: "Ascenseur",
  bakery: "Boulangerie",
  shop: "Magasin",
  restaurant: "Restaurant",
  hospital: "Hôpital",
  office: "Bureau",
  park: "Parc",
  cour_ecole: "Cour d'école",
  bus: "Bus",
  library: "Bibliothèque",
  gym: "Salle de sport",
  cinema: "Cinéma",
  pool: "Piscine",
  museum: "Musée",
  townhall: "Mairie",
  landing: "Palier",
  attic: "Grenier",
  laundry: "Laverie",
  garage: "Garage",
  postoffice: "Bureau de poste",
  stairs: "Cage d'escalier",
  pharmacy: "Pharmacie",
  station: "Gare",
  market: "Marché",
  rooftop: "Toit",
  basement: "Sous-sol",
  workshop: "Atelier",
};

/* ======================================================================
   Lieux déclarés par le plan
   ====================================================================== */

/**
 * Tous les décors que le moteur sait construire (clés de SET_BUILDERS de
 * scene3d.js, plus la devanture « shopfront »). C'est la liste que le plan a
 * le droit de choisir : un identifiant hors de cette liste retombe sur
 * l'ancienne heuristique.
 */
export const SET_IDS = [
  "street",
  "shopfront",
  "bakery",
  "shop",
  "workshop",
  "garage",
  "market",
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
  "bus",
  "restaurant",
  "pharmacy",
  "hospital",
  "pool",
  "gym",
  "cinema",
  "museum",
  "park",
  "forest",
  "rooftop",
  "basement",
  "attic",
  "laundry",
  "cour_ecole",
];

/** Les mots français d'un lieu, rangés par décor réel du moteur. */
export const LIEU_ALIAS = {
  workshop: ["atelier", "etabli", "reparation", "bricolage", "garage de reparation"],
  shop: ["boutique", "vitrine", "magasin", "commerce", "epicerie"],
  street: ["rue", "cour", "porche", "barrieres", "barriere", "place", "trottoir", "quartier", "devanture"],
  landing: ["palier", "etage", "couloir d'immeuble"],
  bakery: ["boulangerie", "pain", "baguette"],
  townhall: ["mairie", "municipalite", "hotel de ville"],
  garage: ["garage", "voiture", "parking"],
  market: ["marche", "etal", "etals", "primeur"],
  station: ["gare", "quai", "train"],
  kitchen: ["cuisine"],
  bedroom: ["chambre", "maison", "appartement"],
  hallway: ["couloir"],
  classroom: ["ecole", "classe", "salle de classe"],
  library: ["bibliotheque", "livres"],
  office: ["bureau"],
  hospital: ["hopital", "clinique"],
  pool: ["piscine"],
  museum: ["musee"],
  cinema: ["cinema"],
  gym: ["salle de sport", "gymnase"],
  restaurant: ["restaurant", "cafe", "brasserie"],
  bus: ["bus"],
  elevator: ["ascenseur"],
  bathroom: ["salle de bain", "salle d'eau"],
  park: ["parc", "jardin"],
  forest: ["foret", "bois"],
  rooftop: ["toit", "terrasse"],
  basement: ["cave", "sous-sol"],
  attic: ["grenier"],
  laundry: ["laverie"],
  pharmacy: ["pharmacie"],
  postoffice: ["poste", "bureau de poste"],
  stairs: ["escalier", "cage d'escalier"],
  cour_ecole: ["cour d'ecole", "cour ecole", "cour de recre", "preau"],
};

/** Normalise un mot de lieu et renvoie l'identifiant réel du décor, ou "". */
export function resolveLieu(name) {
  const key = String(name || "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9' -]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (!key) return "";
  // un identifiant déjà valide passe tel quel
  if (SET_IDS.includes(key)) return key;
  // Correspondance exacte d'abord : « cour ecole » ne doit pas tomber sur
  // l'alias générique « cour » de la rue avant son propre décor.
  for (const [id, words] of Object.entries(LIEU_ALIAS)) {
    if (words.includes(key)) return id;
  }
  for (const [id, words] of Object.entries(LIEU_ALIAS)) {
    if (words.some((w) => key.includes(w))) return id;
  }
  return "";
}

/**
 * L'accessoire qui identifie un lieu en un coup d'œil. Seuls des emojis que
 * makeProp sait réellement dessiner : un emoji inconnu sortait un cube gris.
 */
export const LIEU_PROPS = {
  workshop: "🔧",
  shop: "🏷",
  street: "🚦",
  landing: "🚪",
  bakery: "🥖",
  townhall: "📜",
  garage: "🔧",
  market: "🏷",
  station: "🧳",
};

/**
 * La liste courte donnée au scénariste : un identifiant réel et son libellé
 * français. Source unique, pour que le plan ne choisisse jamais un décor que
 * le moteur ne sait pas construire.
 */
export const LIEUX_POUR_LE_PLAN = [
  { id: "street", fr: "la rue" },
  { id: "workshop", fr: "l'atelier" },
  { id: "shop", fr: "le magasin (vitrine)" },
  { id: "bakery", fr: "la boulangerie" },
  { id: "townhall", fr: "la mairie" },
  { id: "landing", fr: "le palier" },
  { id: "kitchen", fr: "la cuisine" },
  { id: "bedroom", fr: "la chambre" },
  { id: "classroom", fr: "l'école" },
  { id: "market", fr: "le marché" },
  { id: "park", fr: "le parc" },
  { id: "station", fr: "la gare" },
];
/* ======================================================================
   Bornes des pièces fermées et repères de l'ascenseur
   ====================================================================== */

const PIECE_ELEVATOR = {
  // Cabine de théâtre : le mur de devant est absent. La caméra se place dans
  // l'ouverture (z ~5,72), dans les bornes de la pièce prolongées jusqu'à
  // 6,35 ; elle voit les trois autres murs, la porte et l'afficheur.
  ferme: true, enclos: "elevator",
  x0: -2.05, x1: 2.05, z0: -2.08, z1: 6.35, y0: 0.1, y1: 5.15,
  camZ: 5.72, camY: 1.55, fov: 38, fovSerre: 38, marge: 0.1,
};
const PIECE_HALLWAY = {
  ferme: true, enclos: "hallway",
  x0: -2.95, x1: 2.95, z0: -6.15, z1: 9.6, y0: 0.1, y1: 8.35,
  // Série 19 : fov 40, hauteur de poitrine (2,1 pour un personnage de 3,66),
  // caméra à 9,2 m : corps entier, tête ≤ 45 % de la largeur, axe ≈ 2°.
  camZ: 9.2, camY: 2.1, fov: 40, fovSerre: 40, marge: 0.3,
};
const PIECE_STANDARD = {
  ferme: true, enclos: "standard",
  x0: -5.95, x1: 5.95, z0: -5.95, z1: 11.85, y0: 0.1, y1: 8.95,
  camZ: 9.4, camY: 2.1, fov: 40, fovSerre: 40, marge: 0.35,
};

/** Boîte intérieure d'un décor : la caméra ne doit jamais en sortir. */
export function bornesPiece(id) {
  const key = String(id || "");
  if (key === "elevator") return PIECE_ELEVATOR;
  if (key === "hallway") return PIECE_HALLWAY;
  if (isIndoorSet(key) && key !== "bus") return PIECE_STANDARD;
  return { ferme: false, enclos: "none" };
}

/** La caméra (x, y, z) est-elle dans la pièce, marge gardée ? */
export function cameraDansPiece(id, pos, marge) {
  const b = bornesPiece(id);
  if (!b.ferme) return true;
  const m = marge == null ? b.marge : marge;
  const [x, y, z] = pos || [];
  return (
    Number.isFinite(x) && Number.isFinite(y) && Number.isFinite(z) &&
    x >= b.x0 + m && x <= b.x1 - m &&
    y >= b.y0 && y <= b.y1 - 0.1 &&
    z >= b.z0 + m && z <= b.z1 - m
  );
}

/** Étage affiché, scène par scène (l'afficheur garde l'étage jusqu'au suivant). */
export function etagesParScene(scenes) {
  let etage = 1;
  const MOTS = { premier: 1, deuxieme: 2, troisieme: 3, quatrieme: 4, cinquieme: 5, sixieme: 6 };
  return (Array.isArray(scenes) ? scenes : []).map((sc) => {
    const t = String(sc?.narration || sc?.text || "")
      .toLowerCase()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "");
    const m = t.match(/(premier|deuxieme|troisieme|quatrieme|cinquieme|sixieme)\s+etage/) ||
      t.match(/\bau\s+(premier|deuxieme|troisieme|quatrieme|cinquieme|sixieme)\b/);
    if (m) etage = MOTS[m[1]] || etage;
    return etage;
  });
}

/** Les portes de la cabine s'ouvrent-elles dans cette scène ? */
export function porteCabineOuverte(scene) {
  const t = String(scene?.narration || scene?.text || "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
  return /porte[^.]{0,12}s'?ouvre|s'ouvre sur|ouvre la porte/.test(t);
}

/** Le lieu désigné par les mots du script (ascenseur, cabine, étage, porte). */
export function lieuDesMots(texte) {
  return namedSet({ narration: String(texte || "") });
}
