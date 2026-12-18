import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { Tunnel } from "./tunnel";
import { join, normalize, sep } from "node:path";
import type { Video } from "./db";
import {
  MEDIA_DIR,
  MUSIC_DIR,
  SFX_DIR,
  ROOT,
  addCompte,
  ajouterSecretsMasques,
  getDB,
  log,
  logsPublics,
  persistActiveCompte,
  removeCompte,
  save,
  setSettings,
  switchCompte,
  syncPostsFromVideos,
} from "./db";
import { STYLES, getStyle } from "./styles";
import { buildPrompt, generateScript, isQuotaError, suggestTopicGroups, suggestTopics, testerFournisseur } from "./llm";
import { Taches, TacheEnCours, TacheInconnue } from "./tacheScript";
import { feuilleDeFiche } from "./feuille";
import { sceneForVideo } from "./scenePayload";
import { checkImportedScript, parseImportedScript } from "./importScript";
import { reecrireTitresSansPrenoms } from "./titreScene";
import { VITESSE_MAX } from "./vitesse";
import { enqueue, nextDelay, queueState, startQueue } from "./queue";
import { AGENTS } from "./agents";
import { distributionDuTexte, lireDistribution } from "./distribution";
import { VOICES, elevenUsage, getVoice, synthesize } from "./tts";
import { topicGroupsFor, topicsFor } from "./topicsEn";
import { importCsv, insights, syncYouTube } from "./insights";
import { publishVideo, youtubeAuthUrl, youtubeExchange } from "./publish";
import { createAutoVideo, fitToTarget, startScheduler, synthesizeScenes, tick } from "./scheduler";
import { applyStrategy, getStrategy } from "./strategy";
import {
  Guichet,
  cheminLibre,
  cookieEfface,
  cookieSession,
  entetesSur,
  estHttps,
  estLocal,
  lireCookie,
  vientDuLien,
} from "./acces";
import { adresseAttendue, estEcriture, messageRefus, verdictEcriture } from "./origine";
import { masquerReglages, masquerTexte, valeursSecretes } from "./secret";
import { PAGE_ENTREE } from "./entree";
import {
  adresseLocale,
  ajouterPhoto,
  creerClient,
  fichePourEcran,
  fichierPhoto,
  fichierPhoto,
  largeurAffichee,
  noterPoids,
  photoGrande,
  photoServie,
  lireClient,
  listeClients,
  modele as modeleFiches,
  regenerer,
  repondre as repondreQuestion,
  siteDe,
  fichierSite,
  exporterSite,
  regenererMaintenant,
  confirmerPropositions,
  annulerConfirmation,
  preparerPhoto,
  photoWebp,
  etatReecritures,
  archiveSite,
  clientsDir,
  supprimerPhoto,
  produireGrande,
  changerRolePhoto,
  ordonnerPhotos,
  catalogueReglages,
  majReglages,
  verifierRegles,
} from "./clients";
import { reponseRecherche, reponseFiche } from "../niches/generateur/api-publique.ts";

const PORT = Number(process.env.AUTOTOONS_PORT) || Number(process.env.PORT) || 4399;

// ---- voix par defaut : celle choisie dans les reglages, sinon celle du style
function voixReglage(styleId?: string): string {
  const s: any = getDB().settings;
  const choisi = s?.setup?.voiceChosen ? s?.voice?.voiceId : "";
  return String(choisi || getStyle(styleId || "roblox").voice || "fr-homme");
}

// ---- taches de script : un seul ecrivain, six minutes pour la tache entiere
let _taches: Taches | null = null;
function tachesScript(): Taches {
  if (_taches) return _taches;
  _taches = new Taches(
    join(ROOT, "data", "taches_script.json"),
    async ({ tache, deja, surScene }) => {
      const script = await generateScript({
        topic: tache.topic,
        style: getStyle(tache.styleId),
        lang: getDB().settings.lang,
        llm: { ...getDB().settings.llm, budgetS: 360 } as any,
        voiceId: tache.voiceId || voixReglage(tache.styleId),
        targetSeconds: 90,
        sceneCount: tache.sceneCount,
        deja,
        onScene: (scene: any, i: number) => surScene(scene, i),
        espacementMs: 4500,
        maxAppels: Math.max(1, 34 - tache.appels),
      } as any);
      const st = (script as any)?.stats || {};
      log(
        "info",
        `Tache ${tache.id} : ${st.calls ?? "?"} appels, ${st.regenerated ?? 0} regenerations, ${st.ajustees ?? 0} ajustements, ${st.relectures ?? 0} relectures (plafond de cette passe : ${Math.max(1, 34 - tache.appels)}).`,
      );
      return { scenes: (script as any)?.scenes || [], relecture: (script as any)?.relecture, stats: st };
    },
    () => Date.now(),
    6 * 60 * 1000,
  );
  return _taches;
}
// Le PC ne s'ouvre au réseau local que sur demande : MONTAJ_LAN=1, pour lire
// une fiche depuis le téléphone pendant un rendez-vous. Par défaut, il reste
// fermé à la machine.
const HOST = process.env.MONTAJ_LAN === "1" ? "0.0.0.0" : "127.0.0.1";
const ORIGIN = `http://${HOST}:${PORT}`;
/** L'adresse du pair, donnée par le serveur Bun à chaque requête. */
let ipDuPair: (req: Request) => string = () => "";
const WEB_DIR = join(ROOT, "web");
/** Les scripts que charge la page de pre-remplissage. Rien d'autre n'est
    servi depuis niches/generateur/. */
const FICHIERS_PREFILL = new Set([
  "fiche.js",
  "recherche.js",
  "palette.js",
  "palettes.js",
  "moteur.js",
  "regles.js",
  "photos.js",
  "donnees-demo.js",
  "formulaire.js",
  "reglages.js",
]);

/** Le code d'accès : actif pour le lien public, jamais écrit sur le disque. */
const LIEN = process.env.MONTAJ_LIEN === "1";
const acces = new Guichet();
// Un seul tunnel à la fois, ouvert depuis l'app ou repris du lanceur.
// MONTAJ_TUNNEL_SIMULE=1 sert aux essais et aux captures : l'adresse est fausse,
// rien ne sort sur le réseau. Jamais en usage réel.
const TUNNEL_SIMULE = process.env.MONTAJ_TUNNEL_SIMULE === "1";
const tunnel = new Tunnel(
  TUNNEL_SIMULE
    ? {
        port: PORT,
        telecharger: async () => {},
        lancer: async () => ({ adresse: "https://lien-de-test.trycloudflare.com", arreter: () => {} }),
      }
    : { port: PORT }
);
// Le code d'accès vit en mémoire : on dit aux journaux de le masquer aussi.
ajouterSecretsMasques(() => [acces.code]);

function sessionDe(req: Request) {
  return acces.session(lireCookie(req.headers.get("cookie")));
}

/** L'adresse du tunnel que CE processus a ouvrée, ou une chaîne vide. */
function adresseTunnel(): string {
  const v = tunnel.vue();
  return v.etat === "ouvert" && v.adresse ? v.adresse : "";
}

/**
 * Faut-il demander le code pour cette requête ?
 *
 * Sur le PC (connexion locale, Host local, aucun en-tête de proxy), la porte
 * reste ouverte : l'adresse locale n'a jamais besoin du code. Partout ailleurs
 * — tunnel, réseau local, adresse inconnue — le code est exigé.
 */
function porteActive(req: Request): boolean {
  if (estLocal(req, PORT, ipDuPair(req))) return false;
  return LIEN || vientDuLien(req);
}

/** Toutes les réponses portent les mêmes en-têtes : pas d'index, pas de cache. */
function avecEntetes(reponse: Response): Response {
  const entetes = new Headers(reponse.headers);
  for (const [cle, valeur] of Object.entries(entetesSur())) {
    /* Un fichier au nom unique (le CSS du site) se garde un an : on ne
       remplace pas son cache par un no-store. */
    if (cle === "Cache-Control" && String(reponse.headers.get("Cache-Control") || "").includes("immutable")) continue;
    entetes.set(cle, valeur);
  }
  return new Response(reponse.body, { status: reponse.status, statusText: reponse.statusText, headers: entetes });
}

/** L'envoi du code : limite par adresse, cookie httpOnly en retour. */
async function entreeApi(req: Request): Promise<Response> {
  const corps: any = await req.json().catch(() => ({}));
  const adresse = req.headers.get("cf-connecting-ip") || req.headers.get("x-forwarded-for") || "local";
  const essai = acces.essayer(corps?.code, adresse);
  if (!essai.ok) {
    const erreur =
      essai.motif === "bloque"
        ? "Trop d'essais. Réessaie dans une minute."
        : essai.motif === "forme"
          ? "Le code fait six chiffres."
          : `Code refusé. ${essai.essaisRestants} essai${(essai.essaisRestants || 0) > 1 ? "s" : ""} avant le blocage.`;
    return new Response(JSON.stringify({ erreur, motif: essai.motif }), {
      status: essai.motif === "bloque" ? 429 : 401,
      headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" },
    });
  }
  essai.session.parLien = vientDuLien(req);
  const r = json({ ok: true, expireLe: essai.session.expire });
  r.headers.set("Set-Cookie", cookieSession(essai.session.jeton, estHttps(req)));
  return r;
}

