/**
 * Contrôle d'histoire avant la voix.
 *
 * Une vidéo peut tenir la durée et rester hors sujet : le modèle gratuit écrit
 * volontiers quinze variantes du même gag. Ce module mesure trois choses sur le
 * script fini, sans appeler l'IA :
 *   1. le sujet est-il encore là (mot-clé du titre ou du personnage) ;
 *   2. une formule de 3 mots ou plus revient-elle trop souvent ;
 *   3. un lieu revient-il sans rien apporter de neuf ;
 *   4. les étiquettes de temps (MOIS 3, JOUR 12) suivent-elles la narration.
 * Les problèmes trouvés servent de consignes à une régénération ciblée.
 */

export type StoryPlan = {
  accroche?: string;
  escalades?: string[];
  retournement?: string;
  chute?: string;
  personnage?: string;
  element?: string;
  motsCles?: string[];
};

type Scene = { narration?: string; text?: string };

export type StoryCheck = {
  ok: boolean;
  issues: string[];
  stats: {
    keywordScenes: number;
    total: number;
    keywordRatio: number;
    repeatedPhrases: string[];
    repeatedPlaces: string[];
    timeLabels: string[];
  };
};

/** Texte comparable : minuscules, sans accent, sans ponctuation. */
function norm(text: string): string {
  return String(text || "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9' ]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

const STOP = new Set(
  (
    "le la les un une des du de d au aux a et ou puis mais donc car que qui quoi dont ou " +
    "je tu il elle on nous vous ils elles me te se lui leur mon ma mes ton ta tes son sa ses " +
    "ce cet cette ces dans sur sous avec sans pour par vers chez est sont etait etre avoir ai as " +
    "plus moins tres trop encore deja tout tous toute toutes meme aussi comme si ne pas " +
    "sept huit six cinq quatre trois deux dix vingt cent moi toi chaque cette vers tous pendant quelqu quelque"
  ).split(/\s+/),
);

const words = (text: string): string[] =>
  norm(text)
    .split(" ")
    .filter(Boolean);

const content = (text: string): string[] => words(text).filter((w) => w.length > 3 && !STOP.has(w));

/**
 * Radical d'un mot : « morts », « morte » et « mort » doivent compter ensemble,
 * sinon un texte qui parle du mort est vu comme hors sujet du mot « morts ».
 */
function stem(word: string): string {
  // quatre lettres suffisent : « mort », « morts », « morte » partagent « mort » ;
  // « quartier » et « quartiers » partagent « quar ».
  return word.length > 4 ? word.slice(0, 4) : word;
}

/** Une phrase contient-elle un des mots-clés, à la flexion près ? */
function hasKey(hay: string, keys: string[]): boolean {
  const words = hay.split(" ");
  return keys.some((k) => {
    const s = stem(k);
    return words.some((w) => w.startsWith(s));
  });
}

/** Mots-clés du sujet et du plan : ce qui doit rester présent d'une scène à l'autre. */
export function storyKeywords(topic: string, plan?: StoryPlan | null): string[] {
  const out = new Set<string>();
  for (const w of words(topic)) {
    if (w.length >= 4 && !STOP.has(w)) out.add(w);
  }
  const extra = [plan?.personnage, plan?.element, ...(plan?.motsCles || [])].filter(Boolean) as string[];
  for (const e of extra) {
    for (const w of words(e)) if (w.length >= 4 && !STOP.has(w)) out.add(w);
  }
  return [...out];
}

/** Lieux qu'un décor peut montrer : on s'en sert pour repérer les retours. */
const PLACES = [
  "marche", "parc", "bus", "ecole", "boulangerie", "lavoir", "laverie", "couloir", "mairie",
  "cuisine", "sous-sol", "escalier", "gare", "rue", "magasin", "pharmacie", "poste", "toit",
  "cave", "atelier", "chambre", "salon", "jardin", "plage", "foret", "cinema", "restaurant",
  "hopital", "bibliotheque", "piscine", "parking", "ascenseur", "balcon", "grenier", "cour",
];

const TIME_LABEL = /\b(mois|jour|jours|an|ans|annee|annees|semaine|semaines)\s+(\d{1,3})\b/i;

/** Repères de temps à l'écran, dans l'ordre des scènes. */
export function timeLabels(scenes: Scene[]): { scene: number; label: string; unit: string; n: number }[] {
  const out: { scene: number; label: string; unit: string; n: number }[] = [];
  scenes.forEach((s, i) => {
    const m = TIME_LABEL.exec(norm(`${s.text || ""} ${s.narration || ""}`));
    if (m) out.push({ scene: i, label: `${m[1].toUpperCase()} ${m[2]}`, unit: m[1].toLowerCase(), n: Number(m[2]) });
  });
  return out;
}

/**
 * Retire les étiquettes de temps qui ne suivent pas la narration (la dernière
 * ressource : une histoire qui saute du MOIS 7 au MOIS 3 perd ses étiquettes
 * plutôt que de mentir à l'écran).
 */
export function repairTimeLabels<T extends Scene>(scenes: T[]): { scenes: T[]; removed: number } {
  const labels = timeLabels(scenes);
  let broken = false;
  for (let i = 1; i < labels.length; i++) if (labels[i].n <= labels[i - 1].n) broken = true;
  if (!broken || labels.length < 2) return { scenes, removed: 0 };
  let removed = 0;
  const out = scenes.map((s) => {
    const text = String(s.text || "");
    if (!TIME_LABEL.test(norm(text))) return s;
    removed++;
    const cleaned = text
      .replace(/\b(mois|jour|jours|an|ans|année|années|semaine|semaines)\s*\d{1,3}\b/gi, "")
      .replace(/^[\s:.,–—-]+|[\s:.,–—-]+$/g, "")
      .trim();
    return { ...s, text: cleaned };
  });
  return { scenes: out, removed };
}

/**
 * Applique les quatre règles. `issues` est vide quand tout va bien ; sinon ce
 * sont des consignes lisibles que `buildFixPrompt` sait envoyer au modèle.
 */
export function checkStory(script: { title?: string; scenes: Scene[] }, topic: string, plan?: StoryPlan | null): StoryCheck {
  const scenes = script.scenes || [];
  const total = scenes.length;
  const issues: string[] = [];

  // 1. Le sujet reste présent.
  const keys = storyKeywords(topic, plan);
  const hay = scenes.map((s) => norm(s.narration || ""));
  const withKey = hay.filter((h) => hasKey(h, keys)).length;
  const ratio = total ? withKey / total : 0;
  if (total >= 6 && ratio < 0.6) {
    issues.push(
      `Le sujet a disparu : seulement ${withKey} scènes sur ${total} parlent encore du titre. ` +
        `Garde un mot du sujet (${keys.slice(0, 6).join(", ")}) et le personnage récurrent dans au moins 60 % des scènes.`,
    );
  }

  // 1 ter. LE SUJET IMPOSÉ, mot pour mot. Le plan peut proposer des mots-clés,
  // mais il ne doit pas remplacer le sujet : on mesure aussi la part de scènes
  // qui reprennent un mot du sujet lui-même. Sans cette règle, le modèle
  // glissait d'un sujet (« chacun revient des morts 24 h ») vers un autre
  // (« il me vole mes affaires ») et le contrôle validait son propre détour.
  const topicKeys = storyKeywords(topic, null);
  if (total >= 6 && topicKeys.length >= 2) {
    const topicScenes = hay.filter((h) => hasKey(h, topicKeys)).length;
    if (topicScenes / total < 0.6) {
      issues.push(
        `Le sujet imposé n'est plus dans le texte : ${topicScenes} scènes sur ${total} reprennent un mot du sujet ` +
          `(${topicKeys.slice(0, 6).join(", ")}). Reprends ces mots dans au moins 60 % des scènes.`,
      );
    }
  }

  // 1 quater. Une durée écrite dans le sujet (« 24 h ») est la fenêtre de
  // l'histoire : elle doit revenir, sinon le spectateur oublie la règle.
  if (/\b(24|vingt[- ]quatre)\s*(h\b|heures)/i.test(String(topic || ""))) {
    const durScenes = hay.filter((h) => /(\b24\b|vingt[- ]quatre)/.test(h) && /heure/.test(h)).length;
    if (durScenes < 3) {
      issues.push(
        `Le sujet donne une durée (24 h) et seulement ${durScenes} scènes la rappellent. ` +
          `Montre au moins trois scènes dans cette fenêtre de vingt-quatre heures.`,
      );
    }
  }

  // 1 bis. Le personnage-clé du titre reste à l'écran : la moitié des scènes
  // au moins doit le nommer, sinon l'histoire parle d'autre chose.
  if (plan?.personnage) {
    const who = words(plan.personnage).filter((w) => w.length > 3 && !STOP.has(w));
    if (who.length) {
      const seen = hay.filter((h) => hasKey(h, who)).length;
      if (total >= 6 && seen / total < 0.5) {
        issues.push(
          `Le personnage-clé « ${plan.personnage} » n'apparaît que dans ${seen} scènes sur ${total}. ` +
            `Il doit être nommé dans au moins la moitié des scènes, et chaque gag tourne autour de lui.`,
        );
      }
    }
  }

  // 2. Aucune formule de 3 mots ou plus dans plus de 3 scènes.
  const counts = new Map<string, Set<number>>();
  hay.forEach((h, i) => {
    const ws = words(h);
    for (let n = 3; n <= 5; n++) {
      for (let j = 0; j + n <= ws.length; j++) {
        const gram = ws.slice(j, j + n).join(" ");
        // une formule 100 % mots vides n'est pas une formule
        if (gram.split(" ").every((w) => STOP.has(w))) continue;
        if (!counts.has(gram)) counts.set(gram, new Set());
        counts.get(gram)!.add(i);
      }
    }
  });
  // La phrase du sujet elle-même (« le voisin mort ») n'est pas du remplissage :
  // le héros doit pouvoir la répéter. Seules les formules qui ne sont pas faites
  // uniquement de mots du titre comptent comme répétition à corriger.
  const keySet = new Set(keys.map(stem));
  // La durée écrite dans le sujet (« vingt-quatre heures ») est la fenêtre de
  // l'histoire : elle DOIT revenir (règle 1 quater), donc elle n'est pas une
  // formule de remplissage.
  const isDurationPhrase = (gram: string) => /^(24|vingt) (quatre )?heures?$/.test(gram);
  const isSubjectPhrase = (gram: string) => {
    // Une formule qui nomme le personnage du titre (« le mort pâle ») n'est pas
    // du remplissage : c'est le sujet. On l'accepte dès qu'elle contient un mot
    // du sujet ; une formule vide (« sept pièces ») reste signalée.
    const full = gram.split(" ").filter((w) => !STOP.has(w) && w.length > 3);
    return full.length > 0 && full.some((w) => keySet.has(stem(w)));
  };
  const repeated = [...counts.entries()]
    .filter(([gram, set]) => set.size > 3 && !isSubjectPhrase(gram) && !isDurationPhrase(gram))
    .sort((a, b) => b[1].size - a[1].size)
    .map(([gram, set]) => `${gram} (${set.size} scènes)`);
  if (repeated.length) {
    issues.push(
      `Formule répétée : « ${repeated[0].replace(/ \(\d+ scènes\)$/, "")} » revient dans ` +
        `${repeated[0].match(/\((\d+) scènes\)/)?.[1]} scènes. Réécris ces scènes avec un fait neuf, pas la même phrase.`,
    );
  }

  // 2 bis. Une scène qui rejoue la même saynète avec un autre objet ne fait pas
  // avancer l'histoire. On compare les mots pleins de chaque scène, sans les
  // mots du sujet (ils doivent revenir) : au-delà de 70 % de recouvrement,
  // c'est un doublon.
  const isTopicWord = (w: string) => keySet.has(stem(w));
  const seen = hay.map((h) => new Set(content(h).filter((w) => !isTopicWord(w))));
  const dupes: string[] = [];
  for (let j = 1; j < seen.length; j++) {
    for (let i = 0; i < j; i++) {
      const a = seen[i];
      const b = seen[j];
      const small = Math.min(a.size, b.size);
      if (small < 2) continue;
      let common = 0;
      for (const w of b) if (a.has(w)) common++;
      if (common / small >= 0.7) {
        dupes.push(`scènes ${i + 1} et ${j + 1}`);
        break;
      }
    }
  }
  if (dupes.length) {
    issues.push(
      `Scènes qui rejouent la même saynète : ${dupes.slice(0, 3).join(", ")}. ` +
        `Chaque scène doit apporter un fait nouveau qui découle de la précédente, pas la même action avec un autre objet.`,
    );
  }

  // 2 ter. Le décor suit le texte : la moitié au moins des scènes doit dire où
  // elle se passe. Sinon le moteur choisit un lieu que le spectateur n'a jamais
  // entendu, et l'image ne répond plus à la phrase.
  if (total >= 6) {
    const namedPlaces = hay.filter((h) => PLACES.some((p) => new RegExp(`\\b${p}\\b`).test(h))).length;
    if (namedPlaces / total < 0.6) {
      issues.push(
        `Seulement ${namedPlaces} scènes sur ${total} nomment leur lieu. Nomme le lieu dans la phrase ` +
          `(mairie, boulangerie, bus, parc) : le décor affiché doit être celui que le texte dit.`,
      );
    }
  }

  // 3. Un lieu ne revient pas sans progression.
  const placeScenes = new Map<string, number[]>();
  hay.forEach((h, i) => {
    for (const p of PLACES) {
      if (new RegExp(`\\b${p}\\b`).test(h)) {
        if (!placeScenes.has(p)) placeScenes.set(p, []);
        placeScenes.get(p)!.push(i);
      }
    }
  });
  const flatPlaces: string[] = [];
  for (const [place, list] of placeScenes) {
    if (list.length < 2) continue;
    if (list.length > 3) {
      flatPlaces.push(`${place} (${list.length} scènes)`);
      issues.push(`Le lieu « ${place} » revient ${list.length} fois : trois scènes de ce lieu au maximum, et chaque retour doit apporter un fait neuf.`);
      continue;
    }
    for (let k = 1; k < list.length; k++) {
      const before = new Set(list.slice(0, k).flatMap((i) => content(scenes[i].narration || "")));
      const now = content(scenes[list[k]].narration || "");
      const fresh = now.filter((w) => !before.has(w)).length;
      if (now.length && fresh / now.length < 0.4) {
        flatPlaces.push(`${place} (retour sans rien de neuf)`);
        issues.push(
          `Le lieu « ${place} » revient à la scène ${list[k] + 1} sans progression : il ne dit presque rien de neuf. ` +
            `Change de lieu ou ajoute un fait, un objet, un chiffre nouveau.`,
        );
        break;
      }
    }
  }

  // 4. Les étiquettes de temps suivent la narration.
  const labels = timeLabels(scenes);
  const labelSeq: string[] = [];
  if (labels.length >= 2) {
    let broken = false;
    for (let i = 1; i < labels.length; i++) if (labels[i].n <= labels[i - 1].n) broken = true;
    labelSeq.push(...labels.map((l) => `${l.label} (scène ${l.scene + 1})`));
    if (broken) {
      issues.push(
        `Les étiquettes de temps reculent (${labelSeq.join(", ")}). Elles doivent avancer avec l'histoire, ` +
          `dans l'ordre des scènes, ou disparaître.`,
      );
    }
  }

  return {
    ok: issues.length === 0,
    issues,
    stats: {
      keywordScenes: withKey,
      total,
      keywordRatio: total ? withKey / total : 0,
      repeatedPhrases: repeated,
      repeatedPlaces: flatPlaces,
      timeLabels: labelSeq,
    },
  };
}
