/**
 * Le relecteur de sens, version stricte (séries 24 et 27).
 *
 * Quatre questions oui/non avec preuves de scène, plus TROIS PHRASES de sens
 * produites par le modèle à partir du SCRIPT (pas du sujet) :
 *   a) règle : quelle est la règle du monde ?
 *   b) but : que veut le héros et qu'est-ce qui l'en empêche ?
 *   c) chute : que change la chute ?
 * Si une phrase est vide, vague ou contredit le script, le script est KO et la
 * réécriture ciblée corrige les scènes citées par la phrase fautive.
 */

export type Question = { id: "regle" | "but" | "chute" | "noms"; ok: boolean; preuves: number[]; motif: string };
export type SensPhrases = { regle: string; but: string; chute: string };
export type SensVerdict = SensPhrases & { ok: boolean; problemes: string[]; scenes: number[] };
export type Relecture = { ok: boolean; questions: Question[]; sens?: SensVerdict; appels: number };

const IDS = ["regle", "but", "chute"] as const;

/** Le prompt : les scènes numérotées, les trois questions, le sens en 3 phrases, un JSON attendu. */
export function promptRelecture(scenes: { narration: string }[], topic: string, objectif: string): string {
  return [
    "Tu es le relecteur de sens d'un film vertical de 18 scènes. Tu ne réécris rien.",
    `SUJET : ${topic}`,
    `BUT DU HÉROS : ${objectif}`,
    "SCÈNES :",
    ...scenes.map((s, i) => `${i + 1}. ${String(s.narration || "").trim()}`),
    "",
    "Réponds à ces quatre questions par oui ou non, avec au moins deux numéros de scène en preuve pour chaque oui,",
    "et au moins un numéro pour chaque non.",
    "1. regle : la règle du sujet est-elle MONTREE dans au moins 6 scènes (pas seulement nommée) ?",
    "2. but : le héros garde-t-il le même but du début à la fin (aucun but qui change en route) ?",
    "3. chute : la chute (scène 18) répond-elle à l'accroche, en reprenant l'idée du sujet ?",
    "4. noms : chaque scène cite-t-elle AU PLUS DEUX prénoms (jamais trois) ? Pour un oui, cite deux scènes où c'est respecté ; pour un non, cite les numéros des scènes qui citent trois prénoms.",
    "Les QUATRE réponses (regle, but, chute, noms) sont obligatoires, noms compris.",
    "",
    "5. sens : à partir du SCRIPT ci-dessus (pas du sujet), écris TROIS phrases concrètes, une par champ :",
    "   a) regle : quelle est la règle du monde, telle que le film la montre ?",
    "   b) but : que veut le héros, et qu'est-ce qui l'en empêche ?",
    "   c) chute : que change la chute, précisément ?",
    "   Chaque phrase fait 8 mots minimum, cite un fait ou un objet du script, et donne les numéros de scène qui la prouvent.",
    "",
    'Réponds UNIQUEMENT par : {"regle":{"ok":true,"preuves":[2,5,8,11,14,17],"motif":""},"but":{"ok":true,"preuves":[1,9,18],"motif":""},"chute":{"ok":true,"preuves":[18],"motif":""},"noms":{"ok":true,"preuves":[3,7],"motif":""},"sens":{"regle":{"phrase":"...","scenes":[2,5,8]},"but":{"phrase":"...","scenes":[1,9]},"chute":{"phrase":"...","scenes":[18]}}}',
  ].join("\n");
}

function numero(v: any, n: number): number | null {
  const x = Math.round(Number(v));
  if (!Number.isFinite(x)) return null;
  if (x < 1 || x > n) return null;
  return x;
}

const MOTS_VIDES = new Set([
  "le", "la", "les", "un", "une", "des", "de", "du", "au", "aux", "et", "ou", "a", "en", "dans", "sur",
  "sous", "pour", "par", "avec", "sans", "ce", "cette", "ces", "son", "sa", "ses", "il", "elle", "ils",
  "elles", "on", "se", "ne", "pas", "qui", "que", "quoi", "dont", "est", "sont", "veut", "veulent",
  "peut", "peuvent", "fait", "font", "plus", "moins", "tres", "tout", "tous", "toute", "toutes",
  "change", "empeche", "regle", "monde", "heros", "histoire", "film", "script", "chose", "truc",
]);

