import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { STYLES, isStyleId } from "./styles";
import { masquerTexte, sansSecrets, valeursSecretes } from "./secret";

export const ROOT = join(import.meta.dir, "..");
export const DATA_DIR = join(ROOT, "data");
export const MEDIA_DIR = join(DATA_DIR, "media");
export const MUSIC_DIR = join(DATA_DIR, "music");
export const SFX_DIR = join(DATA_DIR, "sfx");
const DB_FILE = join(DATA_DIR, "db.json");

for (const dir of [DATA_DIR, MEDIA_DIR, MUSIC_DIR, SFX_DIR]) {
  if (!existsSync(dir)) mkdirSync(dir, { recursive: true });
}

export type Scene = {
  narration: string;
  text: string;
  emoji: string;
  mood: string;
  audio?: string;
  dur?: number;
};

export type VideoStatus = "draft" | "needs_render" | "rendering" | "ready" | "published" | "failed";

export type Video = {
  id: string;
  title: string;
  hook: string;
  caption: string;
  hashtags: string[];
  styleId: string;
  voiceId: string;
  /** Sexe du héros, choisi avec la voix. */
  heroSex?: "f" | "m";
  /**
   * Les trois personnages du script. Le rendu les habille et les fait entrer
   * en scène d'après leurs noms : sans ce champ, l'image montrait un héros
   * par défaut et le revenant n'apparaissait jamais.
   */
  distribution?: import("./distribution").Distribution;
  scenes: Scene[];
  status: VideoStatus;
  source: "ai" | "offline" | "manual";
  createdAt: string;
  updatedAt: string;
  scheduledAt?: string;
  publishedAt?: string;
  platforms: string[];
  durationMs?: number;
  videoFile?: string;
  audioFiles?: string[];
  /** Une ligne par essai de durée : mots, voix mesurée, version gardée. */
  durationLog?: string[];
  error?: string;
  publishedUrls?: Record<string, string>;
  stats?: PostStats;
  /** Suite en plusieurs parties : la même histoire découpée (1/3, 2/3, 3/3). */
  serie?: SerieInfo;
  /** Série 32 : relecture de sens (3 phrases) affichée dans l'écran de l'histoire. */
  relecture?: { sens?: any };
  /** Script importé à la main (hors IA) et mode essai de style éventuel. */
  importe?: boolean;
  essaiStyle?: boolean;
};

export type SerieInfo = {
  /** Identifiant commun aux parties. */
  id: string;
  titre: string;
  /** Numéro de cette partie (1, 2, 3…). */
  partie: number;
  /** Nombre total de parties prévues. */
  total: number;
};

export type PostStats = {
  views: number;
  likes?: number;
  comments?: number;
  shares?: number;
  followers?: number;
  avgWatchMs?: number;
  retention?: number;
  fetchedAt?: string;
};

/** A normalised post row, from our own videos or from an imported CSV. */
export type Post = {
  id: string;
  title: string;
  platform: string;
  at: string; // ISO date-time of publication
  views: number;
  likes?: number;
  comments?: number;
  shares?: number;
  durationSec?: number;
  styleId?: string;
  videoId?: string;
  origin: "app" | "import" | "sync";
};

export type Settings = {
  channelName: string;
  lang: string;
  timezone: string;
  llm: {
    provider: string;
    apiKey: string;
    model: string;
    ollamaUrl: string;
    /** Secours local (Ollama) : sans compte, sans clé, sans réseau. */
    fallback: { enabled: boolean; url: string; model: string };
    /**
     * Service compatible OpenAI, au choix de Sacha. Sans clé, il n'est jamais
     * appelé. La clé reste dans data\ et n'est jamais journalisée.
     */
    compat: { enabled: boolean; baseUrl: string; model: string; apiKey: string };
    /** Mode dépannage : écrire un script hors-ligne quand aucun fournisseur ne répond. */
    depannage?: boolean;
    /** Budget total d'une création, en secondes (plan + scènes). */
    budgetS?: number;
  };
  voice: {
    provider: string;
    voiceId: string;
    speed: number;
    elevenKey: string;
    elevenVoice: string;
    elevenModel?: string;
  };
  render: {
    width: number;
    height: number;
    fps: number;
    bitrate: number;
    music: boolean;
    musicFile?: string;
    musicByStyle?: Record<string, string>;
    /** Effets sonores sur les coupes et les moments forts. */
    sfx: boolean;
    sfxVolume?: number;
  };
  tweaks: { captions: boolean; character: boolean; progress: boolean; titres?: boolean };
  autopilot: {
    enabled: boolean;
    videosPerDay: number;
    hours: number[];
    days: number[];
    styleIds: string[];
    /** Voix des vidéos de l'autopilote ; vide = la voix du style. */
    voiceId?: string;
    autoPublish: boolean;
    platforms: string[];
  };
  analyze: { youtubeApiKey: string };
  setup: { voiceChosen: boolean };
  publish: {
    youtube: { enabled: boolean; clientId: string; clientSecret: string };
    tiktok: { enabled: boolean };
    instagram: { enabled: boolean };
  };
};

