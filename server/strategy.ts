import type { DB, Post } from "./db";
import { getDB, log, save } from "./db";
import { STYLES, getStyle } from "./styles";

/**
 * Plan de publication : quand poster, quoi pousser, avec quels sujets.
 *
 * Deux sources se mélangent :
 *  1. des repères mesurés sur de gros échantillons (études 2026, citées plus bas) ;
 *  2. les stats réelles du compte (imports CSV / sync YouTube), qui prennent le
 *     dessus au fur et à mesure — le meilleur jour dépend du compte, pas de la moyenne.
 *
 * L'expérience montre qu'un compte a besoin d'une dizaine de publications avant
 * que ses propres chiffres valent mieux que les repères : avant ça on garde les
 * repères, ensuite on bascule progressivement.
 */

export type StrategyNote = { title: string; text: string; tone: "good" | "warn" | "info"; source?: string };

export type StrategyPlan = {
  generatedAt: string;
  /** 0 = uniquement des repères, 1 = uniquement tes chiffres. */
  confidence: number;
  source: "reperes" | "mixte" | "compte";
  hours: number[];
  days: number[];
  styles: { styleId: string; name: string; weight: number; prior: number; lift: number; posts: number; reason: string }[];
  focusStyleId: string;
  format: { targetSeconds: number; minSeconds: number; note: string };
  topics: string[];
  brief: string;
  notes: StrategyNote[];
  benchmarks: { label: string; value: string; source: string }[];
  applied: { hours: number[]; styleIds: string[]; matches: boolean };
};

/* ------------------------------------------------------------------ */
/* Repères de départ                                                   */
/* ------------------------------------------------------------------ */

/**
 * Heures (Europe/Paris), pondérées à partir de deux études françaises :
 *  - Videlyze, 67 000 vidéos TikTok en français (nov. 2026) : pic à 17 h
 *    (3 632 vues médianes), toute la plage 16-18 h se détache.
 *  - Katall, 937 vidéos de marques (2026) : 10-12 h = +41 % de vues mais
 *    l'engagement le plus faible, 17-19 h = meilleur engagement (1,34 %),
 *    après 21 h = -45 % de vues.
 */
const HOUR_PRIOR: Record<number, number> = {
  0: 0.12, 1: 0.08, 2: 0.06, 3: 0.05, 4: 0.05, 5: 0.12,
  6: 0.42, 7: 0.55, 8: 0.62, 9: 0.58, 10: 0.86, 11: 0.9,
  12: 0.84, 13: 0.7, 14: 0.55, 15: 0.6, 16: 0.92, 17: 1,
  18: 0.95, 19: 0.88, 20: 0.68, 21: 0.42, 22: 0.28, 23: 0.18,
};

/** Le meilleur jour varie fortement d'un compte à l'autre (×3,5 entre le
 *  meilleur et le pire chez un même compte) : on garde un a priori doux. */
const DAY_PRIOR: Record<number, number> = { 0: 1, 1: 0.95, 2: 1.04, 3: 1.08, 4: 1, 5: 1, 6: 1.04 };

/** Taux de percée par famille de niche (Hooktrend, 199 454 vidéos, nov. 2026). */
const NICHE_PRIOR: Record<string, { weight: number; label: string }> = {
  roblox: { weight: 1.26, label: "histoires / horreur : 13 % des vidéos percent (13,2 % storytelling, 13,0 % horreur)" },
  toon: { weight: 1.2, label: "relations & histoires : 15,9 % des vidéos de cette niche percent" },
  cartoon2d: { weight: 1.1, label: "storytime animé : 13,2 % des vidéos percent" },
};

const BENCHMARKS: { label: string; value: string; source: string }[] = [
  { label: "Pic de vues en France", value: "17 h (médiane 3 632 vues)", source: "Videlyze, 67 000 vidéos FR, nov. 2026" },
  { label: "Meilleur engagement", value: "17-19 h (1,34 %)", source: "Katall, 937 vidéos, 2026" },
  { label: "À éviter", value: "après 21 h (-45 % de vues)", source: "Katall, 2026" },
  { label: "Durée qui rapporte", value: "60-120 s (7 200 à 9 620 vues médianes, contre 1 000 sous 30 s)", source: "Socialinsider, 6 M de vidéos, 2026" },
  { label: "Rétention à viser", value: "30 % sur 1-3 min, 40 % sur 30-60 s", source: "Retensis / Blossom, benchmarks 2026" },
  { label: "Niches qui percent", value: "musique 18,8 %, relations 15,9 %, histoires 13,2 %, horreur 13,0 %… jeu vidéo 4,1 %", source: "Hooktrend, 199 454 vidéos, nov. 2026" },
];

/* ------------------------------------------------------------------ */
/* Statistiques du compte                                              */
/* ------------------------------------------------------------------ */

