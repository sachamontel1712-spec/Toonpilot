/**
 * Catalogue fermé des objets et des décors que le moteur 3D sait réellement
 * dessiner. Le plan choisit un identifiant dans ces listes ; un lieu ou un
 * objet hors catalogue est refusé avec un avertissement et une réécriture
 * ciblée (jamais accepté en silence).
 */
import { SET_IDS_SERVER, resolveDecor } from "./decors";

export type ObjetCatalogue = {
  id: string;
  emoji: string;
  motsCles: string[];
  rendu: string;
  /** États graphiques réellement codés (aucun pour l'instant). */
  etats: string[];
};

/**
 * Chaque entrée a un modèle 3D dans `web/js/scene3d.js` (`makeProp`) et une
 * entrée dans `OBJECT_RULES` (`web/js/sets.js`), sauf `tasse` ajoutée en
 * série 23 avec son modèle bleu.
 */
export const OBJETS_CATALOGUE: ObjetCatalogue[] = [
  { id: "gateau", emoji: "🎂", motsCles: ["gâteau", "gateau", "gâteaux", "gateaux", "cake"], rendu: "gâteau d'anniversaire rose/crème en blocs (4 cerises, 2 bougies)", etats: [] },
  { id: "lettre", emoji: "✉️", motsCles: ["lettre", "lettres", "enveloppe", "enveloppes", "courrier"], rendu: "enveloppe crème en 3D (rabat, timbre rouge)", etats: [] },
  { id: "sac", emoji: "🎒", motsCles: ["sac", "sac à dos", "sac a dos", "cartable"], rendu: "sac à dos orange en blocs (poche avant, deux bretelles)", etats: [] },
  { id: "tasse", emoji: "☕", motsCles: ["tasse", "tasses", "mug"], rendu: "tasse bleue 3D (anse, soucoupe blanche, café)", etats: [] },
  { id: "ballon", emoji: "⚽", motsCles: ["ballon", "ballons", "ball", "football"], rendu: "ballon sphérique rouge à panneaux crème (couleur fixe, pas de choix de couleur)", etats: [] },
  { id: "cle", emoji: "🔑", motsCles: ["clé", "cle", "clés", "cles", "clef", "clefs"], rendu: "clé dorée en blocs (anneau, tige, panneton)", etats: [] },
  { id: "appareil_photo", emoji: "📷", motsCles: ["appareil photo", "appareil-photo", "photo", "photos", "photographie", "polaroid"], rendu: "appareil photo en blocs (boîtier, objectif, déclencheur jaune)", etats: [] },
  { id: "telephone", emoji: "📱", motsCles: ["téléphone", "telephone", "portable", "smartphone", "phone"], rendu: "téléphone en blocs (écran bleu clair, bouton)", etats: [] },
  { id: "carnet", emoji: "📕", motsCles: ["carnet", "cahier", "bloc-notes", "calepin", "notebook"], rendu: "carnet rouge en blocs (pages, lignes)", etats: [] },
  { id: "crayon", emoji: "✏️", motsCles: ["crayon", "crayons", "stylo", "stylos", "plume", "bic"], rendu: "crayon jaune en blocs (pointe bois, gomme rose)", etats: [] },
  { id: "panneau", emoji: "🪧", motsCles: ["panneau", "panneaux", "plaque", "plaques", "écriteau", "ecriteau", "pancarte", "affiche"], rendu: "panneau de rue vert sur poteau en blocs", etats: [] },
  { id: "boite_aux_lettres", emoji: "📮", motsCles: ["boîte aux lettres", "boite aux lettres", "boite a lettres", "mailbox"], rendu: "boîte aux lettres bleue sur poteau en blocs", etats: [] },
  { id: "miroir", emoji: "🪞", motsCles: ["miroir", "miroirs", "mirror"], rendu: "miroir encadré en blocs (verre translucide)", etats: [] },
  { id: "valise", emoji: "🧳", motsCles: ["valise", "valises", "suitcase"], rendu: "valise brune en blocs (poignée, coins dorés)", etats: [] },
  { id: "parapluie", emoji: "☂️", motsCles: ["parapluie", "parapluies", "umbrella"], rendu: "parapluie en blocs (manche, toile)", etats: [] },
  { id: "chaussette", emoji: "🧦", motsCles: ["chaussette", "chaussettes", "sock", "socks"], rendu: "chaussette en blocs", etats: [] },
  { id: "cerf_volant", emoji: "🪁", motsCles: ["cerf-volant", "cerfs-volants", "cerf volant", "kite"], rendu: "cerf-volant en blocs (toile, queue)", etats: [] },
  { id: "craie", emoji: "🖍️", motsCles: ["craie", "craies", "chalk"], rendu: "craie en blocs", etats: [] },
  { id: "etiquette", emoji: "🏷️", motsCles: ["étiquette", "etiquette", "étiquettes", "etiquettes", "label"], rendu: "étiquette en blocs", etats: [] },
  { id: "chapeau", emoji: "🎩", motsCles: ["chapeau", "chapeaux", "hat"], rendu: "chapeau sombre à ruban rouge en blocs", etats: [] },
  { id: "argent", emoji: "💰", motsCles: ["argent", "billets", "portefeuille", "money", "wallet"], rendu: "liasse de billets verts en blocs", etats: [] },
  { id: "baguette", emoji: "🥖", motsCles: ["baguette", "baguettes", "pain", "pains", "brioche", "croissant"], rendu: "baguette dorée en blocs (entailles)", etats: [] },
  { id: "orange", emoji: "🍊", motsCles: ["orange", "oranges", "mandarine", "clémentine"], rendu: "orange ronde orange vif avec feuille verte (sphère en blocs)", etats: [] },
  { id: "chaussure", emoji: "👟", motsCles: ["chaussure", "chaussures", "basket", "baskets", "soulier", "semelle", "lacet"], rendu: "chaussure bleue en blocs (semelle blanche, lacets jaunes)", etats: [] },
  { id: "four", emoji: "🔥", motsCles: ["four", "fours", "fourneau", "grille-pain"], rendu: "four de boulanger en blocs (porte vitrée, lueur orangée)", etats: [] },
  { id: "cadeau", emoji: "🎁", motsCles: ["cadeau", "cadeaux", "gift"], rendu: "cadeau rouge à ruban jaune en blocs", etats: [] },
  { id: "ordinateur", emoji: "💻", motsCles: ["ordinateur", "laptop", "computer"], rendu: "ordinateur portable gris en blocs (écran bleu)", etats: [] },
  { id: "recu", emoji: "🧾", motsCles: ["reçu", "recu", "reçus", "facture", "factures"], rendu: "reçu en papier en blocs", etats: [] },
  { id: "imprimante", emoji: "🖨️", motsCles: ["imprimante", "imprimantes", "photocopieur", "printer"], rendu: "imprimante sombre en blocs (feuille qui sort)", etats: [] },
  { id: "cuillere", emoji: "🥄", motsCles: ["cuillère", "cuillere", "cuillères", "cuilleres", "fourchette", "spoon"], rendu: "cuillère métallique en blocs (manche, cuiller)", etats: [] },
  { id: "couteau", emoji: "🔪", motsCles: ["couteau", "knife"], rendu: "couteau en blocs (lame grise, manche brun)", etats: [] },
  { id: "bouteille", emoji: "🍾", motsCles: ["bouteille", "bouteilles", "bottle"], rendu: "bouteille en blocs", etats: [] },
  // Modèles 3D présents dans makeProp et utilisables par le plan.
  { id: "velo", emoji: "🚲", motsCles: ["vélo", "velo", "bicyclette"], rendu: "vélo rouge en blocs (roues, cadre, guidon, selle)", etats: [] },
  { id: "barriere", emoji: "⛔", motsCles: ["barrière", "barriere"], rendu: "barrière à barre rayée rouge et blanc en blocs", etats: [] },
  { id: "porte", emoji: "🚪", motsCles: ["porte"], rendu: "porte brune en blocs (poignée dorée)", etats: [] },
  { id: "chaise", emoji: "🪑", motsCles: ["chaise", "fauteuil"], rendu: "chaise en bois en blocs", etats: [] },
  { id: "maison", emoji: "🏠", motsCles: ["maison"], rendu: "petite maison beige à toit rouge en blocs", etats: [] },
  { id: "bougie", emoji: "🕯️", motsCles: ["bougie", "bougies"], rendu: "bougie en blocs", etats: [] },
  { id: "lampe_torche", emoji: "🔦", motsCles: ["lampe torche", "torche"], rendu: "lampe torche en blocs", etats: [] },
  { id: "feu", emoji: "🚦", motsCles: ["feu", "feux"], rendu: "feu tricolore en blocs", etats: [] },
  { id: "ticket", emoji: "🎟️", motsCles: ["ticket", "billet"], rendu: "ticket doré en blocs (bord doré, lignes crème, sceau rouge)", etats: ["tombe"] },
  { id: "tableau", emoji: "🖼️", motsCles: ["tableau", "cadre"], rendu: "tableau encadré en blocs", etats: [] },
  { id: "parchemin", emoji: "📜", motsCles: ["parchemin", "rouleau"], rendu: "parchemin en rouleau avec sceau rouge", etats: [] },
  { id: "outil", emoji: "🔧", motsCles: ["outil", "clé plate", "cle plate"], rendu: "clé plate métallique en blocs", etats: [] },
];

