# Installable app (PWA)

Chukta can be installed from the browser ("Install app" on desktop Chrome/Edge and Android, "Add to Home Screen" on iPhone). It opens in its own window with the Chukta icon. With no connection it shows a simple offline page. **Nothing from anyone's ledger is ever stored on the device.**

## The pieces

| File | What it does |
|---|---|
| `assets/icon.svg` | The one icon source. Every icon file is generated from it. |
| `scripts/generate-icons.mjs` | Builds the favicons and PNG icons (`npm run icons`). |
| `public/manifest.webmanifest` | Name, colours, start page and icons for installation. |
| `public/sw.js` | The service worker (offline page plus caching of static files). |
| `public/offline.html` | Shown when a page can't load. Fully self-contained. |
| `src/app/layout.tsx` | `metadata` / `viewport` emit the manifest, icon, theme-color and Apple tags on every page. |
| `src/components/pwa-register.tsx` | Registers the service worker after page load (production builds, secure contexts only). |

The manifest, icons, `sw.js` and `offline.html` must load **without signing in**, or installation silently fails. They are excluded from the middleware matcher in `src/middleware.ts` and listed as public paths in `src/lib/supabase/middleware.ts`.

## What is and isn't cached

The service worker caches only files that are identical for every user:

- **Precached on install:** `offline.html`, `favicon.svg` and the PNG icons.
- **Cached on first use, cache-first:** `/_next/static/*` build assets. Their file names are content-hashed, so a deploy produces new names rather than changing old files. The cache is capped at 200 entries.

It never caches HTML pages, React Server Component payloads, `/api/*`, `/auth/*`, exports and downloads, `/_next/image`, Supabase calls or any other cross-origin request, or any non-GET request.

**Page loads always go to the network.** If the network fails, the offline page is shown instead, and the page is never stored. Any request the worker doesn't recognise is left to the browser.

Before December 2026 an older worker (cache `chukta-v1`) stored a copy of the signed-in home page. The current worker deletes every older `chukta-*` cache when it activates.

## ⚠️ Bump `VERSION` whenever `sw.js` changes

`public/sw.js` has `const VERSION = "…"`, and the cache name is built from it. **Change it every time you edit `sw.js`**, or when you change a precached file such as an icon or `offline.html`. Use the date plus a counter, e.g. `2026-12-05.2`.

A new VERSION gives a new cache. On activate, the worker deletes the old caches and takes over open tabs (`skipWaiting` + `clients.claim`). `sw.js`, the manifest and `offline.html` are served with `Cache-Control: no-cache` (see `next.config.ts`), so browsers pick up a new worker right after a deploy.

## Changing the icon

1. Edit `assets/icon.svg`. Keep the `viewBox="0 0 160 160"` and the background `<circle … fill="#rrggbb">`. That fill becomes the full-bleed background of the maskable and Apple icons.
2. If the artwork now reaches further from the centre, update `ART_EXTENT` in `scripts/generate-icons.mjs`.
3. Run `npm run icons`. Never hand-edit the PNGs.
4. Bump `VERSION` in `public/sw.js`, because the icons are precached.
5. Run `npm test`. The PWA tests check sizes and opacity, and that the maskable artwork stays inside the 80% safe zone.

## Tests

- `npm test`: `src/lib/__tests__/pwa.test.ts` checks the manifest fields and icon files, the head metadata, the service worker's behaviour (it runs `sw.js` in a sandbox), that the offline page is self-contained, the response headers, and access while signed out.
- `npm run test:pwa`: a real browser against a production build, run on port 3100 and built into `.next-pwa/`. It checks that the worker registers, that only static files end up in Cache Storage, and that the offline page appears when offline. It needs no database. Afterwards, `next build` will have pointed `next-env.d.ts` at `.next-pwa/`. Don't commit that change; `npm run dev` switches it back.

## Manual checks after a deploy

These can't be automated.

1. **Chrome DevTools → Application → Manifest:** no errors, the icons preview correctly, and it reports the app as installable. Under *Service workers*, `sw.js` is activated with scope `/`.
2. **Lighthouse:** run the installability / PWA checks.
3. **Android (Chrome):** menu → *Install app*. Check the icon on the home screen and in the launcher: not cropped, and no white ring. It should open in its own window.
4. **iPhone (Safari):** Share → *Add to Home Screen*. The name should read "Chukta" and the icon should be green with no black border. Open it and check that the status bar area and the bottom tab bar clear the notch and home indicator.
5. **Offline:** in the installed app, turn on airplane mode and open or reload a page. You should see "You're offline" and a working *Try again* button.
6. **Desktop Chrome/Edge:** click the install icon in the address bar. The window title bar uses the theme colour.

HTTPS is required in production. `localhost` counts as secure for development. Note that the worker is not registered under `next dev`: dev asset names aren't hashed, and caching them would serve stale code. Use `npm run build && npm start` to try it locally.
