import { sceneProp, emojiObjet } from "./sets.js";
/**
 * Le pont entre la distribution écrite et les personnages à l'écran.
 *
 * Le scénariste fixe trois personnages : un héros, un secondaire, un élément
 * central (le revenant, ou l'objet). Le moteur 3D, lui, dessinait toujours le
 * même garçon au pull orange et un partenaire générique : le héros du script
 * n'était pas le héros de l'image, et le revenant n'apparaissait jamais.
 *
 * Ce module est pur : aucun DOM, aucune horloge, aucun hasard non déterministe.
 * Il dit, pour une scène, QUI est à l'écran (parmi les trois noms) et À QUOI
 * chacun ressemble (tenue, couleur, coupe, âge, taille). Le rendu n'a plus
 * qu'à obéir.
 */

/** Texte comparable : minuscules, sans accents, espaces simples. */
export function net(texte) {
  return String(texte || "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9' -]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** Un prénom est cité s'il apparaît comme mot entier dans la phrase. */
export function nomCite(narration, nom) {
  const n = net(nom);
  if (!n) return false;
  return new RegExp(`(^|[^a-z0-9])${n.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}([^a-z0-9]|$)`).test(net(narration));
}

/* ------------------------------------------------------------------------
   Lecture du trait écrit dans la distribution
   « Marc, revenant en costume gris » → costume gris, homme, 46 ans.
   ------------------------------------------------------------------------ */

const COULEURS = {
  gris: "#6c7078",
  grise: "#6c7078",
  noir: "#24252b",
  noire: "#24252b",
  blanc: "#eef1f4",
  blanche: "#eef1f4",
  bleu: "#2f6fd0",
  bleue: "#2f6fd0",
  rouge: "#c0392b",
  verte: "#2e8b57",
  vert: "#2e8b57",
  jaune: "#f0c020",
  marron: "#7a5230",
  brune: "#7a5230",
  brun: "#7a5230",
  beige: "#d6c7a8",
  violet: "#7a4fd0",
  violette: "#7a4fd0",
  orange: "#ff6a12",
  rose: "#e078a8",
};

const TEINTS = ["#e8b98f", "#c88f5e", "#a9714a", "#7a4a2c", "#f0cba8", "#d9a074"];
const CHEVEUX = ["#241c1a", "#3a2a22", "#5a3a24", "#8a5a2c", "#c9a06a", "#1a1a20"];

/** Empreinte stable d'un prénom : le même nom donne toujours le même aspect. */
export function empreinte(nom) {
  let h = 7;
  for (const ch of String(nom || "")) h = (h * 31 + ch.charCodeAt(0)) % 100003;
  return h;
}

function teinteDe(trait) {
  for (const mot of net(trait).split(" ")) {
    if (COULEURS[mot]) return COULEURS[mot];
  }
  return "";
}

/* Prénoms usuels des histoires : genre par défaut, avant le choix explicite
   de la distribution. Complété par les pronoms et accords du script. */
export const GENRE_PRENOMS = {
  leo: "m", marc: "m", paul: "m", luc: "m", hugo: "m", nathan: "m", louis: "m", adam: "m", noah: "m",
  tom: "m", sami: "m", malo: "m", rene: "m", henri: "m", max: "m", theo: "m", gabriel: "m", raphael: "m",
  zoe: "f", sara: "f", lila: "f", emma: "f", lea: "f", lina: "f", chloe: "f", clara: "f", alice: "f",
  juliette: "f", manon: "f", ines: "f", rose: "f", louise: "f", jeanne: "f", nina: "f", anna: "f", mia: "f",
  maman: "f", papa: "m", mere: "f", pere: "m", grandmere: "f", grandpere: "m",
};

/**
 * L'aspect d'un personnage de la distribution.
 * Le trait écrit gagne ; ce qu'il ne dit pas vient du prénom (stable).
 */
export function aspectDe(personnage) {
  const nom = personnage?.nom || "";
  const trait = net(personnage?.trait || "");
  const h = empreinte(nom);
  const couleur = teinteDe(trait);
  const age = /enfant|gamin|petit garcon|petite fille/.test(trait)
    ? 9
    : /adolescent|ado|jeune/.test(trait)
      ? 16
      : /vieux|vieil|age|personne agee|grand-pere|grand-mere/.test(trait)
        ? 70
        : 30 + (h % 16);
  const genreDit = personnage?.genre === "m" || personnage?.genre === "f" ? personnage.genre : "";
  const sexe = genreDit
    || (/femme|fille|elle|mere|soeur|dame|mamie|vieille|robe|jupe/.test(trait)
      ? "f"
      : /homme|garcon|il|papa|frere|monsieur|vieil homme|costume/.test(trait)
        ? "m"
        : GENRE_PRENOMS[net(nom).split(" ")[0]]
          || (h % 2 ? "f" : "m"));

  // Vêtement nommé : costume, veste, manteau, pull, chemise, robe.
  const costume = /costume|complet|smoking/.test(trait);
  const cuir = /cuir/.test(trait);
  const manteau = /manteau|veste|blouson|parka/.test(trait);
  const pull = /pull|sweat|gilet|tricot/.test(trait);
  const chemise = /chemise|complet/.test(trait);
  const robe = /robe|jupe/.test(trait);

  let haut = couleur || ["#3f6fb0", "#2e8b57", "#b8564a", "#f0c020", "#7a4fd0"][h % 5];
  let bas = "";
  let coat = "";
  let vest = "";

  if (costume) {
    // costume : veste sombre sur chemise claire, pantalon de la même couleur
    haut = "#eef1f4";
    coat = couleur || "#3a3d46";
    bas = couleur ? shade(couleur, -0.3) : "#33363f";
  } else if (cuir) {
    // veste de cuir : noire ou brune, col net
    vest = couleur || "#2a2320";
    haut = "#4a4f5a";
    bas = "#2b3040";
  } else if (manteau) {
    coat = couleur || "#4a5460";
    haut = "#d8dbe0";
    bas = "#33363f";
  } else if (pull) {
    haut = couleur || "#d97a2b";
    bas = "#2f3a4a";
  } else if (chemise) {
    haut = couleur || "#eef1f4";
    bas = "#33363f";
  } else if (robe) {
    haut = couleur || "#b8564a";
    bas = haut;
  }

  const coiffure = sexe === "f"
    ? ["bob", "long", "bun", "ponytail"][h % 4]
    : ["side", "messy", "buzz", "curly"][h % 4];

  return {
    nom,
    role: personnage?.role || "",
    sex: sexe,
    age,
    cut: coiffure,
    skin: TEINTS[h % TEINTS.length],
    hair: /gris|blanc|blanche|chenu/.test(trait) && !couleur ? "#d9dde4" : CHEVEUX[(h >> 2) % CHEVEUX.length],
    shirt: haut,
    pants: bas,
    coat,
    vest,
    // foulard : un accessoire nommé, porté autour du cou
    scarf: /foulard|echarpe/.test(trait) ? teinteDe(trait.split(/foulard|echarpe/)[1] || "") || "#c0392b" : "",
    // une taille : les personnages ne font pas tous la même hauteur
    height: /grand/.test(trait) ? 1.06 : /petit|court/.test(trait) ? 0.92 : 0.96 + (h % 7) * 0.014,
  };
}

/** Teinte plus sombre, sans dépendre du module 3D. */
export function shade(hex, amount) {
  const n = String(hex || "#808080").replace("#", "");
  const v = n.length === 3 ? n.split("").map((c) => c + c).join("") : n.padEnd(6, "0").slice(0, 6);
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(v.slice(i, i + 2), 16) || 0);
  const f = (c) => Math.max(0, Math.min(255, Math.round(c + 255 * amount)));
  return `#${[f(r), f(g), f(b)].map((c) => c.toString(16).padStart(2, "0")).join("")}`;
}

/* ------------------------------------------------------------------------
   Qui est à l'écran
   ------------------------------------------------------------------------ */

/** Le rôle central est-il un revenant (une personne) ou un objet ? */
export function estRevenant(personnage) {
  const trait = net(personnage?.trait);
  if (!trait) return false;
  // Un objet nommé reste un objet ; une personne n'est un revenant que si son
  // trait le dit. Sinon on bleuirait une voisine vivante.
  if (/lettre|cle|clef|velo|photo|billet|carnet|objet|enveloppe|sac|telephone/.test(trait)) return false;
  return /revenant|fantome|spectre|defunt|revient des morts|mort-vivant|ombre du passe/.test(trait);
}

/** Un revenant dont le script décrit le costume (ex. « costume gris ») garde
 *  ce costume à l'image au lieu du fantôme bleu générique. */
export function costumeRevenantDefini(personnage) {
  return estRevenant(personnage) && !!aspectDe(personnage).coat;
}

/**
 * La distribution d'une scène.
 *
 * present.heros / present.secondaire / present.central valent null quand le
 * personnage n'est pas nommé dans la scène. Aucun personnage nommé : personne
 * à l'écran, sauf ce que la scène déclare (`qui`).
 */
/** Marque de première personne : « je », « j'ai », « moi », « mon », « m'a »… */
export function premierePersonne(texte) {
  const t = net(texte);
  // Série 29 : « mon / ma / mes » ne suffisent plus : « Mon voisin a tenté »
  // n'est pas le narrateur. Seuls je / moi / me / j' / m' marquent la 1re personne.
  return /(^|[^a-z])(je|moi|me)([^a-z]|$)/.test(t) || /(^|[^a-z])j['’]/.test(t) || /(^|[^a-z])m['’]/.test(t);
}

export function castDeScene(scene, distribution) {
  const vide = { heros: null, secondaire: null, central: null };
  if (!distribution) return { ...vide, aucun: true, revenant: false };
  const texte = `${scene?.narration || ""} ${scene?.text || ""}`;
  const qui = net(scene?.qui);
  const nomme = (p) => !!p && nomCite(texte, p.nom);
  const out = { ...vide };
  if (nomme(distribution.heros)) out.heros = distribution.heros;
  // Série 28 : narration à la première personne (« je », « j'ai », « moi »,
  // « mon », « m'a ») → le narrateur est le héros de la scène, même sans
  // répéter son prénom. Série 29 : « j'ai » et « m'a » manquaient (le héros
  // n'était pas la narratrice de « J'ai ramassé chaque orange »).
  if (premierePersonne(texte)) out.heros = out.heros || distribution.heros;
  if (nomme(distribution.secondaire)) out.secondaire = distribution.secondaire;
  if (nomme(distribution.central)) out.central = distribution.central;
  // `qui` : la scène dit elle-même qui agit.
  if (qui === "heros"|| qui === "héros") out.heros = out.heros || distribution.heros;
  if (qui === "secondaire") out.secondaire = out.secondaire || distribution.secondaire;
  if (qui === "revenant" || qui === "central") out.central = out.central || distribution.central;
  if (qui === "tous") {
    out.heros = out.heros || distribution.heros;
    out.secondaire = out.secondaire || distribution.secondaire;
    out.central = out.central || distribution.central;
  }
  // Série 20 : les pronoms désignent aussi les personnages. « Elle tient le
  // gâteau » montre Zoé même si la phrase ne répète pas son prénom ; « Il la
  // regarde » montre Léo et Zoé.
  {
    const bas = net(texte);
    const nomsTous = [distribution.heros, distribution.secondaire, distribution.central].map((p) => p?.nom || "").filter(Boolean);
    const genres = (p) => (p ? genreDe(p, texte, nomsTous) : "");
    // Série 29 : un pronom désigne d'abord le personnage déjà présent dans la
    // scène (nommé ou narrateur) ; sinon l'ordre héros → central → secondaire.
    // Avant, « elle » tombait toujours sur la boulangère (secondaire) même
    // quand la phrase parlait de mamie Odette (centrale).
    const dejaF = ["heros", "central", "secondaire"].find((r) => out[r] && genres(distribution[r]) === "f");
    const dejaM = ["heros", "central", "secondaire"].find((r) => out[r] && genres(distribution[r]) === "m");
    const roleF = dejaF || ["heros", "central", "secondaire"].find((r) => distribution[r] && genres(distribution[r]) === "f");
    const roleM = dejaM || ["heros", "central", "secondaire"].find((r) => distribution[r] && genres(distribution[r]) === "m");
    const ajouteRole = (r) => { if (r && !out[r] && distribution[r]) out[r] = distribution[r]; };
    if (/\belle(s)?\b/.test(bas)) ajouteRole(roleF);
    if (/\bils\b/.test(bas)) { ajouteRole("heros"); ajouteRole("secondaire"); }
    else if (/\bil\b/.test(bas)) ajouteRole(roleM);
    if (/\b(?:il|elle|ils|elles)\s+la\b/.test(bas)) ajouteRole(roleF);
    if (/\b(?:il|elle|ils|elles)\s+(?:le|lui)\b/.test(bas)) ajouteRole(roleM);
  }
  const aucun = !out.heros && !out.secondaire && !out.central;
  return { ...out, aucun, revenant: !!out.central && estRevenant(out.central) };
}

/** Les noms présents, dans l'ordre des rôles. */
export function presents(cast) {
  return [cast?.heros, cast?.secondaire, cast?.central].filter(Boolean);
}

/**
 * Part d'une silhouette (points en pixels, 0..W / 0..H) qui reste dans le
 * cadre : enveloppe convexe des points, découpée au rectangle 0..W × 0..H.
 * Renvoie { ratio (0..1), all, in, hull }. Un personnage à moitié hors champ
 * donne environ 0,5.
 */
export function cadreDe(points, W, H) {
  const pts = (points || []).filter((p) => Number.isFinite(p[0]) && Number.isFinite(p[1]));
  if (pts.length < 3 || !(W > 0) || !(H > 0)) return { ratio: 0, all: 0, in: 0, hull: [] };
  pts.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const croix = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const bas = [];
  for (const q of pts) { while (bas.length >= 2 && croix(bas[bas.length - 2], bas[bas.length - 1], q) <= 0) bas.pop(); bas.push(q); }
  const haut = [];
  for (let i = pts.length - 1; i >= 0; i--) { const q = pts[i]; while (haut.length >= 2 && croix(haut[haut.length - 2], haut[haut.length - 1], q) <= 0) haut.pop(); haut.push(q); }
  const hull = bas.slice(0, -1).concat(haut.slice(0, -1));
  const aireP = (poly) => {
    let s = 0;
    for (let i = 0; i < poly.length; i++) { const a = poly[i], b = poly[(i + 1) % poly.length]; s += a[0] * b[1] - b[0] * a[1]; }
    return Math.abs(s) / 2;
  };
  const dedansCote = (pt, cote) => (cote === 0 ? pt[0] >= 0 : cote === 1 ? pt[0] <= W : cote === 2 ? pt[1] >= 0 : pt[1] <= H);
  const coupe = (poly) => {
    let out = poly;
    for (let cote = 0; cote < 4; cote++) {
      const inp = out;
      out = [];
      for (let i = 0; i < inp.length; i++) {
        const a = inp[i], b = inp[(i + 1) % inp.length];
        const da = dedansCote(a, cote), db = dedansCote(b, cote);
        if (da) out.push(a);
        if (da !== db) {
          const lim = cote < 2 ? (cote === 0 ? 0 : W) : (cote === 2 ? 0 : H);
          const t = cote < 2 ? (lim - a[0]) / (b[0] - a[0]) : (lim - a[1]) / (b[1] - a[1]);
          out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]);
        }
      }
      if (!out.length) return 0;
    }
    return aireP(out);
  };
  const all = aireP(hull), inside = coupe(hull);
  return { ratio: all > 0 ? Math.min(1, inside / all) : 0, all, in: inside, hull };
}

