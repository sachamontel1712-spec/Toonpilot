/**
 * Banque d'obstacles : chargement, tirage déterministe, respect des interdits.
 * Aucun réseau : tout est local (server/obstacles.json ou la banque interne).
 */
import { describe, expect, test } from "bun:test";
import { readFileSync, renameSync, existsSync } from "node:fs";
import {
  OBSTACLE_TYPES,
  bankPath,
  loadBank,
  obstaclesPrompt,
  pickObstacles,
} from "../obstacles";

/** Mots durs interdits dans la banque (consigne du projet). */
const INTERDITS = [
  "handicap",
  "handicapé",
  "maladie",
  "malade",
  "cancer",
  "fauteuil",
  "aveugle",
  "sourd",
  "paralysé",
  "infirme",
  "tumeur",
  "grippe",
  "virus",
  "hôpital",
  "mourant",
  "sang",
  "arme",
];

const norm = (s: string) =>
  s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");

describe("banque d'obstacles", () => {
  test("le JSON livré se lit et contient les dix types", () => {
    const raw = JSON.parse(readFileSync(bankPath(), "utf8"));
    const types = Object.keys(raw.types);
    for (const t of OBSTACLE_TYPES) expect(types).toContain(t);
    expect(types.length).toBeGreaterThanOrEqual(10);
  });

  test("chaque type a au moins trois formulations", () => {
    const raw = JSON.parse(readFileSync(bankPath(), "utf8"));
    for (const t of OBSTACLE_TYPES) {
      const list = raw.types[t] || [];
      expect(list.length).toBeGreaterThanOrEqual(3);
    }
  });

  test("aucune formulation ne contient un mot interdit", () => {
    for (const o of loadBank()) {
      const n = norm(o.formulation);
      for (const mot of INTERDITS) {
        expect({ type: o.type, mot, formulation: o.formulation, touche: n.includes(norm(mot)) }).toEqual({
          type: o.type,
          mot,
          formulation: o.formulation,
          touche: false,
        });
      }
    }
  });

  test("aucun doublon de formulation", () => {
    const all = loadBank().map((o) => o.formulation.toLowerCase());
    expect(new Set(all).size).toBe(all.length);
  });

  test("pickObstacles(6) rend six formulations distinctes, types variés", () => {
    const picked = pickObstacles(6, { seed: 42 });
    expect(picked.length).toBe(6);
    const forms = new Set(picked.map((o) => o.formulation));
    expect(forms.size).toBe(6);
    // types variés : au moins quatre types différents sur six obstacles
    expect(new Set(picked.map((o) => o.type)).size).toBeGreaterThanOrEqual(4);
  });

  test("pickObstacles respecte avoid", () => {
    const first = pickObstacles(4, { seed: 7 });
    const avoid = first.map((o) => o.formulation);
    const second = pickObstacles(4, { seed: 7, avoid });
    for (const o of second) expect(avoid).not.toContain(o.formulation);
    expect(second.length).toBe(4);
  });

  test("même graine, même tirage", () => {
    expect(pickObstacles(5, { seed: 123 })).toEqual(pickObstacles(5, { seed: 123 }));
  });

  test("graines différentes, tirages différents", () => {
    const a = pickObstacles(5, { seed: 1 }).map((o) => o.formulation);
    const b = pickObstacles(5, { seed: 99 }).map((o) => o.formulation);
    expect(a).not.toEqual(b);
  });

  test("fichier absent : banque interne, pas d'exception", () => {
    const p = bankPath();
    const moved = p + ".cache-test";
    let restored = false;
    try {
      if (existsSync(p)) {
        renameSync(p, moved);
        restored = true;
      }
      const bank = loadBank();
      expect(bank.length).toBeGreaterThan(0);
      for (const t of OBSTACLE_TYPES) expect(bank.some((o) => o.type === t)).toBe(true);
      expect(pickObstacles(3, { seed: 5 }).length).toBe(3);
    } finally {
      if (restored) renameSync(moved, p);
    }
    expect(existsSync(p)).toBe(true);
  });

  test("le texte du prompt liste les types", () => {
    const p = obstaclesPrompt();
    for (const t of OBSTACLE_TYPES) expect(p).toContain(t);
  });
});