export const OBJET_IDS_SERVER: string[] = OBJETS_CATALOGUE.map((o) => o.id);

function norm(s: any): string {
  return String(s || "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

const OBJET_INDEX = new Map<string, string>();
for (const o of OBJETS_CATALOGUE) {
  OBJET_INDEX.set(norm(o.id), o.id);
  OBJET_INDEX.set(norm(o.id.replace(/_/g, " ")), o.id);
  for (const mot of o.motsCles) OBJET_INDEX.set(norm(mot), o.id);
  for (const c of [...String(o.emoji || "")]) {
    if (c && c !== "\uFE0F") OBJET_INDEX.set(norm(o.emoji), o.id);
  }
}

/** Identifiant du catalogue pour un objet écrit par le modèle, ou "". */
export function resoudreObjetCatalogue(raw: any): string {
  const brut = String(raw || "").trim();
  if (!brut) return "";
  const direct = OBJET_INDEX.get(norm(brut));
  if (direct) return direct;
  // emoji exact (sans variante de sélection)
  const sans = brut.replace(/\uFE0F/g, "").trim();
  for (const o of OBJETS_CATALOGUE) {
    if (o.emoji.replace(/\uFE0F/g, "") === sans) return o.id;
  }
  return "";
}

export function estObjetCatalogue(raw: any): boolean {
  return !!resoudreObjetCatalogue(raw);
}

/**
 * Alias français exacts d'un décor (mêmes mots que `LIEU_ALIAS` dans
 * `web/js/sets.js`). On accepte un alias exact, jamais une expression
 * approximative comme « cour d'école » qui n'a pas de décor.
 */
const ALIAS_DECORS: Record<string, string[]> = {
  workshop: ["atelier", "etabli", "reparation", "bricolage", "garage de reparation"],
  shop: ["boutique", "vitrine", "magasin", "commerce", "epicerie"],
  street: ["rue", "cour", "porche", "barriere", "place", "trottoir", "quartier", "devanture"],
  landing: ["palier", "etage", "couloir d'immeuble"],
  bakery: ["boulangerie", "pain", "baguette"],
  townhall: ["mairie", "municipalite", "hotel de ville"],
  garage: ["garage", "voiture", "parking"],
  market: ["marche", "etal", "primeur"],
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
  // décor ajouté en série 23 (présent seulement quand SET_IDS le contient)
  cour_ecole: ["cour d'ecole", "cour ecole", "cour de recre", "preau"],
};

/** Identifiant du décor pour un lieu écrit par le modèle, ou "". */
export function resoudreDecorCatalogue(raw: any): string {
  const brut = String(raw || "").trim();
  if (!brut) return "";
  const t = norm(brut);
  if (SET_IDS_SERVER.includes(t)) return t;
  for (const [id, alias] of Object.entries(ALIAS_DECORS)) {
    if (!SET_IDS_SERVER.includes(id)) continue;
    if (alias.some((a) => norm(a) === t)) return id;
  }
  return "";
}

export function estDecorCatalogue(raw: any): boolean {
  return !!resoudreDecorCatalogue(raw);
}

/** Liste fermée pour le prompt du plan : identifiants seuls (les mots-clés
 *  français d'un objet ne doivent pas entrer dans le prompt d'une autre
 *  histoire : test « le sujet ne fuit pas »). */
export function objetsPrompt(): string {
  return OBJETS_CATALOGUE.map((o) => o.id).join(", ");
}

function premierJson(raw: string): any {
  const t = String(raw || "").replace(/```[a-z]*/g, "");
  const debut = t.indexOf("{");
  const fin = t.lastIndexOf("}");
  if (debut < 0 || fin <= debut) throw new Error("réponse sans JSON");
  return JSON.parse(t.slice(debut, fin + 1));
}

export type AvertissementCatalogue = { i: number; message: string };

/**
 * Refuse tout lieu ou objet hors catalogue : un avertissement est gardé et
 * une réécriture ciblée (un appel) demande au modèle de choisir dans la liste.
 * Si la réponse reste hors catalogue, on retombe sur un décor sûr / aucun
 * objet (jamais un objet que le moteur ne sait pas dessiner).
 */
export async function corrigerCataloguePlan(opts: {
  sujet: string;
  objetBrut: any;
  cellules: any[];
  ask: (prompt: string, capMs?: number) => Promise<string>;
}): Promise<{ objetCle: string; lieux: string[]; parScene: AvertissementCatalogue[]; messagesPlan: string[]; appels: number }> {
  const ask = opts.ask;
  let appels = 0;
  const parScene: AvertissementCatalogue[] = [];
  const messagesPlan: string[] = [];
  const cellules = Array.isArray(opts.cellules) ? opts.cellules : [];
  const n = cellules.length;

  // ---- Objet clé ----
  let objetCle = "";
  const objetBrutTxt = String(opts.objetBrut || "").trim();
  let objetHors: string | null = null;
  if (objetBrutTxt) {
    const ok = resoudreObjetCatalogue(objetBrutTxt);
    if (ok) objetCle = ok;
    else objetHors = objetBrutTxt;
  }
  if (objetHors) {
    let corrige = "";
    try {
      appels += 1;
      const raw = await ask(
        [
          "Tu corriges UNIQUEMENT l'objet clé du plan, sans réécrire l'histoire.",
          `SUJET : ${opts.sujet}`,
          `OBJETS DESSINABLES (choisis un identifiant de la liste, rien d'autre) : ${objetsPrompt()}`,
          `OBJET CLÉ HORS CATALOGUE : « ${objetHors} »`,
          "Remplace-le par un identifiant de la liste, le plus proche du sujet. Aucun état d'objet (brûlé, plein, vide, fumée, minuteur) n'est dessiné.",
          'Réponds UNIQUEMENT par un JSON : {"objetCle":"<identifiant de la liste>"}',
        ].join("\n"),
        20_000,
      );
      const rep = premierJson(raw);
      corrige = resoudreObjetCatalogue(rep?.objetCle ?? rep?.objet ?? "");
    } catch {
      corrige = "";
    }
    if (corrige) {
      objetCle = corrige;
      messagesPlan.push(`Objet clé hors catalogue : « ${objetHors} » → corrigé en ${corrige}.`);
    } else {
      objetCle = "";
      messagesPlan.push(`Objet clé hors catalogue : « ${objetHors} » → retiré (aucun objet du moteur).`);
    }
  }

  // ---- Lieux ----
  const lieux: string[] = [];
  const mauvais: { i: number; brut: string }[] = [];
  for (let i = 0; i < n; i++) {
    const cell = cellules[i] || {};
    const brut = String(cell?.lieu || "").trim();
    if (!brut) {
      lieux.push(resolveDecor(""));
      continue;
    }
    const ok = resoudreDecorCatalogue(brut);
    if (ok) {
      lieux.push(ok);
    } else {
      lieux.push(resolveDecor(brut));
      mauvais.push({ i, brut });
    }
  }
  if (mauvais.length) {
    const corriges = new Map<number, string>();
    try {
      appels += 1;
      const raw = await ask(
        [
          "Tu corriges UNIQUEMENT les lieux hors catalogue du plan, sans changer le reste.",
          `SUJET : ${opts.sujet}`,
          `DÉCORS DESSINABLES (choisis un identifiant de la liste, rien d'autre) : ${SET_IDS_SERVER.join(", ")}`,
          "SCÈNES À CORRIGER :",
          ...mauvais.map((m) => `- scène ${m.i + 1} : « ${m.brut} » (hors catalogue)`),
          'Réponds UNIQUEMENT par un JSON : {"scenes":[{"scene":<numéro 1-based>,"lieu":"<identifiant de la liste>"}]}',
        ].join("\n"),
        20_000,
      );
      const rep = premierJson(raw);
      const arr = Array.isArray(rep?.scenes) ? rep.scenes : [];
      for (const entree of arr) {
        const num = Number(entree?.scene ?? entree?.i ?? entree?.index);
        if (!Number.isFinite(num)) continue;
        const idx = num >= 1 && num <= n ? num - 1 : num >= 0 && num < n ? num : -1;
        if (idx < 0) continue;
        if (!mauvais.some((m) => m.i === idx)) continue;
        const val = resoudreDecorCatalogue(entree?.lieu);
        if (val) corriges.set(idx, val);
      }
    } catch {
      // réponse muette : on garde le repli sûr
    }
    for (const m of mauvais) {
      const corr = corriges.get(m.i);
      if (corr) {
        lieux[m.i] = corr;
        parScene.push({ i: m.i, message: `Lieu hors catalogue : « ${m.brut} » (scène ${m.i + 1}) → corrigé en ${corr}.` });
      } else {
        parScene.push({ i: m.i, message: `Lieu hors catalogue : « ${m.brut} » (scène ${m.i + 1}) → repli ${lieux[m.i]}.` });
      }
    }
  }

  return { objetCle, lieux, parScene, messagesPlan, appels };
}
