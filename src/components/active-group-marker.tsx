"use client";

import { useEffect } from "react";
import { ACTIVE_GROUP_COOKIE } from "@/lib/workflow";

// Records the group the user is working in (lib/workflow.ts). Rendered on
// a group's page and its workflow screens, so the active group always
// follows the URL, including after a reload.
export function ActiveGroupMarker({ groupId }: { groupId: string }) {
  useEffect(() => {
    document.cookie = `${ACTIVE_GROUP_COOKIE}=${encodeURIComponent(groupId)}; path=/; max-age=2592000; samesite=lax`;
  }, [groupId]);
  return null;
}
