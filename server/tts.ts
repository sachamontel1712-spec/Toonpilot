/**
 * Moteurs de voix.
 * - "edge"    : Microsoft Edge TTS, gratuit, sans clé. C'est lui qui donne une
 *               VRAIE voix d'homme (Henri) et une vraie voix de femme (Denise).
 * - "google"  : Google Traduction, gratuit, sans clé. Une seule voix française,
 *               et c'est une voix de femme : il ne sert plus que de secours.
 * - "eleven"  : ElevenLabs, plan gratuit (10 000 crédits/mois, ~10 min d'audio).
 */
import { MsEdgeTTS, OUTPUT_FORMAT } from "msedge-tts";

export type VoiceDef = {
  id: string;
  label: string;
  provider: "google" | "eleven" | "edge";
  tl: string;
  tld: string;
  speed?: number;
  tag?: string;
  /** Nom exact de la voix Microsoft Edge TTS (ex. fr-FR-HenriNeural). */
  edgeId?: string;
  /** ID ElevenLabs associé à cette entrée. */
  elevenId?: string;
  /** Voix de la bibliothèque communautaire : refusée par l'API en plan gratuit (402). */
  library?: boolean;
};

/** La voix choisie par l'utilisateur dans ElevenLabs. */
export const ELEVEN_DEFAULT_VOICE = "UgBBYS2sOqTuMpoF3BR0";
/** Plan gratuit ElevenLabs : 10 000 crédits par mois, remis à zéro chaque mois. */
export const ELEVEN_FREE_CREDITS = 10_000;
/**
 * eleven_flash_v2_5 = 0,5 crédit par caractère via l'API (deux fois plus de
 * vidéos qu'avec multilingual_v2, qui coûte 1 crédit par caractère).
 */
export const ELEVEN_DEFAULT_MODEL = "eleven_flash_v2_5";

// Voix gratuites : un homme et une femme, en français et en anglais.
// C'est tout ce que la voix libre propose — et ce qu'il faut pour doubler
// une histoire dans les deux langues.
// Les quatre voix gratuites passent par Edge TTS : Microsoft fournit de vraies
// voix d'homme et de femme, sans clé. tl/tld restent renseignés pour le secours
// Google Traduction si le réseau refuse le websocket.
export const VOICES: VoiceDef[] = [
  { id: "fr-homme", label: "Français · voix d'homme", provider: "edge", edgeId: "fr-FR-HenriNeural", tl: "fr", tld: "com", speed: 1.0, tag: "gratuit" },
  { id: "fr-femme", label: "Français · voix de femme", provider: "edge", edgeId: "fr-FR-DeniseNeural", tl: "fr", tld: "fr", speed: 1.0, tag: "gratuit" },
  { id: "en-homme", label: "English · male voice", provider: "edge", edgeId: "en-US-ChristopherNeural", tl: "en", tld: "com", speed: 1.0, tag: "gratuit" },
  { id: "en-femme", label: "English · female voice", provider: "edge", edgeId: "en-US-AriaNeural", tl: "en", tld: "com", speed: 1.0, tag: "gratuit" },
  { id: "eleven-ugbby", label: "ElevenLabs · UgBBY", provider: "eleven", tl: "en", tld: "com", elevenId: "UgBBYS2sOqTuMpoF3BR0", tag: "bibliothèque · plan payant", library: true },
  { id: "eleven-npcz", label: "ElevenLabs · nPcz (voix posée)", provider: "eleven", tl: "en", tld: "com", elevenId: "nPczCjzI2devNBz1zQrb", tag: "clé requise" },
];

export function getVoice(id: string): VoiceDef {
  return VOICES.find((v) => v.id === id) || VOICES[0];
}

const UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

/**
 * Le texte vraiment envoyé à la voix : sans virgule. Une virgule fait marquer
 * une pause à la synthèse, et quinze scènes de pauses hachées cassent le récit.
 * La narration affichée garde ses virgules : seul le texte lu est nettoyé.
 */
