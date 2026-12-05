// A group's "Updated" date is its most recent activity: the group row itself
// (rename, ownership change) or any expense or settlement in it (created or
// edited). groups.updated_at alone goes stale because adding an expense
// doesn't touch the group row. Derived at read time, so nothing stored has
// to be rewritten.

type Stamped = { updated_at?: string | null; created_at?: string | null };

function ms(iso: string | null | undefined): number {
  const t = iso ? Date.parse(iso) : NaN;
  return Number.isFinite(t) ? t : -Infinity;
}

/** Latest of the group's own timestamp and its expenses' timestamps (ISO). */
export function latestActivity(groupUpdatedAt: string, children: readonly Stamped[]): string {
  let best = groupUpdatedAt;
  let bestMs = ms(groupUpdatedAt);
  for (const c of children) {
    for (const iso of [c.updated_at, c.created_at]) {
      const t = ms(iso);
      if (t > bestMs) {
        bestMs = t;
        best = iso!;
      }
    }
  }
  return best;
}

/** latestActivity for many groups at once, from one flat list of expense rows. */
export function latestActivityByGroup(
  groups: readonly { id: string; updated_at: string }[],
  rows: readonly (Stamped & { group_id: string })[],
): Map<string, string> {
  const byGroup = new Map<string, Stamped[]>();
  for (const r of rows) {
    const list = byGroup.get(r.group_id) ?? [];
    list.push(r);
    byGroup.set(r.group_id, list);
  }
  return new Map(groups.map((g) => [g.id, latestActivity(g.updated_at, byGroup.get(g.id) ?? [])]));
}

/** Newest activity first. */
export function byLatestActivity<T extends { id: string }>(
  groups: readonly T[],
  activity: ReadonlyMap<string, string>,
): T[] {
  return [...groups].sort((a, b) => ms(activity.get(b.id)) - ms(activity.get(a.id)));
}
