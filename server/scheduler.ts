import { join } from "node:path";
import type { Video } from "./db";
import { MEDIA_DIR, getDB, log, newId, save, syncPostsFromVideos } from "./db";
import { generateScript, lengthenScript } from "./llm";
import { STYLES, getStyle } from "./styles";
import { topicsFor } from "./topicsEn";
import { mp3Seconds, synthesize } from "./tts";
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
    llm: db.settings.llm,
    targetSeconds: plan.format.targetSeconds,
    brief: plan.brief,
  });

  const now = new Date().toISOString();
  const video: Video = {
    id: newId("v"),
    title: script.title,
    hook: script.hook,
    caption: script.caption,
    hashtags: script.hashtags,
    styleId,
    // voix choisie dans les réglages, sinon celle du style (Roblox = voix d'homme)
    voiceId: voiceForLang(db.settings.autopilot.voiceId || style.voice, db.settings.lang),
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

  try {
    await synthesizeScenes(video.id);
    // La durée réelle vient de la voix : on la mesure au lieu de l'estimer.
    // Script trop court = on redemande à l'IA de le rallonger (2 essais max).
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
 * Durée de la vidéo attendue, calculée depuis les MP3 : le rendu rogne le
 * silence de tête et de queue de chaque fichier (≈0,48 s de chaque côté,
 * mesuré sur les rendus), puis lit la voix au débit des réglages.
 */
function expectedVideoSeconds(speech: number, scenes: number, rate: number): number {
  const edge = 0.48 * 2 * scenes;
  return Math.max(0, speech - edge) / Math.max(0.5, rate) + 1.6;
}

/**
 * Rapproche la durée de la cible : si la voix mesurée est trop courte, on
 * redemande le script à l'IA (2 essais), puis on refait la voix. Chaque essai
 * n'est gardé que s'il allonge vraiment.
 */
async function fitToTarget(video: Video, script: any, style: ReturnType<typeof getStyle>, targetSeconds: number) {
  const db = getDB();
  const target = Math.max(60, Math.min(95, Math.round(targetSeconds || 90)));
  const rate = Number(db.settings.voice.speed) || 1;
  let speech = await speechSeconds(video);
  if (!speech) return;
  let seconds = expectedVideoSeconds(speech, video.scenes.length, rate);
  for (let attempt = 1; attempt <= 2 && seconds < target - 6; attempt++) {
    log(
      "info",
      `Vidéo ${video.id} : ${Math.round(seconds)} s attendues pour ${target} s visés, rallongement ${attempt}/2`
    );
    const longer = await lengthenScript({
      script: { ...script, scenes: video.scenes },
      style,
      lang: db.settings.lang,
      llm: db.settings.llm,
      targetSeconds: target,
      currentSeconds: seconds,
    });
    if (!longer) break;
    video.scenes = longer.scenes;
    script.scenes = longer.scenes;
    save();
    await synthesizeScenes(video.id);
    const next = await speechSeconds(video);
    const nextSeconds = expectedVideoSeconds(next, video.scenes.length, rate);
    log("info", `Vidéo ${video.id} : ${Math.round(seconds)} s → ${Math.round(nextSeconds)} s attendues`);
    if (next <= speech + 2) break; // l'IA n'a rien ajouté d'utile
    speech = next;
    seconds = nextSeconds;
  }
}

/** Génère un MP3 par scène (une requête par scène = timings précis côté client). */
export async function synthesizeScenes(videoId: string): Promise<{ count: number; files: string[] }> {
  const db = getDB();
  const video = db.videos.find((v) => v.id === videoId);
  if (!video) throw new Error("Vidéo introuvable");
  const files: string[] = [];
  for (let i = 0; i < video.scenes.length; i++) {
    const scene = video.scenes[i];
    if (!scene.narration?.trim()) continue;
    const audio = await synthesize(scene.narration, db.settings, video.voiceId);
    const name = `${video.id}_s${i}.mp3`;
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
