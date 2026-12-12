export type Palette = {
  bg1: string;
  bg2: string;
  ink: string;
  accent: string;
  accent2: string;
  skin: string;
  hair: string;
  shirt: string;
  bubble: string;
};

/** Direction artistique du dessin animé, appliquée par le moteur de rendu. */
export type Look = "roblox" | "toon" | "cartoon2d";

export type Style = {
  id: string;
  name: string;
  emoji: string;
  tagline: string;
  look: Look;
  tone: string;
  voice: string;
  cta: string;
  /** Précision affichée dans l'app : le style est visuel, pas un sujet. */
  note?: string;
  /** Hashtag propre au style (jamais une marque). */
  hashtag: string;
  /** 3 hashtags de niche pour la légende (la recette : 3 niche + 2 sujet). */
  nicheTags: string[];
  /** Deux accroches utilisées pour l'aperçu du style dans l'app. */
  samples: [string, string];
  /** La seconde vignette du style (autre accroche). */
  samplesAlt: [string, string];
  palette: Palette;
  emojis: string[];
  /** Tous les sujets du style (les deux familles mises bout à bout). */
  topics: string[];
  /** Les sujets par famille : « chaque jour, sur la durée » et « dans ce monde / cette ville ». */
  topicGroups?: { label: string; topics: string[] }[];
};