/**
 * Combien de figurants : deux au plus, aucun en intérieur, plus rares la nuit,
 * et jamais quand deux personnages du script occupent déjà le cadre.
 */
export function figurantsDe({ interieur = false, heure = "jour", presents: n = 1 } = {}) {
  if (interieur) return 0;
  if (n >= 2) return 0;
  if (heure === "nuit") return n === 0 ? 1 : 0;
  if (heure === "soir" || heure === "aube") return 1;
  return n === 0 ? 2 : 1;
}
/* ------------------------------------------------------------------------
   Genre, sujet du verbe, objets portés : lus dans le script.
   ------------------------------------------------------------------------ */

function phrasesDe(texte) {
  return String(texte || "").split(/(?<=[.!?…])\s+|\n+/).filter((p) => p.trim());
}

/** Pronoms et accords d'une phrase : "f", "m" ou "". */
function genreDansPhrase(phrase) {
  const t = " " + net(phrase) + " ";
  const f = /\b(elle|elles|une|ravie|surprise|soulagee|fatiguee|convaincue|enervee|emue|prete|assise|desolee|contente|heureuse|silencieuse|petite|grande|belle)\b/.test(t);
  const m = /\b(il|ils|un|ravi|surpris|soulage|fatigue|convaincu|enerve|emu|pret|assis|desole|content|heureux|silencieux|petit|grand|beau)\b/.test(t);
  if (f && !m) return "f";
  if (m && !f) return "m";
  return "";
}

