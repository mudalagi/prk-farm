"use client";

import { useSyncExternalStore } from "react";
import { ACTIVE_GROUP_COOKIE, groupIdFromPath, logExpenseHref } from "@/lib/workflow";

function readActiveGroup(): string | null {
  const raw = document.cookie
    .split("; ")
    .find((c) => c.startsWith(`${ACTIVE_GROUP_COOKIE}=`))
    ?.slice(ACTIVE_GROUP_COOKIE.length + 1);
  return raw ? decodeURIComponent(raw) : null;
}

const noSubscribe = () => () => {};

/** The active group id (lib/workflow.ts), read fresh on each render. */
export function useActiveGroupId(): string | null {
  return useSyncExternalStore(noSubscribe, readActiveGroup, () => null);
}

/** Where "Log expense" goes right now. */
export function useLogExpenseHref(): string {
  return logExpenseHref(useActiveGroupId());
}

export type GroupSummary = { id: string; name: string; memberCount: number };

/**
 * The group the user is in right now: the one in the URL (/groups/{id}/...)
 * if any, otherwise the last group they opened (active-group cookie).
 * Null when there's none, or it isn't one of `groups` (e.g. another tenant).
 */
export function useCurrentGroup(groups: readonly GroupSummary[], pathname: string): GroupSummary | null {
  const fromCookie = useActiveGroupId();
  const id = groupIdFromPath(pathname) ?? fromCookie;
  return (id && groups.find((g) => g.id === id)) || null;
}