export type Accounts = {
  youtube?: {
    accessToken?: string;
    refreshToken?: string;
    expiresAt?: number;
    channelTitle?: string;
    channelId?: string;
    connectedAt?: string;
    /** Publication depuis le navigateur (sans clé développeur). */
    browserMode?: boolean;
  };
  tiktok?: { accessToken?: string; refreshToken?: string; openId?: string; connectedAt?: string; browserMode?: boolean };
  instagram?: { username?: string; connectedAt?: string };
};

export type LogEntry = { at: string; level: "info" | "warn" | "error"; msg: string };

/** Un compte = une identité de chaîne + ses connexions aux réseaux. */
export type Compte = {
  id: string;
  name: string;
  channelName: string;
  accounts: Accounts;
  createdAt: string;
};

export type DB = {
  settings: Settings;
  videos: Video[];
  posts: Post[];
  accounts: Accounts;
  comptes: Compte[];
  activeCompteId?: string;
  logs: LogEntry[];
  topicsUsed: string[];
  /** Dernier plan de publication calculé (heures, niches, sujets). */
  strategy?: import("./strategy").StrategyPlan;
};

export const DEFAULT_SETTINGS: Settings = {
  channelName: "ma_chaine",
  lang: "en",
  timezone: "Europe/Paris",
  llm: {
    provider: "free",
    apiKey: "",
    model: "",
    ollamaUrl: "http://127.0.0.1:11434",
    // Modèle local désactivé par défaut : le PC de Sacha ne le supporte pas.
    // Le code reste là ; la case est décochée dans les réglages.
    fallback: { enabled: false, url: "http://127.0.0.1:11434", model: "qwen2.5:3b" },
    // Service compatible OpenAI : vide au départ, à remplir par Sacha.
    compat: { enabled: false, baseUrl: "", model: "", apiKey: "" },
    // Le script hors-ligne n'est plus écrit tout seul : sans fournisseur, la
    // création passe en attente et la file la reprend. Ce mode est un dépannage
    // explicite, décoché par défaut, et jamais utilisé par l'autopilote.
    depannage: false,
    // Budget total d'une création : plan + scènes partagent ces secondes.
    budgetS: 150,
  },
  voice: {
    provider: "eleven",
    voiceId: "en-homme",
    speed: 1.1,
    elevenKey: "",
    elevenVoice: "UgBBYS2sOqTuMpoF3BR0",
    elevenModel: "eleven_flash_v2_5",
  },
  // pas de musique de fond par défaut : elle faisait « journal télévisé »
  render: { width: 1080, height: 1920, fps: 30, bitrate: 8_000_000, music: false, sfx: true, sfxVolume: 0.45 },
  tweaks: { captions: true, character: true, progress: true, titres: false },
  autopilot: {
    enabled: false,
    videosPerDay: 2,
    hours: [9, 18],
    days: [1, 2, 3, 4, 5, 6, 0],
    styleIds: [STYLES[0].id],
    voiceId: "",
    autoPublish: true,
    platforms: ["youtube"],
  },
  analyze: { youtubeApiKey: "" },
  setup: { voiceChosen: false },
  publish: {
    youtube: { enabled: false, clientId: "", clientSecret: "" },
    tiktok: { enabled: false },
    instagram: { enabled: false },
  },
};

const EMPTY: DB = {
  settings: DEFAULT_SETTINGS,
  videos: [],
  posts: [],
  accounts: {},
  comptes: [],
  logs: [],
  topicsUsed: [],
};

