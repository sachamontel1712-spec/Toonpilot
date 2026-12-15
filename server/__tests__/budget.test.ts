import { describe, expect, test } from "bun:test";
import { BudgetExceeded, DEFAULT_BUDGET_MS, createBudget } from "../budget.ts";

/** Horloge à la main : aucun test n'attend une vraie seconde. */
function clock(start = 1_000_000) {
  let t = start;
  return {
    now: () => t,
    advance: (ms: number) => {
      t += ms;
    },
  };
}

describe("budget d'une création", () => {
  test("150 s par défaut", () => {
    // horloge figée : sans elle, 1 ms réelle écoulée donne 149999 (test flottant)
    const c = clock();
    const b = createBudget(undefined, c.now);
    expect(b.totalMs).toBe(DEFAULT_BUDGET_MS);
    expect(b.remainingMs).toBe(150_000);
    expect(b.expired).toBe(false);
  });

  test("le premier appel reçoit tout son plafond", () => {
    const c = clock();
    const b = createBudget(150_000, c.now);
    expect(b.slice(60_000)).toBe(60_000);
  });

  test("après 120 s dépensées, un appel de 60 s n'obtient que 30 s", () => {
    const c = clock();
    const b = createBudget(150_000, c.now);
    b.spend(60_000);
    b.spend(60_000);
    expect(b.spentMs).toBe(120_000);
    expect(b.remainingMs).toBe(30_000);
    expect(b.slice(60_000)).toBe(30_000);
  });

  test("canSpend() faux quand il reste moins de 3 s", () => {
    const c = clock();
    const b = createBudget(150_000, c.now);
    b.spend(148_000);
    expect(b.canSpend()).toBe(false);

    // à 4 s restantes, un dernier appel court vaut encore la peine
    const c2 = clock();
    const b2 = createBudget(150_000, c2.now);
    b2.spend(146_000);
    expect(b2.canSpend()).toBe(true);
    expect(b2.slice(60_000)).toBe(4_000);
  });

  test("expired quand tout est dépensé, et plus jamais de délai négatif", () => {
    const c = clock();
    const b = createBudget(150_000, c.now);
    b.spend(150_000);
    expect(b.expired).toBe(true);
    expect(b.slice(60_000)).toBe(0);
    expect(b.remainingMs).toBe(0);
  });

  test("le temps réel écoulé compte aussi (horloge injectée)", () => {
    const c = clock();
    const b = createBudget(150_000, c.now);
    c.advance(100_000);
    expect(b.remainingMs).toBe(50_000);
    expect(b.slice(60_000)).toBe(50_000);
  });

  test("spend ignore une valeur absurde", () => {
    const co = clock();
    const b = createBudget(150_000, co.now);
    b.spend(-5);
    b.spend(Number.NaN);
    expect(b.spentMs).toBe(0);
    expect(b.remainingMs).toBe(150_000);
  });

  test("un budget invalide retombe sur 150 s", () => {
    expect(createBudget(0).totalMs).toBe(DEFAULT_BUDGET_MS);
    expect(createBudget(-10).totalMs).toBe(DEFAULT_BUDGET_MS);
    expect(createBudget(Number.NaN).totalMs).toBe(DEFAULT_BUDGET_MS);
  });

  test("l'erreur de dépassement parle en français et porte son code", () => {
    const e = new BudgetExceeded(150_000);
    expect(e.code).toBe("BUDGET_EXCEEDED");
    expect(e.message).toContain("150 secondes");
  });
});
