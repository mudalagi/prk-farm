// Deep links to one expense or settlement row: the group page, scrolled to
// the row and highlighted (components/ui/group-detail-tabs). Used by
// Overview "Recent activity", the Timeline and the duplicate warning.

export function expenseAnchorId(expenseId: string): string {
  return `expense-${expenseId}`;
}

export function expenseHref(groupId: string, expenseId: string): string {
  return `/groups/${encodeURIComponent(groupId)}#${expenseAnchorId(expenseId)}`;
}
