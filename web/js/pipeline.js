import { renderVideo } from "./render.js";
import { api, apiRaw } from "./api.js";

/** Choisit une piste libre de droit du style (les fichiers sont nommés <styleId>_*.mp3). */
async function pickMusic(styleId, explicit) {
  if (explicit) return explicit;
  try {
    const { tracks } = await api("/api/music");
    const mine = (tracks || []).filter((t) => String(t).includes("/" + styleId + "_"));
    const pool = mine.length ? mine : tracks || [];
    return pool.length ? pool[Math.floor(Math.random() * pool.length)] : "";
  } catch {
    return "";
  }
}

let busy = false;
export const isRendering = () => busy;

/** Rend la vidéo dans le navigateur et l'envoie au serveur. */
export async function renderAndUpload(video, style, settings, hooks = {}) {
  if (busy) throw new Error("Un rendu est déjà en cours — laisse-le finir.");
  busy = true;
  try {
    if (document.hidden) {
      hooks.onProgress?.(0.01, "Onglet en arrière-plan : le rendu sera moins fluide, garde l'app visible");
    }
    let thumbBlob = null;
    const musicFile = await pickMusic(style.id, settings.render?.musicFile);
    const effective = { ...settings, render: { ...settings.render, musicFile } };
    const { blob, ext, durationMs } = await renderVideo({
      video,
      style,
      settings: effective,
      onProgress: hooks.onProgress,
      onThumb: (b) => (thumbBlob = b),
    });
    if (!blob || blob.size < 5000) throw new Error("Le rendu a produit un fichier vide (garde l'onglet visible)");

    hooks.onProgress?.(1, "Envoi au serveur…");
    const res = await apiRaw(`/api/videos/${video.id}/file?ext=${ext}`, blob, {
      "Content-Type": blob.type || "video/mp4",
      "x-duration-ms": String(durationMs),
    });
    if (thumbBlob) {
      try {
        await apiRaw(`/api/videos/${video.id}/thumb`, thumbBlob, { "Content-Type": "image/jpeg" });
      } catch {}
    }
    return { ...res, durationMs, ext, size: blob.size };
  } finally {
    busy = false;
  }
}