const norm = (s: any) =>
  String(s || "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");

function motsPleins(texte: string): string[] {
  return norm(texte)
    .split(/[^a-z0-9']+/)
    .filter((w) => w.length >= 4 && !MOTS_VIDES.has(w));
}

/**
 * Vérifie les trois phrases de sens.
 * - vide : moins de 7 mots ou aucun mot porteur ;
 * - vague : phrase générique sans aucun mot du script (« c'est une règle importante ») ;
 * - contredit : négation explicite (« aucune règle », « ne change rien », « aucun but »…).
 * `scenesTexte` est le texte du script (narration + sujet) pour confronter les phrases.
 */
export function evaluerSens(
  sensBrut: any,
  scenesTexte: string,
  n: number,
): SensVerdict {
  const scriptMots = new Set(motsPleins(scenesTexte));
  const problemes: string[] = [];
  const scenes = new Set<number>();
  const phraseDe = (cle: string): string => {
    const v = sensBrut?.[cle];
    if (typeof v === "string") return v.replace(/\s+/g, " ").trim();
    if (v && typeof v === "object" && typeof v.phrase === "string") return v.phrase.replace(/\s+/g, " ").trim();
    return "";
  };
  const scenesDe = (cle: string): number[] => {
    const v = sensBrut?.[cle];
    const arr = v && typeof v === "object" && Array.isArray(v.scenes) ? v.scenes : Array.isArray(v?.preuves) ? v.preuves : [];
    return [...new Set(arr.map((x: any) => numero(x, n)).filter((x: number | null) => x !== null))] as number[];
  };
  const CONTREDIT = /aucune\s+regle|pas\s+de\s+regle|ne\s+change\s+rien|rien\s+ne\s+change|aucun\s+but|aucun\s+obstacle|sans\s+rapport|aucune\s+chute|n'importe quoi/i;
  const VAGUE = /^(c'est|il y a|il s'agit|le film|le script|l'histoire)\b.{0,40}\b(important|interessant|bien|normal|simple|classique)\b/i;
  const textes: SensPhrases = { regle: "", but: "", chute: "" };
  for (const cle of IDS) {
    const phrase = phraseDe(cle);
    textes[cle] = phrase;
    // Les scènes citées sont collectées même si la phrase est vague : la
    // réécriture ciblée doit corriger CES scènes.
    for (const sc of scenesDe(cle)) scenes.add(sc);
    const cl = { regle: "la règle", but: "le but", chute: "la chute" }[cle];
    const mots = phrase.split(/\s+/).filter((w) => /[a-zà-ÿ0-9]/i.test(w));
    if (!phrase || mots.length < 7) {
      problemes.push(`${cl} : phrase vide ou trop vague (${mots.length} mot(s), 7 minimum).`);
      continue;
    }
    if (CONTREDIT.test(phrase)) {
      problemes.push(`${cl} : la phrase contredit le script (« ${phrase.slice(0, 80)} »).`);
      continue;
    }
    if (VAGUE.test(phrase)) {
      problemes.push(`${cl} : phrase générique sans fait du script (« ${phrase.slice(0, 80)} »).`);
      continue;
    }
    const pleins = motsPleins(phrase);
    if (pleins.length && scriptMots.size && !pleins.some((w) => scriptMots.has(w))) {
      problemes.push(`${cl} : la phrase ne reprend aucun fait du script (« ${phrase.slice(0, 80)} »).`);
      continue;
    }
  }
  const ok = problemes.length === 0;
  return { ...textes, ok, problemes, scenes: [...scenes].sort((a, b) => a - b) };
}

/**
 * Lit la réponse du relecteur. Sans preuve valable, la question compte comme
 * « non » : on ne garde pas un « oui » qui ne cite aucune scène.
 * `scenesTexte` (optionnel) sert à juger les trois phrases de sens.
 */
export function lireRelecture(raw: string, n: number, scenesTexte?: string): Relecture | null {
  const t = String(raw || "").replace(/```[a-z]*/g, "");
  const start = t.indexOf("{");
  const end = t.lastIndexOf("}");
  if (start < 0 || end <= start) return null;
  let parsed: any = null;
  try {
    parsed = JSON.parse(t.slice(start, end + 1));
  } catch {
    return null;
  }
  const questions: Question[] = [];
  for (const id of IDS) {
    const q = parsed?.[id];
    if (!q || typeof q.ok !== "boolean") return null;
    const preuves = [...new Set((Array.isArray(q.preuves) ? q.preuves : []).map((v: any) => numero(v, n)).filter((v: number | null) => v !== null))] as number[];
    const motif = String(q.motif || "").replace(/\s+/g, " ").trim().slice(0, 160);
    const ok = q.ok && preuves.length >= (id === "chute" ? 1 : 2);
    if (!ok && !preuves.length) return null;
    questions.push({ id, ok, preuves, motif });
  }
  const qn = parsed?.noms;
  if (!qn || typeof qn.ok !== "boolean") return null;
  {
    const preuves = [...new Set((Array.isArray(qn.preuves) ? qn.preuves : []).map((v: any) => numero(v, n)).filter((v: number | null) => v !== null))] as number[];
    const motif = String(qn.motif || "").replace(/\s+/g, " ").trim().slice(0, 160);
    const okNoms = qn.ok && preuves.length >= 1;
    if (!okNoms && !preuves.length) return null;
    questions.push({ id: "noms", ok: okNoms, preuves, motif });
  }
  // Les trois phrases de sens : obligatoires dès qu'elles sont demandées au
  // modèle. Un ancien appel sans « sens » reste lisible (compatibilité tests),
  // mais le générateur les demande toujours (promptRelecture).
  let sens: SensVerdict | undefined;
  if (parsed?.sens !== undefined) {
    sens = evaluerSens(parsed.sens, String(scenesTexte || ""), n);
  }
  let ok = questions.every((q) => q.ok) && (!sens || sens.ok);
  if (questions[0].ok && questions[0].preuves.length < 6) ok = false;
  if (!questions[2].preuves.includes(n)) questions[2].ok = false;
  if (!questions[2].ok) ok = false;
  return { ok, questions, sens, appels: 1 };
}

/** Les scènes à relancer : celles citées par une question fausse ou par le sens KO. */
export function scenesARelancer(rel: Relecture, n: number): number[] {
  const out = new Set<number>();
  for (const q of rel.questions) {
    if (q.ok) continue;
    for (const p of q.preuves) out.add(Math.min(n, Math.max(1, p)));
  }
  if (rel.sens && !rel.sens.ok) {
    for (const p of rel.sens.scenes) out.add(Math.min(n, Math.max(1, p)));
  }
  return [...out].sort((a, b) => a - b).slice(0, 3);
}

/** Le prompt d'une relance ciblée, avec le motif du relecteur (questions et sens). */
export function promptRelance(scenes: { narration: string }[], indices: number[], rel: Relecture): string {
  const motifs = rel.questions.filter((q) => !q.ok).map((q) => `${q.id} : ${q.motif || "question fausse"}`);
  if (rel.sens && !rel.sens.ok) {
    for (const p of rel.sens.problemes) motifs.push(`sens : ${p}`);
  }
  return [
    "Tu réécris UNE scène pour corriger un défaut de sens. Garde la distribution et le décor.",
    `DÉFAUTS : ${motifs.join(" | ")}`,
    ...(rel.questions.some((q) => q.id === "noms" && !q.ok) ? ["Garde 2 personnages : les autres restent hors scène ou sans nom."] : []),
    ...(rel.sens && !rel.sens.ok
      ? [
          `RÈGLE DU MONDE (phrase du relecteur) : ${rel.sens.regle}`,
          `BUT ET OBSTACLE : ${rel.sens.but}`,
          `CE QUE CHANGE LA CHUTE : ${rel.sens.chute}`,
          "Corrige CES scènes pour que la règle, le but et la chute soient vrais à l'écran.",
        ]
      : []),
    `SCÈNE ${indices[0] + 1} ACTUELLE : ${String(scenes[indices[0]]?.narration || "").trim()}`,
    indices[0] === scenes.length - 1
      ? "C'est la chute : reprends un mot du sujet, réponds à l'accroche, 12 mots maximum."
      : "Montre la règle du sujet par un geste concret, sans changer le but du héros.",
    `Réponds UNIQUEMENT par un JSON : {"narration":"2 ou 3 phrases de 5 à 9 mots"}`,
  ].join("\n");
}

/**
 * Plafonds GLOBAUX de mentions de prénom sur tout le film (≈ 90 s, 18 scènes) :
 * héros ≤ 10, secondaire ≤ 6, troisième ≤ 4. Au prorata pour un autre nombre
 * de scènes.
 */
export function plafondsPrenoms(n: number): Record<"heros" | "secondaire" | "central", number> {
  const nn = Math.max(1, n || 1);
  return {
    heros: Math.max(1, Math.round((10 * nn) / 18)),
    secondaire: Math.max(1, Math.round((6 * nn) / 18)),
    central: Math.max(1, Math.round((4 * nn) / 18)),
  };
}

/** Compte les occurrences d'un prénom (mot entier) dans un texte. */
function compterNom(texte: string, nom: string): number {
  const bas = String(texte || "").toLowerCase();
  const n = neNormalise(nom);
  if (!n) return 0;
  const estLettre = (ch: string) => /[a-zà-öø-ÿ]/.test(ch);
  let c = 0, pos = 0;
  while ((pos = bas.indexOf(n, pos)) >= 0) {
    const av = pos > 0 ? bas[pos - 1] : " ";
    const ap = pos + n.length < bas.length ? bas[pos + n.length] : " ";
    if (!estLettre(av) && !estLettre(ap)) c++;
    pos += n.length;
  }
  return c;
}
function neNormalise(s: string): string {
  return String(s || "").trim().toLowerCase();
}

export type PlafondPrenoms = {
  ok: boolean;
  counts: Record<string, number>;
  caps: Record<string, number>;
  detail: {
    voix: Record<string, number>;
    sousTitres: Record<string, number>;
    titres: Record<string, number>;
  };
  scenesTropChargees: number[];
  avertissements: string[];
  titreAvecPrenom: number;
};

/**
 * Plafond GLOBAL des mentions de prénoms : voix (narration) + sous-titres
 * (text affiché) + titres de scène. Plafonds : héros ≤ 10, secondaire ≤ 6,
 * troisième ≤ 4 sur ≈ 90 s.
 */
export function plafondPrenoms(
  scenes: { narration?: string; text?: string; titre?: string }[],
  distribution: any,
): PlafondPrenoms {
  const n = scenes.length || 1;
  const caps = plafondsPrenoms(n);
  const counts: Record<string, number> = { heros: 0, secondaire: 0, central: 0 };
  const voix: Record<string, number> = { heros: 0, secondaire: 0, central: 0 };
  const sousTitres: Record<string, number> = { heros: 0, secondaire: 0, central: 0 };
  const titres: Record<string, number> = { heros: 0, secondaire: 0, central: 0 };
  const parScene: { i: number; total: number }[] = [];
  scenes.forEach((sc, i) => {
    let total = 0;
    for (const role of ["heros", "secondaire", "central"]) {
      const nom = String(distribution?.[role]?.nom || "").trim();
      if (!nom) continue;
      const v = compterNom(sc.narration || "", nom);
      const s = compterNom(sc.text || "", nom);
      const t = compterNom(sc.titre || "", nom);
      voix[role] += v;
      sousTitres[role] += s;
      titres[role] += t;
      const c = v + s + t;
      counts[role] += c;
      total += c;
    }
    if (total) parScene.push({ i, total });
  });
  const scenesTropChargees = parScene.sort((a, b) => b.total - a.total).map((x) => x.i).slice(0, 4);
  const avertissements: string[] = [];
  for (const role of ["heros", "secondaire", "central"]) {
    if (counts[role] > caps[role]) {
      const nom = String(distribution?.[role]?.nom || role);
      avertissements.push(
        "Prénom trop répété : " + nom + " " + counts[role] + " fois (voix " + voix[role] + ", sous-titres " + sousTitres[role] + ", titres " + titres[role] + " ; plafond " + caps[role] + " sur " + n + " scènes).",
      );
    }
  }
  const titreAvecPrenom = scenes.filter((sc) => {
    for (const role of ["heros", "secondaire", "central"]) {
      const nom = String(distribution?.[role]?.nom || "").trim();
      if (nom && compterNom(sc.titre || "", nom) > 0) return true;
    }
    return false;
  }).length;
  return { ok: avertissements.length === 0, counts, caps, detail: { voix, sousTitres, titres }, scenesTropChargees, avertissements, titreAvecPrenom };
}