function deepMerge<T>(base: T, patch: any): T {
  if (Array.isArray(base)) return (Array.isArray(patch) ? patch : base) as T;
  if (base && typeof base === "object" && patch && typeof patch === "object") {
    const out: any = { ...base };
    for (const k of Object.keys(patch)) {
      out[k] = k in (base as any) ? deepMerge((base as any)[k], patch[k]) : patch[k];
    }
    return out;
  }
  return patch === undefined ? base : (patch as T);
}

/**
 * Complète les réglages du modèle : une base écrite avant le secours local n'a
 * pas le champ `fallback`, et une base écrite avant le service compatible n'a
 * pas le champ `compat`. On les pose au chargement, sans toucher au reste et
 * sans jamais écrire de clé ailleurs que dans data\.
 */
/** Le budget d'une création, en secondes, borné à une plage utile. */
export function clampBudgetS(raw: any): number {
  const n = Number(raw);
  if (!Number.isFinite(n) || n <= 0) return 150;
  return Math.min(900, Math.max(30, Math.round(n)));
}

export function withFallbackConfig<T extends { llm?: any }>(settings: T): T {
  const llm: any = (settings as any)?.llm || {};
  const fb: any = llm.fallback || {};
  const cp: any = llm.compat || {};
  return {
    ...(settings as any),
    llm: {
      ...llm,
      fallback: {
        // Désactivé par défaut : le secours local n'est pas installé sur ce PC.
        // Un secours déjà activé par l'utilisateur reste activé.
        enabled: fb.enabled === true,
        url: String(fb.url || "http://127.0.0.1:11434"),
        model: String(fb.model || "qwen2.5:3b"),
      },
      compat: {
        enabled: cp.enabled === true,
        baseUrl: String(cp.baseUrl || ""),
        model: String(cp.model || ""),
        apiKey: String(cp.apiKey || ""),
      },
      // Une base écrite avant le mode dépannage n'a pas le champ : il vaut
      // faux, sinon l'app écrirait des scripts hors-ligne sans que personne
      // ne l'ait demandé.
      depannage: llm.depannage === true,
      // Budget : 150 s par défaut, jamais moins de 30 s ni plus de 900 s.
      budgetS: clampBudgetS(llm.budgetS),
    },
  } as T;
}

let db: DB = load();

function load(): DB {
  if (!existsSync(DB_FILE)) return structuredClone(EMPTY);
  try {
    const raw = JSON.parse(readFileSync(DB_FILE, "utf8"));
    const merged = withFallbackConfig(deepMerge(structuredClone(EMPTY), raw));
    if (!merged.videos) merged.videos = [];
    if (!merged.posts) merged.posts = [];
    // les identifiants de styles ont changé : on ne garde que ceux qui existent encore
    const ids = (merged.settings.autopilot.styleIds || []).filter((id: string) => isStyleId(id));
    merged.settings.autopilot.styleIds = ids.length ? ids : [STYLES[0].id];

    // migration : un premier compte reprend la chaîne et les connexions existantes
    if (!Array.isArray(merged.comptes) || !merged.comptes.length) {
      const id = "c_" + Date.now().toString(36);
      merged.comptes = [
        {
          id,
          name: merged.settings.channelName || "Mon compte",
          channelName: merged.settings.channelName || "ma_chaine",
          accounts: merged.accounts || {},
          createdAt: new Date().toISOString(),
        },
      ];
      merged.activeCompteId = id;
    }
    if (!merged.activeCompteId || !merged.comptes.some((c: Compte) => c.id === merged.activeCompteId)) {
      merged.activeCompteId = merged.comptes[0].id;
    }
    return merged;
  } catch (e) {
    console.error("db.json illisible, remise à zéro", e);
    return structuredClone(EMPTY);
  }
}

let saveTimer: any = null;
export function save() {
  if (saveTimer) return;
  saveTimer = setTimeout(() => {
    saveTimer = null;
    try {
      writeFileSync(DB_FILE, JSON.stringify(db, null, 2), "utf8");
    } catch (e) {
      console.error("écriture db.json impossible", e);
    }
  }, 120);
}

export function getDB(): DB {
  return db;
}

export function setSettings(patch: any) {
  // Un champ vide ou masqué ne remplace jamais une clé déjà enregistrée :
  // l'écran renvoie « configurée », pas la valeur, et un enregistrement ne
  // doit donc pas effacer la clé au passage.
  db.settings = deepMerge(db.settings, sansSecrets(patch));
  if (patch?.channelName) {
    const c = activeCompte();
    if (c) c.channelName = db.settings.channelName;
  }
  save();
  return db.settings;
}

