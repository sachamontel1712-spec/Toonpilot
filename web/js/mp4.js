/**
 * Encodage MP4 hors temps réel (WebCodecs + mp4-muxer).
 *
 * Pourquoi : la scène 3D met ~35 ms à se dessiner sur un PC sans carte
 * graphique dédiée. Enregistrée en temps réel avec MediaRecorder, la vidéo
 * perdait une image sur trois et ressemblait à un diaporama. Ici on dessine
 * chaque image à l'instant exact qu'elle doit occuper dans le film, on la
 * donne à l'encodeur H.264, et le montage se fait à la fin : le résultat a
 * toujours ses 30 images par seconde, même si le rendu prend deux minutes.
 */
import { Muxer, ArrayBufferTarget } from "../vendor/mp4-muxer.js";

const AVC_CANDIDATES = ["avc1.640028", "avc1.4D0028", "avc1.42E028"];

async function pickAvc(W, H, fps, bitrate) {
  if (typeof VideoEncoder === "undefined") return "";
  for (const codec of AVC_CANDIDATES) {
    try {
      const r = await VideoEncoder.isConfigSupported({ codec, width: W, height: H, bitrate, framerate: fps });
      if (r.supported) return codec;
    } catch {}
  }
  return "";
}

/** Vrai si ce navigateur sait produire un MP4 H.264 + AAC image par image. */
export async function canEncodeMp4(W, H, fps = 30, bitrate = 8_000_000) {
  if (typeof VideoEncoder === "undefined" || typeof AudioEncoder === "undefined") return false;
  if (!(await pickAvc(W, H, fps, bitrate))) return false;
  try {
    const r = await AudioEncoder.isConfigSupported({ codec: "mp4a.40.2", sampleRate: 44100, numberOfChannels: 2, bitrate: 128000 });
    return !!r.supported;
  } catch {
    return false;
  }
}

/** Attend que la file de l'encodeur redescende (évite d'empiler 2000 images en mémoire). */
function waitForRoom(enc, max) {
  if (enc.encodeQueueSize <= max) return Promise.resolve();
  return new Promise((resolve) => {
    const check = () => {
      if (enc.encodeQueueSize <= max) {
        enc.removeEventListener("dequeue", check);
        resolve();
      }
    };
    enc.addEventListener("dequeue", check);
    check();
  });
}

const pause = () => new Promise((r) => setTimeout(r, 0));

/**
 * @param {object} o
 * @param {HTMLCanvasElement} o.canvas  toile déjà dimensionnée (1080×1920)
 * @param {(t:number)=>void} o.paint     dessine l'image à l'instant t
 * @param {number} o.duration            durée du film en secondes
 * @param {AudioBuffer|null} o.audio     bande son déjà mixée
 */
export async function encodeMp4({ canvas, paint, duration, fps = 30, bitrate = 8_000_000, audio = null, onProgress, onThumb }) {
  const W = canvas.width;
  const H = canvas.height;
  const codec = await pickAvc(W, H, fps, bitrate);
  if (!codec) throw new Error("Encodage H.264 indisponible dans ce navigateur");

  const total = Math.max(0.5, duration);
  const frameCount = Math.max(1, Math.round(total * fps));
  const sampleRate = audio?.sampleRate || 44100;
  const channels = Math.min(2, audio?.numberOfChannels || 2);

  const muxer = new Muxer({
    target: new ArrayBufferTarget(),
    video: { codec: "avc", width: W, height: H, frameRate: fps },
    audio: audio ? { codec: "aac", numberOfChannels: channels, sampleRate } : undefined,
    fastStart: "in-memory",
    firstTimestampBehavior: "offset",
  });

  let failure = null;
  const venc = new VideoEncoder({
    output: (chunk, meta) => {
      try {
        muxer.addVideoChunk(chunk, meta);
      } catch (e) {
        failure = e;
      }
    },
    error: (e) => (failure = e),
  });
  venc.configure({ codec, width: W, height: H, bitrate, framerate: fps, latencyMode: "quality" });

  const step = 1e6 / fps;

  for (let i = 0; i < frameCount; i++) {
    if (failure) throw failure;
    paint(i / fps);
    const frame = new VideoFrame(canvas, { timestamp: Math.round(i * step), duration: Math.round(step) });
    venc.encode(frame, { keyFrame: i % Math.round(fps * 2) === 0 });
    frame.close();
    await waitForRoom(venc, 6);
    // on rend la main pour que la barre de progression bouge et que l'onglet vive
    if (!document.hidden && i % 4 === 0) {
      onProgress?.((i + 1) / frameCount);
      await pause();
    }
  }
  await venc.flush();
  venc.close();
  if (failure) throw failure;

  if (audio) {
    const aenc = new AudioEncoder({
      output: (chunk, meta) => {
        try {
          muxer.addAudioChunk(chunk, meta);
        } catch (e) {
          failure = e;
        }
      },
      error: (e) => (failure = e),
    });
    aenc.configure({ codec: "mp4a.40.2", sampleRate, numberOfChannels: channels, bitrate: 128000 });
    const chans = [];
    for (let c = 0; c < channels; c++) chans.push(audio.getChannelData(c));
    const BLOCK = 1024;
    for (let off = 0; off < audio.length; off += BLOCK) {
      if (failure) throw failure;
      // l'AAC travaille par blocs de 1024 échantillons : on complète le dernier avec du silence
      const data = new Float32Array(BLOCK * channels);
      for (let c = 0; c < channels; c++) {
        const slice = chans[c].subarray(off, Math.min(audio.length, off + BLOCK));
        data.set(slice, c * BLOCK);
      }
      const ad = new AudioData({
        format: "f32-planar",
        sampleRate,
        numberOfFrames: BLOCK,
        numberOfChannels: channels,
        timestamp: Math.round((off / sampleRate) * 1e6),
        data,
      });
      aenc.encode(ad);
      ad.close();
      await waitForRoom(aenc, 24);
    }
    await aenc.flush();
    aenc.close();
    if (failure) throw failure;
  }

  muxer.finalize();
  const buffer = muxer.target.buffer;
  return new Blob([buffer], { type: "video/mp4" });
}
