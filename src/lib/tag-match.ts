// Tag names are matched case- and space-insensitively so "VIjay", "vijay "
// and "Vijay" are the same tag. Existing tags are never renamed; a new tag
// is only created when no existing one matches.

export function normalizeTagName(name: string): string {
  return name.trim().replace(/\s+/g, " ").toLowerCase();
}

export function findTagByName<T extends { name: string }>(tags: readonly T[], name: string): T | undefined {
  const n = normalizeTagName(name);
  return n ? tags.find((t) => normalizeTagName(t.name) === n) : undefined;
}

/**
 * Suggestions for a query: tags whose name contains it (normalized), with
 * tags already used in this group first, then alphabetical.
 */
export function suggestTags<T extends { id: string; name: string }>(
  tags: readonly T[],
  query: string,
  groupTagIds: ReadonlySet<string> = new Set(),
): T[] {
  const q = normalizeTagName(query);
  return tags
    .filter((t) => normalizeTagName(t.name).includes(q))
    .sort((a, b) => {
      const ga = groupTagIds.has(a.id) ? 0 : 1;
      const gb = groupTagIds.has(b.id) ? 0 : 1;
      return ga - gb || a.name.localeCompare(b.name);
    });
}

/** Escape LIKE wildcards so an ilike() comparison is an exact (case-insensitive) match. */
export function escapeLike(s: string): string {
  return s.replace(/[\\%_]/g, (c) => `\\${c}`);
}