export const STYLES: Style[] = [
  {
    id: "roblox",
    name: "Histoires Roblox",
    emoji: "🧱",
    tagline: "Personnages en blocs, gags en série",
    look: "roblox",
    note: "Style de dessin uniquement : les histoires ne parlent jamais de Roblox ni de jeux vidéo.",
    hashtag: "#storytime",
    nicheTags: ["#storytime", "#humour", "#histoirevraie"],
    tone:
      "storytime, léger, drôle, absurde, très concret ; le héros subit la règle avec humour ; chaque scène apporte un petit gag ou un détail ridicule",
    voice: "fr-homme",
    cta: "Tu aurais ouvert la porte, toi ?",
    samples: ["J'AI OUVERT", "LA PORTE INTERDITE"],
    samplesAlt: ["MA MAISON", "A CHANGÉ"],
    palette: {
      bg1: "#0a1024",
      bg2: "#1b2b54",
      ink: "#ffffff",
      accent: "#3f7ae8",
      accent2: "#d94a78",
      skin: "#e9c8ac",
      hair: "#2b1d16",
      shirt: "#2e63c8",
      bubble: "#ffffff",
    },
    emojis: ["🚪", "🏠", "🌙", "🗝️", "👀", "🕯️", "🪟", "👣"],
    topics: [],
    topicGroups: [
      {
        label: "Chaque jour, sur la durée",
        topics: [
          "Chaque jour pendant un an, quelqu'un perd son prénom pour toujours",
          "Chaque jour pendant six mois, une maison disparaît de la ville",
          "Chaque jour pendant dix ans, les parents vieillissent d'un an",
          "Chaque nuit pendant un mois, une porte s'ouvre toute seule",
          "Chaque jour pendant deux ans, ton double prend un peu plus ta place",
          "Chaque semaine pendant un an, tout le monde reçoit une lettre de son futur",
          "Chaque mois pendant cinq ans, quelqu'un du quartier revient d'entre les morts",
          "Chaque jour pendant trente jours, personne n'a le droit de dormir",
          "Chaque jour pendant trois mois, les mensonges laissent une tache sur la peau",
          "Chaque jour pendant un an, quelqu'un entend ce que tu penses",
        ],
      },
      {
        label: "Dans ce monde / dans cette ville",
        topics: [
          "Dans cette ville, personne ne sort après 18 h et personne ne dit pourquoi",
          "Dans ce monde, les maisons sont bâties dans la bouche des animaux",
          "Dans cette ville, les rues changent de nom quand on a le dos tourné",
          "Dans ce monde, on paie tout avec ses souvenirs",
          "Dans cette ville, il y a une rue que personne n'a jamais vue du même côté",
          "Dans ce monde, les enfants choisissent leurs parents",
          "Dans cette ville, la mairie affiche la date de départ de chaque habitant",
          "Dans ce monde, la mer n'existe que dans les histoires",
          "Dans cette ville, les maisons se souviennent de tous leurs habitants",
          "Dans ce monde, tout le monde a un double quelque part",
        ],
      },
      {
        label: "Dans cette ville : une règle, une exception",
        topics: [
          "Dans cette ville, le soleil se gagne au tir à la corde et personne ne nous laisse gagner",
          "Dans cette ville, on habite dans la bouche d'un crocodile géant et chaque matin il faut lui brosser les dents",
          "Dans cette ville, la nuit, tes traces de pas s'allument : le rouge veut dire cache-toi",
          "Dans cette ville, chaque enfant ressemble exactement à son père… sauf moi",
          "Dans cette ville, tous les papas reviennent avec le lait en cinq minutes : le mien est parti il y a huit ans",
          "Dans cette ville, le premier qui se réveille devient roi pour la journée",
          "Dans cette ville, quand le géant de la colline te salue, tu dois le saluer en retour",
          "Dans cette ville, personne n'a le droit d'applaudir, alors chaque soir j'entends des claquements",
        ],
      },
    ],
  },
  {
    id: "toon",
    name: "Dessin animé",
    emoji: "🎬",
    tagline: "Personnages ronds, lumière et ombres",
    look: "toon",
    note: "Style de dessin uniquement : aucune marque, aucun jeu, aucune plateforme dans les histoires.",
    hashtag: "#histoire",
    nicheTags: ["#dessinanime", "#histoire", "#mystere"],
    tone: "histoire racontée, tension légère, humour noir, rythme rapide, phrases parlées",
    voice: "fr-femme",
    cta: "Et toi, tu aurais fait quoi ?",
    samples: ["UN SEUL BRUIT", "ET ILS ARRIVENT"],
    samplesAlt: ["TON CHIEN", "LE SAIT DÉJÀ"],
    // palette de dessin animé : couleurs franches, ciel de jour, contours noirs
    palette: {
      bg1: "#7ccbf0",
      bg2: "#e9f7ff",
      ink: "#ffffff",
      accent: "#ffd23f",
      accent2: "#3b82f6",
      skin: "#f7c6a0",
      hair: "#241812",
      shirt: "#2f9e5f",
      pants: "#2f3b52",
      bubble: "#ffffff",
    },
    emojis: ["🐕", "🌙", "🚌", "🏢", "👣", "🔔", "🪟", "🚦"],
    topics: [],
    topicGroups: [
      {
        label: "Chaque jour, sur la durée",
        topics: [
          "Chaque jour pendant un an, les objets changent de place quand tu dors",
          "Chaque semaine pendant six mois, la pluie tombe à l'envers un jour entier",
          "Chaque mois pendant dix ans, tout le monde grandit d'un an",
          "Chaque jour pendant un mois entier, la nuit appartient aux enfants",
          "Chaque jour pendant un an, un habitant de la ville ne dort jamais",
          "Chaque semaine pendant deux ans, les souvenirs s'achètent en brocante",
          "Chaque jour pendant cent jours, personne n'a le droit de parler",
          "Chaque lundi pendant un an, la journée dure 48 heures",
          "Chaque jour pendant six mois, ton animal te suit sans jamais dormir",
          "Chaque jour pendant un an, les lettres arrivent avant qu'on les écrive",
        ],
      },
      {
        label: "Dans ce monde / dans cette ville",
        topics: [
          "Dans cette ville, les maisons changent de rue la nuit",
          "Dans ce monde, les animaux votent à ta place",
          "Dans cette ville, un habitant sur dix n'existe pas sur les registres",
          "Dans ce monde, les souvenirs s'achètent en brocante",
          "Dans cette ville, la place du marché n'apparaît qu'après la pluie",
          "Dans ce monde, on choisit son métier à sept ans et on ne peut plus changer",
          "Dans cette ville, la musique des voisins raconte leur journée",
          "Dans ce monde, personne n'a jamais vu la mer",
          "Dans cette ville, chaque immeuble a un étage que personne ne visite",
          "Dans ce monde, la nuit, les rues appartiennent aux enfants",
        ],
      },
      {
        label: "Dans cette ville : une règle, une exception",
        topics: [
          "Dans cette ville, les maisons respirent la nuit et la mienne retient son souffle",
          "Dans cette ville, la mer monte d'un étage chaque année et mes grands-parents refusent de déménager",
          "Dans cette ville, on prête son ombre pour une nuit : la mienne est revenue avec des souvenirs qui ne sont pas les miens",
          "Dans cette ville, ton métier est choisi par la rue où tu es né : moi je suis né sur le trottoir",
          "Dans cette ville, les chiens votent à la place des habitants et le mien a des idées",
          "Dans cette ville, on entend la musique du voisin chaque fois qu'il ment",
          "Dans cette ville, il pleut tous les mardis sauf sur une seule maison",
          "Dans cette ville, la bibliothèque rend des livres que personne n'a écrits",
        ],
      },
    ],
  },
  {
    id: "cartoon2d",
    name: "Cartoon 2D",
    emoji: "🎞️",
    tagline: "Personnages à grosse tête, séries à choix",
    look: "cartoon2d",
    note: "Style de dessin uniquement : l'histoire s'adresse au spectateur, sans citer de jeu ni de marque.",
    hashtag: "#tuChoisis",
    nicheTags: ["#choix", "#histoireinteractive", "#dessinanime"],
    tone: "série à choix, dilemme, suspense, adresse-toi directement au spectateur",
    voice: "fr-femme",
    cta: "Tu choisis quoi : tu ouvres, ou tu fuis ?",
    samples: ["TU ENTENDS", "UN BRUIT…"],
    samplesAlt: ["TU CHOISIS", "OU TU FUIS ?"],
    palette: {
      bg1: "#0d1530",
      bg2: "#26375f",
      ink: "#ffffff",
      accent: "#ffd23f",
      accent2: "#f2a6b8",
      skin: "#f7dcc4",
      hair: "#4a2e1e",
      shirt: "#2f63d1",
      bubble: "#ffffff",
    },
    emojis: ["🚪", "📱", "🌙", "🕯️", "🪞", "🛗", "💬", "❓"],
    topics: [],
    topicGroups: [
      {
        label: "Chaque jour, sur la durée",
        topics: [
          "Chaque jour pendant un an, tu peux effacer un souvenir : lequel ?",
          "Chaque mois pendant cinq ans, tu peux revivre une journée : laquelle ?",
          "Chaque jour pendant trente jours, tu entends les pensées de ta famille : tu écoutes ?",
          "Chaque jour pendant six mois, tu peux arrêter le temps une minute : quand ?",
          "Chaque semaine pendant deux ans, tu peux mentir une fois sans conséquence : à qui ?",
          "Chaque année pendant dix ans, tu peux rendre un souvenir à quelqu'un : lequel ?",
          "Pendant un an, ton double vit ta vie : tu le laisses faire ?",
          "Chaque jour pendant sept jours, tu ne peux dire qu'un mot : lequel ?",
          "Chaque mois pendant trois ans, tu vois ta dernière seconde : tu veux la voir ?",
          "Chaque jour pendant un an, tu choisis qui se souviendra de toi : qui ?",
        ],
      },
      {
        label: "Dans ce monde / dans cette ville",
        topics: [
          "Dans cette ville, tu peux prendre la place d'un inconnu : tu le fais ?",
          "Dans ce monde, tu peux connaître ton vrai prénom : tu demandes ?",
          "Dans cette ville, les portes n'ouvrent qu'une seule fois : laquelle tu gardes ?",
          "Dans ce monde, tu peux sauver une personne : laquelle ?",
          "Dans cette ville, ton ombre te parle une heure par jour : tu l'écoutes ?",
          "Dans ce monde, tu peux changer de visage : tu changes ?",
          "Dans cette ville, tout le monde connaît ton secret : tu restes ?",
          "Dans ce monde, tu peux dormir vingt ans : tu le fais ?",
          "Dans cette ville, une place se libère chaque année : tu la prends ?",
          "Dans ce monde, on te propose la vie d'un inconnu : tu acceptes ?",
        ],
      },
      {
        label: "Dans cette ville : c'est toi qui choisis",
        topics: [
          "Dans cette ville, chaque relation te donne trois erreurs : il t'en reste une",
          "Et si la personne que tu aimes voyait toutes tes nuits ?",
          "Et si tu tombais dans le coma cent ans en entendant tout ?",
          "Dans cette ville, une fois par an, tu vis vingt-quatre heures dans le corps de quelqu'un d'autre : qui ?",
          "Dans cette ville, chaque matin tu peux rendre un souvenir à quelqu'un : lequel ?",
          "Et si ta meilleure amie lisait ton journal depuis un an ?",
          "Dans cette ville, tout le monde voit le nombre de jours qu'il te reste : tu regardes le tien ?",
          "Et si tu pouvais revivre la dernière heure de quelqu'un : qui ?",
        ],
      },
    ],
  },
];

// `topics` reste la liste à plat : le reste du code n'a pas à connaître les familles.
for (const s of STYLES) {
  if (s.topicGroups?.length) s.topics = s.topicGroups.flatMap((g) => g.topics);
}

export function getStyle(id: string): Style {
  return STYLES.find((s) => s.id === id) || STYLES[0];
}

export function isStyleId(id: string): boolean {
  return STYLES.some((s) => s.id === id);
}
