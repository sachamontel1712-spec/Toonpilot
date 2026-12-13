import { beforeEach, describe, expect, it } from "bun:test";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  QUEUE_DELAYS_MS,
  QUEUE_MAX_TRIES,
  dueAt,
  enqueue,
  markRetry,
  nextDelay,
  queueState,
  setQueueFile,
  startQueue,
  stopQueue,
} from "../queue";

const T0 = 1_700_000_000_000;
const MIN = 60_000;

beforeEach(() => {
  // Dossier temporaire : les tests ne touchent jamais le vrai data/queue.json.
  setQueueFile(join(mkdtempSync(join(tmpdir(), "queue-")), "queue.json"));
  stopQueue();
});

describe("délais et plafond", () => {
  it("donne 5, 15 puis 45 minutes", () => {
    expect(nextDelay(0)).toBe(5 * MIN);
    expect(nextDelay(1)).toBe(15 * MIN);
    expect(nextDelay(2)).toBe(45 * MIN);
    expect(nextDelay(9)).toBe(45 * MIN);
    expect(QUEUE_DELAYS_MS).toHaveLength(6);
    expect(QUEUE_MAX_TRIES).toBe(6);
  });
});

describe("file d'attente", () => {
  it("met une création en attente avec la raison et ne double pas l'entrée", () => {
    enqueue({ videoId: "v1", topic: "un vélo", reason: "aucun fournisseur disponible" }, T0);
    enqueue({ videoId: "v1", topic: "un vélo", reason: "autre raison" }, T0);
    const st = queueState();
    expect(st.pending).toBe(1);
    expect(st.items[0].reason).toBe("aucun fournisseur disponible");
    expect(st.items[0].nextAt).toBe(T0 + 5 * MIN);
  });

  it("ne rend due une entrée qu'à l'heure prévue", () => {
    enqueue({ videoId: "v1", topic: "t", reason: "muet" }, T0);
    expect(dueAt(T0 + 4 * MIN)).toHaveLength(0);
    expect(dueAt(T0 + 5 * MIN)).toHaveLength(1);
  });

  it("sort l'entrée quand la création réussit", () => {
    enqueue({ videoId: "v1", topic: "t", reason: "muet" }, T0);
    const r = markRetry("v1", null, T0 + 5 * MIN);
    expect(r.done).toBe(true);
    expect(queueState().pending).toBe(0);
  });

  it("repousse l'essai à 15 min puis 45 min et abandonne au sixième échec", () => {
    enqueue({ videoId: "v1", topic: "t", reason: "muet" }, T0);
    const first = markRetry("v1", "encore muet", T0 + 5 * MIN);
    expect(first.done).toBe(false);
    expect(first.item?.tries).toBe(1);
    expect(first.item?.nextAt).toBe(T0 + 5 * MIN + 15 * MIN);
    const second = markRetry("v1", "encore muet", T0 + 20 * MIN);
    expect(second.item?.nextAt).toBe(T0 + 20 * MIN + 45 * MIN);
    // essais 3, 4, 5 encore dans la file, le 6e abandonne
    for (let tries = 3; tries <= 5; tries++) {
      const r = markRetry("v1", "encore muet", T0 + 100 * MIN);
      expect(r.done).toBe(false);
    }
    const last = markRetry("v1", "encore muet", T0 + 200 * MIN);
    expect(last.done).toBe(true);
    expect(queueState().pending).toBe(0);
  });

  it("tolère un fichier absent ou illisible", () => {
    setQueueFile(join(tmpdir(), "queue-inexistant-xyz", "queue.json"));
    expect(queueState()).toEqual({ pending: 0, items: [] });
  });
});

describe("relance automatique", () => {
  it("n'appelle que les entrées dues et garde un seul passage à la fois", async () => {
    enqueue({ videoId: "v1", topic: "a", reason: "muet" }, T0);
    enqueue({ videoId: "v2", topic: "b", reason: "muet" }, T0 + 30 * MIN);
    const seen: string[] = [];
    const waits: number[] = [];
    let clock = T0 + 5 * MIN;
    startQueue(async (item) => {
      seen.push(item.videoId);
      return true;
    }, { now: () => clock, wait: async (ms) => void waits.push(ms), rounds: 1 });
    // un deuxième démarrage ne doit pas lancer une seconde boucle
    startQueue(async () => {
      throw new Error("seconde boucle interdite");
    }, { now: () => clock, wait: async () => {}, rounds: 1 });
    await Bun.sleep(20);
    expect(seen).toEqual(["v1"]);
    expect(waits[0]).toBe(30 * MIN); // v2 est due à T0+35 (T0+30 + 5 min), on dort 30 min
  });

  it("relance une création en échec et l'abandonne après six essais", async () => {
    enqueue({ videoId: "v1", topic: "a", reason: "muet" }, T0);
    let clock = T0;
    let calls = 0;
    startQueue(async () => {
      calls++;
      return false;
    }, { now: () => clock, wait: async (ms) => void (clock += ms), rounds: 7 });
    await Bun.sleep(30);
    expect(calls).toBe(QUEUE_MAX_TRIES);
    expect(queueState().pending).toBe(0);
  });
});
