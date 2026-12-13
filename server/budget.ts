/**
 * Budget de temps d'une création.
 *
 * Avant, chaque appel avait son propre délai : quatre appels de 60 s pouvaient
 * faire durer une création quatre minutes, et la file d'attente recevait la
 * main trop tard. Ici, tous les appels d'une même création partagent une
 * enveloppe (150 s par défaut) : le délai donné à un appel est le plus petit
 * entre le plafond demandé et le temps qui reste. L'horloge est injectable
 * pour que les tests n'attendent jamais.
 */

/** 150 s : assez pour un plan court et dix-huit scènes, sans jamais dépasser. */
export const DEFAULT_BUDGET_MS = 150_000;

/** En dessous, un appel n'a pas le temps de rendre quelque chose d'utile. */
const MIN_SLICE_MS = 3_000;

export class BudgetExceeded extends Error {
  code = "BUDGET_EXCEEDED" as const;
  constructor(totalMs: number) {
    super(`Temps écoulé : la création a dépassé son budget de ${Math.round(totalMs / 1000)} secondes.`);
    this.name = "BudgetExceeded";
  }
}

export type Budget = {
  /** enveloppe totale, en millisecondes */
  totalMs: number;
  /** temps déjà consommé, en millisecondes */
  spentMs: number;
  /** ce qu'il reste (jamais négatif) */
  remainingMs: number;
  /** délai à donner au prochain appel : le plus petit entre `askedMs` et le reste */
  slice(askedMs: number): number;
  /** à appeler avant un appel : false si le reste est trop court pour valoir un essai */
  canSpend(minMs?: number): boolean;
  /** enregistre le temps réellement consommé (jamais négatif) */
  spend(ms: number): void;
  /** vrai quand le reste atteint 0 */
  expired: boolean;
};

/**
 * Crée un budget. `nowFn` est injectable : en test, on avance l'horloge à la
 * main au lieu d'attendre.
 */
export function createBudget(totalMs: number = DEFAULT_BUDGET_MS, nowFn: () => number = () => Date.now()): Budget {
  const total = Number.isFinite(totalMs) && totalMs > 0 ? Math.floor(totalMs) : DEFAULT_BUDGET_MS;
  let spent = 0;
  const started = nowFn();

  const budget: Budget = {
    get totalMs() {
      return total;
    },
    get spentMs() {
      return Math.max(spent, Math.max(0, nowFn() - started));
    },
    get remainingMs() {
      return Math.max(0, total - Math.max(spent, Math.max(0, nowFn() - started)));
    },
    slice(askedMs: number) {
      const asked = Number.isFinite(askedMs) && askedMs > 0 ? Math.floor(askedMs) : MIN_SLICE_MS;
      return Math.max(0, Math.min(asked, this.remainingMs));
    },
    canSpend(minMs: number = MIN_SLICE_MS) {
      const min = Number.isFinite(minMs) && minMs > 0 ? minMs : MIN_SLICE_MS;
      return this.remainingMs >= Math.max(MIN_SLICE_MS, min);
    },
    spend(ms: number) {
      if (!Number.isFinite(ms) || ms <= 0) return;
      spent += Math.floor(ms);
    },
    get expired() {
      return this.remainingMs <= 0;
    },
  };
  return budget;
}