/**
 * Genre d'un personnage : le champ explicite de la distribution d'abord
 * ("m", "f", "neutre"), puis les pronoms et accords du script là où le prénom
 * est cité, puis la liste de prénoms. "neutre" si rien ne tranche.
 */
export function genreDe(personnage, texte = "", autresNoms = []) {
  const g = String(personnage?.genre || "").trim().toLowerCase();
  if (g === "m" || g === "masculin" || g === "homme") return "m";
  if (g === "f" || g === "feminin" || g === "féminin" || g === "femme") return "f";
  if (g === "neutre" || g === "n") return "neutre";
  const nom = String(personnage?.nom || "").trim();
  const trait = net(personnage?.trait || "");
  if (/femme|fille|elle|mere|soeur|dame|mamie|vieille/.test(trait)) return "f";
  if (/homme|garcon|papa|frere|monsieur|vieil homme/.test(trait)) return "m";
  const cle = net(nom).split(" ")[0];
  const ph = phrasesDe(texte);
  const cleNom = net(nom).split(" ")[0];
  for (let i = 0; i < ph.length; i++) {
    if (!nom || !nomCite(ph[i], nom)) continue;
    const basPh = net(ph[i]);
    const at = basPh.indexOf(cleNom);
    const autre = (autresNoms || []).some((n) => {
      const c2 = net(n).split(" ")[0];
      return c2 && c2 !== cleNom && nomCite(ph[i], n);
    });
    if (autre) {
      // plusieurs prénoms dans la phrase : on lit le segment du prénom jusqu'au suivant
      let fin = basPh.length;
      for (const n of autresNoms || []) {
        const c2 = net(n).split(" ")[0];
        if (!c2 || c2 === cleNom) continue;
        const ni = basPh.indexOf(c2, at + 1);
        if (ni > at && ni < fin) fin = ni;
      }
      const g1 = genreDansPhrase(at >= 0 ? basPh.slice(at, fin) : basPh);
      if (g1) return g1;
      continue;
    }
    const apres = at >= 0 ? basPh.slice(at) : basPh;
    const g1 = genreDansPhrase(apres);
    if (g1) return g1;
    if (i + 1 < ph.length && /^(il|elle|ils|elles)\b/i.test(ph[i + 1].trim())) {
      const g2 = genreDansPhrase(ph[i + 1]);
      if (g2) return g2;
    }
  }
  if (cle && GENRE_PRENOMS[cle]) return GENRE_PRENOMS[cle];
  const h = empreinte(nom);
  return h % 2 ? "f" : "m";
}

