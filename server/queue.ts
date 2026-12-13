import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { DATA_DIR, secretsMasques } from "./db";
import { masquerTexte } from "./secret";

/**
 * File d'attente des créations qui n'ont pas pu écrire leur script : aucun
 * fournisseur n'a répondu. On ne jette pas le sujet, on le garde avec la
 * raison, et on réessaie seul à délai croissant. Six essais au maximum :
 * au-delà, l'entrée sort de la file (pas de boucle infinie).
 */

/** Délais entre deux essais : 5 min, 15 min, puis 45 min. */
export const QUEUE_DELAYS_MS = [5, 15, 45, 45, 45, 45].map((m) => m * 60_000);

/** Un essai initial + cinq relances = six passages au total. */
export const QUEUE_MAX_TRIES = 6;

export type QueueItem = {
  videoId: string;
  tries: number;
  nextAt: number;
  reason: string;
  topic: string;
};

let QUEUE_FILE = join(DATA_DIR, "queue.json");
const items = new Map<string, QueueItem>();
let loaded = false;

/** Les tests écrivent dans un dossier temporaire : on ne touche jamais data/. */
export function setQueueFile(path: string) {
  QUEUE_FILE = path;
  items.clear();
  loaded = false;
}

function load() {
  if (loaded) return;
  loaded = true;
  try {
    if (!existsSync(QUEUE_FILE)) return;
    const raw = JSON.parse(readFileSync(QUEUE_FILE, "utf8"));
    const list: any[] = Array.isArray(raw) ? raw : Array.isArray(raw?.items) ? raw.items : [];
    for (const it of list) {
      if (!it?.videoId) continue;
      items.set(String(it.videoId), {
        videoId: String(it.videoId),
        tries: Number(it.tries) || 0,
        nextAt: Number(it.nextAt) || 0,
        reason: String(it.reason || ""),
        topic: String(it.topic || ""),
      });
    }
  } catch {
    // Fichier absent ou illisible : la file repart vide, la création n'échoue pas.
  }
}

function persist() {
  try {
    mkdirSync(dirname(QUEUE_FILE), { recursive: true });
    const tmp = `${QUEUE_FILE}.tmp`;
    // La raison vient d'un message du fournisseur : on la masque aussi sur
    // disque, pour qu'une clé citée dans une erreur n'atterrisse pas dans
    // data/queue.json.
    const brut = JSON.stringify({ items: [...items.values()] }, null, 2);
    writeFileSync(tmp, masquerTexte(brut, secretsMasques()), "utf8");
    // rename atomique : jamais de queue.json tronqué si le poste s'éteint.
    renameSync(tmp, QUEUE_FILE);
  } catch {
    // L'écriture disque ne doit pas casser la génération en cours.
  }
}

/** Délai avant le prochain essai, selon le nombre d'essais déjà faits. */
export function nextDelay(tries: number): number {
  const i = Math.max(0, Math.min(QUEUE_DELAYS_MS.length - 1, Math.floor(tries)));
  return QUEUE_DELAYS_MS[i];
}

export function enqueue(
  input: { videoId: string; topic: string; reason: string },
  now = Date.now(),
): QueueItem {
  load();
  const id = String(input.videoId);
  const prev = items.get(id);
  if (prev) return prev; // déjà en file : on ne double pas l'entrée
  const item: QueueItem = {
    videoId: id,
    tries: 0,
    nextAt: now + nextDelay(0),
    reason: String(input.reason || "aucun fournisseur disponible"),
    topic: String(input.topic || ""),
  };
  items.set(id, item);
  persist();
  return item;
}

/** Entrées dont l'heure d'essai est passée. */
export function dueAt(now = Date.now()): QueueItem[] {
  load();
  return [...items.values()].filter((it) => it.nextAt <= now);
}

/**
 * Après un essai : `reason` null = réussite, l'entrée sort de la file.
 * Sinon on incrémente et on repousse l'heure ; au-delà de six essais, on
 * abandonne et l'entrée sort aussi.
 */
export function markRetry(
  videoId: string,
  reason: string | null,
  now = Date.now(),
): { done: boolean; item?: QueueItem } {
  load();
  const item = items.get(String(videoId));
  if (!item) return { done: true };
  if (reason === null) {
    items.delete(item.videoId);
    persist();
    return { done: true };
  }
  const tries = item.tries + 1;
  if (tries >= QUEUE_MAX_TRIES) {
    items.delete(item.videoId);
    persist();
    return { done: true };
  }
  const next = { ...item, tries, reason: String(reason), nextAt: now + nextDelay(tries) };
  items.set(item.videoId, next);
  persist();
  return { done: false, item: next };
}

export function queueState(): { pending: number; items: QueueItem[] } {
  load();
  const list = [...items.values()].sort((a, b) => a.nextAt - b.nextAt);
  return { pending: list.length, items: list };
}

const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

let running = false;

/**
 * Un seul minuteur armé à la fois : on attend jusqu'à la prochaine entrée due,
 * on traite, on réarme. Jamais de setInterval qui empile les passages.
 * `wait` et `now` sont injectables pour les tests (aucune vraie attente).
 */
export function startQueue(
  run: (item: QueueItem) => Promise<boolean>,
  opts: { now?: () => number; wait?: (ms: number) => Promise<void>; rounds?: number } = {},
): void {
  if (running) return;
  running = true;
  const nowFn = opts.now || Date.now;
  const wait = opts.wait || sleep;
  const maxRounds = opts.rounds ?? Infinity;
  let rounds = 0;
  (async () => {
    try {
      while (running && rounds < maxRounds) {
        rounds++;
        const now = nowFn();
        for (const item of dueAt(now)) {
          if (!running) return;
          let ok = false;
          try {
            ok = await run(item);
          } catch {
            ok = false;
          }
          markRetry(item.videoId, ok ? null : item.reason || "aucun fournisseur disponible", nowFn());
        }
        const pending = queueState().items;
        // File vide : on dort une minute puis on regarde à nouveau, sans empiler.
        const target = pending.length ? Math.min(...pending.map((i) => i.nextAt)) - nowFn() : 60_000;
        await wait(Math.max(1_000, target));
      }
    } finally {
      running = false;
    }
  })();
}

/** Coupe la boucle (arrêt du serveur, ou fin d'un test). */
export function stopQueue() {
  running = false;
}

export function isQueueRunning() {
  return running;
}
