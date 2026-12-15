/**
 * La distribution d'une histoire : un héros, un secondaire, un seul élément
 * central (le revenant ou l'objet). Chacun a un nom et un rôle qui ne changent
 * jamais. Sans cette liste, le modèle inventait un prénom au milieu du film, ou
 * faisait passer le rôle du héros à un autre personnage.
 *
 * Tout est pur ici : aucun réseau, aucune horloge, aucun fichier. Les tests
 * appellent ces fonctions sans générer une seule scène.
 */

import { verbeJoue } from "./verbe";

export type Role = "heros" | "secondaire" | "central";

export type Genre = "m" | "f" | "neutre";

export type Personnage = { nom: string; trait: string; role: Role; genre?: Genre };

export type Distribution = {
  heros: Personnage;
  secondaire: Personnage;
  central: Personnage;
};

/** Mots qui commencent souvent une phrase : ce ne sont pas des prénoms. */
const DEBUTS = new Set(
  (
    "dans chaque le la les un une des du il elle on ils elles je tu nous vous mon ma mes ton ta tes son sa ses " +
    "ce cet cette ces au aux a et ou puis mais donc car que qui quand lorsque comme si sous sur devant derriere " +
    "apres avant enfin depuis pendant tout tous toute toutes personne rien ici alors soudain ensuit alors " +
    "pour par vers chez sans avec entre contre malgre selon tandis"
  ).split(/\s+/),
);

