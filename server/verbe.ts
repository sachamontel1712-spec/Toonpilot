/**
 * Quel geste la phrase montre-t-elle vraiment ?
 *
 * Le plan choisit un verbe que le moteur 3D sait jouer. Si la phrase joue un
 * autre geste (« Léo glisse la lettre sous la porte » avec l'étiquette
 * pousser), le spectateur voit un personnage immobile ou un geste faux. On lit
 * donc la phrase avec une petite liste de racines françaises, et on rend les
 * verbes présents. Aucun réseau, aucune horloge : testable sans fournisseur.
 */

/** Texte comparable : minuscules, sans accents, apostrophes simples. */
function norm(texte: string): string {
  return String(texte || "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[’‘]/g, "'")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Les racines de chaque verbe du moteur, conjugaisons comprises. L'ordre est
 * une priorité : un geste précis passe avant un déplacement (« monte sur le
 * vélo » est rouler, pas marcher).
 */
const RACINES: [string, string[]][] = [
  [
    "reparer",
    ["repar", "demonte", "remonte", "visse", "serre", "bricole", "recoud", "soude", "colle la", "outil", "cle a molette"],
  ],
  ["rouler", ["roule", "pedale", "enfourch", "monte sur le velo", "sur la selle"]],
  ["courir", ["court", "courir", "precipite", "galope", "sprinte"]],
  ["frapper", ["frapp", "toque", "tambourine", "cogne", "donne un coup"]],
  ["barriere", ["barriere", "grille", "rideau de fer", "leve la barre", "barre se leve"]],
  ["pousser", ["pousse", "repousse", "bouscule", "fait glisser le", "poids"]],
  ["poser", ["pose", "depose", "glisse", "abandonne", "lache", "laisse tomber", "installe"]],
  ["donner", ["tend", "donne", "rend", "remet", "offre", "passe la main"]],
  ["appeler", ["appel", "telephone", "sonne", "compose", "decroche"]],
  ["parler", ["parle", "raconte", "explique", "discute", "crie", "repond", "murmure", "chuchote", "demande"]],
  ["montrer", ["montre", "pointe", "designe", "indique"]],
  ["emmener", ["emmene", "emporte", "tire par la main", "entraine", "guide", "traine"]],
  ["regarder", ["regarde", "cherche", "fouille", "observe", "fixe", "scrute", "guette", "contemple"]],
  ["applaudir", ["applaudi", "applaudit", "applaudissent", "claque des mains", "acclame"]],
  ["crier", ["crie", "crient", "hurle", "hurlent", "s'ecrie", "clame"]],
  ["sourire", ["sourit", "sourient", "sourire", "rit"]],
  ["tomber", ["tombe", "tombent", "tombe", "chute", "s'ecroule", "s'effondre"]],
  ["ramasser", ["ramasse", "ramassent", "ramassa", "recupere", "se baisse"]],
  ["serrer_main", ["serre la main", "serrent la main", "se serrent la main", "poignee de main"]],
  ["embrasser", ["embrasse", "embrassent", "s'embrassent", "bise"]],
  ["manger", ["mange", "mangent", "croque", "grignote", "deguste"]],
  ["boire", ["boit", "boivent", "sirote"]],
  ["couper_cheveux", ["coupe les cheveux", "coiffeur", "cisaille", "tond"]],
  ["ranger", ["range", "rangent", "remballe", "met dans sa poche"]],
  ["ouvrir", ["ouvre", "ouvrent", "entrebaille"]],
  ["fermer", ["ferme", "ferment", "referme"]],
  ["sonner", ["sonne", "sonnent", "sonnette"]],
  ["s'arreter", ["s'arrete", "s'arretent", "se fige", "pile"]],
  [
    "marcher",
    [
      "marche",
      "traverse",
      "avance",
      "recule",
      "eloign",
      "approch",
      "s'en va",
      "sen va",
      "file",
      "arpente",
      "erre",
      "parcourt",
      "entre",
      "sort",
      "monte",
      "descend",
      "grimpe",
      "rejoint",
      "revient",
      "arrive",
    ],
  ],
];

/** Les verbes du moteur que la phrase montre, dans l'ordre de priorité. */
export function verbesJoues(narration: string): string[] {
  // Série 30 : « la porte est fermée » est un état (participe adjectif), pas
  // le geste fermer. On retire ces tours d'état avant de lire les racines ;
  // « Sami a fermé la porte » reste bien le geste fermer.
  const etat = norm(narration).replace(/\b(?:est|sont|etait|etaient|reste|restent|semble|semblent|parait|paraissent)\s+ferme(?:e|es|s)?\b/g, " ");
  const t = ` ${etat} `;
  const trouves: string[] = [];
  for (const [id, racines] of RACINES) {
    if (racines.some((r) => t.includes(r))) trouves.push(id);
  }
  return trouves;
}

/** Le geste principal de la phrase, ou "" si aucun verbe connu n'y est écrit. */
export function verbeJoue(narration: string): string {
  return verbesJoues(narration)[0] || "";
}

/**
 * Le geste déclaré se lit-il dans la phrase ? Oui quand un des verbes trouvés
 * est le geste annoncé, ou quand aucun verbe connu n'est écrit (on ne condamne
 * pas une phrase sobre sur un geste qu'elle sous-entend).
 */
export function gesteConforme(narration: string, declare: string): boolean {
  const joues = verbesJoues(narration);
  if (!joues.length) return true;
  return joues.includes(String(declare || "").toLowerCase());
}
