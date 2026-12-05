// Group workflows: screens that act on one group (Add / Edit Expense,
// Log / Edit Activity, Settle, Members, group Edit). The group comes from the URL
// (/groups/{id}/...). While one is open the user can't switch group from it:
// no group pickers, no links to other groups, and the sidebar's Groups / Log
// expense / tenant switcher are disabled (components/ui/*). Import and Export
// are actions on the group page itself.

export const ACTIVE_GROUP_COOKIE = "active_group_id";

const WORKFLOW_PATH = /^\/groups\/([^/]+)\/(expenses\/new|expenses\/[^/]+\/edit|activities\/new|activities\/[^/]+\/edit|settle|edit|members)\/?$/;
const GROUP_PATH = /^\/groups\/([^/]+)(?:\/|$)/;

/** The group id when `pathname` is a group workflow screen, else null. */
export function workflowGroupId(pathname: string): string | null {
  const m = WORKFLOW_PATH.exec(pathname);
  return m && m[1] !== "new" ? decodeURIComponent(m[1]) : null;
}

export function isWorkflowPath(pathname: string): boolean {
  return workflowGroupId(pathname) !== null;
}

/** The group id for any /groups/{id}... URL (not /groups or /groups/new). */
export function groupIdFromPath(pathname: string): string | null {
  const m = GROUP_PATH.exec(pathname);
  return m && m[1] !== "new" ? decodeURIComponent(m[1]) : null;
}

/** Only allow `next` paths inside the given group (open-redirect guard). */
export function safeGroupNext(groupId: string, next: string | null | undefined): string {
  const fallback = `/groups/${encodeURIComponent(groupId)}`;
  if (!next || !next.startsWith("/") || next.startsWith("//")) return fallback;
  try {
    const u = new URL(next, "http://x");
    return groupIdFromPath(u.pathname) === groupId ? u.pathname + u.search + u.hash : fallback;
  } catch {
    return fallback;
  }
}

/** Where a deep link to another group's workflow goes: the picker, preselected. */
export function switchGroupUrl(groupId: string, next: string): string {
  return `/groups?switch=${encodeURIComponent(groupId)}&next=${encodeURIComponent(next)}`;
}

/**
 * "Log expense" opens the form for the active group; with no active group
 * it goes to the group picker. There's never a group picker inside the form.
 */
export function logExpenseHref(activeGroupId: string | null | undefined): string {
  return activeGroupId ? `/groups/${encodeURIComponent(activeGroupId)}/expenses/new` : "/groups";
}