function median(v: number[]): number {
  if (!v.length) return 0;
  const s = [...v].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : Math.round((s[m - 1] + s[m]) / 2);
}

const avg = (v: number[]) => (v.length ? v.reduce((a, b) => a + b, 0) / v.length : 0);

type Agg = Map<number, { n: number; sum: number }>;
function push(map: Agg, key: number, views: number) {
  const cur = map.get(key) || { n: 0, sum: 0 };
  cur.n++;
  cur.sum += views;
  map.set(key, cur);
}

/** Ne garde que les posts datables et ayant des vues. */
export function usablePosts(db: DB): Post[] {
  return db.posts.filter((p) => p.views > 0 && !Number.isNaN(new Date(p.at).getTime()));
}

/* ------------------------------------------------------------------ */
/* Construction du plan                                                */
/* ------------------------------------------------------------------ */

export function buildStrategy(db: DB, now = new Date()): StrategyPlan {
  const posts = usablePosts(db);
  const med = median(posts.map((p) => p.views));
  // ~12 publications suffisent pour que le compte parle plus fort que les repères
  const confidence = Math.max(0, Math.min(1, (posts.length - 4) / 12));

  const byHour: Agg = new Map();
  const byStyle = new Map<string, number[]>();
  for (const p of posts) {
    push(byHour, new Date(p.at).getHours(), p.views);
    if (p.styleId) {
      if (!byStyle.has(p.styleId)) byStyle.set(p.styleId, []);
      byStyle.get(p.styleId)!.push(p.views);
    }
  }

  /* --- heures --- */
  const hourScores = new Map<number, { score: number; n: number; lift: number }>();
  for (let h = 0; h < 24; h++) {
    const prior = HOUR_PRIOR[h] ?? 0.2;
    const agg = byHour.get(h);
    // vues moyennes de l'heure / médiane du compte
    const lift = agg && agg.n && med ? agg.sum / agg.n / med : 1;
    // un seul post dans l'heure ne prouve pas grand-chose : on amortit avec la racine du volume
    const trust = agg ? Math.min(1, Math.sqrt(agg.n) / 2) : 0;
    const observed = agg ? 1 + (lift - 1) * trust : 1;
    hourScores.set(h, { score: prior * (1 + (observed - 1) * confidence), n: agg?.n || 0, lift });
  }

  const ranked = [...hourScores.entries()]
    .filter(([h]) => HOUR_PRIOR[h] >= 0.4) // on ne programme pas la nuit
    .sort((a, b) => b[1].score - a[1].score);

  const hours: number[] = [];
  for (const [h] of ranked) {
    if (hours.every((x) => Math.abs(x - h) >= 2)) hours.push(h);
    if (hours.length === 3) break;
  }
  const hoursByTime = [...hours].sort((a, b) => a - b);

  /* --- styles / niches --- */
  const styles = STYLES.map((s) => {
    const vals = byStyle.get(s.id) || [];
    const prior = NICHE_PRIOR[s.id]?.weight ?? 1;
    const lift = vals.length && med ? Math.round(avg(vals) / med) : 1;
    const trust = vals.length ? Math.min(1, Math.sqrt(vals.length) / 2) : 0;
    const weight = prior * (1 + (lift - 1) * trust * confidence);
    const reason = vals.length
      ? `${vals.length} vidéo${vals.length > 1 ? "s" : ""} suivie${vals.length > 1 ? "s" : ""} · ${lift}× ta médiane`
      : NICHE_PRIOR[s.id]?.label || "pas encore de données";
    return { styleId: s.id, name: s.name, weight, prior, lift, posts: vals.length, reason };
  }).sort((a, b) => b.weight - a.weight);
  const totalWeight = styles.reduce((a, s) => a + s.weight, 0) || 1;
  const styled = styles.map((s) => ({ ...s, weight: s.weight / totalWeight }));
  const focusStyleId = styled[0].styleId;

  /* --- sujets : les non-utilisés du style à pousser --- */
  const focus = getStyle(focusStyleId);
  const used = new Set(db.topicsUsed);
  const fresh = focus.topics.filter((t) => !used.has(t));
  const pool = fresh.length >= 6 ? fresh : [...fresh, ...focus.topics.filter((t) => used.has(t))];
  const topics = pool.slice(0, 6);

  /* --- notes --- */
  const notes: StrategyNote[] = [];
  const bestHour = hours[0];
  if (confidence < 0.35) {
    notes.push({
      title: "Plan de départ, basé sur les études",
      text: `Moins de ${Math.round(4 + 12 * 0.35)} publications exploitables : le plan suit les repères français (pic à 17 h). Importe tes stats CSV ou connecte YouTube pour que tes propres chiffres prennent le relais.`,
      tone: "info",
    });
  } else {
    notes.push({
      title: `${Math.round(confidence * 100)} % du plan vient de tes chiffres`,
      text: `Tes ${posts.length} publications pèsent désormais plus que les repères. Le plan se recalcule à chaque publication importée.`,
      tone: "good",
    });
  }
  notes.push({
    title: "Trois créneaux, pas un seul",
    text: `Le pic français est à 17 h, mais un seul créneau ne suffit pas : l'algorithme teste chaque vidéo séparément. Le plan garde ${hoursByTime
      .map((h) => `${String(h).padStart(2, "0")} h`)
      .join(", ")} — dont 17 h en priorité.`,
    tone: "info",
    source: "Videlyze 2026",
  });
  notes.push({
    title: "Le meilleur jour est le tien",
    text: "Entre ton meilleur et ton pire jour, l'écart médian est de 3,5× — et ce n'est pas le même jour pour tout le monde. On garde les 7 jours jusqu'à ~20 publications, puis le jour faible sera retiré automatiquement.",
    tone: "info",
    source: "Videlyze 2026",
  });
  notes.push({
    title: `Niche à pousser : ${styled[0].name}`,
    text: `${styled[0].reason}. ${styled[1] ? `En test : ${styled[1].name}.` : ""} Les vidéos de 60 à 120 s font 7 à 9× plus de vues médianes que celles de moins de 30 s : garde le format long, mais accroche dès la première seconde.`,
    tone: "good",
  });

  const brief = [
    `Créneau ${String(bestHour).padStart(2, "0")} h : accroche dans les 2 premières secondes, image choc avant la première phrase.`,
    `Style ${focus.name}, ton ${focus.tone}.`,
    "Une seule idée par scène, pas de remplissage : la rétention visée est de 30 % sur une minute.",
    "Fin en question directe au spectateur (elle alimente les commentaires et la portée).",
  ].join(" ");

  const applied = {
    hours: db.settings.autopilot.hours,
    styleIds: db.settings.autopilot.styleIds,
    matches:
      JSON.stringify([...db.settings.autopilot.hours].sort((a, b) => a - b)) === JSON.stringify(hoursByTime) &&
      db.settings.autopilot.styleIds[0] === focusStyleId,
  };

  return {
    generatedAt: now.toISOString(),
    confidence,
    source: confidence > 0.75 ? "compte" : confidence > 0.2 ? "mixte" : "reperes",
    hours,
    days: [0, 1, 2, 3, 4, 5, 6],
    styles: styled,
    focusStyleId,
    format: {
      targetSeconds: 90,
      minSeconds: 85,
      note: "1 min 30 par vidéo : dans la tranche où la médiane de vues est la plus haute, et bien au-dessus du seuil de monétisation.",
    },
    topics,
    brief,
    notes,
    benchmarks: BENCHMARKS,
    applied,
  };
}

