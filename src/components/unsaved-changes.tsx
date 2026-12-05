"use client";

// "Discard changes?" guard for forms with unsaved input.
//
// A form (or any wrapper) opts in with data-guard="<name>": typing in it
// marks it dirty (inputs with data-guard-ignore, e.g. search boxes, don't)
// (components can also call markDirty() for changes that aren't input
// events). While anything is dirty:
//   - in-app link clicks ask first (capture-phase listener; Next's <Link>
//     skips navigation when the click is defaultPrevented)
//   - the browser Back button asks first (a same-URL sentinel history entry
//     is pushed; popping it keeps the page, then we confirm)
//   - closing or reloading the tab triggers the browser's own prompt
// Dirty state is cleared whenever the URL changes, e.g. after a successful
// save redirects, so a finished form never triggers a false prompt.
import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";

export const DISCARD_PROMPT = "Discard changes?";

type Ctx = { markDirty: (key: string) => void; markClean: (key: string) => void; isDirty: boolean };
const UnsavedContext = createContext<Ctx>({ markDirty: () => {}, markClean: () => {}, isDirty: false });

export function useUnsavedChanges(): Ctx {
  return useContext(UnsavedContext);
}

const SENTINEL = "__chuktaUnsaved";

export function UnsavedChangesProvider({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  // Dirty keys are tied to the path they were dirtied on: a new URL means the
  // form is gone (saved, or the user confirmed leaving), so it reads clean.
  const [dirty, setDirty] = useState<{ path: string; keys: ReadonlySet<string> }>({ path: "", keys: new Set() });
  const isDirty = dirty.path === pathname && dirty.keys.size > 0;
  const dirtyRef = useRef(false);
  const sentinelRef = useRef(false);
  const pathRef = useRef(pathname);

  useEffect(() => {
    dirtyRef.current = isDirty;
  }, [isDirty]);
  useEffect(() => {
    pathRef.current = pathname;
    sentinelRef.current = false;
  }, [pathname]);

  const markDirty = useCallback((key: string) => {
    setDirty((d) => {
      const keys = d.path === pathRef.current ? d.keys : new Set<string>();
      return keys.has(key) && d.path === pathRef.current ? d : { path: pathRef.current, keys: new Set(keys).add(key) };
    });
  }, []);
  const markClean = useCallback((key: string) => {
    setDirty((d) => {
      if (!d.keys.has(key)) return d;
      const keys = new Set(d.keys);
      keys.delete(key);
      return { path: d.path, keys };
    });
  }, []);
  const clearAll = useCallback(() => {
    dirtyRef.current = false;
    setDirty({ path: "", keys: new Set() });
  }, []);

  // Typing in a guarded form marks it dirty.
  useEffect(() => {
    const onInput = (e: Event) => {
      const target = e.target as Element | null;
      if (!target?.closest || target.closest("[data-guard-ignore]")) return;
      const scope = target.closest("[data-guard]");
      if (scope) markDirty(scope.getAttribute("data-guard") || "form");
    };
    document.addEventListener("input", onInput, true);
    document.addEventListener("change", onInput, true);
    return () => {
      document.removeEventListener("input", onInput, true);
      document.removeEventListener("change", onInput, true);
    };
  }, [markDirty]);

  // In-app links.
  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      if (!dirtyRef.current || e.defaultPrevented || e.button !== 0) return;
      if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return; // new tab / window
      const a = (e.target as Element | null)?.closest?.("a[href]") as HTMLAnchorElement | null;
      if (!a || a.target === "_blank" || a.hasAttribute("download")) return;
      const url = new URL(a.href, location.href);
      if (url.origin !== location.origin) return;
      if (url.pathname === location.pathname && url.search === location.search) return; // same page / hash
      if (!window.confirm(DISCARD_PROMPT)) {
        e.preventDefault();
        e.stopPropagation();
      } else {
        clearAll();
      }
    };
    document.addEventListener("click", onClick, true);
    return () => document.removeEventListener("click", onClick, true);
  }, [clearAll]);

  // Back button: keep one same-URL sentinel entry on top while dirty.
  useEffect(() => {
    if (!isDirty || sentinelRef.current) return;
    history.pushState({ [SENTINEL]: true }, "", location.href);
    sentinelRef.current = true;
  }, [isDirty]);

  useEffect(() => {
    const onPop = () => {
      if (!sentinelRef.current) return;
      // We just popped the sentinel and are still on the form.
      sentinelRef.current = false;
      if (!dirtyRef.current) return;
      if (window.confirm(DISCARD_PROMPT)) {
        clearAll();
        history.back();
      } else {
        history.pushState({ [SENTINEL]: true }, "", location.href);
        sentinelRef.current = true;
      }
    };
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, [clearAll]);

  // Tab close / reload.
  useEffect(() => {
    if (!isDirty) return;
    const onUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", onUnload);
    return () => window.removeEventListener("beforeunload", onUnload);
  }, [isDirty]);

  return (
    <UnsavedContext.Provider value={{ markDirty, markClean, isDirty }}>{children}</UnsavedContext.Provider>
  );
}