export function speechText(text: string): string {
  return String(text || "")
    .replace(/\s*,\s*/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Durée réelle d'un MP3, en secondes : on lit les en-têtes de frames.
 * Sert à mesurer la voix obtenue pour savoir si le script tient la durée visée
 * (aucun ffmpeg sur le poste, et on ne veut pas dépendre d'un décodeur).
 */
export function mp3Seconds(bytes: Uint8Array): number {
  const rates: Record<number, number[]> = { 1: [44100, 48000, 32000], 2: [22050, 24000, 16000], 25: [11025, 12000, 8000] };
  const bitrates: Record<number, number[]> = {
    1: [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320],
    2: [0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160],
  };
  let i = 0;
  // étiquette ID3v2 en tête de fichier
  if (bytes.length > 10 && bytes[0] === 0x49 && bytes[1] === 0x44 && bytes[2] === 0x33) {
    const size = ((bytes[6] & 0x7f) << 21) | ((bytes[7] & 0x7f) << 14) | ((bytes[8] & 0x7f) << 7) | (bytes[9] & 0x7f);
    i = 10 + size + (bytes[5] & 0x10 ? 10 : 0);
  }
  let seconds = 0;
  let frames = 0;
  while (i + 4 <= bytes.length) {
    if (bytes[i] !== 0xff || (bytes[i + 1] & 0xe0) !== 0xe0) {
      i++;
      continue;
    }
    const version = (bytes[i + 1] >> 3) & 0x03;
    const layer = (bytes[i + 1] >> 1) & 0x03;
    const brIndex = (bytes[i + 2] >> 4) & 0x0f;
    const srIndex = (bytes[i + 2] >> 2) & 0x03;
    const pad = (bytes[i + 2] >> 1) & 0x01;
    // Layer III uniquement (ce que renvoie la voix) et indices valides
    if (layer !== 0x01 || !brIndex || brIndex === 15 || srIndex === 3) {
      i++;
      continue;
    }
    const mpeg = version === 0x03 ? 1 : version === 0x02 ? 2 : version === 0x00 ? 25 : 0;
    if (!mpeg) {
      i++;
      continue;
    }
    const sampleRate = rates[mpeg][srIndex];
    const bitrate = bitrates[mpeg === 1 ? 1 : 2][brIndex] * 1000;
    const samples = mpeg === 1 ? 1152 : 576;
    const length = Math.floor((samples / 8) * bitrate / sampleRate) + pad;
    if (length < 24) {
      i++;
      continue;
    }
    seconds += samples / sampleRate;
    frames++;
    i += length;
  }
  return frames ? seconds : 0;
}

/** Découpe un texte en morceaux <= max caractères, sur des frontières de phrase puis de mot. */
export function chunkText(text: string, max = 170): string[] {
  const clean = text.replace(/\s+/g, " ").trim();
  if (!clean) return [];
  const sentences = clean.match(/[^.!?…]+[.!?…]*\s*/g) || [clean];
  const out: string[] = [];
  let buf = "";
  for (const s of sentences) {
    if ((buf + s).length <= max) {
      buf += s;
      continue;
    }
    if (buf.trim()) out.push(buf.trim());
    buf = "";
    if (s.length <= max) {
      buf = s;
      continue;
    }
    // phrase trop longue : on coupe aux espaces
    const words = s.split(" ");
    for (const w of words) {
      if ((buf + " " + w).trim().length > max) {
        if (buf.trim()) out.push(buf.trim());
        buf = w;
      } else {
        buf = buf ? buf + " " + w : w;
      }
    }
  }
  if (buf.trim()) out.push(buf.trim());
  return out;
}

/** Moteur qui a réellement lu le dernier texte (pour le diagnostic). */
let lastEngine: "edge" | "google" | "eleven" = "edge";
export function lastVoiceEngine(): "edge" | "google" | "eleven" {
  return lastEngine;
}

/**
 * Une seule instance Edge TTS, réutilisée : chaque synthèse ouvre un websocket
 * et le referme. La recréer à chaque scène coûtait une poignée de main par
 * appel, sans rien apporter.
 */
let edgeTts: MsEdgeTTS | null = null;
function edgeClient(): MsEdgeTTS {
  if (!edgeTts) edgeTts = new MsEdgeTTS();
  return edgeTts;
}

/**
 * Edge TTS : voix neurales Microsoft, gratuites, sans clé ni compte.
 * Le texte est découpé (170 caractères) puis les MP3 sont collés bout à bout.
 * La voix sort à sa vitesse NATURELLE : la vitesse globale de l'app est déjà
 * appliquée à la lecture (playbackRate dans render.js). La ralentir ici aussi
 * doublait l'effet et faisait dépasser la durée (vidéo de Sacha : 100 s).
 */
export async function synthEdge(text: string, voice: VoiceDef, _speedMul = 1): Promise<Uint8Array> {
  const parts = chunkText(text, 170);
  if (!parts.length) throw new Error("Texte vide");
  const name = voice.edgeId || "fr-FR-HenriNeural";
  const opts = {};
  const buffers: Uint8Array[] = [];
  for (const part of parts) {
    const tts = edgeClient();
    await tts.setMetadata(name, OUTPUT_FORMAT.AUDIO_24KHZ_48KBITRATE_MONO_MP3);
    const { audioStream } = tts.toStream(part, opts);
    const chunks: Buffer[] = [];
    await new Promise<void>((resolve, reject) => {
      // garde-fou : un websocket muet ne doit pas bloquer un rendu entier
      const timer = setTimeout(() => reject(new Error("Edge TTS : délai dépassé")), 45_000);
      audioStream.on("data", (c: Buffer) => chunks.push(Buffer.from(c)));
      audioStream.on("end", () => {
        clearTimeout(timer);
        resolve();
      });
      audioStream.on("error", (e: Error) => {
        clearTimeout(timer);
        reject(e);
      });
    });
    const buf = new Uint8Array(Buffer.concat(chunks));
    if (buf.length < 500) throw new Error("Edge TTS : réponse audio vide");
    buffers.push(buf);
    if (parts.length > 1) await new Promise((r) => setTimeout(r, 80));
  }
  const total = buffers.reduce((n, b) => n + b.length, 0);
  const audio = new Uint8Array(total);
  let off = 0;
  for (const b of buffers) {
    audio.set(b, off);
    off += b.length;
  }
  return audio;
}

async function googleChunk(text: string, tl: string, tld: string, speed: number): Promise<Uint8Array> {
  const url =
    `https://translate.google.${tld}/translate_tts?ie=UTF-8&client=tw-ob` +
    `&tl=${encodeURIComponent(tl)}&ttsspeed=${speed}` +
    `&total=1&idx=0&textlen=${text.length}&q=${encodeURIComponent(text)}`;
  const res = await fetch(url, { headers: { "User-Agent": UA, Referer: "https://translate.google.com/" } });
  if (!res.ok) throw new Error(`Google TTS ${res.status}`);
  const buf = new Uint8Array(await res.arrayBuffer());
  if (buf.length < 500) throw new Error("Google TTS: réponse audio vide");
  return buf;
}

/** Voix gratuite sans clé. Le MP3 est assemblé à partir de plusieurs requêtes. */
export async function synthGoogle(
  text: string,
  voice: VoiceDef,
  _speedMul = 1
): Promise<{ audio: Uint8Array; chunks: number }> {
  const parts = chunkText(text, 165);
  if (!parts.length) throw new Error("Texte vide");
  // vitesse naturelle : la vitesse globale est appliquée à la lecture, pas ici
  const speed = 1;
  const buffers: Uint8Array[] = [];
  for (let i = 0; i < parts.length; i++) {
    let lastErr: any;
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        buffers.push(await googleChunk(parts[i], voice.tl, voice.tld, Number(speed.toFixed(2))));
        lastErr = null;
        break;
      } catch (e) {
        lastErr = e;
        await new Promise((r) => setTimeout(r, 350 * (attempt + 1)));
      }
    }
    if (lastErr) throw lastErr;
    if (parts.length > 1) await new Promise((r) => setTimeout(r, 120));
  }
  const total = buffers.reduce((n, b) => n + b.length, 0);
  const audio = new Uint8Array(total);
  let off = 0;
  for (const b of buffers) {
    audio.set(b, off);
    off += b.length;
  }
  return { audio, chunks: buffers.length };
}

/** Erreur ElevenLabs avec son code HTTP (402 = voix de bibliothèque en plan gratuit). */
export class ElevenError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

export async function synthElevenLabs(
  text: string,
  apiKey: string,
  voiceId: string,
  model = ELEVEN_DEFAULT_MODEL
): Promise<Uint8Array> {
  if (!apiKey) throw new Error("Clé ElevenLabs manquante (Réglages → Voix)");
  const res = await fetch(`https://api.elevenlabs.io/v1/text-to-speech/${encodeURIComponent(voiceId)}`, {
    method: "POST",
    headers: { "xi-api-key": apiKey, "Content-Type": "application/json", Accept: "audio/mpeg" },
    body: JSON.stringify({
      text,
      model_id: model || ELEVEN_DEFAULT_MODEL,
      // une voix de conte : un peu de variation, mais stable sur les fins de phrase
      voice_settings: { stability: 0.42, similarity_boost: 0.8, style: 0.3, use_speaker_boost: true },
    }),
  });
  if (!res.ok) {
    const detail = await res.text().catch(() => "");
    throw new ElevenError(res.status, `ElevenLabs ${res.status} ${detail.slice(0, 200)}`);
  }
  return new Uint8Array(await res.arrayBuffer());
}

/**
 * Synthèse ElevenLabs AVEC horodatages (POST /with-timestamps).
 * Réponse JSON : audio_base64 + alignment (caractères horodatés), d'où l'on
 * tire les horodatages par mot. Paramètres de voix : ceux par défaut du compte.
 * fetchImpl est injectable pour les tests (fournisseur factice).
 */
export async function synthElevenLabsTimestamps(
  text: string,
  apiKey: string,
  voiceId: string,
  model = ELEVEN_DEFAULT_MODEL,
  fetchImpl: typeof fetch = fetch
): Promise<{ audio: Uint8Array; alignment: any }> {
  if (!apiKey) throw new Error("Clé ElevenLabs manquante (Réglages → Voix)");
  const res = await fetchImpl(`https://api.elevenlabs.io/v1/text-to-speech/${encodeURIComponent(voiceId)}/with-timestamps`, {
    method: "POST",
    headers: { "xi-api-key": apiKey, "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify({ text, model_id: model || ELEVEN_DEFAULT_MODEL }),
  });
  if (!res.ok) {
    const detail = await res.text().catch(() => "");
    throw new ElevenError(res.status, `ElevenLabs ${res.status} ${String(detail).split(apiKey).join("***").slice(0, 200)}`);
  }
  let j: any = null;
  try {
    j = await res.json();
  } catch {
    j = null;
  }
  if (!j || !j.audio_base64) throw new ElevenError(422, "ElevenLabs : réponse sans audio");
  if (!j.alignment || !Array.isArray(j.alignment.characters) || !j.alignment.characters.length) {
    throw new ElevenError(422, "ElevenLabs : réponse sans horodatages par caractère (pas de mots horodatés)");
  }
  return { audio: new Uint8Array(Buffer.from(String(j.audio_base64), "base64")), alignment: j.alignment };
}

/** Liste des voix du compte (GET /v1/voices, gratuit, ne consomme aucun crédit). */
export async function listeVoixEleven(
  apiKey: string,
  fetchImpl: typeof fetch = fetch
): Promise<{ voice_id: string; name: string; category?: string; labels?: Record<string, any>; description?: string }[]> {
  if (!apiKey) throw new Error("Clé ElevenLabs manquante (Réglages → Voix)");
  const res = await fetchImpl("https://api.elevenlabs.io/v1/voices", { headers: { "xi-api-key": apiKey } });
  if (!res.ok) {
    const detail = await res.text().catch(() => "");
    throw new ElevenError(res.status, `ElevenLabs ${res.status} ${String(detail).split(apiKey).join("***").slice(0, 160)}`);
  }
  const j: any = await res.json();
  const v = Array.isArray(j?.voices) ? j.voices : [];
  return v.map((x: any) => ({
    voice_id: String(x.voice_id || ""),
    name: String(x.name || ""),
    category: x.category,
    labels: x.labels || {},
    description: x.description,
  }));
}

/** Fournisseur réellement employé pour une voix : ElevenLabs si la voix le demande et qu'une clé existe, sinon la voix gratuite (Edge). */
export function fournisseurVoix(settings: { voice?: any }, voiceOverride?: string): "eleven" | "edge" | "google" {
  const asked = getVoice(voiceOverride || settings.voice?.voiceId || "fr-homme");
  if (asked.provider === "eleven") return settings.voice?.elevenKey ? "eleven" : "edge";
  return asked.provider;
}

/** Compteur du compte ElevenLabs (crédits du mois), pour l'écran Voix. */
export async function elevenUsage(apiKey: string): Promise<{
  used: number;
  limit: number;
  tier: string;
  resetAt?: string;
}> {
  const res = await fetch("https://api.elevenlabs.io/v1/user/subscription", {
    headers: { "xi-api-key": apiKey },
  });
  if (!res.ok) {
    const detail = await res.text().catch(() => "");
    throw new Error(`ElevenLabs ${res.status} ${detail.slice(0, 160)}`);
  }
  const j: any = await res.json();
  const reset = Number(j?.next_character_count_reset_unix || 0);
  return {
    used: Number(j?.character_count || 0),
    limit: Number(j?.character_limit || ELEVEN_FREE_CREDITS),
    tier: String(j?.tier || "free"),
    resetAt: reset ? new Date(reset * 1000).toISOString() : undefined,
  };
}

export async function synthesize(
  text: string,
  settings: {
    lang?: string;
    voice: {
      provider: string;
      voiceId: string;
      speed: number;
      elevenKey: string;
      elevenVoice: string;
      elevenModel?: string;
    };
  },
  voiceOverride?: string,
  opts: { noFallback?: boolean } = {}
): Promise<Uint8Array> {
  // virgules retirées : la voix doit être continue, sans micro-pauses
  text = speechText(text);
  const asked = getVoice(voiceOverride || settings.voice.voiceId);
  const english = String(settings.lang || "").toLowerCase().startsWith("en");
  // une vidéo anglaise ne doit jamais tomber sur une voix française
  const free = asked.provider === "edge" || asked.provider === "google";
  const voice = free && english && asked.tl !== "en" ? getVoice("en-homme") : asked;

  // ElevenLabs seulement si la voix CHOISIE est une voix ElevenLabs. Avant,
  // le réglage « fournisseur = eleven » resté actif faisait lire une voix
  // gratuite française par la voix anglaise nPcz : accent étranger garanti.
  if (voice.provider === "eleven") {
    const vid = voice.elevenId || settings.voice.elevenVoice || ELEVEN_DEFAULT_VOICE;
    if (settings.voice.elevenKey) {
      try {
        const audio = await synthElevenLabs(text, settings.voice.elevenKey, vid, settings.voice.elevenModel);
        lastEngine = "eleven";
        return audio;
      } catch (e: any) {
        // voix de bibliothèque refusée en gratuit (402) : la vidéo ne doit pas échouer pour autant
        if (!opts.noFallback && (e?.status === 402 || e?.status === 401)) {
          console.warn("ElevenLabs refuse cette voix, repli sur la voix gratuite :", e.message);
        } else {
          throw e;
        }
      }
    }
    // pas de clé : on retombe sur la voix gratuite plutôt que de bloquer
  }

  // Voix gratuites : Edge TTS d'abord (vraies voix d'homme et de femme).
  // Si le réseau refuse le websocket, Google Traduction prend le relais :
  // une vidéo ne doit jamais s'arrêter pour une voix.
  if (voice.provider === "edge") {
    try {
      const audio = await synthEdge(text, voice, settings.voice.speed || 1);
      lastEngine = "edge";
      return audio;
    } catch (e: any) {
      console.warn("Edge TTS indisponible, repli sur Google :", e?.message || e);
    }
  }

  const { audio } = await synthGoogle(text, voice, settings.voice.speed || 1);
  lastEngine = "google";
  return audio;
}