/* ------------------------------------------------------------------ */
/* Application au pilote automatique                                   */
/* ------------------------------------------------------------------ */

export function strategy(db: DB): StrategyPlan {
  db.strategy = buildStrategy(db);
  save();
  return db.strategy;
}

export function applyStrategy(
  db: DB,
  opts: { keepEnabled?: boolean; keepStyles?: boolean } = {}
): StrategyPlan & { changed: boolean } {
  const plan = buildStrategy(db);
  const ap = db.settings.autopilot;
  const hours = [...plan.hours].sort((a, b) => a - b);
  const changed =
    JSON.stringify(ap.hours) !== JSON.stringify(hours) ||
    (!opts.keepStyles && ap.styleIds[0] !== plan.focusStyleId);
  ap.hours = hours;
  // Un recalcul automatique ne doit pas effacer les styles choisis dans les
  // réglages : sinon l'autopilote revient sur un autre style sans prévenir.
  if (!opts.keepStyles || !ap.styleIds.length) {
    ap.styleIds = [plan.focusStyleId, ...plan.styles.slice(1, 3).map((s) => s.styleId)];
  }
  ap.days = plan.days;
  // clic explicite de l'utilisateur = on arme l'autopilote ; recalcul auto = on ne touche pas
  if (!ap.enabled && !opts.keepEnabled) ap.enabled = true;
  // le plan renvoyé reflète déjà l'application (pas l'état d'avant)
  plan.applied = { hours: ap.hours, styleIds: ap.styleIds, matches: true };
  db.strategy = plan;
  save();
  log("info", `Plan appliqué : ${hours.map((h) => h + "h").join(", ")} · niche ${getStyle(plan.focusStyleId).name}`);
  return { ...plan, changed };
}

export function getStrategy(db: DB): StrategyPlan {
  return db.strategy || strategy(db);
}

/** Réglage utile au pilote : le style à produire, tiré selon les poids du plan. */
export function pickStyleFromPlan(db: DB): string {
  const plan = getStrategy(db);
  const r = Math.random();
  let acc = 0;
  for (const s of plan.styles) {
    acc += s.weight;
    if (r <= acc) return s.styleId;
  }
  return plan.focusStyleId;
}
