// Money arithmetic in integer paise. Rupee amounts arrive from Postgres as
// numeric(12,2), i.e. at most two decimals. Converting to paise once and
// working with integers avoids floating-point drift (0.1 + 0.2 !== 0.3).
// Convert back to rupees, and round, only for display.

export type Paise = number;

export function toPaise(rupees: number | string | null | undefined): Paise {
  const n = Number(rupees);
  if (!Number.isFinite(n)) return 0;
  return Math.round(n * 100);
}

export function fromPaise(paise: Paise): number {
  return paise / 100;
}

export function sumPaise(values: Iterable<number | string | null | undefined>): Paise {
  let total = 0;
  for (const v of values) total += toPaise(v);
  return total;
}

/**
 * Split `totalPaise` in proportion to `weights` so the parts sum exactly to
 * the total. Each part is floored, then the leftover paise go one each to
 * the largest fractional remainders (ties: earlier entries first). The
 * result is deterministic.
 */
export function allocatePaise(totalPaise: Paise, weights: readonly number[]): Paise[] {
  if (weights.length === 0) return [];
  const sumW = weights.reduce((a, w) => a + Math.max(0, w), 0);
  if (sumW <= 0) {
    // No usable weights: split equally.
    return allocatePaise(totalPaise, weights.map(() => 1));
  }
  const sign = totalPaise < 0 ? -1 : 1;
  const abs = Math.abs(totalPaise);
  const exact = weights.map((w) => (abs * Math.max(0, w)) / sumW);
  const parts = exact.map(Math.floor);
  let leftover = abs - parts.reduce((a, p) => a + p, 0);
  const order = exact
    .map((x, i) => ({ i, rem: x - Math.floor(x) }))
    .sort((a, b) => b.rem - a.rem || a.i - b.i);
  for (let k = 0; leftover > 0; k = (k + 1) % order.length, leftover--) parts[order[k].i] += 1;
  return parts.map((p) => p * sign);
}

/** `totalPaise` split into `n` near-equal parts summing exactly to the total. */
export function splitEqually(totalPaise: Paise, n: number): Paise[] {
  return allocatePaise(totalPaise, new Array(Math.max(0, n)).fill(1));
}

/**
 * Percentages (2 decimals) for an equal split among `n`, summing to exactly
 * 100: 3 → [33.34, 33.33, 33.33].
 */
export function equalPercentages(n: number): number[] {
  return allocatePaise(10_000, new Array(Math.max(0, n)).fill(1)).map((bp) => bp / 100);
}

/** Whole rupees for display (half away from zero, like Intl). */
export function displayRupees(paise: Paise): number {
  return paise < 0 ? -Math.round(-paise / 100) : Math.round(paise / 100);
}
