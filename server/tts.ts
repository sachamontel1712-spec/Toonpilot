/**
 * Moteurs de voix.
 * - "google"  : gratuit, sans clé, sans compte (défaut).
 * - "eleven"  : ElevenLabs, plan gratuit (10 000 crédits/mois, ~10 min d'audio).
 */

export type VoiceDef = {
  id: string;
  label: string;
  provider: "google" | "eleven";
  tl: string;
  tld: string;
  speed?: number;
  tag?: string;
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
export const VOICES: VoiceDef[] = [
  { id: "fr-homme", label: "Français · voix d'homme", provider: "google", tl: "fr", tld: "com", speed: 0.92, tag: "gratuit" },
  { id: "fr-femme", label: "Français · voix de femme", provider: "google", tl: "fr", tld: "fr", tag: "gratuit" },
  { id: "en-homme", label: "English · male voice", provider: "google", tl: "en", tld: "com", speed: 1.0, tag: "gratuit" },
  { id: "en-femme", label: "English · female voice", provider: "google", tl: "en", tld: "com", tag: "gratuit" },
  { id: "eleven-ugbby", label: "ElevenLabs · UgBBY", provider: "eleven", tl: "en", tld: "com", elevenId: "UgBBYS2sOqTuMpoF3BR0", tag: "bibliothèque · plan payant", library: true },
  { id: "eleven-npcz", label: "ElevenLabs · nPcz (voix posée)", provider: "eleven", tl: "en", tld: "com", elevenId: "nPczCjzI2devNBz1zQrb", tag: "clé requise" },
];

export function getVoice(id: string): VoiceDef {
  return VOICES.find((v) => v.id === id) || VOICES[0];
}

const UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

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
  speedMul = 1
): Promise<{ audio: Uint8Array; chunks: number }> {
  const parts = chunkText(text, 165);
  if (!parts.length) throw new Error("Texte vide");
  const speed = Math.min(1, Math.max(0.3, (voice.speed || 1) / Math.max(0.5, speedMul)));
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
  const asked = getVoice(voiceOverride || settings.voice.voiceId);
  const english = String(settings.lang || "").toLowerCase().startsWith("en");
  // une vidéo anglaise ne doit jamais tomber sur une voix française
  const voice = asked.provider === "google" && english && asked.tl !== "en" ? getVoice("en-homme") : asked;

  // ElevenLabs seulement si la voix CHOISIE est une voix ElevenLabs. Avant,
  // le réglage « fournisseur = eleven » resté actif faisait lire une voix
  // gratuite française par la voix anglaise nPcz : accent étranger garanti.
  if (voice.provider === "eleven") {
    const vid = voice.elevenId || settings.voice.elevenVoice || ELEVEN_DEFAULT_VOICE;
    if (settings.voice.elevenKey) {
      try {
        return await synthElevenLabs(text, settings.voice.elevenKey, vid, settings.voice.elevenModel);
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
  const { audio } = await synthGoogle(text, voice, settings.voice.speed || 1);
  return audio;
}
