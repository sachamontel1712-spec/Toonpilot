/**
 * Un script écrit par PETITS APPELS.
 *
 * Pourquoi : un seul gros appel de 18 scènes casse au moindre défaut (JSON
 * tronqué, lieu inventé, scène incompréhensible) et coûte tout le budget. Ici :
 *   1. un appel court donne le plan (objectif, noms, lieu/heure/action par scène) ;
 *   2. un appel PAR scène écrit une phrase, avec le temps, l'obstacle et la
 *      scène d'avant en entrée ;
 *   3. chaque scène est contrôlée en code (`validateScene`) ; seule la scène
 *      fautive est réécrite, deux essais au maximum ;
 *   4. une scène qui échoue quand même ne bloque pas les autres : elle garde sa
 *      meilleure version et porte `fragile: true`.
 * Tous les appels prennent leur délai dans le budget de la création.
 */
import type { Style } from "./styles";
import type { Script, ScriptScene, SerieOpt } from "./llm";
import { BudgetExceeded, type Budget } from "./budget";
import { obstaclesPrompt, pickObstacles } from "./obstacles";
import { validateScene } from "./sceneValidate";
import { SET_IDS_SERVER, decorPhrase, decorsPrompt, resolveDecor } from "./decors";

/** Heures que le moteur 3D sait éclairer. */
const HEURES = ["aube", "jour", "soir", "nuit"];

/** Découpage des six temps, du plus rare au plus fréquent (18 scènes → aabbbbbcccdddddeef). */
const TEMPS_WEIGHTS: [string, number][] = [
  ["a", 0.11],
  ["b", 0.28],
  ["c", 0.17],
  ["d", 0.28],
  ["e", 0.11],
  ["f", 0.06],
];

/** Le temps de chaque scène selon sa position, sans jamais en oublier un. */
export function tempsFor(index: number, sceneCount: number): string {
  const n = Math.max(6, sceneCount);
  const counts = TEMPS_WEIGHTS.map(([id, w]) => [id, Math.round(w * n)] as [string, number]);
  // au moins une scène par temps, puis on comble jusqu'à n
  for (const c of counts) if (c[1] < 1) c[1] = 1;
  let sum = counts.reduce((a, c) => a + c[1], 0);
  let k = 0;
  while (sum < n) {
    counts[k % counts.length][1]++;
    sum++;
    k++;
  }
  while (sum > n) {
    const i = counts.findIndex((c) => c[1] > 1);
    if (i < 0) break;
    counts[i][1]--;
    sum--;
  }
  let at = 0;
  for (const [id, count] of counts) {
    if (index >= at && index < at + count) return id;
    at += count;
  }
  return "f";
}

export type SmallArgs = {
  topic: string;
  lang: string;
  style: Style;
  sceneCount: number;
  targetSeconds: number;
  serie?: SerieOpt;
  budget: Budget;
  /** Un appel au fournisseur, avec son délai déjà pris dans le budget. */
  ask: (prompt: string, capMs?: number) => Promise<string>;
  /** Verbes que le moteur sait jouer (ACTION_IDS). */
  actions: string[];
  /** Graine du tirage d'obstacles (tests). */
  seed?: number;
};

type PlanScene = { temps: string; lieu: string; heure: string; action: string; obstacle: string };

