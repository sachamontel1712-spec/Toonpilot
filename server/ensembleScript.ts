/**
 * Le pipeline B : un plan, UN appel pour les dix-huit scènes, puis des
 * réécritures ciblées. Le but est la cohérence d'ensemble : le modèle voit
 * tout le film d'un coup, pas une scène isolée.
 *
 * Aucun gabarit : une scène refusée garde la meilleure phrase du modèle, et
 * seule une scène sans aucune phrase arrête la création.
 */
import type { Script, ScriptScene } from "./llm";
import type { SmallArgs } from "./smallScript";
import { tempsFor } from "./smallScript";
import { MAX_MOTS, MIN_MOTS, motsPourSecondes, secondesDeMots } from "./agents";
import { SET_IDS_SERVER, decorPhrase, decorsPrompt, resolveDecor } from "./decors";
import { OBJET_IDS_SERVER, corrigerCataloguePlan, objetsPrompt } from "./catalogue";
import { validateScene } from "./sceneValidate";
import {
  chuteProblemes,
  distributionPrompt,
  elementsEtrangers,
  etiquetteDepuisFait,
  groupeTropRepete,
  lireDistribution,
  nommeHeros,
  nomsInconnus,
  roleChange,
  traitsDuSujet,
  type Distribution,
} from "./distribution";
import { lireRelecture, promptRelecture, promptRelance, scenesARelancer, type Relecture } from "./relecture";

const HEURES = ["aube", "jour", "soir", "nuit"];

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

type Ligne = { temps: string; lieu: string; heure: string; action: string; fait: string; obstacle: string; cause: string; qui: string };

