/**
 * Le relecteur de sens, version stricte.
 *
 * Quatre questions, une réponse oui/non et des numéros de scène comme preuve :
 *   1. la règle du sujet est-elle montrée dans au moins 6 scènes ?
 *   2. le héros garde-t-il le même but du début à la fin ?
 *   3. la chute répond-elle à l'accroche ?
 *   4. chaque scène cite-t-elle au plus 2 prénoms ?
 * Une réponse « non » n'est pas un avis : c'est une preuve à vérifier. Le code
 * refuse une réponse sans preuve, et une règle violée déclenche une relance.
 */

export type Question = { id: "regle" | "but" | "chute" | "noms"; ok: boolean; preuves: number[]; motif: string };
export type Relecture = { ok: boolean; questions: Question[]; appels: number };

const IDS = ["regle", "but", "chute"] as const;

/** Le prompt : les scènes numérotées, les trois questions, un JSON attendu. */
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
    'Réponds UNIQUEMENT par : {"regle":{"ok":true,"preuves":[2,5,8,11,14,17],"motif":""},"but":{"ok":true,"preuves":[1,9,18],"motif":""},"chute":{"ok":true,"preuves":[18],"motif":""},"noms":{"ok":true,"preuves":[3,7],"motif":""}}',
  ].join("\n");
}

function numero(v: any, n: number): number | null {
  const x = Math.round(Number(v));
  if (!Number.isFinite(x)) return null;
  if (x < 1 || x > n) return null;
  return x;
}

/**
 * Lit la réponse du relecteur. Sans preuve valable, la question compte comme
 * « non » : on ne garde pas un « oui » qui ne cite aucune scène.
 */
export function lireRelecture(raw: string, n: number): Relecture | null {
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
    // Un oui sans preuve ne vaut pas un oui ; un non sans scène citée ne dit rien.
    // La chute se prouve par sa seule scène (la dernière) ; les deux autres
    // questions en demandent au moins deux.
    const ok = q.ok && preuves.length >= (id === "chute" ? 1 : 2);
    if (!ok && !preuves.length) return null;
    questions.push({ id, ok, preuves, motif });
  }
  // Question 4 OBLIGATOIRE : au plus 2 prénoms par scène. Une réponse à trois
  // questions n'est plus une relecture complète (le verdict noms se perdait).
  const qn = parsed?.noms;
  if (!qn || typeof qn.ok !== "boolean") return null;
  {
    const preuves = [...new Set((Array.isArray(qn.preuves) ? qn.preuves : []).map((v: any) => numero(v, n)).filter((v: number | null) => v !== null))] as number[];
    const motif = String(qn.motif || "").replace(/\s+/g, " ").trim().slice(0, 160);
    // Un oui sans aucun numéro de scène ne vaut pas un oui.
    const okNoms = qn.ok && preuves.length >= 1;
    if (!okNoms && !preuves.length) return null;
    questions.push({ id: "noms", ok: okNoms, preuves, motif });
  }
  const ok = questions.every((q) => q.ok);
  // La règle doit citer six scènes quand elle est vraie.
  if (questions[0].ok && questions[0].preuves.length < 6) return null;
  // La chute se juge sur la dernière scène.
  if (!questions[2].preuves.includes(n)) questions[2].ok = false;
  return { ok, questions, appels: 1 };
}

/** Les scènes à relancer : celles citées par une question fausse. */
export function scenesARelancer(rel: Relecture, n: number): number[] {
  const out = new Set<number>();
  for (const q of rel.questions) {
    if (q.ok) continue;
    for (const p of q.preuves) out.add(Math.min(n, Math.max(1, p)));
  }
  return [...out].sort((a, b) => a - b).slice(0, 3);
}

/** Le prompt d'une relance ciblée, avec le motif du relecteur. */
export function promptRelance(scenes: { narration: string }[], indices: number[], rel: Relecture): string {
  const motifs = rel.questions.filter((q) => !q.ok).map((q) => `${q.id} : ${q.motif || "question fausse"}`);
  return [
    "Tu réécris UNE scène pour corriger un défaut de sens. Garde la distribution et le décor.",
    `DÉFAUTS : ${motifs.join(" | ")}`,
    ...(rel.questions.some((q) => q.id === "noms" && !q.ok) ? ["Garde 2 personnages : les autres restent hors scène ou sans nom."] : []),
    `SCÈNE ${indices[0] + 1} ACTUELLE : ${String(scenes[indices[0]]?.narration || "").trim()}`,
    indices[0] === scenes.length - 1
      ? "C'est la chute : reprends un mot du sujet, réponds à l'accroche, 12 mots maximum."
      : "Montre la règle du sujet par un geste concret, sans changer le but du héros.",
    `Réponds UNIQUEMENT par un JSON : {"narration":"2 ou 3 phrases de 5 à 9 mots"}`,
  ].join("\n");
}
/** Plafonds de mentions de prénom sur tout le film (8 / 5 / 3 pour 18 scènes). */
export function plafondsPrenoms(n: number): Record<"heros" | "secondaire" | "central", number> {
  const nn = Math.max(1, n || 1);
  return {
    heros: Math.max(1, Math.round((8 * nn) / 18)),
    secondaire: Math.max(1, Math.round((5 * nn) / 18)),
    central: Math.max(1, Math.round((3 * nn) / 18)),
  };
}

/** Plafond non bloquant des prénoms : 1 mention par personnage toutes les 2 scènes. */
export function plafondPrenoms(
  scenes: { narration: string }[],
  distribution: any,
): { ok: boolean; counts: Record<string, number>; caps: Record<string, number>; scenesTropChargees: number[]; avertissements: string[] } {
  const n = scenes.length || 1;
  const caps: Record<string, number> = plafondsPrenoms(n);
  const counts: Record<string, number> = { heros: 0, secondaire: 0, central: 0 };
  const parScene: { i: number; total: number }[] = [];
  const estLettre = (ch: string) => /[a-zà-öø-ÿ]/.test(ch);
  scenes.forEach((sc, i) => {
    let total = 0;
    const bas = String(sc.narration || "").toLowerCase();
    for (const role of ["heros", "secondaire", "central"]) {
      const nom = String(distribution?.[role]?.nom || "").trim().toLowerCase();
      if (!nom) continue;
      let c = 0, pos = 0;
      while ((pos = bas.indexOf(nom, pos)) >= 0) {
        const av = pos > 0 ? bas[pos - 1] : " ";
        const ap = pos + nom.length < bas.length ? bas[pos + nom.length] : " ";
        if (!estLettre(av) && !estLettre(ap)) c++;
        pos += nom.length;
      }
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
      avertissements.push("Prénom trop répété : " + nom + " " + counts[role] + " fois (plafond " + caps[role] + " sur " + n + " scènes).");
    }
  }
  return { ok: avertissements.length === 0, counts, caps, scenesTropChargees, avertissements };
}
