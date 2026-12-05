"use client";

import { useSyncExternalStore } from "react";
import { ACTIVE_GROUP_COOKIE, logExpenseHref } from "@/lib/workflow";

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
