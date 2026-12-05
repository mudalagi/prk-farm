// A deliberately narrow duplicate check for new expenses. Look-alike entries
// are often genuine (e.g. two "Borewell expense" ₹60,000 rows on the same
// day, each paid by a different member), so we only warn when everything
// matches an existing expense in the same group:
//   * the same payer(s), each with the same amount
//   * the same total amount
//   * a date within ±1 day
//   * the same description, ignoring case and surrounding / repeated spaces
// The warning never blocks saving.
import { addDaysYmd } from "@/lib/timezone";
import type { Payer } from "@/lib/payers";

export function normalizeDescription(s: string): string {
  return s.trim().replace(/\s+/g, " ").toLowerCase();
}

/** Order-independent identity of a payer set, including each amount. */
export function payerKey(payers: readonly Payer[]): string {
  return [...payers]
    .map((p) => `${p.user_id}:${p.paidPaise}`)
    .sort()
    .join("|");
}

export type DuplicateCandidate = {
  description: string;
  amountPaise: number;
  date: string; // YYYY-MM-DD
  payers: readonly Payer[];
};

export type ExistingExpense = DuplicateCandidate & { id: string };

/** Date window (inclusive) to query for possible duplicates of `date`. */
export function duplicateDateWindow(date: string): { start: string; end: string } {
  return { start: addDaysYmd(date, -1), end: addDaysYmd(date, 1) };
}

export function findDuplicate<T extends ExistingExpense>(
  candidate: DuplicateCandidate,
  existing: readonly T[],
): T | null {
  const { start, end } = duplicateDateWindow(candidate.date);
  const desc = normalizeDescription(candidate.description);
  const payers = payerKey(candidate.payers);
  for (const e of existing) {
    if (e.amountPaise !== candidate.amountPaise) continue;
    if (e.date < start || e.date > end) continue;
    if (normalizeDescription(e.description) !== desc) continue;
    if (payerKey(e.payers) !== payers) continue;
    return e;
  }
  return null;
}
