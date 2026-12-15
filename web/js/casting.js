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
  const sexe = /femme|fille|elle|mere|soeur|dame|mamie|vieille/.test(trait)
    ? "f"
    : /homme|garcon|il|papa|frere|monsieur|vieil homme/.test(trait)
      ? "m"
      : h % 2
        ? "f"
        : "m";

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

/**
 * La distribution d'une scène.
 *
 * present.heros / present.secondaire / present.central valent null quand le
 * personnage n'est pas nommé dans la scène. Aucun personnage nommé : personne
 * à l'écran, sauf ce que la scène déclare (`qui`).
 */
export function castDeScene(scene, distribution) {
  const vide = { heros: null, secondaire: null, central: null };
  if (!distribution) return { ...vide, aucun: true, revenant: false };
  const texte = `${scene?.narration || ""} ${scene?.text || ""}`;
  const qui = net(scene?.qui);
  const nomme = (p) => !!p && nomCite(texte, p.nom);
  const out = { ...vide };
  if (nomme(distribution.heros)) out.heros = distribution.heros;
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