export async function ensembleScript(args: SmallArgs): Promise<Script> {
  const { topic, style, sceneCount, targetSeconds, budget } = args;
  const ask = async (prompt: string, capMs = 40_000): Promise<string> => {
    if (!budget.canSpend()) throw new Error("BUDGET_EXCEEDED");
    const timeoutMs = budget.slice(capMs);
    if (timeoutMs < 3_000) throw new Error("BUDGET_EXCEEDED");
    const t0 = Date.now();
    try {
      return await args.ask(prompt, timeoutMs);
    } finally {
      budget.spend(Date.now() - t0);
    }
  };

  const actions = args.actions?.length ? args.actions : ["marcher"];
  const n = Math.max(6, Math.min(18, sceneCount));
  let calls = 0;
  let regenerated = 0;
  let ajustees = 0;

  // ---- 1. Le plan, en un appel. Il porte les six temps, les faits, les
  // causes, la distribution, l'objet clé et les obstacles du sujet.
  const planPrompt = [
    "Tu prépares un film vertical court.",
    `SUJET : ${topic}`,
    'Réponds UNIQUEMENT par un JSON compact : {"objectif":"ce que le héros doit finir, 8 mots maximum","objetCle":"un identifiant de la liste OBJETS","heros":"prénom + un détail visible PRIS DU SUJET (sinon le prénom seul)","secondaire":"prénom + un détail visible PRIS DU SUJET (sinon le prénom seul)","central":"le revenant ou l\'objet central : prénom ou nom + un détail PRIS DU SUJET (sinon le nom seul)","scenes":[{"temps":"a|b|c|d|e|f","lieu":"<un identifiant de la liste>","heure":"aube|jour|soir|nuit","action":"<un verbe de la liste>","obstacle":"l\'obstacle de CETTE scène, tiré du sujet, 10 mots maximum","fait":"le fait de la scène, 8 mots maximum","cause":"ce qui l\'a provoqué, 8 mots maximum","qui":"heros|revenant|tous"}]}',
    `DÉCORS (choisis un identifiant, rien d'autre) : ${decorsPrompt()}`,
    `OBJETS DESSINABLES (choisis un identifiant de la liste, rien d'autre) : ${objetsPrompt()}`,
    `VERBES VISIBLES : ${actions.join(", ")}`,
    `- Six temps, dans l'ordre : a le retour, b ses 24 h, c le problème causé, d la tentative, e le départ, f la chute. Exactement ${n} entrées, f en dernier.`,
    "- L'OBJET CLÉ et chaque OBSTACLE sortent du SUJET. Aucun objet venu d'une autre histoire n'entre dans le film. Aucun état d'objet (brûlé, plein, vide, fumée, minuteur) n'est dessiné par le moteur.",
    "- DISTRIBUTION FIXE : trois noms, un trait visible chacun. Aucun autre prénom dans le film.",
  ].join("\n");
  calls += 1;
  const parsed = firstJson(await ask(planPrompt, 40_000));
  const objectif = String(parsed?.objectif || "").replace(/\s+/g, " ").trim().slice(0, 90) || topic;
  const objetBrutCle = norm(parsed?.objetCle || "").split(" ")[0] || "";
  const heros = String(parsed?.heros || "").trim().slice(0, 60);
  const revenant = String(parsed?.central || "").trim().slice(0, 60);
  const distBrute: Distribution | null =
    lireDistribution({ heros: parsed?.heros, secondaire: parsed?.secondaire, central: parsed?.central }) ||
    lireDistribution({ heros: heros || "Le héros", secondaire: parsed?.secondaire || "l'ami", central: revenant || objetBrutCle || "l'objet" });
  // Un trait que le SUJET ne dit pas est retiré (même règle que smallScript).
  const distribution: Distribution | null = distBrute ? traitsDuSujet(distBrute, `${topic} ${objectif}`) : null;

  const modelScenes: any[] = Array.isArray(parsed?.scenes) ? parsed.scenes : [];
  const catalogue = await corrigerCataloguePlan({
    sujet: topic,
    objetBrut: parsed?.objetCle,
    cellules: modelScenes,
    ask: (p, ms) => { calls += 1; return ask(p, ms ?? 30_000); },
  });
  const objetCle = catalogue.objetCle;
  const lignes: Ligne[] = [];
  for (let i = 0; i < n; i++) {
    const cell = modelScenes[i] || {};
    lignes.push({
      temps: /^[a-f]$/.test(String(cell?.temps || "")) ? String(cell.temps) : tempsFor(i, n),
      lieu: catalogue.lieux[i] || resolveDecor(cell?.lieu),
      heure: HEURES.includes(norm(cell?.heure)) ? norm(cell?.heure) : i < n * 0.6 ? "jour" : "nuit",
      action: actions.includes(norm(cell?.action)) ? norm(cell?.action) : "marcher",
      fait: String(cell?.fait || "").replace(/\s+/g, " ").trim().slice(0, 90),
      obstacle: String(cell?.obstacle || "").replace(/\s+/g, " ").trim().slice(0, 90),
      cause: String(cell?.cause || "").replace(/\s+/g, " ").trim().slice(0, 90),
      qui: ["heros", "revenant", "tous"].includes(norm(cell?.qui)) ? norm(cell?.qui) : "heros",
    });
  }
  lignes[n - 1].temps = "f";
  const planTexte = lignes
    .map((l, i) => `${i + 1}. temps ${l.temps} | ${l.lieu} | ${l.heure} | geste ${l.action} | fait : ${l.fait || "—"} | obstacle : ${l.obstacle || "—"} | cause : ${l.cause || "—"} | qui : ${l.qui}`)
    .join("\n");
  const vocabulaire = [
    ...new Set([
      ...words(topic),
      ...words(objectif),
      // Les noms de la distribution NETTOYÉS seulement : le plan brut (« Sami,
      // cicatrice au front ») mettait le trait inventé dans le vocabulaire de
      // chaque scène, et le modèle le répétait.
      ...words(distribution ? `${distribution.heros.nom} ${distribution.secondaire.nom} ${distribution.central.nom}` : `${heros} ${revenant}`),
      ...words(objetCle),
      ...lignes.flatMap((l) => [...words(l.fait), ...words(l.obstacle), ...words(l.cause)]),
    ]),
  ];

  // ---- 2. UN appel qui écrit les dix-huit scènes, à partir du plan.
  calls += 1;
  const draftPrompt = [
    "Tu écris TOUTES les scènes d'un film vertical court, d'un seul tenant, pour garder la cohérence.",
    `SUJET : ${topic}`,
    `OBJECTIF DU HÉROS : ${objectif}`,
    distribution ? `DISTRIBUTION FIXE (aucun autre prénom) :\n${distributionPrompt(distribution)}` : "",
    "PLAN (une ligne par scène, dans l'ordre) :",
    planTexte,
    "",
    `Écris exactement ${n} scènes, dans cet ordre. Chaque scène suit sa ligne du plan.`,
    "Chaque scène : 2 ou 3 phrases courtes de 5 à 9 mots, 22 à 26 mots au total. Une image par phrase.",
    "Le héros est nommé dans au moins 8 scènes sur 10. La règle du sujet se montre par un geste dans au moins 6 scènes.",
    "La dernière scène reprend un mot du sujet, répond à l'accroche, 12 mots maximum.",
    "Interdit : les adjectifs de remplissage (cruel, funeste, fatidique, sombre, glacial), les prénoms hors distribution, les objets hors plan, « dans cette ville » après la scène 1.",
    `Réponds UNIQUEMENT par : {"scenes":[{"narration":"..."}]}`,
  ]
    .filter(Boolean)
    .join("\n");
  const dft = firstJson(await ask(draftPrompt, 90_000));
  const brutes: string[] = (Array.isArray(dft?.scenes) ? dft.scenes : []).map((s: any) =>
    String(s?.narration || "").replace(/\s+/g, " ").trim(),
  );

  // ---- 3. Contrôle de chaque scène, et réécriture des seules fautives.
  const connus = [topic, objectif, objetCle, ...lignes.map((l) => `${l.fait} ${l.obstacle} ${l.cause} ${decorPhrase(l.lieu)}`)].join(" ");
  const scenes: ScriptScene[] = [];
  const MOODS: Record<string, string> = { a: "neutral", b: "neutral", c: "shock", d: "happy", e: "sad", f: "happy" };

  const controler = (i: number, narration: string): string[] => {
    const ligne = lignes[i];
    const avant = i > 0 ? scenes[i - 1] : null;
    const check = validateScene(
      { narration, temps: ligne.temps, lieu: ligne.lieu, heure: ligne.heure, action: ligne.action, objet: objetCle || undefined },
      avant ? { narration: avant.narration, objet: avant.objet } : null,
      { lieux: SET_IDS_SERVER, actions, vocabulaire, objets: OBJET_IDS_SERVER },
    );
    const pbs = [...check.problems];
    if (distribution) {
      const inconnus = nomsInconnus(narration, distribution);
      if (inconnus.length) pbs.push(`Prénom absent de la distribution : ${inconnus.slice(0, 3).join(", ")}.`);
      const change = roleChange(narration, ligne.qui, distribution);
      if (change) pbs.push(change);
      if (i > 0 && !nommeHeros(narration, distribution)) pbs.push(`Nomme le héros ${distribution.heros.nom}.`);
    }
    if (i > 0 && /dans cette ville/i.test(narration)) pbs.push("« Dans cette ville » ne s'écrit qu'à la scène 1.");
    const texteAvant = scenes.map((s) => s.narration).join(" ");
    const groupe = groupeTropRepete(narration, texteAvant);
    if (groupe) pbs.push(`Groupe de mots déjà dit plus de deux fois : « ${groupe} ».`);
    const etrangers = elementsEtrangers(narration, connus);
    if (etrangers.length) pbs.push(`Élément absent du sujet et du plan : ${etrangers.slice(0, 3).join(", ")}.`);
    if (i === n - 1) {
      pbs.push(...chuteProblemes(narration, topic, lignes.map((l) => decorPhrase(l.lieu)), `${connus} ${texteAvant}`));
    }
    return pbs;
  };

  for (let i = 0; i < n; i++) {
    const ligne = lignes[i];
    let narration = brutes[i] || "";
    let problems = narration ? controler(i, narration) : ["scène absente du lot"];
    // Deux relances ciblées au maximum, avec la ligne du plan et la scène d'avant.
    for (let essai = 0; essai < 2 && problems.length; essai++) {
      regenerated += 1;
      const prompt = [
        "Tu réécris UNE scène pour corriger ses défauts. Garde la ligne du plan.",
        `SUJET : ${topic}`,
        `SCÈNE ${i + 1} sur ${n} — PLAN : ${ligne.lieu} | ${ligne.heure} | geste ${ligne.action} | fait : ${ligne.fait || "—"} | obstacle : ${ligne.obstacle || "—"}`,
        narration ? `VERSION ACTUELLE : ${narration}` : "AUCUNE VERSION : écris la scène.",
        `DÉFAUTS : ${problems.join(" ; ")}`,
        i > 0 ? `SCÈNE D'AVANT : ${scenes[i - 1].narration}` : "",
        distribution ? `DISTRIBUTION FIXE :\n${distributionPrompt(distribution)}` : "",
        `Écris 22 à 26 mots en 2 ou 3 phrases de 5 à 9 mots. Réponds UNIQUEMENT par {"narration":"..."}.`,
      ]
        .filter(Boolean)
        .join("\n");
      try {
        calls += 1;
        const cand = firstJson(await ask(prompt, 40_000));
        const neuve = String(cand?.narration || "").replace(/\s+/g, " ").trim();
        if (!neuve) continue;
        const pbsNeufs = controler(i, neuve);
        if (!narration || pbsNeufs.length < problems.length) {
          narration = neuve;
          problems = pbsNeufs;
        }
      } catch {
        break;
      }
    }
    if (!narration) {
      throw new Error(`SCENE_SANS_PHRASE : scène ${i + 1} absente du lot et non réécrite.`);
    }
    const scCree: ScriptScene = {
      narration,
      text: etiquetteDepuisFait(ligne.fait || narration),
      emoji: (style as any)?.emojis?.[i % ((style as any)?.emojis?.length || 1)] || "🎬",
      mood: MOODS[ligne.temps] || "neutral",
      temps: ligne.temps,
      ton: ligne.temps === "c" || ligne.temps === "e" ? "sérieux" : ligne.temps === "d" || ligne.temps === "f" ? "tendre" : "drôle",
      fait: ligne.fait || objectif,
      cause: i > 0 ? String(lignes[i - 1].fait || lignes[i - 1].cause || "").slice(0, 120) : "la règle du quartier",
      lieu: ligne.lieu,
      heure: ligne.heure,
      objet: objetCle || undefined,
      qui: i === 0 || ligne.temps === "d" ? "revenant" : "heros",
      action: ligne.action,
      fin: i === n - 1 ? true : undefined,
      ...(problems.length ? { fragile: true, problems } : {}),
    };
    const avertCat = [
      ...catalogue.parScene.filter((a) => a.i === i).map((a) => a.message),
      ...(i === n - 1 ? catalogue.messagesPlan : []),
    ];
    if (avertCat.length) {
      scCree.fragile = true;
      scCree.problems = [...new Set([...(scCree.problems || []), ...avertCat])];
    }
    scenes.push(scCree);
  }

  // ---- 4. Durée et plancher de mots (22), par appels dédiés.
  const compter = (t: string) => String(t || "").split(/\s+/).filter(Boolean).length;
  const motsTotal = () => scenes.reduce((a, s) => a + compter(s.narration), 0);
  const secondes = () => secondesDeMots(motsTotal());
  {
    const tropLong = secondes() > 94;
    const cibles = scenes
      .map((s, i) => ({ i, mots: compter(s.narration) }))
      // La chute est plafonnée à 12 mots : le plancher de 22 ne s'y applique pas.
      .filter((c) => (tropLong ? c.mots > 26 : c.mots < 22 && c.i !== n - 1))
      .sort((a, b) => (tropLong ? b.mots - a.mots : a.mots - b.mots));
    for (const c of cibles) {
      const sc = scenes[c.i];
      const ligne = lignes[c.i];
      try {
        ajustees += 1;
        const cand = firstJson(
          await ask(
            [
              "Tu étoffes ou raccourcis UNE scène, sans changer son fait.",
              `SUJET : ${topic}`,
              `SCÈNE ${c.i + 1} : ${sc.narration}`,
              `Même lieu (${decorPhrase(ligne.lieu)}), mêmes personnages. Écris 22 à 26 mots en 2 ou 3 phrases de 5 à 9 mots.`,
              distribution ? `DISTRIBUTION FIXE :\n${distributionPrompt(distribution)}` : "",
              `Réponds UNIQUEMENT par {"narration":"..."}.`,
            ]
              .filter(Boolean)
              .join("\n"),
            30_000,
          ),
        );
        const narration = String(cand?.narration || "").replace(/\s+/g, " ").trim();
        const mots = compter(narration);
        if (narration && mots >= 20 && mots <= 28 && !controler(c.i, narration).length) {
          sc.narration = narration;
          sc.text = etiquetteDepuisFait(ligne.fait || narration);
          delete sc.problems;
          sc.fragile = false;
        }
      } catch {
        // L'échec de l'étoffement est signalé, la scène reste telle quelle.
      }
    }
  }

  // ---- 5. Relecteur de sens strict, puis relances ciblées.
  let relecture: Relecture | null = null;
  let relectures = 0;
  for (let round = 0; round < 2; round++) {
    try {
      relectures += 1;
      const rel = lireRelecture(await ask(promptRelecture(scenes.map((s) => ({ narration: s.narration })), topic, objectif), 40_000), n);
      if (!rel) break;
      relecture = rel;
      if (rel.ok) break;
      for (const idx of scenesARelancer(rel, n)) {
        const sc = scenes[idx];
        try {
          relectures += 1;
          const cand = firstJson(await ask(promptRelance(scenes.map((s) => ({ narration: s.narration })), [idx], rel), 30_000));
          const narration = String(cand?.narration || "").replace(/\s+/g, " ").trim();
          if (!narration || controler(idx, narration).length) continue;
          sc.narration = narration;
          sc.text = etiquetteDepuisFait(lignes[idx].fait || narration);
        } catch {
          // Une relance muette ne casse rien.
        }
      }
    } catch {
      break;
    }
  }

  const title = topic.replace(/\s+/g, " ").trim().slice(0, 90);
  return {
    title,
    hook: topic,
    caption: objectif,
    objectif,
    distribution: distribution || undefined,
    relecture: relecture || undefined,
    hashtags: words(topic).slice(0, 3).map((w) => `#${w}`),
    scenes,
    source: "ai",
    provider: "ensemble",
    targetSeconds,
    estimatedSeconds: secondesDeMots(motsTotal()),
    algoScore: 0,
    agents: [],
    ...({ stats: { calls, regenerated, ajustees, relectures, secondes: secondes(), budgetS: Math.round(budget.totalMs / 1000), spentMs: budget.spentMs }, mode: "ensemble" } as any),
  } as Script;
}