/** Texte comparable : minuscules, sans accents. */
export function simple(texte: string): string {
  return String(texte || "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z' -]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function premierMot(texte: string): string {
  const mot = String(texte || "").trim().split(/[\s,.;:!?]+/)[0] || "";
  return mot.replace(/[^A-Za-zÀ-ÿ'-]/g, "");
}

/* Prénoms usuels des histoires : genre par défaut, avant les pronoms du
   script et avant le choix explicite de Sacha. */
export const GENRE_PRENOMS: Record<string, Genre> = {
  leo: "m", marc: "m", paul: "m", luc: "m", hugo: "m", nathan: "m", louis: "m", adam: "m", noah: "m",
  tom: "m", sami: "m", malo: "m", rene: "m", henri: "m", max: "m", theo: "m", gabriel: "m", raphael: "m",
  zoe: "f", sara: "f", lila: "f", emma: "f", lea: "f", lina: "f", chloe: "f", clara: "f", alice: "f",
  juliette: "f", manon: "f", ines: "f", rose: "f", louise: "f", jeanne: "f", nina: "f", anna: "f", mia: "f",
  maman: "f", papa: "m", mere: "f", pere: "m", grandmere: "f", grandpere: "m",
};

function genreExplicite(value: any): Genre | "" {
  const g = String(value || "").trim().toLowerCase();
  if (g === "m" || g === "masculin" || g === "homme") return "m";
  if (g === "f" || g === "feminin" || g === "féminin" || g === "femme") return "f";
  if (g === "neutre" || g === "n") return "neutre";
  return "";
}

/** Pronoms et accords d'un morceau de phrase : "m", "f" ou "". */
function genreDansPhrase(phrase: string): Genre | "" {
  const t = " " + simple(phrase).replace(/[^a-z' ]/g, " ") + " ";
  const f = /\b(elle|elles|une|ravie|surprise|soulagee|fatiguee|convaincue|enervee|emue|prete|assise|desolee|contente|heureuse|silencieuse|petite|grande|belle)\b/.test(t);
  const m = /\b(il|ils|un|ravi|surpris|soulage|fatigue|convaincu|enerve|emu|pret|assis|desole|content|heureux|silencieux|petit|grand|beau)\b/.test(t);
  if (f && !m) return "f";
  if (m && !f) return "m";
  return "";
}

function citeNom(phrase: string, nom: string): boolean {
  const n = simple(nom).split(" ")[0];
  if (!n) return false;
  return new RegExp("(^|[^a-z])" + n.replace(/[^a-z]/g, "") + "([^a-z]|$)").test(simple(phrase));
}

/**
 * Genre d'un personnage : choix explicite, puis trait écrit, puis pronoms et
 * accords du script autour du prénom, puis liste de prénoms, sinon "neutre".
 */
export function genreDePersonnage(
  nom: string,
  trait = "",
  texte = "",
  autresNoms: string[] = [],
  explicite: any = "",
): Genre {
  const dit = genreExplicite(explicite);
  if (dit) return dit;
  const tr = simple(trait);
  if (/\b(femme|fille|elle|mere|soeur|dame|mamie|vieille|robe|jupe)\b/.test(tr)) return "f";
  if (/\b(homme|garcon|papa|frere|monsieur|costume|barbe)\b/.test(tr)) return "m";
  const phrases = String(texte || "").split(/(?<=[.!?…])\s+|\n+/).filter((p) => p.trim());
  const cle = simple(nom).split(" ")[0];
  for (let i = 0; i < phrases.length; i++) {
    const ph = phrases[i];
    if (!citeNom(ph, nom)) continue;
    const bas = simple(ph);
    const at = cle ? bas.indexOf(cle) : -1;
    const autres = autresNoms.filter((x) => simple(x).split(" ")[0] !== cle && citeNom(ph, x));
    let segment = at >= 0 ? bas.slice(at) : bas;
    if (autres.length) {
      let fin = segment.length;
      for (const a of autres) {
        const c2 = simple(a).split(" ")[0];
        const ni = segment.indexOf(c2, 1);
        if (ni > 0 && ni < fin) fin = ni;
      }
      segment = segment.slice(0, fin);
    }
    const g1 = genreDansPhrase(segment);
    if (g1) return g1;
    if (i + 1 < phrases.length && /^(il|elle|ils|elles)\b/i.test(phrases[i + 1].trim())) {
      const g2 = genreDansPhrase(phrases[i + 1]);
      if (g2) return g2;
    }
  }
  if (cle && GENRE_PRENOMS[cle]) return GENRE_PRENOMS[cle];
  return "neutre";
}

/** Lit la distribution du plan. Rend null si un rôle manque. */
export function lireDistribution(raw: any): Distribution | null {
  const perso = (value: any, role: Role): Personnage | null => {
    let nom = "", trait = "", genre: any = "";
    if (value && typeof value === "object") {
      nom = premierMot(String(value.nom || ""));
      trait = String(value.trait || "").trim();
      genre = value.genre || "";
      if (!genre) genre = genreExplicite(trait);
    } else {
      const texte = String(value || "").trim();
      nom = premierMot(texte);
      if (!nom) return null;
      trait = texte.slice(texte.indexOf(nom) + nom.length).replace(/^[\s,;:-]+/, "").trim();
    }
    if (!nom) return null;
    const p: Personnage = { nom, trait, role };
    const g = genreExplicite(genre);
    if (g) p.genre = g;
    return p;
  };
  const heros = perso(raw?.heros ?? raw?.hero, "heros");
  const secondaire = perso(raw?.secondaire ?? raw?.secondary, "secondaire");
  const central = perso(raw?.central ?? raw?.revenant ?? raw?.objet, "central");
  if (!heros || !secondaire || !central) return null;
  if (new Set([heros.nom, secondaire.nom, central.nom].map(simple)).size < 3) return null;
  return { heros, secondaire, central };
}

/** Les noms de la distribution, dans l'ordre des rôles. */
export function noms(dist: Distribution): string[] {
  return [dist.heros.nom, dist.secondaire.nom, dist.central.nom];
}

/**
 * Les trois noms affichés et mesurés au rendu : uniquement la distribution
 * de CETTE vidéo (script importé ou généré), jamais une autre. Sert aux
 * colonnes du CSV de mesures et aux étiquettes.
 */
export function nomsRendu(video: { distribution?: Distribution | null } | null | undefined): string[] {
  const d = video?.distribution;
  if (!d) return [];
  return [d.heros?.nom, d.secondaire?.nom, d.central?.nom].filter((x): x is string => !!x && !!String(x).trim());
}

/** Les prénoms cités dans une phrase. */
const MOTS_COMMUNS = new Set(
  (
    "les le la un une des ce cette ces il elle ils elles on mais puis alors quand dans sur sous avec sans pour par " +
    "tout tous toute toutes rien personne soudain devant derriere pres loin ici la-bas ensuite enfin deja encore " +
    "numero numeros chiffre chiffres temoin temoins " +
    "sa son ses aucun aucune chacun chacune chaque leur leurs mon ma mes ton ta tes notre votre nos vos cet cette un une des du de d au aux a et ou ni car donc or puis si ne pas plus moins tres trop bien mal oui non deja encore ici apres avant depuis pendant contre sans vers chez entre comme quand alors ensuite enfin"
  ).split(/\s+/),
);

/**
 * Prénoms cités. Avec une liste `connus` (les noms de la distribution du
 * script), seuls ces noms sont comptés : « Sa », « Aucun », « Il », « Elle » ou
 * tout mot en majuscule en début de phrase hors distribution ne comptent jamais.
 */
export function prenomsCites(narration: string, connus?: string[]): string[] {
  const mots = String(narration || "").split(/[^A-Za-zÀ-ÿ'-]+/).filter(Boolean);
  const cites: string[] = [];
  mots.forEach((mot, i) => {
    // « L'homme », « D'abord », « J'ai » : un article élidé n'est pas un prénom.
    if (/^(l|d|j|m|n|s|t|c|qu|lorsqu|puisqu)'/i.test(mot)) return;
    // « Les morts restent » : un mot courant en tête de phrase n'est pas un prénom.
    if (MOTS_COMMUNS.has(simple(mot))) return;
    if (!/^[A-ZÀ-Ý]/.test(mot)) return;
    const nu = mot.replace(/[^A-Za-zÀ-ÿ'-]/g, "");
    if (!nu) return;
    if (i === 0 && DEBUTS.has(simple(nu))) return;
    cites.push(nu);
  });
  const out = [...new Set(cites)];
  if (connus && connus.length) {
    const ok = new Set(connus.map((x) => simple(x)));
    return out.filter((x) => ok.has(simple(x)));
  }
  return out;
}

/** Les prénoms de la phrase qui ne sont pas dans la distribution. */
export function nomsInconnus(narration: string, dist: Distribution): string[] {
  const connus = new Set(noms(dist).map(simple));
  return prenomsCites(narration).filter((n) => !connus.has(simple(n)));
}

/** Le héros est-il nommé dans cette phrase ? */
export function nommeHeros(narration: string, dist: Distribution): boolean {
  const h = simple(dist.heros.nom);
  return simple(narration).split(" ").includes(h);
}

/** La part des scènes qui nomment le héros (0 à 1). */
export function partHeros(narrations: string[], dist: Distribution): number {
  if (!narrations.length) return 0;
  return narrations.filter((n) => nommeHeros(n, dist)).length / narrations.length;
}

/** Le rôle d'un prénom. */
export function roleDe(nom: string, dist: Distribution): Role | null {
  const c = simple(nom);
  for (const p of [dist.heros, dist.secondaire, dist.central]) if (simple(p.nom) === c) return p.role;
  return null;
}

/**
 * Un rôle qui passe d'un prénom à l'autre : la phrase nomme un personnage de la
 * distribution, mais l'acteur prévu par le plan est un autre rôle.
 */
export function roleChange(narration: string, qui: string | undefined, dist: Distribution): string | null {
  const attendu = String(qui || "").trim().toLowerCase();
  if (attendu !== "heros" && attendu !== "revenant") return null;
  if (attendu === "heros" && !nommeHeros(narration, dist)) {
    return `La scène est jouée par le héros (${dist.heros.nom}) : nomme-le.`;
  }
  if (attendu === "revenant" && !simple(narration).split(" ").includes(simple(dist.central.nom))) {
    return `La scène est jouée par ${dist.central.nom} : nomme-le.`;
  }
  return null;
}

/**
 * Un groupe de 4 mots (ou plus) déjà employé plus de `max` fois dans le texte
 * du film. « veste en cuir râpée » six fois, c'est du remplissage : la scène
 * est refusée et réécrite.
 */
export function groupeTropRepete(narration: string, texteAvant: string, taille = 4, max = 2): string | null {
  const mots = simple(narration).split(" ").filter(Boolean);
  if (mots.length < taille) return null;
  const avant = simple(texteAvant).split(" ").filter(Boolean);
  for (let i = 0; i + taille <= mots.length; i++) {
    const groupe = mots.slice(i, i + taille).join(" ");
    let deja = 0;
    for (let j = 0; j + taille <= avant.length; j++) {
      if (avant.slice(j, j + taille).join(" ") === groupe) deja += 1;
    }
    if (deja > max) return groupe;
  }
  return null;
}

/**
 * Un groupe nominal (deux mots pleins côte à côte : « costume gris »,
 * « porte blindée ») dit plus de trois fois dans le film. Au-delà, la phrase
 * radote : la scène est relancée. Les mots vides sont ignorés, pour ne pas
 * compter « dans la ».
 */
export function groupeNominalTropRepete(narration: string, texteAvant: string, max = 3): string | null {
  const mots = simple(narration).split(" ").filter(Boolean);
  if (mots.length < 2) return null;
  const avant = simple(texteAvant).split(" ").filter(Boolean);
  const plein = (w: string) => w.length > 3 && !VIDES.has(w);
  // « Marcel regarde » n'est pas un groupe nominal : un verbe n'en fait pas
  // partie. Sans ce filtre, le nom du héros suivi du même geste bloquait tout.
  const nom = (w: string) => plein(w) && !verbeJoue(w);
  for (let i = 0; i + 1 < mots.length; i++) {
    const groupe = `${mots[i]} ${mots[i + 1]}`;
    if (!nom(mots[i]) || !nom(mots[i + 1])) continue;
    let deja = 0;
    for (let j = 0; j + 1 < avant.length; j++) {
      if (`${avant[j]} ${avant[j + 1]}` === groupe) deja += 1;
    }
    if (deja >= max) return groupe;
  }
  return null;
}

/** Mots qui ne peuvent pas finir une étiquette : elle resterait en suspens. */
const SUSPENDUS = /^(le|la|les|l|un|une|des|du|de|d|au|aux|a|et|ou|en|sur|sous|dans|par|pour|avec|sans|vers|chez|qui|que|qu|dont|ou|car|mais|puis|si|ne|pas|plus|tres|son|sa|ses|leur|leurs|ce|cet|cette|ces|mon|ma|mes|ton|ta|tes)$/i;

/**
 * L'étiquette à l'écran : 3 mots au plus, tirés du fait de CETTE scène, et
 * jamais finie sur un article (« NEIGE RECOUVRE LE » n'est pas une phrase).
 */
export function etiquetteDepuisFait(fait: string): string {
  const mots = String(fait || "")
    .replace(/[«»"”“]/g, "")
    .split(/[\s,.;:!?]+/)
    .filter(Boolean);
  while (mots.length > 1 && /^(le|la|les|un|une|des|du|de|l|d)$/i.test(mots[0])) mots.shift();
  let garde = mots.slice(0, 3);
  while (garde.length > 1 && SUSPENDUS.test(garde[garde.length - 1])) garde = garde.slice(0, -1);
  // Une étiquette d'un seul mot vide (« le ») ne dit rien : on garde le fait brut.
  if (garde.length <= 1 && garde[0] && SUSPENDUS.test(garde[0])) garde = mots.slice(0, 2);
  return garde.join(" ").toUpperCase();
}

/** Le mot du sujet que la chute reprend, s'il existe. */
export function motDuSujet(narration: string, sujet: string): string | null {
  const communs = new Set(simple(narration).split(" ").filter((w) => w.length > 3));
  for (const mot of simple(sujet).split(" ")) {
    if (mot.length > 3 && communs.has(mot)) return mot;
  }
  return null;
}

/** Mots vides : ils ne disent rien d'un objet ou d'un lieu. */
const VIDES = new Set(
  (
    "le la les un une des du de d au aux a et ou puis mais donc car que qui quoi dont je tu il elle on nous vous ils elles " +
    "me te se lui leur mon ma mes ton ta tes son sa ses ce cet cette ces dans sur sous avec sans pour par vers chez est sont " +
    "etait etre avoir ai as plus moins tres trop encore deja tout tous toute toutes meme aussi comme si ne pas moi toi " +
    "pendant depuis apres avant entre contre malgre selon tandis lorsque quand puis ici alors ensuite enfin"
  ).split(/\s+/),
);

/**
 * Les noms ordinaires qui ne sont ni un objet ni un lieu d'histoire : ils
 * peuvent entrer dans une phrase sans venir du plan (parties du corps, temps,
 * bruit, parole). Tout le reste (vélo, ruban, brocante) doit venir du sujet.
 */
const NEUTRES = new Set(
  (
    "main mains pied pieds tete yeux visage voix bras jambe jambes doigt doigts dos epaule epaules bouche coeur souffle " +
    "matin midi soir nuit aube jour heure heures minute minutes seconde secondes temps moment instant " +
    "porte fenetre mur murs sol ciel air bruit silence lumiere ombre foule rue rues trottoir place " +
    "mot mots phrase phrases question reponse nom noms regard geste gestes pas cote cote " +
    "homme femme enfant enfants voisin voisins passant passants client clients monde ville village quartier " +
    "chose choses partie fin debut milieu raison tort fois tour coup point temoin temoins numero numeros chiffre chiffres " +
    "cuisine chambre couloir salle classe bureau garage palier escalier marches toit jardin cour magasin boutique atelier quai gare train voiture camion bus"
  ).split(/\s+/),
);

/**
 * Les noms d'objet ou de lieu d'une phrase qui ne viennent ni du plan ni du
 * sujet (vu en vrai : « vélo », « ruban bleu », « brocante » dans un film sur
 * un ascenseur).
 */
export function elementsEtrangers(narration: string, connus: string): string[] {
  const su = simple(connus);
  const trouves: string[] = [];
  for (const m of simple(narration).matchAll(/(?:^|\s)(?:le|la|les|un|une|des|du|au|aux|l|d)\s+([a-z]{4,})/g)) {
    const mot = m[1];
    if (VIDES.has(mot) || NEUTRES.has(mot)) continue;
    if (new RegExp(`\\b${mot}\\b`).test(su)) continue;
    if (!trouves.includes(mot)) trouves.push(mot);
  }
  return trouves;
}

/**
 * Les défauts de la chute : trop longue, sans mot du sujet, ou porteuse d'un
 * lieu ou d'un mot qui n'existe ni dans le plan ni dans les scènes d'avant
 * (vu sur un vrai script : un « guichet » arrivé dans la dernière scène).
 */
export function chuteProblemes(narration: string, sujet: string, lieuxPlan: string[], texteConnu: string): string[] {
  const problems: string[] = [];
  const texte = String(narration || "");
  if (texte.split(/\s+/).filter(Boolean).length > 12) problems.push("La chute fait 12 mots au maximum.");
  if (!motDuSujet(texte, sujet)) problems.push("La chute doit reprendre un mot du sujet.");

  const lieux = lieuxPlan.map((l) => simple(l)).join(" ");
  const inconnus = elementsEtrangers(texte, `${texteConnu} ${lieux}`);
  if (inconnus.length) {
    problems.push(`La chute introduit un mot absent du plan : « ${inconnus.slice(0, 3).join(", ")} ».`);
  }
  return problems;
}

/** La phrase de la distribution pour les prompts. */
export function distributionPrompt(dist: Distribution): string {
  const g = (p: Personnage) => (p.genre === "m" ? " (homme)" : p.genre === "f" ? " (femme)" : p.genre === "neutre" ? " (genre à préciser)" : "");
  return [
    `- Héros (il agit, il subit) : ${dist.heros.nom}${g(dist.heros)}${dist.heros.trait ? `, ${dist.heros.trait}` : ""}`,
    `- Secondaire : ${dist.secondaire.nom}${g(dist.secondaire)}${dist.secondaire.trait ? `, ${dist.secondaire.trait}` : ""}`,
    `- Élément central (revenant ou objet de l'histoire) : ${dist.central.nom}${g(dist.central)}${dist.central.trait ? `, ${dist.central.trait}` : ""}`,
  ].join("\n");
}

/**
 * La distribution lue dans un script DÉJÀ ÉCRIT (import). On ne devine pas un
 * nom hors du texte : on compte les prénoms cités, on prend leur trait dans la
 * phrase (costume gris, veste en cuir, foulard rouge), et le revenant est celui
 * que le texte appelle « revenant » ou « mort ».
 *
 * Aucun nom ne vient d'une autre vidéo : deux imports qui se suivent restent
 * deux distributions séparées.
 */
export function distributionDuTexte(scenes: Array<{ narration?: string; text?: string; qui?: string }> | null | undefined): Distribution | null {
  const list = Array.isArray(scenes) ? scenes : [];
  const texte = list.map((s) => `${s?.narration || ""} ${s?.text || ""}`).join("\n");
  if (!texte.trim()) return null;

  // 1. les prénoms cités, comptés.
  const compte = new Map<string, { nom: string; n: number }>();
  for (const phrase of texte.split(/[.!?\n]+/)) {
    for (const nom of prenomsCites(phrase)) {
      const cle = simple(nom);
      const hit = compte.get(cle);
      if (hit) hit.n += 1;
      else compte.set(cle, { nom, n: 1 });
    }
  }
  const classes = [...compte.values()].sort((a, b) => b.n - a.n);
  if (classes.length < 2) return null;
  // H3 : seuls les prénoms de la distribution du script comptent ensuite.
  const connusTexte = classes.map((c) => c.nom);

  // 2. le trait : les mots justes après le prénom, sinon autour.
  const TRAITS = /(revenant|mort|costume|veste|cuir|foulard|echarpe|pull|robe|manteau|tablier|casquette|bleu|gris|rouge|noir|jaune|vert|chemise)/;
  const traitDe = (nom: string): string => {
    let trait = "";
    for (const phrase of texte.split(/[.!?\n]+/)) {
      if (!prenomsCites(phrase, connusTexte).some((p) => simple(p) === simple(nom))) continue;
      const mots = phrase.split(/[\s,;:!?]+/).filter(Boolean);
      const at = mots.findIndex((m) => simple(m) === simple(nom));
      if (at < 0) continue;
      const autour = mots.slice(at + 1, at + 7).map((m) => simple(m));
      const cue = autour.filter((m) => TRAITS.test(m));
      if (cue.length > (trait ? trait.split(" ").length : 0)) trait = cue.slice(0, 4).join(" ");
    }
    return trait;
  };
  // 3. le revenant : le prénom que le texte appelle ainsi.
  const revenant = classes.find(({ nom }) => {
    const re = new RegExp(`${simple(nom)}[^.!?\n]{0,40}(revenant|mort|defunt|fantome)|(revenant|mort|defunt|fantome)[^.!?\n]{0,25}${simple(nom)}`);
    return re.test(simple(texte));
  });
  const vivants = classes.filter((c) => c !== revenant);
  const heros = vivants[0] || classes[0];
  const secondaire = vivants[1] || classes.find((c) => c !== heros) || classes[1];
  const central = revenant || classes.find((c) => c !== heros && c !== secondaire);
  if (!heros || !secondaire || !central) return null;
  if (new Set([heros.nom, secondaire.nom, central.nom].map(simple)).size < 3) return null;

  const perso = (c: typeof heros, role: Role, extra = ""): Personnage => {
    const trait = [extra, traitDe(c.nom)].filter(Boolean).join(", ");
    const brut = trait.slice(0, 80);
    const genre = genreDePersonnage(c.nom, brut, texte, connusTexte);
    return { nom: c.nom, trait: brut, role, genre };
  };
  return {
    heros: perso(heros, "heros"),
    secondaire: perso(secondaire, "secondaire"),
    central: perso(central, "central", revenant ? "revenant" : ""),
  };
}

/**
 * Un trait de la distribution ne reste que si le SUJET le dit. Le plan
 * inventait « Marc, cicatrice au front » pour un sujet sur un ascenseur, puis
 * chaque prompt de scène le répétait (A5_v2 : « cicatrice » dans 4 scènes).
 * Ici : tout mot du trait absent du sujet (et de l'objectif) tombe, et le trait
 * vide disparaît des prompts.
 */
export function traitsDuSujet(dist: Distribution, sujet: string): Distribution {
  const su = simple(sujet);
  const garde = (p: Personnage): Personnage => {
    const mots = String(p.trait || "")
      .split(/\s+/)
      .filter((m) => {
        const s = simple(m).replace(/[^a-z]/g, "");
        if (s.length < 3) return false;
        return new RegExp(`(^|[^a-z])${s}`).test(su);
      });
    return { ...p, trait: mots.join(" ").slice(0, 80) };
  };
  return { heros: garde(dist.heros), secondaire: garde(dist.secondaire), central: garde(dist.central) };
}