function pageEntree(): Response {
  return new Response(PAGE_ENTREE, {
    status: 200,
    headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" },
  });
}

const MIME: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".svg": "image/svg+xml",
  ".mp4": "video/mp4",
  ".webm": "video/webm",
  ".mp3": "audio/mpeg",
  ".ico": "image/x-icon",
  ".woff2": "font/woff2",
  ".mjs": "text/javascript; charset=utf-8",
};

function mimeOf(path: string): string {
  const i = path.lastIndexOf(".");
  return MIME[path.slice(i).toLowerCase()] || "application/octet-stream";
}

const VERSION = String(Date.now());

/**
 * Chaque démarrage porte un numéro, mis sur les imports des modules.
 * Un onglet qui garde l'ancien code demande donc les nouveaux fichiers.
 */
function versionner(full: string, texte: string): string {
  if (full.endsWith(".js")) {
    return texte.replace(/(from\s*")(\.[^"]*)(")/g, (_, a, s, b) => a + s + "?v=" + VERSION + b);
  }
  if (full.endsWith(".html")) {
    return texte.replace('src="/js/app.js"', 'src="/js/app.js?v=' + VERSION + '"');
  }
  return texte;
}

async function serveFile(path: string): Promise<Response> {
  const file = Bun.file(path);
  if (!(await file.exists())) return new Response("Fichier introuvable", { status: 404 });
  return new Response(file, { headers: { "Content-Type": mimeOf(path), "Cache-Control": "no-cache" } });
}

/**
 * Toute réponse JSON passe ici : une clé, un jeton ou un code connus sont
 * remplacés par « *** » avant l'envoi. Une seule porte, donc aucune route ne
 * peut oublier le masque.
 */
function json(data: unknown, status = 200) {
  const brut = JSON.stringify(data ?? null);
  const propre = masquerTexte(brut, valeursSecretes(getDB().settings));
  return new Response(propre, {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" },
  });
}
function fail(message: string, status = 400) {
  return json({ error: message }, status);
}

function publicAccounts() {
  const db = getDB();
  return {
    youtube: {
      connected: !!db.accounts.youtube?.refreshToken,
      browser: !!db.accounts.youtube?.browserMode,
      channel: db.accounts.youtube?.channelTitle || null,
    },
    tiktok: { connected: !!db.accounts.tiktok?.accessToken, browser: !!db.accounts.tiktok?.browserMode },
    instagram: { connected: !!db.accounts.instagram?.username, username: db.accounts.instagram?.username || null },
  };
}

function compteList() {
  const db = getDB();
  return db.comptes.map((c) => {
    const a = c.id === db.activeCompteId ? db.accounts : c.accounts;
    const connected = [
      a.youtube?.refreshToken || a.youtube?.browserMode,
      a.tiktok?.accessToken || a.tiktok?.browserMode,
      a.instagram?.username,
    ].filter(Boolean).length;
    return { id: c.id, name: c.name, channelName: c.channelName, connected, active: c.id === db.activeCompteId };
  });
}

function statePayload(req?: Request) {
  const db = getDB();
  // Plafond ferme de vitesse (série 27) : aucune voix au-delà de 1,05.
  if (db.settings?.voice && Number(db.settings.voice.speed) > VITESSE_MAX) db.settings.voice.speed = VITESSE_MAX;
  const session = req ? sessionDe(req) : null;
  const reglagesPublics = masquerReglages(db.settings);
  const counts = {
    total: db.videos.length,
    ready: db.videos.filter((v) => v.status === "ready").length,
    published: db.videos.filter((v) => v.status === "published").length,
    queue: db.videos.filter((v) => v.status === "needs_render").length,
    drafts: db.videos.filter((v) => v.status === "draft" || v.status === "failed").length,
  };
  const profiles = {
    free: "IA gratuite (sans clé) — Pollinations",
    gemini: "Google Gemini — clé gratuite (AI Studio)",
    groq: "Groq — clé gratuite",
    openrouter: "OpenRouter — modèles :free",
    ollama: "Ollama — 100 % local, hors-ligne",
    offline: "Hors-ligne (modèles de scripts intégrés)",
  };
  return {
    // Aucune valeur de clé ne sort : seulement « configurée » ou non.
    settings: reglagesPublics.settings,
    cles: reglagesPublics.cles,
    videos: db.videos,
    // les sujets affichés suivent la langue choisie pour les vidéos
    styles: STYLES.map((st) => ({
      ...st,
      topics: topicsFor(st, db.settings.lang),
      topicGroups: topicGroupsFor(st, db.settings.lang),
    })),
    voices: VOICES,
    accounts: publicAccounts(),
    comptes: compteList(),
    activeCompteId: db.activeCompteId,
    counts,
    profiles,
    logs: logsPublics().slice(0, 40),
    topicsUsed: db.topicsUsed.length,
    // Les vidéos en attente de fournisseur : la carte du tableau de bord les
    // montre avec leur raison et leur prochain essai.
    queue: queueState(),
    clients: listeClients(),
    lan: { enabled: HOST === "0.0.0.0", url: adresseLocale(PORT) },
    port: PORT,
    // Ce que l'écran sait de la session : venue d'un lien public, et fin.
    acces: session ? { parLien: session.parLien, expireLe: session.expire } : null,
  };
}

/**
 * Fabrique une vidéo à partir d'un corps de requête. Extrait de POST /api/videos
 * pour que l'import d'un script passe par EXACTEMENT le même chemin (mêmes
 * champs, même héros, même marque « hors-ligne »). Ne pousse pas dans la base.
 */
function buildVideo(body: any): Video {
  const style = getStyle(body.styleId || body.style || "roblox");
  const now = new Date().toISOString();
  const video: any = {
    id: "v_" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
    title: String(body.title || body.topic || "Nouvelle vidéo").slice(0, 120),
    hook: String(body.hook || ""),
    caption: String(body.caption || ""),
    hashtags: Array.isArray(body.hashtags) ? body.hashtags : [],
    styleId: style.id,
    voiceId: body.voiceId || style.voice,
    // le sexe du héros suit TOUJOURS la voix choisie : un héros féminin avec
    // une voix d'homme (ou l'inverse) casse l'histoire dès la première
    // seconde. Avant, ce champ restait absent et valait « ? » dans les preuves.
    heroSex: /femme/i.test(String(body.voiceId || style.voice)) ? "f" : "m",
    // Les champs de structure (temps, ton, fait, cause) suivent la scène
    // jusqu'à la vidéo : sans eux, le contrôle d'histoire ne pouvait plus
    // vérifier les six temps, et le rapport par scène était vide.
    scenes: (body.scenes || []).map((s: any) => sceneForVideo(s, style)) as any,
    serie: body.serie
      ? {
          id: String(body.serie.id || "s_" + Date.now().toString(36)),
          titre: String(body.serie.titre || body.title || "Série").slice(0, 90),
          partie: Math.max(1, Number(body.serie.partie) || 1),
          total: Math.max(1, Number(body.serie.total) || 3),
        }
      : undefined,
    status: "draft",
    // Un script écrit par les modèles intégrés ne doit jamais passer pour une
    // vidéo de l'IA : la vidéo garde la marque « hors-ligne ».
    source: body.source === "offline" || body.offline === true || body.scriptOffline === true ? "offline" : "ai",
    createdAt: now,
    updatedAt: now,
    platforms: [],
    scheduledAt: body.scheduledAt,
  };
  // Le but de l'histoire voyage avec la vidéo : le plan de génération comme
  // le plan importé. Sans lui, l'objectif du revenant était perdu dès
  // l'enregistrement, et les relectures n'avaient plus le fil.
  if (body.plan || body.objectif) {
    video.plan = body.plan;
    video.objectif = body.objectif || body.plan?.objectif;
  }
  // La distribution suit la vidéo jusqu'au rendu : c'est elle qui décide qui
  // est à l'écran et à quoi chacun ressemble.
  if (body.distribution) video.distribution = body.distribution;
  // La relecture de sens (3 phrases) suit la vidéo jusqu'à l'écran de l'histoire.
  if (body.relecture) video.relecture = body.relecture;
  return video;
}

async function api(req: Request, url: URL): Promise<Response> {
  const db = getDB();
  const p = url.pathname;
  const method = req.method;

  // ---------- garde d'origine ----------
  // Toute écriture (POST, PUT, PATCH, DELETE) doit venir de cette application :
  // même hôte que l'en-tête Host, et hôte connu du processus (les deux adresses
  // du PC, ou le tunnel que l'app a elle-même ouvert). Origin absent, Origin
  // « null » ou hôte inconnu : refus avant toute lecture du corps.
  // Seule exception : le lanceur qui annonce son tunnel au PC, sans Origin.
  if (estEcriture(method)) {
    const annonceLanceur =
      p === "/api/lien/adopter" && estLocal(req, PORT, ipDuPair(req)) && !vientDuLien(req);
    if (!annonceLanceur) {
      const v = verdictEcriture(req.headers, { port: PORT, adresseTunnel: adresseTunnel() });
      if (!v.ok) {
        const origine = req.headers.get("origin") || "(absente)";
        log("warn", `Écriture refusée depuis ${origine} : ${method} ${p}`);
        return fail(messageRefus(v.motif, v.attendu), 403);
      }
    }
  }

  // ---------- état ----------
  if (p === "/api/state" && method === "GET") return json(statePayload(req));
  // Durée réelle des pistes audio, mesurée ici (en-tête MP3), pas dans la page.
  // Le navigateur n'arrivait pas à décoder le son : la chronologie tombait sur
  // une estimation de 8 s par scène (143,91 s au lieu de 95 s).
  if (p === "/api/media-durations" && method === "GET") {
    const d = await import("./audioDuration.ts");
    return json(await d.durationsDemandees(url.searchParams.get("files") || ""));
  }
  if (p === "/api/health") return json({ ok: true, port: PORT });

  // ---------- informations publiques : les memes routes que le generateur ----------
  // Le code vit dans niches/generateur/api-publique.ts : un seul exemplaire,
  // servi par le serveur de dev (4173) et par l'app (4399).
  if (p === "/api/recherche" && method === "GET") return reponseRecherche(url, process.env);
  if (p === "/api/fiche" && method === "GET") return reponseFiche(url, process.env);

  // ---------- le lien public, commandé depuis l'app ----------
  // Le code ne sort que par ici, et seulement pour une session déjà ouverte
  // (ou pour le PC lui-même, où la porte est inactive).
  // ---------- le fournisseur de texte, testé sur demande ----------
  // Un appel court, une phrase claire, et la liste des modèles. La clé ne
  // sort jamais : elle n'est lue que par le serveur.
  // ---------- creation de script en tache de fond, reprenable ----------
  // Une requete HTTP ne peut pas tenir 34 appels espaces : la tache vit apres
  // elle, ecrit chaque scene des qu'elle est valide et reprend a la manquante.
  if (p.startsWith("/api/script/tache") && (method === "GET" || method === "POST")) {
    const taches = tachesScript();
    try {
      if (p === "/api/script/tache" && method === "POST") {
        const body: any = await req.json().catch(() => ({}));
        const topic = String(body?.topic || "").trim();
        if (!topic) return fail("Donne un sujet (ou clique sur un sujet suggere)");
        const styleId = String(body?.styleId || "roblox");
        const voiceId = String(body?.voiceId || voixReglage(styleId));
        const t = taches.demarrer({ topic, styleId, voiceId, sceneCount: Number(body?.sceneCount) || undefined });
        log("info", "Creation en tache de fond : " + t.id + " (" + t.sceneCount + " scenes).");
        return json({ tache: { id: t.id, statut: t.statut, sceneCount: t.sceneCount, manquante: t.manquante, scenes: t.scenes.length } });
      }
      if (p === "/api/script/tache" && method === "GET")
        return json({ taches: taches.toutes().map((t) => ({ id: t.id, topic: t.topic, statut: t.statut, sceneCount: t.sceneCount, scenes: t.scenes.length, manquante: t.manquante, erreur: t.erreur, motif: t.motif, repriseA: t.repriseA, relances: t.relances, relecture: (t as any).relecture || null })) });
      const m = /^\/api\/script\/tache\/([^/]+)\/(reprendre|arreter)$/.exec(p);
      if (m && method === "POST") {
        const t = m[2] === "reprendre" ? await taches.reprendre(m[1]) : taches.arreter(m[1]);
        return json({ tache: { id: t.id, statut: t.statut, scenes: t.scenes.length, manquante: t.manquante, erreur: t.erreur } });
      }
      return json({ taches: taches.toutes() });
    } catch (e: any) {
      if (e instanceof TacheEnCours) return fail(e.message, 409);
      if (e instanceof TacheInconnue) return fail(e.message, 404);
      return fail(String(e?.message || e), 500);
    }
  }
  // « Utiliser ce fournisseur pour écrire les scripts » : change seulement le
  // fournisseur actif (et son modèle s'il est donné). La clé ne bouge pas et
  // ne sort jamais du serveur.
  if (p === "/api/llm/utiliser" && method === "POST") {
    const corps: any = await req.json().catch(() => ({}));
    const c: any = getDB().settings.llm.compat || {};
    if (!String(c.baseUrl || "").trim() || !String(c.apiKey || "").trim())
      return fail("Aucune adresse ou aucune clé compatible OpenAI n'est enregistrée. Renseigne-les d'abord.");
    const modele = String(corps?.model || c.model || "").trim();
    const llmPatch: any = { provider: "compat", compat: { enabled: true } };
    if (modele) { llmPatch.compat.model = modele; llmPatch.model = modele; }
    setSettings({ llm: llmPatch });
    log("info", "Fournisseur actif : compatible OpenAI (choisi apres un test reussi).");
    return json({ ok: true, provider: "compat", modele });
  }

  if (p === "/api/llm/tester" && method === "POST") {
    const corps: any = await req.json().catch(() => ({}));
    const r = await testerFournisseur(getDB().settings.llm as any, String(corps?.model || "").trim() || undefined);
    return json(r);
  }

  if (p === "/api/lien/etat" && method === "GET")
    return json({
      lien: tunnel.vue(),
      // Le code sort vers le PC, et vers une session déjà ouverte : Sacha lit
      // le code depuis son iPhone, sans revenir au PC. Une requête sans session
      // ne le reçoit jamais.
      code: estLocal(req, PORT, ipDuPair(req)) || sessionDe(req) ? acces.code : null,
      codeSurLePC: estLocal(req, PORT, ipDuPair(req)),
      local: `http://127.0.0.1:${PORT}`,
    });
  if (p === "/api/lien/ouvrir" && method === "POST") {
    // On rend la main tout de suite : la carte suit l'ouverture en interrogeant
    // /api/lien/etat. Un second clic retrouve la même ouverture.
    tunnel.ouvrir().catch(() => {});
    return json({ lien: tunnel.vue() });
  }
  if (p === "/api/lien/couper" && method === "POST") return json({ lien: tunnel.couper() });
  if (p === "/api/lien/nouveau-code" && method === "POST") {
    // Le nouveau code tombe les sessions : l'appareil qui le demande devra le
    // ressaisir aussi, comme les autres.
    if (!estLocal(req, PORT, ipDuPair(req)) && !sessionDe(req)) return fail("Code d'accès demandé.", 401);
    const r = acces.regenerer();
    log("info", "Code d'accès changé : les appareils connectés devront le ressaisir.");
    return json({ ok: true, code: r.code, appareils: r.fermees, lien: tunnel.vue() });
  }
  if (p === "/api/lien/adopter" && method === "POST") {
    // Réservé au lanceur, sur le PC : jamais depuis le tunnel.
    if (vientDuLien(req))
      return fail(`Adresse non autorisée : cette commande se fait sur le PC. Adresse attendue : ${adresseAttendue({ port: PORT })}.`, 403);
    const corps: any = await req.json().catch(() => ({}));
    tunnel.adopter(String(corps?.adresse || ""), Number(corps?.pid) || 0);
    return json({ lien: tunnel.vue() });
  }

  if (p === "/api/settings" && method === "PATCH") {
    const patch = await req.json();
    if (patch?.voice && Number(patch.voice.speed) > VITESSE_MAX) patch.voice.speed = VITESSE_MAX;
    setSettings(patch);
    // La réponse ne porte jamais la clé : « configurée » suffit à l'écran.
    const pub = masquerReglages(getDB().settings);
    return json({ settings: pub.settings, cles: pub.cles });
  }

  // ---------- studio : les 5 agents ----------
  if (p === "/api/agents" && method === "GET") return json({ agents: AGENTS });

  // ---------- styles / sujets ----------
  if (p === "/api/topics" && method === "GET") {
    const style = getStyle(url.searchParams.get("styleId") || "roblox");
    // deux familles séparées : « chaque jour, sur la durée » et « dans ce monde / cette ville »
    const lang = getDB().settings.lang;
    const scoped = { ...style, topics: topicsFor(style, lang), topicGroups: topicGroupsFor(style, lang) };
    const groups = suggestTopicGroups(scoped, getDB().topicsUsed, 6);
    return json({ topics: groups.flatMap((g) => g.topics), groups });
  }

  // ---------- plan de publication ----------
  if (p === "/api/strategy" && method === "GET") return json({ plan: getStrategy(db) });
  if (p === "/api/strategy/apply" && method === "POST") {
    const plan = applyStrategy(db);
    return json({ plan, settings: getDB().settings });
  }

  // ---------- scripts ----------
  if (p === "/api/script" && method === "POST") {
    const body: any = await req.json();
    const style = getStyle(body.styleId || "roblox");
    const topic = String(body.topic || "").trim();
    if (!topic) return fail("Donne un sujet (ou clique sur un sujet suggéré)");
    const t0 = Date.now();
    const voiceId = String(body.voiceId || voixReglage(style.id));
    try {
      const script = await generateScript({
        topic,
        style,
        lang: db.settings.lang,
        llm: db.settings.llm,
        // durée fixe : 1 min 30 par vidéo, quel que soit le client
        targetSeconds: 90,
        voiceId,
        sceneCount: body.sceneCount ? Number(body.sceneCount) : undefined,
        serie: body.serie
          ? {
              titre: String(body.serie.titre || topic),
              partie: Math.max(1, Number(body.serie.partie) || 1),
              total: Math.max(1, Number(body.serie.total) || 3),
            }
          : undefined,
      });
      log("info", `Script généré via ${script.provider} en ${((Date.now() - t0) / 1000).toFixed(1)}s : ${topic}`);
      return json({ script, styleId: style.id, topic, ms: Date.now() - t0 });
    } catch (e: any) {
      // Le quota du modèle gratuit n'est pas une panne muette : on s'arrête et
      // on le dit. Aucun script de secours ne remplace un vrai résultat.
      log("warn", `Script refusé : ${e?.message || e}`);
      // « fournisseur injoignable » n'est pas une faute du client : c'est un
      // 503, comme le quota. Sinon l'app affichait « sujet refusé ».
      const down = isQuotaError(e) || e?.code === "PROVIDER_DOWN";
      // Panne de fournisseur ou budget de temps épuisé : ce n'est pas un refus
      // de sujet. On garde le sujet en attente et la file le relance seule avec
      // un délai croissant, plutôt que de faire retaper Sacha à la main.
      // Le quota, lui, n'est pas une panne : il n'entre pas dans la file.
      if (e?.code === "PROVIDER_DOWN" || e?.code === "BUDGET_EXCEEDED") {
        const raison = String(e?.message || e).slice(0, 200);
        const attente = buildVideo({ title: topic, topic, styleId: style.id, voiceId, scenes: [] } as any);
        attente.status = "waiting" as any;
        attente.error = raison;
        db.videos.unshift(attente);
        save();
        enqueue({ videoId: attente.id, topic, reason: raison });
        return json(
          {
            error: raison,
            waiting: { videoId: attente.id, tries: 0, nextAt: Date.now() + nextDelay(0) },
          },
          503,
        );
      }
      return fail(e?.message || "L'IA n'a pas répondu", down ? 503 : 400);
    }
  }

  // ---------- vidéos ----------
  if (p === "/api/videos" && method === "GET") {
    return json({ videos: db.videos });
  }

  if (p === "/api/videos" && method === "POST") {
    const body: any = await req.json();
    const video = buildVideo(body);
    if (!video.scenes.length) return fail("Aucune scène");
    db.videos.unshift(video);
    save();
    return json({ video });
  }

  /**
   * Import d'un script déjà écrit : aucun appel au modèle de texte.
   * Le texte passe les mêmes contrôles que la génération (six temps, 86-94 s),
   * puis la vidéo suit le chemin normal (voix, rendu). Un texte importé n'est
   * jamais réécrit : si un contrôle échoue, on refuse au lieu de corriger.
   */
  if (p === "/api/videos/import" && method === "POST") {
    const body: any = await req.json().catch(() => ({}));
    const source = body.text ?? body.script ?? body.json ?? body.contenu;
    if (source === undefined || source === null || source === "") {
      return fail("Aucun script reçu : envoie le texte dans « text » ou l'objet dans « script ».");
    }
    const script = parseImportedScript(source);
    const styleImport = String(body.styleId || body.style || script.styleId || "roblox");
    const voiceImport = String(body.voiceId || script.voiceId || voixReglage(styleImport));
    // Série 28 : mode « essai de style » (case à cocher ou paramètre d'import) :
    // accepte une durée hors fenêtre avec un avertissement visible, sans bloquer.
    const essaiStyle = !!(body.essaiStyle || body.modeEssai || body.essai);
    const checks = checkImportedScript(script, getDB().settings.voice.speed, voiceImport, { essaiStyle });
    const reponseChecks = {
      temps: checks.temps,
      durationS: checks.durationS,
      scenes: script.scenes.length,
      words: checks.words,
      voiceId: checks.voiceId,
      titresCrees: script.titresCrees || 0,
      titresSansPrenom: script.titresSansPrenom || [],
      titresAvert: script.titresAvert || [],
      tempsDeduits: checks.tempsDeduits || false,
      note: checks.tempsDeduits ? "temps déduits par la position" : "",
      essaiStyle: !!checks.essaiStyle,
      avertissements: checks.avertissements || [],
      actionsRepli: checks.actionsRepli || script.actionsRepli || [],
      actionsAvert: checks.actionsAvert || script.actionsAvert || [],
    };
    if (!checks.ok) {
      return json({ error: "Script refusé : les contrôles ne passent pas.", problems: checks.problems, checks: reponseChecks }, 400);
    }
    // La distribution vient du script IMPORTÉ, jamais d'une autre vidéo :
    // on la lit dans ses propres phrases (noms cités + traits écrits).
    let distribution = lireDistribution(body.distribution) || distributionDuTexte(script.scenes);
    // Série 28 : narrateur à la première personne (« Moi, c'est Noé »). Le
    // héros est le narrateur, pas le mot « Moi » ; les autres sont des rôles.
    try {
      const texteNar = script.scenes.map((s: any) => String(s?.narration || "")).join(" ");
      const mJe = texteNar.match(/\bMoi\s*,?\s*c['’]est\s+([A-ZÀ-Ý][\p{L}'’-]+)/u);
      if (mJe) {
        const nomHeros = mJe[1];
        const base: any = distribution || {
          heros: { nom: nomHeros, trait: "", role: "heros", genre: "m" },
          secondaire: { nom: "Boulangère", trait: "", role: "secondaire", genre: "f" },
          central: { nom: "Odette", trait: "", role: "central", genre: "f" },
        };
        const genreNarrateur = /[ae]$/.test(nomHeros) && nomHeros !== "Noé" ? base.heros?.genre || "" : "m";
        base.heros = { ...(base.heros || {}), nom: nomHeros, trait: base.heros?.trait || "", role: "heros", genre: base.heros && base.heros.nom === nomHeros && base.heros.genre && base.heros.genre !== "neutre" ? base.heros.genre : genreNarrateur };
        base.secondaire = { ...(base.secondaire || {}), nom: "Boulangère", trait: "", role: "secondaire", genre: "f" };
        base.central = { ...(base.central || {}), nom: "Odette", trait: "", role: "central", genre: "f" };
        distribution = base;
      }
    } catch {}
    // Série 27 : titres sans prénoms, même règle que le générateur, avec les
    // prénoms de la distribution réelle du script importé (non bloquant).
    const rtImport = reecrireTitresSansPrenoms(script.scenes as any[], distribution || undefined);
    rtImport.scenes.forEach((sc: any, i: number) => { if (sc?.titre) script.scenes[i].titre = sc.titre; });
    (script as any).titresSansPrenom = rtImport.reecrits;
    // Les avertissements de titres sont recalculés avec la vraie distribution
    // (le parseur seul ne connaît pas encore les rôles : « Boulangère », « Odette »).
    (script as any).titresAvert = rtImport.avertissements || [];
    const video = buildVideo({
      ...script,
      distribution: distribution || undefined,
      title: body.title || script.title || "Script importé",
      styleId: styleImport,
      voiceId: body.voiceId || script.voiceId || voiceImport,
      // Un script écrit à la main n'est jamais une vidéo de l'IA.
      scriptOffline: true,
      relecture: body.relecture,
    });
    // Le plan importé (objectif, objet clé, six temps) suit la vidéo : il est
    // relu au rendu et dans le rapport, même sans le modèle de texte.
    (video as any).plan = script.plan;
    (video as any).importe = true;
    (video as any).essaiStyle = essaiStyle || undefined;
    db.videos.unshift(video);
    save();
    log("info", `Script importé : « ${video.title} », ${video.scenes.length} scènes, ${checks.durationS} s estimées (temps ${checks.temps}${checks.tempsDeduits ? ", temps déduits par la position" : ""}).`);
    return json({ ok: true, video, checks: reponseChecks, problems: [] });
  }

  const vMatch = p.match(/^\/api\/videos\/([\w-]+)(?:\/(voice|file|thumb|publish|render|duplicate|reset))?$/);
  if (vMatch) {
    const video = db.videos.find((v) => v.id === vMatch[1]);
    if (!video) return fail("Vidéo introuvable", 404);
    const action = vMatch[2];

    if (!action && method === "GET") return json({ video });
    if (!action && method === "PATCH") {
      const body: any = await req.json();
      const allowed = ["title", "hook", "caption", "hashtags", "scenes", "voiceId", "styleId", "scheduledAt", "status", "durationMs", "serie", "distribution", "relecture"];
      for (const k of allowed) if (k in body) (video as any)[k] = body[k];
      video.updatedAt = new Date().toISOString();
      save();
      return json({ video });
    }
    if (!action && method === "DELETE") {
      db.videos = db.videos.filter((v) => v.id !== video.id);
      save();
      return json({ ok: true });
    }
    if (action === "duplicate" && method === "POST") {
      const copy: Video = {
        ...structuredClone(video),
        id: "v_" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
        status: "draft",
        publishedAt: undefined,
        videoFile: undefined,
        publishedUrls: {},
        platforms: [],
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };
      db.videos.unshift(copy);
      save();
      return json({ video: copy });
    }
    if (action === "reset" && method === "POST") {
      video.status = "needs_render";
      video.error = undefined;
      save();
      return json({ video });
    }
    if (action === "voice" && method === "POST") {
      const res = await synthesizeScenes(video.id);
      // Une vidéo faite à la main doit tenir la même durée qu'une vidéo de
      // l'autopilote. Avant, seule la création automatique cadrait la durée :
      // un script trop long sortait à 100 s sans que rien ne le corrige.
      // Sauf si le script est IMPOSÉ : « noFit=1 » interdit toute réécriture,
      // sinon le modèle remplace le texte validé sans qu'on le voie.
      // Série 22 : un script importé n'est jamais réécrit, même sans noFit.
      if (url.searchParams.get("noFit") !== "1" && !(video as any).importe) {
        try {
          await fitToTarget(
            video,
            { scenes: video.scenes, title: video.title, hook: video.hook, caption: video.caption, hashtags: video.hashtags },
            getStyle(video.styleId),
            90,
          );
        } catch (e: any) {
          log("warn", `Durée non cadrée pour ${video.id} : ${e?.message || e}`);
        }
      }
      // la vidéo a sa voix : elle entre dans la file de montage, visible dans « À rendre »
      if (video.status === "draft" || video.status === "failed") {
        video.status = "needs_render";
        video.error = undefined;
        video.updatedAt = new Date().toISOString();
        save();
      }
      return json({ ok: true, ...res, video });
    }
    if (action === "file" && method === "POST") {
      const ext = (url.searchParams.get("ext") || "mp4").replace(/[^a-z0-9]/g, "");
      const buf = await req.arrayBuffer();
      if (buf.byteLength < 2000) return fail("Fichier vidéo trop petit");
      const name = `${video.id}.${ext}`;
      await Bun.write(join(MEDIA_DIR, name), buf);
      video.videoFile = name;
      const dur = Number(req.headers.get("x-duration-ms") || 0);
      if (dur > 0) video.durationMs = dur;
      video.status = "ready";
      video.error = undefined;
      video.updatedAt = new Date().toISOString();
      save();
      log("info", `Vidéo rendue : ${name} (${(buf.byteLength / 1048576).toFixed(1)} Mo)`);
      return json({ ok: true, videoFile: name, size: buf.byteLength });
    }
    if (action === "thumb" && method === "POST") {
      const buf = await req.arrayBuffer();
      await Bun.write(join(MEDIA_DIR, `${video.id}.jpg`), buf);
      // l'horodatage sert de version à l'URL de la couverture : sans lui, le
      // navigateur gardait l'ancienne image en cache après une recomposition.
      video.updatedAt = new Date().toISOString();
      save();
      return json({ ok: true, updatedAt: video.updatedAt });
    }
    if (action === "publish" && method === "POST") {
      const body: any = await req.json().catch(() => ({}));
      const platforms: string[] = body.platforms?.length ? body.platforms : ["youtube"];
      if (!video.videoFile) return fail("Rends la vidéo avant de publier");
      const results = await publishVideo(db, video, platforms);
      if (results.some((r) => r.ok && !r.assisted)) syncPostsFromVideos();
      return json({ results, video });
    }
  }

  // ---------- file de rendu ----------
  if (p === "/api/queue" && method === "GET") {
    const queue = db.videos.filter((v) => v.status === "needs_render");
    return json({ queue });
  }

  // ---------- voix ----------
  if (p === "/api/voices/preview" && method === "POST") {
    const body: any = await req.json();
    // l'extrait d'essai parle la langue de la voix : français pour une voix
    // française, anglais pour une voix anglaise.
    const vLang = getVoice(String(body.voiceId || "")).tl;
    const sample =
      vLang === "en"
        ? "This is the voice of your channel. It can tell a whole story in under a minute."
        : "Voici la voix de ta chaîne. Elle peut raconter toute une histoire en moins d'une minute.";
    const text = String(body.text || sample).slice(0, 300);
    const audio = await synthesize(text, db.settings, body.voiceId, { noFallback: true });
    return new Response(audio, { headers: { "Content-Type": "audio/mpeg", "Cache-Control": "no-store" } });
  }

  // ---------- analytics ----------
  if (p === "/api/analytics/insights" && method === "GET") {
    syncPostsFromVideos();
    return json({ insights: insights(db), posts: db.posts.length });
  }
  if (p === "/api/analytics/import" && method === "POST") {
    const body: any = await req.json();
    const csv = String(body.csv || "");
    if (!csv.trim()) return fail("CSV vide");
    const res = importCsv(csv, String(body.platform || "import"));
    return json({ ok: true, ...res, insights: insights(getDB()) });
  }
  if (p === "/api/analytics/sync" && method === "POST") {
    const res = await syncYouTube(db.settings.analyze.youtubeApiKey, db.settings.channelName || "ma_chaine");
    syncPostsFromVideos();
    return json({ ok: true, ...res });
  }
  if (p === "/api/analytics/reset" && method === "POST") {
    db.posts = [];
    save();
    return json({ ok: true });
  }

  // ---------- comptes ----------
  if (p === "/api/accounts/youtube/connect" && method === "GET") {
    const redirect = `${ORIGIN}/api/auth/youtube/callback`;
    return json({ url: youtubeAuthUrl(db, redirect), redirect });
  }
  if (p === "/api/auth/youtube/callback" && method === "GET") {
    const code = url.searchParams.get("code");
    const error = url.searchParams.get("error");
    const redirect = `${ORIGIN}/api/auth/youtube/callback`;
    if (error) return new Response(page("Connexion refusée", error), { headers: { "Content-Type": "text/html; charset=utf-8" } });
    if (!code) return new Response(page("Code manquant", "Aucun code Google reçu."), { headers: { "Content-Type": "text/html; charset=utf-8" } });
    try {
      const acc = await youtubeExchange(db, code, redirect);
      persistActiveCompte();
      log("info", `YouTube connecté : ${acc.channelTitle || ""}`);
      return new Response(page("YouTube connecté ✅", `Chaîne : ${acc.channelTitle || "OK"} — tu peux fermer cet onglet et revenir à l'app.`), {
        headers: { "Content-Type": "text/html; charset=utf-8" },
      });
    } catch (e: any) {
      return new Response(page("Échec", e.message), { headers: { "Content-Type": "text/html; charset=utf-8" } });
    }
  }
  // ---------- comptes ----------
  if (p === "/api/comptes" && method === "GET") return json({ comptes: compteList() });
  if (p === "/api/comptes" && method === "POST") {
    const body: any = await req.json();
    const name = String(body.name || "").trim();
    if (!name) return fail("Donne un nom au compte");
    const compte = addCompte(name.slice(0, 40));
    log("info", `Compte ajouté : ${compte.name}`);
    return json({ compte, comptes: compteList(), settings: getDB().settings, accounts: publicAccounts() });
  }
  if (p === "/api/comptes/switch" && method === "POST") {
    const body: any = await req.json();
    const compte = switchCompte(String(body.id || ""));
    if (!compte) return fail("Compte introuvable", 404);
    log("info", `Compte actif : ${compte.name}`);
    return json({ compte, comptes: compteList(), settings: getDB().settings, accounts: publicAccounts() });
  }
  const cMatch = p.match(/^\/api\/comptes\/([\w-]+)(?:\/(rename))?$/);
  if (cMatch) {
    const compte = db.comptes.find((c) => c.id === cMatch[1]);
    if (!compte) return fail("Compte introuvable", 404);
    if (cMatch[2] === "rename" && method === "POST") {
      const body: any = await req.json();
      const name = String(body.name || "").trim();
      if (!name) return fail("Nom vide");
      compte.name = name.slice(0, 40);
      save();
      return json({ compte, comptes: compteList() });
    }
    if (!cMatch[2] && method === "DELETE") {
      if (!removeCompte(compte.id)) return fail("Garde au moins un compte");
      return json({ ok: true, comptes: compteList(), settings: getDB().settings, accounts: publicAccounts() });
    }
  }

  if (p === "/api/accounts/browser" && method === "POST") {
    const body: any = await req.json();
    const platform = String(body.platform || "");
    if (!["youtube", "tiktok", "instagram"].includes(platform)) return fail("Plateforme inconnue");
    const enabled = !!body.enabled;
    const current: any = (db.accounts as any)[platform] || {};
    if (enabled) {
      (db.accounts as any)[platform] = { ...current, browserMode: true, connectedAt: new Date().toISOString() };
      log("info", `Mode navigateur activé pour ${platform}`);
    } else if (current.accessToken || current.refreshToken || current.username) {
      (db.accounts as any)[platform] = { ...current, browserMode: false };
    } else {
      delete (db.accounts as any)[platform];
    }
    persistActiveCompte();
    save();
    return json({ ok: true, accounts: publicAccounts() });
  }

  if (p === "/api/accounts/tiktok" && method === "POST") {
    const body: any = await req.json();
    const token = String(body.accessToken || "").trim();
    if (!token) return fail("Token vide");
    db.accounts.tiktok = { accessToken: token, connectedAt: new Date().toISOString() };
    db.settings.publish.tiktok.enabled = true;
    persistActiveCompte();
    save();
    log("info", "TikTok connecté (token)");
    return json({ ok: true, accounts: publicAccounts() });
  }
  if (p === "/api/accounts/instagram" && method === "POST") {
    const body: any = await req.json();
    db.accounts.instagram = { username: String(body.username || ""), connectedAt: new Date().toISOString() };
    persistActiveCompte();
    save();
    return json({ ok: true, accounts: publicAccounts() });
  }
  if (p.startsWith("/api/accounts/") && p.endsWith("/disconnect") && method === "POST") {
    const platform = p.split("/")[3];
    if (platform === "youtube") {
      delete db.accounts.youtube;
      db.settings.publish.youtube.enabled = false;
    }
    if (platform === "tiktok") {
      delete db.accounts.tiktok;
      db.settings.publish.tiktok.enabled = false;
    }
    if (platform === "instagram") delete db.accounts.instagram;
    persistActiveCompte();
    save();
    return json({ ok: true, accounts: publicAccounts() });
  }

  // ---------- autopilote ----------
  if (p === "/api/autopilot/run" && method === "POST") {
    const body: any = await req.json().catch(() => ({}));
    // Sans style demandé, le bouton suit le premier style autorisé dans les
    // réglages (Roblox par défaut), au lieu d'un tirage qui changeait d'un clic à l'autre.
    const styleId = body.styleId || db.settings.autopilot.styleIds[0];
    const video = await createAutoVideo({ styleId, topic: body.topic, scheduledAt: new Date() });
    return json({ video });
  }
  if (p === "/api/autopilot/tick" && method === "POST") {
    await tick();
    return json({ ok: true });
  }

  // ---------- divers ----------
  if (p === "/api/music" && method === "GET") {
    const files = [...new Bun.Glob("*.mp3").scanSync({ cwd: MUSIC_DIR })];
    return json({ tracks: files.map((f) => `/music/${f}`) });
  }
  if (p === "/api/sfx" && method === "GET") {
    const files = [...new Bun.Glob("*.mp3").scanSync({ cwd: SFX_DIR })];
    return json({ effects: files.map((f) => f.replace(/\.mp3$/i, "")) });
  }
  if (p === "/api/voices/eleven-usage" && method === "GET") {
    try {
      const key = getDB().settings.voice.elevenKey;
      if (!key) return fail("Ajoute ta clé ElevenLabs dans Voix.");
      return json(await elevenUsage(key));
    } catch (e: any) {
      return fail(e.message);
    }
  }
  if (p === "/api/open-folder" && method === "POST") {
    const body: any = await req.json().catch(() => ({}));
    /* Le dossier livré d'une fiche : là où « Enregistrer » a posé les fichiers. */
    const demande = body.which === "livraison" ? join(clientsDir(), String(body.client || ""), "livraison") : "";
    if (body.which === "livraison" && !demande) return fail("Fiche inconnue", 400);
    if (body.which === "livraison" && !existsSync(demande)) {
      try {
        await exporterSite(String(body.client || ""), body.domaine || "");
      } catch (e: any) {
        return fail(e?.message || "Dossier absent", 400);
      }
    }
    const target = body.which === "livraison" ? demande : body.which === "music" ? MUSIC_DIR : body.which === "sfx" ? SFX_DIR : MEDIA_DIR;
    try {
      const cmd = process.platform === "win32" ? ["explorer", target] : ["open", target];
      Bun.spawn(cmd, { stdout: "ignore", stderr: "ignore" });
      return json({ ok: true, path: target });
    } catch (e: any) {
      return fail(e.message);
    }
  }
  if (p === "/api/logs" && method === "GET") return json({ logs: logsPublics() });
  if (p === "/api/logs" && method === "DELETE") {
    db.logs = [];
    save();
    return json({ ok: true });
  }
  if (p === "/api/system/prompt" && method === "POST") {
    const body: any = await req.json().catch(() => ({}));
    try {
      // buildPrompt demande le nombre de scènes ET la durée cible : sans eux il
      // levait une erreur et la route répondait 500.
      const style = getStyle(body.styleId || STYLES[0].id);
      const scenes = Number(body.sceneCount) || 18;
      const seconds = Number(body.targetSeconds) || 90;
      return json({ prompt: buildPrompt(String(body.topic || "test"), style, db.settings.lang, scenes, seconds) });
    } catch (e: any) {
      return fail("Prompt impossible : " + (e?.message || e), 400);
    }
  }

  // ---------- clients : fiches, réponses et site d'exemple ----------
  if (p === "/api/clients" && method === "GET") {
    return json({ clients: listeClients(), lan: { enabled: HOST === "0.0.0.0", url: adresseLocale(PORT) } });
  }
  if (p === "/api/clients" && method === "POST") {
    const body: any = await req.json().catch(() => ({}));
    try {
      const client = creerClient({
        nom: body.nom,
        commune: body.commune,
        metier: body.metier,
        /* Le candidat choisi au registre : une proposition, pas une réponse. */
        ...(body.adresse ? { adresse: String(body.adresse) } : {}),
        ...(body.codePostal ? { codePostal: String(body.codePostal) } : {}),
        ...(body.siret ? { siret: String(body.siret) } : {}),
        ...(body.siren ? { siren: String(body.siren) } : {}),
        ...(body.activite ? { activite: String(body.activite) } : {}),
      });
      log("info", `Fiche créée : ${client.id} — site écrit tout de suite`);
      return json({ client, ecran: fichePourEcran(client), clients: listeClients() });
    } catch (e: any) {
      return fail(e?.message || "Création impossible");
    }
  }
  if (p === "/api/clients/modele" && method === "GET") return json({ modele: modeleFiches() });
  // Les réglages du site : la liste vient du module partagé reglages.js.
  if (p === "/api/clients/reglages" && method === "GET") return json({ reglages: catalogueReglages() });
  const rMatch = p.match(/^\/api\/clients\/([\w-]+)\/regles$/);
  if (rMatch && method === "GET") {
    try {
      return json(verifierRegles(rMatch[1]));
    } catch (e: any) {
      return fail(e?.message || "Vérification impossible", 400);
    }
  }
  const zipMatch = p.match(/^\/api\/clients\/([\w-]+)\/site\.zip$/);
  if (zipMatch && method === "GET") {
    if (!lireClient(zipMatch[1])) return fail("Fiche introuvable", 404);
    try {
      const archive = await archiveSite(zipMatch[1], url.searchParams.get("domaine") || "");
      return new Response(archive.octets, {
        headers: {
          "Content-Type": "application/zip",
          "Content-Disposition": 'attachment; filename="' + archive.nom + '"',
          "Cache-Control": "no-store",
        },
      });
    } catch (e: any) {
      return fail(e?.message || "Archive impossible", 400);
    }
  }
  const xMatch = p.match(/^\/api\/clients\/([\w-]+)\/export$/);
  if (xMatch && method === "GET") {
    try {
      return json(await exporterSite(xMatch[1], url.searchParams.get("domaine") || ""));
    } catch (e: any) {
      return fail(e?.message || "Export impossible", 400);
    }
  }
  const confMatch = p.match(/^\/api\/clients\/([\w-]+)\/confirmer(?:\/(annuler))?$/);
  if (confMatch && method === "POST") {
    const id = confMatch[1];
    if (!lireClient(id)) return fail("Fiche introuvable", 404);
    try {
      if (confMatch[2] === "annuler") {
        const body: any = await req.json().catch(() => ({}));
        const res = annulerConfirmation(id, Array.isArray(body.ids) ? body.ids : []);
        const client = lireClient(id)!;
        return json({ ...res, client, ecran: fichePourEcran(client) });
      }
      const res = confirmerPropositions(id);
      const client = lireClient(id)!;
      return json({ ...res, client, ecran: fichePourEcran(client) });
    } catch (e: any) {
      return fail(e?.message || "Confirmation impossible", 400);
    }
  }
  const clMatch = p.match(/^\/api\/clients\/([\w-]+)(?:\/(answers|site|reglages))?$/);
  if (clMatch) {
    const id = clMatch[1];
    const action = clMatch[2];
    const client = lireClient(id);
    if (!client) return fail("Fiche introuvable", 404);
    if (!action && method === "GET") return json({ client, ecran: fichePourEcran(client) });
    if (action === "answers" && method === "POST") {
      const body: any = await req.json().catch(() => ({}));
      try {
        const maj = repondreQuestion(id, String(body.id || body.questionId || ""), {
          valeur: body.valeur,
          etat: body.etat,
        });
        return json({ client: maj, ecran: fichePourEcran(maj), siteAt: maj.siteAt });
      } catch (e: any) {
        return fail(e?.message || "Réponse refusée");
      }
    }
    if (action === "reglages" && method === "POST") {
      const body: any = await req.json().catch(() => ({}));
      try {
        const maj = majReglages(id, body);
        return json({ client: maj, ecran: fichePourEcran(maj) });
      } catch (e: any) {
        return fail(e?.message || "Réglages refusés");
      }
    }
    if (action === "site" && method === "POST") {
      const res = regenererMaintenant(id);
      return json({ ok: true, at: res.at, bytes: res.html.length, client: lireClient(id) });
    }
  }
  // ---------- photos d'une fiche : le fichier arrive en corps de requête ----------
  const photoMatch = p.match(/^\/api\/clients\/([\w-]+)\/photos(?:\/(supprimer|role|ordre))?$/);
  if (photoMatch) {
    const id = photoMatch[1];
    if (!lireClient(id)) return fail("Fiche introuvable", 404);
    /* Le rôle choisi, ou « à classer » (chaîne vide). */
    if (photoMatch[2] === "role" && method === "POST") {
      const body: any = await req.json().catch(() => ({}));
      try {
        const maj = changerRolePhoto(id, String(body.src || ""), String(body.role || ""));
        /* La nouvelle principale a sa grande copie tout de suite. */
        await produireGrande(id);
        return json({ client: maj, ecran: fichePourEcran(maj) });
      } catch (e: any) {
        return fail(e?.message || "Rôle non enregistré");
      }
    }
    /* L'ordre choisi : une liste de `src`, la première est la photo principale. */
    if (photoMatch[2] === "ordre" && method === "POST") {
      const body: any = await req.json().catch(() => ({}));
      try {
        const maj = ordonnerPhotos(id, Array.isArray(body.ordre) ? body.ordre : []);
        await produireGrande(id);
        return json({ client: maj, ecran: fichePourEcran(maj) });
      } catch (e: any) {
        return fail(e?.message || "Ordre non enregistré");
      }
    }
    if (photoMatch[2] === "supprimer" && method === "POST") {
      const body: any = await req.json().catch(() => ({}));
      try {
        const maj = supprimerPhoto(id, String(body.src || ""));
        /* La photo suivante devient la principale : elle a sa grande copie. */
        await produireGrande(id);
        return json({ client: maj, ecran: fichePourEcran(maj) });
      } catch (e: any) {
        return fail(e?.message || "Photo non retirée");
      }
    }
    if (!photoMatch[2] && method === "POST") {
      try {
        const octets = new Uint8Array(await req.arrayBuffer());
        /* La largeur de l'original est notée tout de suite : l'app sait si la
           grande copie est possible, sans agrandir un pixel. */
        /* La largeur d'affichage, rotation EXIF comprise. */
        const largeur = await largeurAffichee(octets);
        const maj = ajouterPhoto(id, {
          octets,
          type: String(req.headers.get("content-type") || ""),
          alt: decodeURIComponent(String(req.headers.get("x-alt") || "")),
          metier: decodeURIComponent(String(req.headers.get("x-metier") || "")),
          largeur,
        });
        /* La copie de 900 px se prépare ici : la première visite n'attend rien. */
        const derniere = maj.fiche.groupes.flatMap((g) => g.questions).find((q) => q.id === "photos")?.valeur as any[];
        const src = derniere && derniere.length ? String(derniere[derniere.length - 1].src || "") : "";
        if (src) {
          const prep = await preparerPhoto(id, src.split("/").pop() || "");
          /* Le poids réel de la copie servie : l'app le montre. */
          if (prep && (prep.jpeg || prep.webp)) noterPoids(id, src, { copie: prep.jpeg || prep.webp });
        }
        await produireGrande(id);
        log("info", `Photo ajoutée à la fiche ${id} (${Math.round(octets.byteLength / 1024)} ko)`);
        return json({ client: maj, ecran: fichePourEcran(maj) });
      } catch (e: any) {
        return fail(e?.message || "Photo refusée");
      }
    }
  }

  return fail("Route inconnue : " + p, 404);
}

