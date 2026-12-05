"use client";

import { useEffect } from "react";

const LAST_ONLINE_KEY = "chukta-last-online";

// Registers /sw.js (see public/sw.js and docs/pwa.md).
//
// Production builds only: in `next dev`, /_next/static file names aren't
// content-hashed, so a cache-first worker would serve stale code. Any worker
// left over from an earlier dev session is unregistered instead.
export function PwaRegister() {
  useEffect(() => {
    // A timestamp only, shown on the offline page as "Last opened …".
    try {
      localStorage.setItem(LAST_ONLINE_KEY, String(Date.now()));
    } catch {}

    if (!("serviceWorker" in navigator) || !window.isSecureContext) return;

    if (process.env.NODE_ENV !== "production") {
      navigator.serviceWorker
        .getRegistrations()
        .then((regs) => regs.forEach((r) => r.unregister()))
        .catch(() => {});
      return;
    }

    const register = () => {
      navigator.serviceWorker.register("/sw.js", { scope: "/" }).catch(() => {
        // Best-effort: the app works the same without it.
      });
    };

    if (document.readyState === "complete") {
      register();
    } else {
      window.addEventListener("load", register, { once: true });
      return () => window.removeEventListener("load", register);
    }
  }, []);

  return null;
}