/** Lit le premier objet JSON d'une réponse, même entourée de texte. */
function firstJson(raw: string): any {
  const t = String(raw || "").replace(/```[a-z]*/g, "");
  const start = t.indexOf("{");
  const end = t.lastIndexOf("}");
  if (start < 0 || end <= start) throw new Error("réponse sans JSON");
  return JSON.parse(t.slice(start, end + 1));
}

function norm(s: any): string {
  return String(s || "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

function words(s: any): string[] {
  return norm(s).split(" ").filter((w) => w.length > 3);
}

export async function smallScript(args: SmallArgs): Promise<Script> {
  const { topic, style, sceneCount, targetSeconds, budget } = args;
  // Chaque appel prend son délai DANS le budget commun : un appel lent ne doit
  // jamais laisser croire qu'il reste du temps pour les scènes suivantes.
  const ask = async (prompt: string, capMs = 30_000): Promise<string> => {
    if (!budget.canSpend()) throw new BudgetExceeded(budget.totalMs);
    const timeoutMs = budget.slice(capMs);
    if (timeoutMs < 3_000) throw new BudgetExceeded(budget.totalMs);
    const t0 = Date.now();
    try {
      return await args.ask(prompt, timeoutMs);
    } finally {
      budget.spend(Date.now() - t0);
    }
  };
  const actions = args.actions?.length ? args.actions : ["marcher"];
  const english = String(args.lang || "").toLowerCase().startsWith("en");
  const n = Math.max(6, Math.min(18, sceneCount));

  // ---- 1. Le plan : un seul appel court, liste fermée de décors et de verbes.
  const planPrompt = [
    english ? "You plan a short vertical video." : "Tu prépares un film vertical court.",
    `SUJET : ${topic}`,
    english
      ? "Answer ONLY with compact JSON: {\"objectif\":\"what the returning character must finish, 8 words max\",\"objetCle\":\"one object, one word\",\"revenant\":\"name + one visible detail\",\"heros\":\"name + one visible detail\",\"scenes\":[{\"temps\":\"a|b|c|d|e|f\",\"lieu\":\"<one id from the list>\",\"heure\":\"aube|jour|soir|nuit\",\"action\":\"<one verb from the list>\"}]}"
      : "Réponds UNIQUEMENT par un JSON compact : {\"objectif\":\"ce que le revenant doit finir, 8 mots maximum\",\"objetCle\":\"un objet, un mot\",\"revenant\":\"prénom + un détail visible\",\"heros\":\"prénom + un détail visible\",\"scenes\":[{\"temps\":\"a|b|c|d|e|f\",\"lieu\":\"<un identifiant de la liste>\",\"heure\":\"aube|jour|soir|nuit\",\"action\":\"<un verbe de la liste>\"}]}",
    english ? `DÉCORS (choisis un identifiant, rien d'autre) : ${decorsPrompt()}` : `DÉCORS (choisis un identifiant, rien d'autre) : ${decorsPrompt()}`,
    english ? `VERBES VISIBLES : ${actions.join(", ")}` : `VERBES VISIBLES : ${actions.join(", ")}`,
    english ? `OBSTACLES POSSIBLES : ${obstaclesPrompt()}` : `OBSTACLES POSSIBLES : ${obstaclesPrompt()}`,
    english
      ? "- Six beats, in order: a return, b the 24 hours, c the trouble it causes, d the attempt, e the departure, f the ending. Never two beats missing.\n- One scene per entry, exactly " + n + " entries.\n- Beat f is the last entry.\n- No illness, no disability, no absurd object."
      : "- Six temps, dans l'ordre : a le retour, b ses 24 h, c le problème causé, d la tentative, e le départ, f la chute. Aucun temps manquant.\n- Une scène par entrée, exactement " + n + " entrées.\n- Le temps f est la dernière entrée.\n- Pas de maladie, pas de handicap, pas d'objet absurde.",
  ].join("\n");

  const rawPlan = await ask(planPrompt, 30_000);
  const parsed = firstJson(rawPlan);
  const objectif = String(parsed?.objectif || "").replace(/\s+/g, " ").trim().slice(0, 90) || topic;
  const objetCle = norm(parsed?.objetCle || "").split(" ")[0] || "";
  const revenant = String(parsed?.revenant || "").trim().slice(0, 60);
  const heros = String(parsed?.heros || "").trim().slice(0, 60);

  // ---- 2. Les obstacles viennent de la banque, pas du modèle : une formulation
  // concrète et jouable à l'image, sans risque d'objet absurde.
  const picked = pickObstacles(n, { seed: args.seed ?? Math.floor(Math.random() * 1e9) });

  const modelScenes: any[] = Array.isArray(parsed?.scenes) ? parsed.scenes : [];
  const planScene: PlanScene[] = [];
  for (let i = 0; i < n; i++) {
    const cell = modelScenes[i] || {};
    const temps = /^[a-f]$/.test(String(cell?.temps || "")) ? String(cell.temps) : tempsFor(i, n);
    const lieu = resolveDecor(cell?.lieu);
    const heure = HEURES.includes(norm(cell?.heure)) ? norm(cell?.heure) : i < n * 0.6 ? "jour" : "nuit";
    const action = actions.includes(norm(cell?.action)) ? norm(cell?.action) : "marcher";
    planScene.push({ temps, lieu, heure, action, obstacle: picked[i]?.formulation || "" });
  }
  // Le temps f est toujours la dernière entrée, et a toujours son obstacle.
  planScene[n - 1].temps = "f";

  // ---- 3. Une scène par appel, contrôlée en code, réécrite seule si elle faut.
  const vocabulaire = [...new Set([...words(topic), ...words(objectif), ...words(revenant), ...words(heros), ...words(objetCle)])];
  const scenes: ScriptScene[] = [];
  let calls = 1;
  let regenerated = 0;
  const MOODS: Record<string, string> = { a: "neutral", b: "neutral", c: "shock", d: "happy", e: "sad", f: "happy" };

  for (let i = 0; i < n; i++) {
    const cell = planScene[i];
    const prev = i > 0 ? scenes[i - 1] : null;
    const base = [
      english ? "You write ONE scene of a short vertical video." : "Tu écris UNE scène d'un film vertical court.",
      `SUJET : ${topic}`,
      english ? `GOAL OF THE RETURNING CHARACTER : ${objectif}` : `OBJECTIF DU REVENANT : ${objectif}`,
      `SCÈNE : ${i + 1} sur ${n}`,
      `TEMPS : ${cell.temps} (${cell.obstacle})`,
      `DÉCOR : ${cell.lieu} | HEURE : ${cell.heure} | GESTE : ${cell.action}`,
      prev ? `SCÈNE D'AVANT : ${prev.narration}` : "SCÈNE D'AVANT : aucune, c'est la première.",
      english
        ? `Answer ONLY with JSON: {"narration":"one sentence, 8 to 25 words, concrete, showing the gesture","text":"1 to 3 words for the screen"}`
        : `Réponds UNIQUEMENT par un JSON : {"narration":"une phrase, 8 à 25 mots, concrète, qui montre le geste","text":"1 à 3 mots pour l'écran"}`,
      `Mots déjà connus (n'en invente aucun) : ${vocabulaire.slice(0, 40).join(", ")}`,
    ].join("\n");

    let best: { narration: string; text: string } | null = null;
    let bestProblems: string[] = [];
    for (let tries = 0; tries < 2; tries++) {
      // Un second essai, c'est une scène régénérée (compteur du rapport).
      if (tries === 1) regenerated++;
      const prompt = tries === 0 ? base : `${base}\n\nCorrige ces défauts : ${bestProblems.join(" ; ")}`;
      calls++;
      let raw = "";
      try {
        raw = await ask(prompt, 30_000);
      } catch (e: any) {
        // Le budget épuisé n'est pas une scène ratée : toute la création
        // s'arrête et repartira en attente.
        if (e?.code === "BUDGET_EXCEEDED") throw e;
        // Un appel muet ne condamne pas la scène suivante : on garde le
        // meilleur essai et on marque la scène comme fragile.
        bestProblems = [`appel sans réponse : ${String(e?.message || e).slice(0, 80)}`];
        break;
      }
      let cand: any = null;
      try {
        cand = firstJson(raw);
      } catch {
        bestProblems = ["réponse illisible"];
        continue;
      }
      const narration = String(cand?.narration || "").replace(/\s+/g, " ").trim();
      const text = String(cand?.text || "").toUpperCase().replace(/\s+/g, " ").trim().slice(0, 28);
      if (!narration) {
        bestProblems = ["scène vide"];
        continue;
      }
      const check = validateScene(
        { narration, temps: cell.temps, lieu: cell.lieu, heure: cell.heure, action: cell.action, objet: objetCle || undefined },
        prev ? { narration: prev.narration, objet: prev.objet } : null,
        { lieux: SET_IDS_SERVER, actions, vocabulaire },
      );
      if (!best) best = { narration, text: text || narration.split(" ").slice(0, 2).join(" ").toUpperCase() };
      if (check.ok) {
        best = { narration, text: text || narration.split(" ").slice(0, 2).join(" ").toUpperCase() };
        bestProblems = [];
        break;
      }
      bestProblems = check.problems;
    }

    // Secours : une phrase française, avec le lieu en français et l'obstacle
    // du moment. Jamais l'identifiant du moteur (« street »), jamais la même
    // phrase recopiée d'une scène à l'autre.
    const secours = cell.obstacle
      ? `Dans ${decorPhrase(cell.lieu)}, ${revenant || "le revenant"} se heurte à un obstacle : ${cell.obstacle}.`
      : `Dans ${decorPhrase(cell.lieu)}, ${revenant || "le revenant"} avance sans un mot de plus.`;
    const narration = best?.narration || secours;
    const sc: ScriptScene = {
      narration,
      text: best?.text || narration.split(" ").slice(0, 2).join(" ").toUpperCase(),
      emoji: (style as any)?.emojis?.[i % ((style as any)?.emojis?.length || 1)] || "🎬",
      mood: MOODS[cell.temps] || "neutral",
      temps: cell.temps,
      ton: cell.temps === "c" || cell.temps === "e" ? "sérieux" : cell.temps === "d" || cell.temps === "f" ? "tendre" : "drôle",
      fait: cell.obstacle || objectif,
      cause: prev ? String(prev.fait || prev.narration).slice(0, 120) : "la règle du quartier",
      lieu: cell.lieu,
      heure: cell.heure,
      objet: objetCle || undefined,
      qui: i === 0 || cell.temps === "d" ? "revenant" : "heros",
      action: cell.action,
      fin: i === n - 1 ? true : undefined,
    };
    if (bestProblems.length) {
      sc.fragile = true;
      sc.problems = bestProblems;
    }
    scenes.push(sc);
  }

  const title = topic.replace(/\s+/g, " ").trim().slice(0, 90);
  const hashtags = [...new Set(words(topic).slice(0, 3))].map((w) => `#${w}`);
  return {
    title,
    hook: topic,
    caption: objectif,
    // L'objectif suit le script : sans lui, la vidéo le perdait à l'enregistrement.
    objectif,
    hashtags: hashtags.length ? hashtags : ["#histoire"],
    scenes,
    source: "ai",
    provider: "small",
    targetSeconds,
    // 4,7 mots par seconde : la vitesse mesurée de la voix fr-homme.
    estimatedSeconds: Math.round(
      scenes.reduce((a, s) => a + String(s.narration || "").split(/\s+/).filter(Boolean).length, 0) / 4.7,
    ),
    algoScore: 0,
    agents: [],
    // Compteurs de la création, lus par le rapport de fiabilité.
    ...({ stats: { calls, regenerated, budgetS: Math.round(budget.totalMs / 1000), spentMs: budget.spentMs } } as any),
  } as Script;
}