/* ---------------- comptes ---------------- */

export function activeCompte(): Compte | undefined {
  return db.comptes.find((c) => c.id === db.activeCompteId) || db.comptes[0];
}

/** Enregistre l'état courant (chaîne + connexions) dans le compte actif. */
export function persistActiveCompte() {
  const c = activeCompte();
  if (!c) return;
  c.channelName = db.settings.channelName;
  c.accounts = structuredClone(db.accounts);
}

export function switchCompte(id: string): Compte | undefined {
  const target = db.comptes.find((c) => c.id === id);
  if (!target) return undefined;
  persistActiveCompte();
  db.activeCompteId = target.id;
  db.accounts = structuredClone(target.accounts || {});
  db.settings.channelName = target.channelName || target.name;
  save();
  return target;
}

export function addCompte(name: string): Compte {
  persistActiveCompte();
  const c: Compte = {
    id: "c_" + Date.now().toString(36) + Math.random().toString(36).slice(2, 5),
    name,
    channelName: name.toLowerCase().replace(/[^a-z0-9_]+/g, "_").replace(/^_+|_+$/g, "") || "ma_chaine",
    accounts: {},
    createdAt: new Date().toISOString(),
  };
  db.comptes.push(c);
  switchCompte(c.id);
  return c;
}

export function removeCompte(id: string): boolean {
  if (db.comptes.length <= 1) return false;
  const idx = db.comptes.findIndex((c) => c.id === id);
  if (idx < 0) return false;
  const wasActive = db.comptes[idx].id === db.activeCompteId;
  db.comptes.splice(idx, 1);
  if (wasActive) {
    // ne pas réécrire le compte supprimé dans le suivant : on applique directement le nouveau
    const next = db.comptes[0];
    db.activeCompteId = next.id;
    db.accounts = structuredClone(next.accounts || {});
    db.settings.channelName = next.channelName || next.name;
  }
  save();
  return true;
}

/**
 * Valeurs secrètes à masquer partout : celles des réglages, plus ce que le
 * serveur ajoute (le code d'accès, qui vit seulement en mémoire).
 */
let valeursEnPlus: () => string[] = () => [];
export function ajouterSecretsMasques(fn: () => string[]): void {
  valeursEnPlus = fn;
}

export function secretsMasques(): string[] {
  return secretsCourants();
}

function secretsCourants(): string[] {
  try {
    return [...valeursSecretes(db.settings), ...valeursEnPlus()].filter((v) => v && v.length >= 8);
  } catch {
    return [];
  }
}

export function log(level: LogEntry["level"], msg: string) {
  const propre = masquerTexte(msg, secretsCourants());
  db.logs.unshift({ at: new Date().toISOString(), level, msg: propre });
  db.logs = db.logs.slice(0, 300);
  save();
  console.log(`[${level}] ${propre}`);
}

/** Les journaux tels qu'ils sortent : masqués aussi à la lecture. */
export function logsPublics(): LogEntry[] {
  const valeurs = secretsCourants();
  return db.logs.map((l) => ({ ...l, msg: masquerTexte(l.msg, valeurs) }));
}

export function newId(prefix = ""): string {
  return (
    (prefix ? prefix + "_" : "") +
    Date.now().toString(36) +
    Math.random().toString(36).slice(2, 7)
  );
}

export function addPost(p: Post) {
  const existing = db.posts.findIndex((x) => x.id === p.id);
  if (existing >= 0) db.posts[existing] = p;
  else db.posts.push(p);
  db.posts.sort((a, b) => a.at.localeCompare(b.at));
  save();
}

export function syncPostsFromVideos() {
  for (const v of db.videos) {
    if (!v.publishedAt || !v.stats) continue;
    const at = v.publishedAt;
    const durationSec = v.durationMs ? Math.round(v.durationMs / 1000) : undefined;
    for (const platform of v.platforms.length ? v.platforms : ["app"]) {
      const id = `vid_${v.id}_${platform}`;
      addPost({
        id,
        title: v.title,
        platform,
        at,
        views: v.stats.views || 0,
        likes: v.stats.likes,
        comments: v.stats.comments,
        shares: v.stats.shares,
        durationSec,
        styleId: v.styleId,
        videoId: v.id,
        origin: "app",
      });
    }
  }
}
