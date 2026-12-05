import type { NextConfig } from "next";

// Revalidate on every request so a new service worker / manifest / offline
// page is picked up right after a deploy. (/_next/static/* is content-hashed
// and Next already serves it with a one-year immutable Cache-Control.)
const NO_CACHE = { key: "Cache-Control", value: "no-cache" };

const nextConfig: NextConfig = {
  // Lets the PWA browser test build into its own folder (playwright.pwa.config.ts)
  // without overwriting your normal .next build.
  distDir: process.env.NEXT_DIST_DIR || ".next",
  // `next dev` only serves its scripts to localhost. To open the dev server
  // from another address (e.g. http://192.168.x.x:3000 to test on a phone),
  // list it in DEV_ALLOWED_ORIGINS (comma-separated). Without this, pages
  // render but no client JS runs, so buttons do nothing. No effect in production.
  allowedDevOrigins: (process.env.DEV_ALLOWED_ORIGINS ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean),
  experimental: {
    viewTransition: true,
  },
  async headers() {
    return [
      {
        source: "/sw.js",
        headers: [
          NO_CACHE,
          { key: "Content-Type", value: "application/javascript; charset=utf-8" },
          { key: "Service-Worker-Allowed", value: "/" },
        ],
      },
      {
        source: "/manifest.webmanifest",
        headers: [NO_CACHE, { key: "Content-Type", value: "application/manifest+json; charset=utf-8" }],
      },
      {
        source: "/offline.html",
        headers: [NO_CACHE],
      },
      {
        // Icons aren't content-hashed; cache for a day, then revalidate.
        source: "/icons/:file*",
        headers: [{ key: "Cache-Control", value: "public, max-age=86400, must-revalidate" }],
      },
    ];
  },
};

export default nextConfig;
