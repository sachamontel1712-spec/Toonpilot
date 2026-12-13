import { unlinkSync } from "node:fs";
import { join } from "node:path";
import { wordCount } from "./agents";
import type { Video } from "./db";
import { MEDIA_DIR, getDB, log, newId, save, syncPostsFromVideos } from "./db";
import { generateScript, resizeScript } from "./llm";
import { STYLES, getStyle } from "./styles";
import { topicsFor } from "./topicsEn";
import { getVoice, mp3Seconds, synthesize } from "./tts";
import { publishVideo } from "./publish";
import { applyStrategy, getStrategy, pickStyleFromPlan, strategy } from "./strategy";

/** Une vidéo anglaise ne doit pas être doublée par une voix française, et inversement. */
function voiceForLang(voice: string, lang: string): string {
  const en = String(lang || "").toLowerCase().startsWith("en");
  if (en) {
    if (voice === "fr-homme") return "en-homme";
    if (voice === "fr-femme") return "en-femme";
    return voice;
  }
  if (voice === "en-homme") return "fr-homme";
  if (voice === "en-femme") return "fr-femme";
  return voice;
}

function pad(n: number) {
  return String(n).padStart(2, "0");
}
function slotKey(d: Date) {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}-${pad(d.getHours())}`;
}
function todayKey(d: Date) {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

function pickStyleId(): string {
  const db = getDB();
  // le plan de publication pèse le choix (niche qui perce + ce qui marche sur le compte)
  const planned = pickStyleFromPlan(db);
  if (db.settings.autopilot.styleIds.includes(planned)) return planned;
  const enabled = db.settings.autopilot.styleIds.length ? db.settings.autopilot.styleIds : [STYLES[0].id];
  const recent = db.videos.slice(-12);
  const counts = new Map<string, number>();
  for (const s of enabled) counts.set(s, 0);
  for (const v of recent) counts.set(v.styleId, (counts.get(v.styleId) || 0) + 1);
  return [...counts.entries()].sort((a, b) => a[1] - b[1])[0][0];
}

function pickTopic(styleId: string): string {
  const db = getDB();
  const style = getStyle(styleId);
  const used = db.topicsUsed;
  // les sujets suivent la langue des vidéos (fr ou en)
  const topics = topicsFor(style, db.settings.lang);
  const fresh = topics.filter((t) => !used.includes(t));
  const topic = fresh.length ? fresh[Math.floor(Math.random() * fresh.length)] : topics[Math.floor(Math.random() * topics.length)];
  db.topicsUsed.unshift(topic);
  db.topicsUsed = db.topicsUsed.slice(0, 400);
  save();
  return topic;
}

/** Crée une vidéo complète (script + voix) prête à être rendue par l'app. */
export async function createAutoVideo(opts: {
  styleId?: string;
  topic?: string;
  scheduledAt?: Date;
  source?: "auto" | "manual";
} = {}): Promise<Video> {
  const db = getDB();
  const styleId = opts.styleId || pickStyleId();
  const style = getStyle(styleId);
  const topic = opts.topic || pickTopic(styleId);

  const plan = getStrategy(db);
  const script = await generateScript({
    topic,
    style,
    lang: db.settings.lang,
    // L'autopilote ne publie jamais un script hors-ligne : si aucun fournisseur
    // ne répond, la création échoue et la file reprendra plus tard. Le mode
    // dépannage est un geste manuel, pas une décision automatique.
    llm: { ...db.settings.llm, depannage: false },
    targetSeconds: plan.format.targetSeconds,
    brief: plan.brief,
  });

  const now = new Date().toISOString();
  // Le héros et la voix se choisissent ensemble : une apparence féminine doublée
  // par une voix d'homme (ou l'inverse) casse l'histoire dès la première
  // seconde. Une voix imposée dans les réglages commande le sexe ; sinon le
  // sujet décide, par une graine stable : le même sujet donne le même héros.
  const heroSex: "f" | "m" = (() => {
    // La voix choisie dans les réglages de l'app commande aussi l'autopilote :
    // sans cela, une création automatique tirait un sexe au hasard et pouvait
    // doubler un héros masculin avec fr-femme, à l'inverse du choix de Sacha.
    const asked = db.settings.autopilot.voiceId || db.settings.voice.voiceId;
    if (asked) return /femme/i.test(asked) ? "f" : "m";
    let h = 0;
    for (const ch of topic) h = (h * 31 + ch.charCodeAt(0)) % 100003;
    return h % 2 ? "f" : "m";
  })();
  const en = /^en/i.test(String(db.settings.lang || ""));
  const voiceBase = (en ? "en-" : "fr-") + (heroSex === "f" ? "femme" : "homme");
  const video: Video = {
    id: newId("v"),
    title: script.title,
    hook: script.hook,
    caption: script.caption,
    hashtags: script.hashtags,
    styleId,
    // voix choisie dans les réglages, sinon celle qui va avec le héros
    voiceId: voiceForLang(db.settings.autopilot.voiceId || voiceBase, db.settings.lang),
    heroSex,
    scenes: script.scenes,
    status: "draft",
    source: script.source,
    createdAt: now,
    updatedAt: now,
    platforms: [],
    scheduledAt: opts.scheduledAt ? opts.scheduledAt.toISOString() : undefined,
  };
  db.videos.unshift(video);
  save();
  log("info", `Vidéo créée (${style.name}) : ${video.title}`);
  log("info", `Vidéo ${video.id} : héros ${heroSex}, voix ${video.voiceId}`);

  try {
    await synthesizeScenes(video.id);
    // La durée réelle vient de la voix : on la mesure au lieu de l'estimer.
    // Trop court = on redemande à l'IA de rallonger (2 essais), trop long = un
    // raccourcissement. La version la plus proche de la cible est gardée.
    await fitToTarget(video, script, style, plan.format.targetSeconds);
    video.status = "needs_render";
  } catch (e: any) {
    video.status = "failed";
    video.error = "Voix : " + e.message;
    log("error", `Voix échouée pour ${video.id} : ${e.message}`);
  }
  video.updatedAt = new Date().toISOString();
  save();
  return video;
}

/** Durée de voix réelle d'une vidéo (somme des MP3 de ses scènes). */
async function speechSeconds(video: Video): Promise<number> {
  let total = 0;
  for (const name of video.audioFiles || []) {
    try {
      const bytes = new Uint8Array(await Bun.file(join(MEDIA_DIR, name)).arrayBuffer());
      total += mp3Seconds(bytes);
    } catch {}
  }
  return total;
}

/**
 * Durée de la vidéo attendue, calculée depuis les MP3. Le rendu ne lit pas le
 * fichier entier : il rogne 0,48 s de silence au début et à la fin de chaque
 * MP3, et `tightenSilence` coupe encore les blancs internes. Deux rendus
 * mesurés donnent le vrai facteur :
 *   - test 3 : voix 131,02 s sur 16 scènes, MP4 réel 94,40 s ;
 *   - test 4 : voix 131,14 s sur 13 scènes, MP4 réel 96,61 s ;
 *   - test 5 : voix 141,10 s sur 18 scènes, MP4 réel 103,02 s (0,68 s) ;
 *   - test 6 : voix 135,70 s sur 18 scènes, MP4 réel 100,10 s (0,62 s).
 * Le silence perdu va de 0,62 à 0,84 s par bout selon les blancs internes que
 * `tightenSilence` coupe (ça dépend du texte, donc du sujet). On prend 0,65 s :
 * un peu plus que la perte réelle, donc une estimation un peu BASSE. Le
 * contrôle vise alors une vidéo un peu courte plutôt qu'un dépassement, et
 * l'erreur reste dans la tolérance de ±8 %.
 */
function expectedVideoSeconds(
  speech: number,
  scenes: number,
  rate: number,
  provider = "google",
  sentences = 0,
): number {
  // Voix Edge : le rendu rogne le blanc que la synthèse laisse à chaque fin de
  // phrase, pas un nombre fixe par scène. Mesures sur quatre rendus réels :
  //   test 11 : 36 phrases · 37,0 s de blanc rogné (1,03 s par phrase) ;
  //   test 12 : 36 phrases · 39,1 s (1,08 s) ;
  //   test 13 : 45 phrases · 48,1 s (1,07 s) ;
  //   test 14 : 36 phrases · 38,8 s (1,08 s).
  // On retient 1,06 s par phrase : l'erreur d'estimation tombe à ±1,1 s sur les
  // quatre, au lieu de 14 s avec l'ancienne formule (2,1 s par scène).
  if (provider === "edge") {
    const pause = 1.06 * Math.max(0, sentences);
    return Math.max(0, speech - pause) / Math.max(0.5, rate) + 1.6;
  }
  // Le rendu rogne les blancs de chaque MP3 et coupe les silences internes. Le
  // blanc retiré dépend du fournisseur de voix :
  //   - Google (voix lente, blancs courts) : 0,65 s perdu par bout, soit 1,3 s
  //     par scène (mesures des tests 3 à 6) ;
  //   - Edge (voix naturelle, pauses plus longues entre les morceaux) : 2,1 s
  //     par scène. Mesuré au test 11 : 124,0 s de voix, 17 scènes, 78,4 s de
  //     vidéo. Avec 0,65 s, l'estimation annonçait 90,2 s et la vidéo sortait
  //     trop courte : d'où cette valeur propre à Edge.
  const perScene = provider === "edge" ? 2.1 : 0.65 * 2;
  const edge = perScene * scenes;
  return Math.max(0, speech - edge) / Math.max(0.5, rate) + 1.6;
}

/**
 * Tolérance de durée autour de la cible : la zone de travail est 86 à 88,5 s
 * estimées (≈ 88 à 92 s rendues). Une vidéo de 83 s ou de 95 s ne passe plus
 * pour « dans la cible ».
 */
const FIT_TOLERANCE = 0.045;
/**
 * Deux rallongements au maximum. Pour le raccourcissement, un essai suffisait
 * avec 13 scènes ; avec 18 scènes courtes, l'IA ne retire souvent que 4 s et le
 * rendu reste au-dessus de la tolérance : on autorise un second essai, borné et
 * soumis au même test (il n'est gardé que s'il rapproche de la cible).
 */
const MAX_LONGER = 3;
const MAX_SHORTER = 2;

/** Mots que la voix lit vraiment (la narration, pas le texte à l'écran). */
function spokenWords(video: Video): number {
  return video.scenes.reduce((n, s) => n + wordCount(s.narration || ""), 0);
}

/** Supprime les MP3 d'une version écartée : ils ne servent plus à rien. */
function dropAudio(files: string[] | undefined, keep: string[]) {
  for (const name of files || []) {
    if (keep.includes(name)) continue;
    try {
      unlinkSync(join(MEDIA_DIR, name));
    } catch {}
  }
}

/**
 * Rapproche la durée de la cible dans les deux sens. La voix est mesurée (MP3),
 * puis on redemande le script à l'IA : 2 rallongements si c'est trop court, 1
 * raccourcissement si c'est trop long. Un essai n'est gardé que s'il rapproche
 * la durée de la cible de plus de 2 s ; sinon on revient à la version d'avant.
 * Chaque essai laisse une ligne dans le journal (`durationLog`).
 */
export async function fitToTarget(video: Video, script: any, style: ReturnType<typeof getStyle>, targetSeconds: number) {
  const db = getDB();
  const target = Math.max(60, Math.min(95, Math.round(targetSeconds || 90)));
  // on vise 88-92 s : la borne basse du contrôle est 86 s, la haute 94 s
  const rate = Number(db.settings.voice.speed) || 1;
  // L'estimation est basse de 1 à 3,5 s : le rendu réel est plus long que
  // `expectedVideoSeconds` (mesures : +2,0 s rendu 7, +1,3 rendu 8a, +3,3
  // rendu 8c). On vise donc 86 à 88,5 s estimées, soit 88 à 92 s à l'écran.
  // L'estimation vise maintenant la durée RÉELLE attendue (plus l'ancienne
  // sous-estimation de 1 à 3,5 s). On accepte 2 s de marge de chaque côté de la
  // cible, ce qui donne 88 à 92 s estimées pour une cible de 90 s.
  const low = target - 2;
  const high = target + 2;
  const provider = getVoice(video.voiceId).provider;
  // Phrase = fin de phrase dans la narration (les virgules sont déjà retirées
  // avant la synthèse). C'est ce que la voix transforme en blanc.
  const sentences = video.scenes.reduce(
    (n, s) => n + (String(s.narration || "").match(/[.!?…]/g) || []).length,
    0,
  );
  let speech = await speechSeconds(video);
  if (!speech) return;
  let seconds = expectedVideoSeconds(speech, video.scenes.length, rate, provider, sentences);

  const journal: string[] = [];
  const note = (move: string, kept: boolean) => {
    const line =
      `essai ${journal.length + 1} · ${move} · ${spokenWords(video)} mots · ` +
      `voix ${speech.toFixed(1)} s · vidéo ${seconds.toFixed(1)} s · ` +
      (kept ? "gardée" : "écartée, version la plus proche gardée");
    journal.push(line);
    log("info", `Durée ${video.id} : ${line} (cible ${target} s, ${Math.round(low)} à ${Math.round(high)} s)`);
  };

  const fits = () => seconds >= low && seconds <= high;
  note("départ", fits());

  let longer = 0;
  let shorter = 0;
  for (let step = 0; step < MAX_LONGER + MAX_SHORTER; step++) {
    if (fits()) break;
    const direction = seconds < low ? "longer" : "shorter";
    if (direction === "longer" && longer >= MAX_LONGER) break;
    if (direction === "shorter" && shorter >= MAX_SHORTER) break;
    if (direction === "longer") longer++;
    else shorter++;

    const before = Math.abs(seconds - target);
    const prevScenes = video.scenes;
    const prevAudio = [...(video.audioFiles || [])];
    const next = await resizeScript({
      script: { ...script, scenes: video.scenes },
      style,
      lang: db.settings.lang,
      llm: db.settings.llm,
      targetSeconds: target,
      currentSeconds: seconds,
      direction,
    });
    if (!next) {
      // IA muette : on garde la version courante, elle est la plus proche vue
      note(direction === "longer" ? "rallonge demandée, IA muette" : "raccourci demandé, IA muette", false);
      break;
    }
    // Chaque essai écrit ses MP3 sous un autre nom : la version d'avant reste
    // intacte si le nouvel essai est écarté.
    const tag = `_a${journal.length + 1}`;
    video.scenes = next.scenes;
    script.scenes = next.scenes;
    save();
    await synthesizeScenes(video.id, tag);
    const nextSpeech = await speechSeconds(video);
    const nextSentences = video.scenes.reduce(
      (n, s) => n + (String(s.narration || "").match(/[.!?…]/g) || []).length,
      0,
    );
    const nextSeconds = expectedVideoSeconds(nextSpeech, video.scenes.length, rate, provider, nextSentences);
    const moved = direction === "longer" ? nextSpeech > speech + 2 : nextSpeech < speech - 2;
    const closer = Math.abs(nextSeconds - target) < before;
    if (moved && closer) {
      dropAudio(prevAudio, video.audioFiles || []);
      speech = nextSpeech;
      seconds = nextSeconds;
      note(direction === "longer" ? "rallonge" : "raccourci", true);
    } else {
      dropAudio(video.audioFiles, prevAudio);
      video.scenes = prevScenes;
      video.audioFiles = prevAudio;
      save();
      note(direction === "longer" ? "rallonge sans effet" : "raccourci sans effet", false);
      break;
    }
  }

  video.durationLog = journal;
  save();
}

/** Génère un MP3 par scène (une requête par scène = timings précis côté client). */
export async function synthesizeScenes(
  videoId: string,
  tag = ""
): Promise<{ count: number; files: string[] }> {
  const db = getDB();
  const video = db.videos.find((v) => v.id === videoId);
  if (!video) throw new Error("Vidéo introuvable");
  const files: string[] = [];
  for (let i = 0; i < video.scenes.length; i++) {
    const scene = video.scenes[i];
    if (!scene.narration?.trim()) continue;
    const audio = await synthesize(scene.narration, db.settings, video.voiceId);
    const name = `${video.id}_s${i}${tag}.mp3`;
    await Bun.write(join(MEDIA_DIR, name), audio);
    scene.audio = name;
    files.push(name);
  }
  video.audioFiles = files;
  video.updatedAt = new Date().toISOString();
  save();
  return { count: files.length, files };
}

let busy = false;

export async function tick() {
  if (busy) return;
  busy = true;
  try {
    const db = getDB();
    const now = new Date();

    // Le plan se recalcule tout seul (toutes les 6 h) : si tu l'avais appliqué,
    // les horaires et la niche suivent les nouvelles stats sans intervention.
    const stale = !db.strategy || Date.now() - new Date(db.strategy.generatedAt).getTime() > 6 * 3600_000;
    if (stale) {
      if (db.strategy?.applied.matches) applyStrategy(db, { keepEnabled: true, keepStyles: true });
      else strategy(db);
    }

    if (db.settings.autopilot.enabled) {
      const ap = db.settings.autopilot;
      const today = todayKey(now);
      const createdToday = db.videos.filter(
        (v) => v.scheduledAt && todayKey(new Date(v.scheduledAt)) === today
      ).length;
      if (createdToday < ap.videosPerDay && ap.days.includes(now.getDay())) {
        for (const hour of ap.hours) {
          const slot = new Date(now);
          slot.setHours(hour, 0, 0, 0);
          const key = slotKey(slot);
          const exists = db.videos.some((v) => v.scheduledAt && slotKey(new Date(v.scheduledAt)) === key);
          const oneHour = 3600_000;
          if (exists) continue;
          if (now.getTime() < slot.getTime() - oneHour) continue;
          if (now.getTime() > slot.getTime() + oneHour) continue;
          log("info", `Autopilote : préparation du créneau ${pad(hour)}h`);
          await createAutoVideo({ scheduledAt: slot, source: "auto" });
          break;
        }
      }

      // publication des vidéos prêtes dont l'heure est passée
      if (ap.autoPublish) {
        const due = db.videos.filter(
          (v) =>
            v.status === "ready" &&
            v.videoFile &&
            v.scheduledAt &&
            new Date(v.scheduledAt).getTime() <= now.getTime() + 60_000 &&
            !v.publishedAt
        );
        for (const v of due) {
          log("info", `Publication automatique de « ${v.title} »`);
          const results = await publishVideo(db, v, ap.platforms);
          const auto = results.filter((r) => r.ok && !r.assisted);
          if (auto.length) {
            v.publishedAt = new Date().toISOString();
            syncPostsFromVideos();
          } else {
            v.publishedAt = undefined;
            v.status = "ready";
            v.error = "Prête : publication assistée requise (compte non connecté)";
            v.scheduledAt = new Date(now.getTime() + 3600_000).toISOString();
            save();
          }
        }
      }
    }
  } catch (e: any) {
    log("error", "Autopilote : " + e.message);
  } finally {
    busy = false;
  }
}

let timer: any = null;
export function startScheduler() {
  if (timer) return;
  timer = setInterval(() => {
    tick().catch(() => {});
  }, 30_000);
  setTimeout(() => tick().catch(() => {}), 4_000);
  log("info", "Autopilote armé (vérification toutes les 30 s)");
}
