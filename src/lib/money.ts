// Money arithmetic in integer paise. Rupee amounts arrive from Postgres as
// numeric(12,2), i.e. at most two decimals. Converting to paise once and
// summing integers avoids floating-point drift (0.1 + 0.2 !== 0.3).
// Convert back to rupees only for display.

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
