/**
 * La distribution d'une histoire : un héros, un secondaire, un seul élément
 * central (le revenant ou l'objet). Chacun a un nom et un rôle qui ne changent
 * jamais. Sans cette liste, le modèle inventait un prénom au milieu du film, ou
 * faisait passer le rôle du héros à un autre personnage.
 *
 * Tout est pur ici : aucun réseau, aucune horloge, aucun fichier. Les tests
 * appellent ces fonctions sans générer une seule scène.
 */

export type Role = "heros" | "secondaire" | "central";

export type Personnage = { nom: string; trait: string; role: Role };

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

/** Lit la distribution du plan. Rend null si un rôle manque. */
export function lireDistribution(raw: any): Distribution | null {
  const perso = (value: any, role: Role): Personnage | null => {
    const texte = String(value || "").trim();
    const nom = premierMot(texte);
    if (!nom) return null;
    const trait = texte.slice(texte.indexOf(nom) + nom.length).replace(/^[\s,;:-]+/, "").trim();
    return { nom, trait, role };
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

/** Les prénoms cités dans une phrase. */
export function prenomsCites(narration: string): string[] {
  const mots = String(narration || "").split(/[^A-Za-zÀ-ÿ'-]+/).filter(Boolean);
  const cites: string[] = [];
  mots.forEach((mot, i) => {
    if (!/^[A-ZÀ-Ý]/.test(mot)) return;
    const nu = mot.replace(/[^A-Za-zÀ-ÿ'-]/g, "");
    if (!nu) return;
    if (i === 0 && DEBUTS.has(simple(nu))) return;
    cites.push(nu);
  });
  return [...new Set(cites)];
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
 * L'étiquette à l'écran : 3 mots au plus, tirés du fait de la scène. Un
 * article en tête ne fait pas une étiquette.
 */
export function etiquetteDepuisFait(fait: string): string {
  const mots = String(fait || "")
    .replace(/[«»"”“]/g, "")
    .split(/[\s,.;:!?]+/)
    .filter(Boolean);
  while (mots.length > 1 && /^(le|la|les|un|une|des|du|de)$/i.test(mots[0])) mots.shift();
  return mots.slice(0, 3).join(" ").toUpperCase();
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
    "etait etre avoir ai as plus moins tres trop encore deja tout tous toute toutes meme aussi comme si ne pas moi toi"
  ).split(/\s+/),
);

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

  // On ne regarde que les noms introduits par un déterminant (« le guichet »,
  // « une piscine ») : les verbes et les adverbes ne sont pas des objets.
  const connu = simple(texteConnu);
  const lieux = new Set(lieuxPlan.map((l) => simple(l)));
  const inconnus: string[] = [];
  for (const m of simple(texte).matchAll(/(?:^|\s)(?:le|la|les|un|une|des|du|au|aux|l|d)\s+([a-z]{5,})/g)) {
    const mot = m[1];
    if (VIDES.has(mot)) continue;
    if (new RegExp(`\\b${mot}\\b`).test(connu)) continue;
    if ([...lieux].some((l) => l.includes(mot) || mot.includes(l.split(" ").pop() || ""))) continue;
    if (!inconnus.includes(mot)) inconnus.push(mot);
  }
  if (inconnus.length) {
    problems.push(`La chute introduit un mot absent du plan : « ${inconnus.slice(0, 3).join(", ")} ».`);
  }
  return problems;
}

/** La phrase de la distribution pour les prompts. */
export function distributionPrompt(dist: Distribution): string {
  return [
    `- Héros (il agit, il subit) : ${dist.heros.nom}${dist.heros.trait ? `, ${dist.heros.trait}` : ""}`,
    `- Secondaire : ${dist.secondaire.nom}${dist.secondaire.trait ? `, ${dist.secondaire.trait}` : ""}`,
    `- Élément central (revenant ou objet de l'histoire) : ${dist.central.nom}${dist.central.trait ? `, ${dist.central.trait}` : ""}`,
  ].join("\n");
}
