import type { SupabaseClient } from "@supabase/supabase-js";

// Settlements recorded without notes are stored with the description
// "Settlement from <payer uuid> to <payee uuid>". Stored rows are never
// rewritten; the ids are turned into member names when displayed:
// "Kiran → Pavan".

const UUID = "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";
const AUTO_DESCRIPTION = new RegExp(`^Settlement from (${UUID}) to (${UUID})$`, "i");

export function settlementDescription(fromId: string, toId: string): string {
  return `Settlement from ${fromId} to ${toId}`;
}

/** The two parties named in an auto-generated settlement description, if any. */
export function settlementParties(description: string): { fromId: string; toId: string } | null {
  const m = AUTO_DESCRIPTION.exec(description.trim());
  return m ? { fromId: m[1].toLowerCase(), toId: m[2].toLowerCase() } : null;
}

type Describable = { description: string; is_settlement?: boolean | null };

/** What to show for an expense or settlement row. */
export function displayDescription(
  row: Describable,
  nameOf: (id: string) => string | undefined,
): string {
  if (!row.is_settlement) return row.description;
  const parties = settlementParties(row.description);
  if (!parties) return row.description; // the user's own notes
  const from = nameOf(parties.fromId) ?? "Former member";
  const to = nameOf(parties.toId) ?? "Former member";
  return `${from} → ${to}`;
}

/**
 * Names for every member referenced by settlement descriptions in `rows`,
 * including people who have since left the group. One query. `known` names
 * (e.g. current group members) are reused instead of fetched again.
 */
export async function settlementNames(
  supabase: Pick<SupabaseClient, "from">,
  rows: readonly Describable[],
  known: ReadonlyMap<string, string> = new Map(),
): Promise<Map<string, string>> {
  const names = new Map(known);
  const missing = new Set<string>();
  for (const r of rows) {
    if (!r.is_settlement) continue;
    const p = settlementParties(r.description);
    if (!p) continue;
    for (const id of [p.fromId, p.toId]) if (!names.has(id)) missing.add(id);
  }
  if (missing.size > 0) {
    const { data } = await supabase.from("profiles").select("id, display_name").in("id", [...missing]);
    for (const p of data ?? []) names.set(p.id, p.display_name);
  }
  return names;
}
