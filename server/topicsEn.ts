import type { Style } from "./styles";

/**
 * Sujets anglais : mêmes deux familles que les sujets français
 * (« Chaque jour, sur la durée » et « Dans ce monde / dans cette ville »).
 * La règle est écrite en anglais pour que la voix et les sous-titres
 * soient anglais de bout en bout.
 */
export const TOPICS_EN: Record<string, { label: string; topics: string[] }[]> = {
  roblox: [
    {
      label: "Every day, over time",
      topics: [
        "Every day for a year, someone in town forgets their own name",
        "Every month for five years, a house disappears from the street",
        "Every night for a month, a door opens by itself",
        "Every day for two years, your double takes a little more of your life",
        "Every week for a year, everyone gets a letter from their own future",
        "Every day for three months, every lie leaves a stain on your skin",
        "Every day for a year, someone can hear what you are thinking",
        "Every day for thirty days, nobody in town is allowed to sleep",
      ],
    },
    {
      label: "In this world / in this town",
      topics: [
        "In this town, nobody goes out after 6 p.m. and nobody says why",
        "In this world, houses are built inside the mouths of animals",
        "In this town, street names change when you turn your back",
        "In this world, you pay for everything with your memories",
        "In this town, the city hall posts the day every resident leaves",
        "In this world, children choose their parents",
        "In this town, the houses remember everyone who ever lived there",
        "In this world, everybody has a double somewhere",
      ],
    },
    {
      label: "In this town: one rule, one exception",
      topics: [
        "In this town, the sun is won at tug of war and we have not won in ten years",
        "In this town, people live inside the mouth of a giant crocodile: every morning we brush its teeth",
        "In this town, at night your footprints light up: red means hide",
        "In this town, every child looks exactly like their father — except me",
        "In this town, every dad comes back with the milk in five minutes: mine left eight years ago",
        "In this town, whoever wakes up first becomes king for the day",
      ],
    },
  ],
  toon: [
    {
      label: "Every day, over time",
      topics: [
        "Every day for a year, objects move around while you sleep",
        "Every week for six months, it rains upside down for a whole day",
        "Every month for ten years, everyone in town grows one year older",
        "Every day for a month, the night belongs to the children",
        "Every week for two years, memories are sold at the flea market",
        "Every Monday for a year, the day lasts forty-eight hours",
        "Every day for six months, your dog follows you and never sleeps",
        "Every day for a year, letters arrive before anyone writes them",
      ],
    },
    {
      label: "In this world / in this town",
      topics: [
        "In this town, the houses change street at night",
        "In this world, animals vote in your place",
        "In this town, one resident in ten does not exist on paper",
        "In this world, you pick your job at seven and you can never change",
        "In this town, the market square only appears after the rain",
        "In this town, the neighbours' music tells their whole day",
        "In this world, nobody has ever seen the sea",
        "In this town, every building has one floor nobody ever visits",
      ],
    },
    {
      label: "In this town: one rule, one exception",
      topics: [
        "In this town, the houses breathe at night and mine holds its breath",
        "In this town, the sea rises one floor every year and my grandparents refuse to move",
        "In this town, you can lend your shadow for one night: mine came back with memories that are not mine",
        "In this town, your job is chosen by the street you were born on: I was born on the pavement",
        "In this town, dogs vote instead of people and mine has opinions",
        "In this town, you hear your neighbour's music every time he lies",
      ],
    },
  ],
  cartoon2d: [
    {
      label: "Every day, over time",
      topics: [
        "Every day for a year, you can erase one memory: which one?",
        "Every month for five years, you can relive one day: which one?",
        "Every day for thirty days, you can hear your family's thoughts: do you listen?",
        "Every day for six months, you can stop time for one minute: when?",
        "Every week for two years, you can lie once with no consequences: to who?",
        "Every year for ten years, you can give one memory back: which one?",
        "For a year, your double lives your life: do you let it?",
        "Every day for seven days, you can only say one word: which one?",
      ],
    },
    {
      label: "In this world / in this town",
      topics: [
        "In this town, you can take a stranger's place: do you do it?",
        "In this world, you can learn your real name: do you ask?",
        "In this town, doors only open once: which one do you keep?",
        "In this world, you can save one person: who?",
        "In this town, your shadow talks to you for an hour a day: do you listen?",
        "In this world, you can change your face: do you?",
        "In this town, everybody knows your secret: do you stay?",
        "In this world, you can sleep for twenty years: do you?",
      ],
    },
    {
      label: "In this town: you choose",
      topics: [
        "In this town, every relationship gives you three mistakes: I have one left",
        "What if the person you love could see every one of your nights?",
        "What if you fell into a coma for a hundred years but could hear everything?",
        "In this town, once a year you spend twenty-four hours in someone else's body: who?",
        "In this town, every morning you can give one memory back to someone: which one?",
        "What if your best friend had been reading your diary for a year?",
      ],
    },
  ],
};

export const CTA_EN: Record<string, string> = {
  roblox: "Would you have opened that door?",
  toon: "What would you have done?",
  cartoon2d: "So what do you pick: open it, or run?",
};

export const NICHE_TAGS_EN: Record<string, string[]> = {
  roblox: ["#storytime", "#mystery", "#truestory"],
  toon: ["#animatedstory", "#storytime", "#mystery"],
  cartoon2d: ["#chooseone", "#interactivestory", "#animatedstory"],
};

export function topicsFor(style: Style, lang: string): string[] {
  if (String(lang || "").toLowerCase().startsWith("en")) {
    const groups = TOPICS_EN[style.id];
    if (groups?.length) return groups.flatMap((g) => g.topics);
  }
  return style.topics;
}

export function topicGroupsFor(style: Style, lang: string): { label: string; topics: string[] }[] {
  if (String(lang || "").toLowerCase().startsWith("en") && TOPICS_EN[style.id]?.length) return TOPICS_EN[style.id];
  return style.topicGroups || [{ label: "Sujets", topics: style.topics }];
}