/** Échappe un texte avant de le mettre dans du HTML (paramètre `error` compris). */
function esc(value: unknown): string {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function page(title: string, msg: string): string {
  const t = esc(title);
  const m = esc(msg);
  return `<!doctype html><html lang="fr"><meta charset="utf-8"><title>${t}</title>
  <body style="font-family:system-ui;background:#0b0b12;color:#f5f5ff;display:grid;place-items:center;height:100vh;margin:0">
  <div style="text-align:center;max-width:520px;padding:32px">
  <h1 style="font-size:22px;margin:0 0 12px">${t}</h1>
  <p style="opacity:.75;line-height:1.6">${m}</p>
  <p style="margin-top:24px"><a href="/" style="color:#8b7dff">Retour à l'application</a></p>
  </div></body></html>`;
}

async function serveStatic(pathname: string): Promise<Response> {
  let rel = decodeURIComponent(pathname);
  if (rel === "/" || rel === "") rel = "/index.html";
  const full = normalize(join(WEB_DIR, rel));
  if (!full.startsWith(WEB_DIR + sep) && full !== join(WEB_DIR, "index.html")) {
    return new Response("Interdit", { status: 403 });
  }
  let res = await serveFile(full);
  if (res.status === 404) res = await serveFile(join(WEB_DIR, "index.html"));
  if (res.status === 200 && existsSync(full) && /\.(js|html)$/.test(full)) {
    const texte = versionner(full, await res.text());
    return new Response(texte, { headers: { "Content-Type": mimeOf(full), "Cache-Control": "no-cache" } });
  }
  return res;
}

Bun.serve({
  port: PORT,
  hostname: HOST,
  idleTimeout: 255,
  maxRequestBodySize: 512 * 1024 * 1024,
  async fetch(req, serveur) {
    ipDuPair = (r: Request) => serveur.requestIP(r)?.address || "";
    const url = new URL(req.url);
    const p = url.pathname;

    // ---- la porte du lien public : le code d'accès, et rien d'autre ----
    if (p === "/api/entree" && req.method === "POST") return avecEntetes(await entreeApi(req));
    if (cheminLibre(p)) return avecEntetes(pageEntree());
    // Le lanceur annonce son tunnel depuis le PC, sans session : c'est lui qui
    // a déjà affiché le code. Une requête venue du tunnel reste refusée.
    if (p === "/api/lien/adopter" && req.method === "POST" && !vientDuLien(req)) {
      return avecEntetes(await api(req, url));
    }
    const active = porteActive(req);
    if (active && !sessionDe(req)) {
      // Une page renvoie l'écran d'entrée ; une interface renvoie un refus net.
      if (p.startsWith("/api/")) return avecEntetes(json({ erreur: "Code d'accès demandé." }, 401));
      return avecEntetes(pageEntree());
    }
    if (active && p === "/api/session/quitter" && req.method === "POST") {
      acces.fermer(lireCookie(req.headers.get("cookie")));
      const r = json({ ok: true });
      r.headers.set("Set-Cookie", cookieEfface(estHttps(req)));
      return avecEntetes(r);
    }

    const reponse = await (async () => {
    try {
      if (p.startsWith("/api/")) return await api(req, url);
      /* La page du pre-remplissage, servie ici : Sacha n'a qu'une adresse,
         4399. Le serveur de dev du generateur reste possible, il n'est plus
         necessaire. */
      if (p === "/niches/pre-remplissage") {
        // Les scripts de la page sont en chemin relatif : sans barre oblique
        // finale, le navigateur les demanderait a /niches/fiche.js.
        return new Response(null, { status: 302, headers: { Location: "/niches/pre-remplissage/" + url.search } });
      }
      if (p === "/niches/pre-remplissage/") {
        return serveFile(join(ROOT, "niches", "generateur", "index.html"));
      }
      const fichierPrefill = p.match(/^\/niches\/pre-remplissage\/([\w.-]+)$/);
      if (fichierPrefill && FICHIERS_PREFILL.has(fichierPrefill[1])) {
        return serveFile(join(ROOT, "niches", "generateur", fichierPrefill[1]));
      }
      /* La page de contrôle locale : ses scripts ../generateur/ tombent sur
         les mêmes fichiers que le pré-remplissage, rien de plus n'est exposé. */
      if (p === "/niches/controle") {
        return new Response(null, { status: 302, headers: { Location: "/niches/controle/" + url.search } });
      }
      if (p === "/niches/controle/" || p === "/niches/controle/index.html") {
        return serveFile(join(ROOT, "niches", "controle", "index.html"));
      }
      const fichierControle = p.match(/^\/niches\/generateur\/([\w.-]+)$/);
      if (fichierControle && FICHIERS_PREFILL.has(fichierControle[1])) {
        return serveFile(join(ROOT, "niches", "generateur", fichierControle[1]));
      }
      /* Les feuilles de rendez-vous par metier, que la page ouvre par un
         chemin relatif : /niches/rendez-vous/questions-boulanger.html. */
      const feuilleMetier = p.match(/^\/niches\/rendez-vous\/(questions[-\w]*\.html)$/);
      if (feuilleMetier) {
        return serveFile(join(ROOT, "niches", "rendez-vous", feuilleMetier[1]));
      }
      if (p === "/feuille" || p === "/feuille/") {
        /* Avec un identifiant, la feuille ne pose que les questions encore
           ouvertes ; sans identifiant, elle imprime le modèle complet. */
        const idFiche = url.searchParams.get("fiche") || "";
        const client = idFiche ? lireClient(idFiche) : null;
        if (client) {
          const feuille = feuilleDeFiche(client);
          return new Response(feuille.html, {
            headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" },
          });
        }
        return serveFile(join(ROOT, "niches", "rendez-vous", "questions.html"));
      }
      if (p.startsWith("/sites/")) {
        const reste = decodeURIComponent(p.slice(7)).replace(/\/$/, "");
        // une photo de la fiche : /sites/<id>/photos/<fichier>
        const mPhoto = reste.match(/^([\w-]{4,40})\/photos\/([\w.-]{4,60})$/);
        if (mPhoto) {
          /* La photo part réduite à 900 px : le téléphone ne télécharge pas 3 Mo.
             Une photo principale s'appelle <nom>-grand.<ext> : elle part en
             1 600 px au plus. Aucun paramètre dans l'adresse. */
          /* Un navigateur récent reçoit le WebP ; un ancien, le JPEG. Même adresse. */
          const accepteWebp = String(req.headers.get("accept") || "").includes("image/webp");
          const grande = /-grand\.(jpg|png|webp)$/i.test(mPhoto[2]);
          /* Le nom servi peut être la grande copie ou la 900 : le fichier
             d'origine est le même, sans le suffixe. La copie peut avoir changé
             de nature (un PNG trop lourd devient un JPEG) : on essaie les trois
             extensions. */
          const racine = mPhoto[2].replace(/-(?:grand|900)\.(?:jpg|png|webp)$/i, "").replace(/\.(?:jpg|png|webp)$/i, "");
          const source =
            ["jpg", "png", "webp"].map((e) => racine + "." + e).find((n) => fichierPhoto(mPhoto[1], n)) || mPhoto[2];
          let fichier = grande ? null : accepteWebp ? photoWebp(mPhoto[1], source) : null;
          if (!fichier && grande) {
            const g = await photoGrande(mPhoto[1], source);
            if (g) fichier = (accepteWebp && g.webp) || g.fichier;
          }
          if (!fichier) fichier = await photoServie(mPhoto[1], source);
          if (!fichier) return new Response("Photo inconnue", { status: 404 });
          const type = /\.webp$/i.test(fichier)
            ? "image/webp"
            : /\.png$/i.test(fichier)
              ? "image/png"
              : "image/jpeg";
          return new Response(Bun.file(fichier), {
            headers: {
              "Content-Type": type,
              "Cache-Control": "public, max-age=31536000, immutable",
              Vary: "Accept",
            },
          });
        }
        /* Un fichier du site : CSS nomm\u00E9 par empreinte, page l\u00E9gale, script. */
        const mFichier = reste.match(/^([\w-]{4,40})\/([\w.-]{1,60})$/);
        if (mFichier) {
          const f = fichierSite(mFichier[1], mFichier[2]);
          if (!f) return new Response("Fichier inconnu", { status: 404 });
          return new Response(Bun.file(f.chemin), {
            headers: { "Content-Type": f.type, "Cache-Control": f.cache },
          });
        }
        const id = reste;
        if (!/^[\w-]{4,40}$/.test(id)) return new Response("Fiche inconnue", { status: 404 });
        const html = siteDe(id);
        if (html == null) return new Response("Fiche inconnue", { status: 404 });
        return new Response(html, {
          headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" },
        });
      }
      if (p.startsWith("/media/")) {
        const name = decodeURIComponent(p.slice(7));
        const full = normalize(join(MEDIA_DIR, name));
        if (!full.startsWith(MEDIA_DIR)) return new Response("Interdit", { status: 403 });
        return serveFile(full);
      }
      if (p.startsWith("/music/")) {
        const name = decodeURIComponent(p.slice(7));
        const full = normalize(join(MUSIC_DIR, name));
        if (!full.startsWith(MUSIC_DIR)) return new Response("Interdit", { status: 403 });
        return serveFile(full);
      }
      if (p.startsWith("/sfx/")) {
        const name = decodeURIComponent(p.slice(5));
        const full = normalize(join(SFX_DIR, name));
        if (!full.startsWith(SFX_DIR)) return new Response("Interdit", { status: 403 });
        return serveFile(full);
      }
      return serveStatic(p);
    } catch (e: any) {
      console.error("Erreur requête", p, e);
      return fail(e?.message || "Erreur serveur", 500);
    }
    })();
    return avecEntetes(reponse);
  },
});

startScheduler();

/**
 * Reprise d'une création mise en attente faute de fournisseur.
 * La file rappelle cette fonction avec un délai croissant (5, 15, 45 min…),
 * six fois au maximum. Le sujet est réessayé tel quel : aucun texte n'existe
 * encore, donc rien d'imposé n'est réécrit.
 */
async function retryWaiting(item: { videoId: string; reason?: string }): Promise<boolean> {
  const db = getDB();
  const video = db.videos.find((v) => v.id === item.videoId);
  if (!video) return true; // la vidéo a été supprimée : l'entrée n'a plus d'objet
  if (video.status !== "waiting") return true; // déjà reprise ou rendue à la main
  try {
    const script = await generateScript({
      topic: video.title,
      style: getStyle(video.styleId),
      lang: db.settings.lang,
      llm: db.settings.llm,
      targetSeconds: 90,
      sceneCount: video.scenes?.length || undefined,
    });
    video.scenes = (script.scenes || []).map((s: any) => sceneForVideo(s, getStyle(video.styleId))) as any;
    video.hook = script.hook || video.hook;
    video.caption = script.caption || video.caption;
    video.hashtags = script.hashtags?.length ? script.hashtags : video.hashtags;
    video.objectif = script.objectif || (video as any).objectif;
    if (script.plan) (video as any).plan = script.plan;
    video.status = "draft";
    video.error = undefined;
    video.updatedAt = new Date().toISOString();
    save();
    log("info", `File : « ${video.title} » reprise, ${video.scenes.length} scènes.`);
    return true;
  } catch (e: any) {
    video.error = String(e?.message || e).slice(0, 200);
    video.updatedAt = new Date().toISOString();
    save();
    return false;
  }
}

startQueue(retryWaiting);
console.log(`\n  Montaj — http://${HOST}:${PORT}\n`);
if (LIEN) {
  // Le code ne s'écrit jamais : ni journal, ni fichier, ni capture. Il se lit
  // dans l'app, « Accès depuis le téléphone ».
  console.log("  Code d'accès : à lire dans l'app, Réglages → Accès depuis le téléphone.\n");
}

// Lanceur fermé d'un coup : le serveur ne doit pas rester seul, ni le tunnel.
const PARENT = Number(process.env.MONTAJ_PARENT_PID) || 0;
if (PARENT) {
  const minuterie = setInterval(() => {
    let vivant = true;
    try {
      process.kill(PARENT, 0);
    } catch {
      vivant = false;
    }
    if (vivant) return;
    clearInterval(minuterie);
    try {
      const pid = Number(readFileSync(join(ROOT, "outils", "cloudflared", "tunnel.pid"), "utf8"));
      if (pid) Bun.spawnSync({ cmd: ["taskkill", "/PID", String(pid), "/T", "/F"], stdout: "ignore", stderr: "ignore" });
    } catch {}
    console.log("  Fenêtre du lanceur fermée : Montaj s'arrête.");
    process.exit(0);
  }, 2000);
}
if (HOST === "0.0.0.0") console.log(`  Réseau local (téléphone) : ${adresseLocale(PORT)}\n`);