/** Remplit le genre de chaque personnage (mutation douce, sans écraser un choix explicite). */
export function appliquerGenres(distribution, scenes) {
  if (!distribution) return distribution;
  const texte = (scenes || []).map((s) => (s?.narration || "") + " " + (s?.text || "")).join(" ");
  const nomsTous = ["heros", "secondaire", "central"].map((r) => distribution[r]?.nom).filter(Boolean);
  for (const role of ["heros", "secondaire", "central"]) {
    const p = distribution[role];
    if (!p) continue;
    if (!p.genre) p.genre = genreDe(p, texte, nomsTous);
  }
  return distribution;
}

/** Copie de la distribution avec genres remplis. */
export function avecGenres(distribution, scenes) {
  if (!distribution) return null;
  const texte = (scenes || []).map((s) => (s?.narration || "") + " " + (s?.text || "")).join(" ");
  const out = {};
  const nomsTous = ["heros", "secondaire", "central"].map((r) => distribution[r]?.nom).filter(Boolean);
  for (const role of ["heros", "secondaire", "central"]) {
    const p = distribution[role];
    out[role] = p ? { ...p, genre: p.genre || genreDe(p, texte, nomsTous) } : p;
  }
  return out;
}

/** Échappe un texte pour l'utiliser dans une expression régulière. */
function escRe(t) {
  return String(t).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/** Verbes déjà conjugués qui trahissent le sujet (pour retrouver la personne qui agit). */
const RACINES_ACT = {
  reparer: ["repar", "demonte", "remonte", "visse", "bricole", "inspecte", "penche"],
  pousser: ["pousse", "appuie"],
  frapper: ["frapp", "toque", "cogne", "sonne", "assomme"],
  rouler: ["roule", "pedale", "enfourch"],
  courir: ["court", "cour", "sprint", "galope"],
  barriere: ["barriere", "leve", "baisse"],
  poser: ["pose", "depose", "glisse"],
  donner: ["donne", "tend", "remet", "rend", "offre", "passe", "recoit"],
  tendre: ["tend"],
  appeler: ["appel", "telephone", "sonne", "saisit"],
  parler: ["parle", "dit", "demande", "avoue", "murmure", "repond", "raconte", "explique", "tente", "hesite"],
  montrer: ["montre", "designe", "pointe"],
  emmener: ["emmene", "entraine", "tire"],
  regarder: ["regarde", "observe", "fixe", "cherche"],
  marcher: ["marche", "arrive", "avance", "traverse", "monte", "descend", "rejoint", "revient", "s'eloigne", "s'approche"],
  // Série 29 : verbes du catalogue V1 qui manquaient (l'acteur retombait sur
  // le héros par défaut).
  tomber: ["tombe", "tombent", "chute", "effondre", "ecroule", "glisse"],
  ramasser: ["ramasse", "ramassent", "ramassa", "recupere", "se baisse", "baisse"],
  crier: ["crie", "crient", "hurle", "hurlent", "appelle", "clame"],
  sourire: ["sourit", "sourient", "sourire", "rit"],
  applaudir: ["applaudit", "applaudissent", "applaudir", "acclame"],
  serrer_main: ["serre la main", "serrent la main", "serrer la main"],
  embrasser: ["embrasse", "embrassent", "bise", "bisou"],
};

/** Le geste est-il réciproque (les deux personnages le font vraiment ensemble) ? */
export function gesteReciproque(scene) {
  const t = net(scene?.narration || scene?.text || "");
  return /s[' ]?embrassent|s[' ]?embrasse|se serrent la main|se donnent la main|se sourient|s[' ]?aiment|s[' ]?enlacent/.test(t);
}

/**
 * Qui fait le geste de la scène ? "heros" | "secondaire" | "central" | "tous".
 * On lit le sujet du verbe dans le script : le prénom juste avant le verbe du
 * geste, sinon un pronom (elle → le personnage féminin, il → le héros), sinon
 * le premier prénom cité, sinon le héros. Réciproque : "tous".
 */
export function sujetDeScene(scene, distribution) {
  if (!distribution) return "heros";
  if (gesteReciproque(scene)) return "tous";
  const texte = String(scene?.narration || scene?.text || "");
  const bas = net(texte);
  const nomDuRole = (role) => distribution[role]?.nom || "";
  // Série 29 : « elle » sans nom = la femme déjà nommée dans la phrase, sinon
  // l'héroïne, sinon la centrale (Mamie Odette), sinon la secondaire. Avant,
  // « elle » tombait toujours sur la boulangère.
  const nomDansTexte = (r) => {
    const n = net(nomDuRole(r));
    return !!n && new RegExp("(^|[^a-z])" + n.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "([^a-z]|$)").test(bas);
  };
  const femelle = ["heros", "central", "secondaire"].find((r) => {
    const p = distribution[r];
    return p && genreDe(p, texte) === "f" && nomDansTexte(r);
  }) || ["heros", "central", "secondaire"].find((r) => {
    const p = distribution[r];
    return p && genreDe(p, texte) === "f";
  });
  const male = ["heros", "central", "secondaire"].find((r) => {
    const p = distribution[r];
    return p && genreDe(p, texte) === "m" && nomDansTexte(r);
  }) || ["heros", "central", "secondaire"].find((r) => {
    const p = distribution[r];
    return p && genreDe(p, texte) === "m";
  });
  const act = String(scene?.action || "").toLowerCase().trim();
  const racines = RACINES_ACT[act] || [];
  let at = -1;
  for (const r of racines) {
    const pos = bas.indexOf(r);
    if (pos >= 0 && (at < 0 || pos < at)) at = pos;
  }
  if (at >= 0) {
    const avant = bas.slice(0, at);
    const debutPhrase = Math.max(avant.lastIndexOf("."), avant.lastIndexOf("!"), avant.lastIndexOf("?")) + 1;
    const phraseAvant = bas.slice(debutPhrase, at);
    // Série 29 : dans la MÊME phrase, un pronom sujet (« Elle est tombée »)
    // désigne la personne qui agit, avant le narrateur d'une phrase précédente
    // (« j'ai croisé mamie Odette. Elle est tombée »). Sinon « J'ai ramassé… »
    // = le narrateur fait le geste.
    const pronAvant = /\belle\b|\belles\b/.test(phraseAvant) ? femelle : /\bil\b|\bils\b/.test(phraseAvant) ? male : "";
    if (pronAvant) return pronAvant;
    if (premierePersonne(phraseAvant)) return "heros";
    let best = "", bestAt = -1;
    for (const role of ["heros", "secondaire", "central"]) {
      const n = net(nomDuRole(role));
      if (!n) continue;
      const re = new RegExp("(^|[^a-z])" + escRe(n) + "([^a-z]|$)", "g");
      let m;
      while ((m = re.exec(phraseAvant))) {
        const p = m.index + m[1].length;
        if (p > bestAt) { bestAt = p; best = role; }
      }
    }
    if (best) return best;
    if (/\belle\b|\belles\b/.test(phraseAvant) && femelle) return femelle;
    if (/\bil\b|\bils\b/.test(phraseAvant) && male) return male;
    const finPhrase = bas.slice(at).search(/[.!?]/);
    const phraseApres = finPhrase < 0 ? bas.slice(at) : bas.slice(at, at + finPhrase);
    let premRole = "", premAt = 1e9;
    for (const role of ["heros", "secondaire", "central"]) {
      const n = net(nomDuRole(role));
      if (!n) continue;
      const p = phraseApres.indexOf(n);
      if (p >= 0 && p < premAt) { premAt = p; premRole = role; }
    }
    if (premRole) return premRole;
  }
  let firstRole = "", firstAt = 1e9;
  for (const role of ["heros", "secondaire", "central"]) {
    const n = net(nomDuRole(role));
    if (!n) continue;
    const p = bas.indexOf(n);
    if (p >= 0 && p < firstAt) { firstAt = p; firstRole = role; }
  }
  if (firstRole) return firstRole;
  for (const role of ["heros", "secondaire", "central"]) {
    if (nomCite(texte, nomDuRole(role))) return role;
  }
  if (/\belle\b|\belles\b/.test(bas) && femelle) return femelle;
  if (/\bil\b|\bils\b/.test(bas) && male) return male;
  return "heros";
}

/** Rôles qui font le geste de la scène : le sujet seul (les deux si réciproque). */
export function acteursDuGeste(scene, distribution) {
  const sujet = sujetDeScene(scene, distribution);
  if (sujet === "tous") return ["heros", "secondaire"];
  return [sujet];
}

/**
 * Série 30 — invité générique cité comme sujet dans la phrase (« mon voisin »,
 * « le coq du voisin », « le facteur »). Renvoie la clé de l'invité (ex.
 * "voisin") ou "" si la phrase ne le cite pas nommément. Les rôles nommés de
 * la distribution (Noé, Mamie Odette, la boulangère) passent avant : dès que
 * la scène nomme ou désigne un d'entre eux, l'invité générique reste au repos.
 * Un plan foule ou insert ne montre pas d'acteur invité.
 */
const MOTS_INVITE = {
  voisin: "voisin|voisine", voisine: "voisin|voisine",
  facteur: "facteur|factrice|postier|postiere", gardien: "gardien|gardienne|concierge",
  boulanger: "boulanger|boulangere", maman: "maman|mere", papa: "papa|pere",
  soeur: "soeur", frere: "frere", prof: "prof|professeur|maitresse",
  marchand: "marchand|vendeur|vendeuse", policier: "policier|policiere",
  medecin: "medecin|docteur|infirmier|infirmiere", maire: "maire|edile",
  enfant: "enfant|gamin", ami: "ami|amie|copain|copine",
  grandmere: "grand-mere|grandmere|mamie", grandpere: "grand-pere|grandpere|papi",
};

export function inviteSujetDeScene(scene, distribution, g) {
  const roleG = String(g || "").toLowerCase();
  if (!scene || !roleG || roleG.startsWith("nom:")) return "";
  const pt = String(scene?.planType || "");
  if (pt === "foule" || pt === "insert") return "";
  const cast = castDeScene(scene, distribution || {});
  if (cast?.secondaire || cast?.central) return "";
  const hay = net(`${scene.narration || ""} ${scene.text || ""}`);
  const nomH = net(distribution?.heros?.nom || cast?.heros?.nom || "");
  if (nomH && new RegExp("(^|[^a-z])" + escRe(nomH) + "([^a-z]|$)").test(hay)) return "";
  const m = MOTS_INVITE[roleG];
  if (!m) return "";
  // Déterminants complets : « mon voisin », « la voisine », « du voisin »,
  // « au facteur »… Avant, « du voisin » (scène 15 de R1) tombait sur le héros.
  const det = "(?:mon|ma|mes|ton|ta|tes|son|sa|ses|le|la|les|un|une|des|du|de la|de l'|au|aux|ce|cet|cette|ces)";
  return new RegExp("\\b" + det + "\\s+(?:" + m + ")\\b").test(hay) ? roleG : "";
}

/**
 * Série 30 — expression du visage tirée du VERBE et de l'émotion de la phrase,
 * jamais de l'humeur de scène ni d'un cycle par numéro de scène.
 *   happy : sourire, rire, applaudir, embrasser, offrir/donner, « bravo »…
 *   angry : frapper, crier (sauf cris de joie « crier bonjour »)
 *   shock : tomber, chute, surprise
 *   sad   : pleurer, triste, larme (seulement si le texte le dit)
 *   think : regarder, parler, observer, question
 *   neutral : le reste
 */
export function emotionDeScene(scene) {
  const t = net(`${scene?.narration || ""} ${scene?.text || ""}`);
  const act = String(scene?.action || "").toLowerCase().trim();
  if (act === "pleurer" || /pleure|triste|larme|chagrin|malheureu|desole/.test(t)) return "sad";
  if (["sourire", "applaudir", "embrasser", "donner", "serrer_main"].includes(act)) return "happy";
  if (/souri|\brit\b|\brire\b|bravo|merci|joie|content|heureu|fete|applaudi|celebr|embrass|bise|bisou|cadeau|veux une/.test(t)) return "happy";
  if (act === "frapper" || act === "pousser") return "angry";
  if (act === "crier") return /bonjour|joie|bravo|hourra|fete/.test(t) ? "happy" : "angry";
  if (act === "tomber" || /tombe|chute|surpri|etonn|incroyable/.test(t)) return "shock";
  if (["regarder", "parler"].includes(act)) return "think";
  if (/\?|observe|cherche|fixe|regarde/.test(t)) return "think";
  return "neutral";
}

/** Rôle attendu pour la mesure de casting : foule, insert ou rôle du texte. */
export function roleAttenduDeScene(scene, distribution, g) {
  const pt = String(scene?.planType || "");
  if (pt === "foule") return "foule";
  if (pt === "insert") return "insert";
  const inv = inviteSujetDeScene(scene, distribution, g);
  if (inv) return "invite:" + inv;
  return sujetDeScene(scene, distribution);
}

/** Le destinataire du geste (rôle), ou "" : « donne à Zoé », « tend vers Sara ». */
export function destinataireDeScene(scene, distribution) {
  if (!distribution) return "";
  const bas = net(scene?.narration || scene?.text || "");
  for (const role of ["heros", "secondaire", "central"]) {
    const n = net(distribution[role]?.nom || "");
    if (!n) continue;
    const re = new RegExp("(a|pour|vers|devant|sur)\\s+" + escRe(n) + "([^a-z]|$)");
    if (re.test(bas)) return role;
  }
  return "";
}

/* Objets qui se tiennent à la main et restent en main d'une scène à l'autre. */
export const OBJETS_A_MAIN = ["\u{1F382}", "\u2709\uFE0F", "\u{1F4F7}", "\u{1F4F1}", "\u{1F511}", "\u{1F392}", "\u2615", "\u26BD", "\u{1F4D5}"];

/**
 * Série 27 : mode de prise de chaque petit objet porté.
 * - prise : « pince » (clé), « deux_doigts » (lettre), « anse » (tasse),
 *   « deux_mains » (ballon, appareil, carnet) ou « une_main » ;
 * - couleur : teinte vive qui contraste avec le décor ;
 * - echelle : taille de base (l'objet reste ≥ 10 % de la hauteur du personnage).
 */
export const OBJETS_MAIN_SPECS = {
  "\u{1F511}": { id: "cle", prise: "pince", couleur: 0xffc400, echelle: 1.9 },
  "\u2709\uFE0F": { id: "lettre", prise: "deux_doigts", couleur: 0xfff6c8, echelle: 1.5 },
  "\u2615": { id: "tasse", prise: "anse", couleur: 0xff7a1a, echelle: 1.3 },
  "\u26BD": { id: "ballon", prise: "deux_mains", couleur: 0xff5a1f, echelle: 1.25 },
  "\u{1F4F7}": { id: "appareil_photo", prise: "deux_mains", couleur: 0x2f6bff, echelle: 1.35 },
  "\u{1F4D5}": { id: "carnet", prise: "une_main", couleur: 0xffd400, echelle: 1.35 },
  "\u{1F4F1}": { id: "telephone", prise: "une_main", couleur: 0x33d6ff, echelle: 1.25 },
  "\u{1F392}": { id: "sac", prise: "une_main", couleur: 0xff8c1a, echelle: 1.1 },
  "\u{1F382}": { id: "gateau", prise: "deux_mains", couleur: 0xffe0a3, echelle: 1.0 },
};

export function specObjetMain(emoji) {
  return OBJETS_MAIN_SPECS[emoji] || null;
}
/** Hauteur minimale visible d'un objet tenu, en fraction de la hauteur du personnage. */
export const OBJET_HAUTEUR_MIN = 0.10;

/**
 * Objet porté persistant, scène par scène.
 * Une fois pris, l'objet reste dans la main du porteur jusqu'à ce que le
 * script dise qu'il le pose, le donne ou le perd.
 * Renvoie pour chaque scène { emoji, porteur, pose, nomPorteur } ou null.
 */
export function objetsPortesParScene(scenes, distribution) {
  const out = [];
  const etats = new Map();
  const list = Array.isArray(scenes) ? scenes : [];
  const roleDeNom = (mot) => {
    const m = net(mot);
    for (const role of ["heros", "secondaire", "central"]) {
      if (net(distribution?.[role]?.nom || "") === m) return role;
    }
    return "";
  };
  let dernierEmoji = "";
  for (let i = 0; i < list.length; i++) {
    const sc = list[i];
    // Série 29 : l'objet déclaré par la scène (« objet: baguette ») passe
    // avant la lecture du texte, sinon la scène 12 de R1 montrait le sac au
    // lieu de la baguette.
    const emoji = emojiObjet(sc?.objet) || sceneProp(sc);
    if (emoji && OBJETS_A_MAIN.includes(emoji)) {
      dernierEmoji = emoji;
      const bas = net((sc?.narration || "") + " " + (sc?.text || ""));
      const sujet = sujetDeScene(sc, distribution);
      const st = etats.get(emoji) || { porteur: "", pose: false };
      const nomAvant = (racine) => {
        const at = bas.indexOf(racine);
        if (at < 0) return "";
        const avant = bas.slice(Math.max(0, at - 36), at).split(/[.!?]/).pop() || "";
        let best = "", bestAt = -1;
        for (const role of ["heros", "secondaire", "central"]) {
          const n = net(distribution?.[role]?.nom || "");
          if (!n) continue;
          const m = avant.match(new RegExp("(^|[^a-z])" + escRe(n) + "([^a-z]|$)", "g"));
          if (!m) continue;
          const pos = avant.lastIndexOf(n);
          if (pos > bestAt) { bestAt = pos; best = role; }
        }
        return best;
      };
      const tient = /\b(tient|garde|dans les bras|en main|dans sa main|dans les mains|serre|empoigne)\b/.test(bas);
      const pose = /\b(pose|depose|glisse|abandonne|laisse tomber|perd|tombe|lache)\b/.test(bas);
      // qui tient : le pronom ou le prénom juste avant le verbe « tient »
      const quiTient = () => {
        const at = bas.indexOf("tient");
        if (at < 0) return "";
        const avant = bas.slice(Math.max(0, at - 44), at);
        if (/\belle\b/.test(avant)) {
          const f = ["secondaire", "heros", "central"].find((r) => {
            const p = distribution?.[r];
            return p && genreDe(p, bas) === "f";
          });
          if (f) return f;
        }
        if (/\bil\b/.test(avant)) {
          const m2 = ["heros", "central", "secondaire"].find((r) => {
            const p = distribution?.[r];
            return p && genreDe(p, bas) === "m";
          });
          if (m2) return m2;
        }
        let best = "", bestAt = -1;
        for (const role of ["heros", "secondaire", "central"]) {
          const n = net(distribution?.[role]?.nom || "");
          if (!n) continue;
          const p = avant.lastIndexOf(n);
          if (p > bestAt) { bestAt = p; best = role; }
        }
        return best;
      };
      const donne = /\b(donne|tend|remet|offre|passe|transmet)\b/.test(bas);
      const echange = donne && /\b(donne|remet|passe|transmet)\b/.test(bas);
      const saisit = nomAvant("saisissant") || nomAvant("saisit") || nomAvant("prend") || nomAvant("agite") || nomAvant("ramasse");
      let dest = "";
      const md = bas.match(/(?:^|[^a-z])(?:a|pour|vers)\s+([a-z]+)/);
      if (md) dest = roleDeNom(md[1]);
      if (pose) {
        st.pose = true;
        if (sujet !== "tous" && sujet) st.porteur = sujet;
        else if (!st.porteur) st.porteur = "heros";
      } else if (donne) {
        // « Marc tend la lettre » : le porteur est le prenom juste avant le
        // verbe, meme si l'action declaree est vague (« parler »).
        const quiDonne = nomAvant("tend") || nomAvant("donne") || nomAvant("remet") || nomAvant("offre") || nomAvant("passe");
        st.porteur = dest || st.porteur || quiDonne || (sujet === "tous" ? "heros" : sujet);
        st.pose = false;
      } else if (tient) {
        const qt = quiTient();
        st.porteur = qt || (sujet === "tous" ? st.porteur || "heros" : sujet);
        st.pose = false;
      } else if (saisit) {
        st.porteur = saisit;
        st.pose = false;
      } else if (!st.porteur) {
        st.porteur = sujet === "tous" ? "heros" : sujet;
        st.pose = false;
      }
      etats.set(emoji, st);
    }
    let principal = null;
    // l'objet nommé par la scène passe devant un objet laissé de côté
    const stDernier = dernierEmoji ? etats.get(dernierEmoji) : null;
    if (stDernier) {
      principal = { emoji: dernierEmoji, porteur: stDernier.porteur || "heros", pose: !!stDernier.pose };
    } else {
      for (const [em, st] of etats) {
        if (!st.pose) principal = { emoji: em, porteur: st.porteur || "heros", pose: false };
      }
      if (!principal) {
        for (const [em, st] of etats) {
          if (st.pose) principal = { emoji: em, porteur: st.porteur || "heros", pose: true };
        }
      }
    }
    out.push(
      principal
        ? {
            ...principal,
            nomPorteur: distribution?.[principal.porteur]?.nom || principal.porteur,
            id: specObjetMain(principal.emoji)?.id || "",
            prise: specObjetMain(principal.emoji)?.prise || "une_main",
            tenu: !principal.pose,
          }
        : null,
    );
  }
  return out;
}
