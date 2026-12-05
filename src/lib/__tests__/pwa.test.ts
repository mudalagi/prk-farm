// @vitest-environment node
import { describe, expect, it, vi, beforeEach } from "vitest";
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import path from "node:path";
import vm from "node:vm";
import sharp from "sharp";

// PWA checks: manifest + icons, <head> metadata, service worker behaviour,
// offline page, response headers, and reachability while signed out.

const ROOT = path.resolve(__dirname, "../../..");
const PUBLIC = path.join(ROOT, "public");
const pub = (p: string) => path.join(PUBLIC, p.replace(/^\//, ""));
const read = (p: string) => readFileSync(path.join(ROOT, p), "utf8");

// ---------------------------------------------------------------------------
// Manifest and icons
// ---------------------------------------------------------------------------

type ManifestIcon = { src: string; sizes: string; type: string; purpose?: string };
const manifest = JSON.parse(read("public/manifest.webmanifest")) as {
  id: string; name: string; short_name: string; description: string;
  start_url: string; scope: string; display: string;
  background_color: string; theme_color: string;
  icons: ManifestIcon[];
  shortcuts?: { url: string; icons?: ManifestIcon[] }[];
};

describe("manifest.webmanifest", () => {
  it("has the required fields", () => {
    for (const key of ["id", "name", "short_name", "description", "start_url", "scope", "display", "background_color", "theme_color"] as const) {
      expect(manifest[key], key).toBeTruthy();
    }
    expect(manifest.short_name.length).toBeLessThanOrEqual(12);
    expect(manifest.scope).toBe("/");
    expect(manifest.start_url.startsWith("/")).toBe(true);
    expect(manifest.display).toBe("standalone");
    expect(manifest.background_color).toMatch(/^#[0-9a-f]{6}$/i);
    expect(manifest.theme_color).toMatch(/^#[0-9a-f]{6}$/i);
  });

  it("lists the 192/512 'any' icons and a 512 maskable icon", () => {
    const has = (sizes: string, purpose: string) =>
      manifest.icons.some((i) => i.sizes === sizes && (i.purpose ?? "any").split(" ").includes(purpose));
    expect(has("192x192", "any")).toBe(true);
    expect(has("512x512", "any")).toBe(true);
    expect(has("512x512", "maskable")).toBe(true);
  });

  it("every icon it references exists with the stated size", async () => {
    const all = [...manifest.icons, ...(manifest.shortcuts ?? []).flatMap((s) => s.icons ?? [])];
    for (const icon of all) {
      expect(existsSync(pub(icon.src)), icon.src).toBe(true);
      const meta = await sharp(pub(icon.src)).metadata();
      expect(`${meta.width}x${meta.height}`, icon.src).toBe(icon.sizes);
      expect(icon.type).toBe("image/png");
    }
  });

  it("start_url and shortcuts point at real pages", () => {
    const routeExists = (url: string) => {
      const seg = url.split("?")[0].replace(/^\//, "");
      const candidates = [
        path.join(ROOT, "src/app", seg, "page.tsx"),
        path.join(ROOT, "src/app/(protected)", seg, "page.tsx"),
      ];
      return candidates.some(existsSync);
    };
    expect(routeExists(manifest.start_url)).toBe(true);
    for (const s of manifest.shortcuts ?? []) expect(routeExists(s.url), s.url).toBe(true);
  });
});

describe("generated icons", () => {
  it("favicon.svg is the icon source", () => {
    expect(read("public/favicon.svg")).toBe(read("assets/icon.svg"));
  });

  it("favicon.ico is a 32x32 icon", () => {
    const ico = readFileSync(pub("favicon.ico"));
    expect(ico.readUInt16LE(2)).toBe(1); // type: icon
    expect(ico.readUInt16LE(4)).toBeGreaterThanOrEqual(1);
    expect(ico.readUInt8(6)).toBe(32);
    expect(ico.readUInt8(7)).toBe(32);
  });

  it("apple-touch-icon is 180x180 and fully opaque", async () => {
    const meta = await sharp(pub("icons/apple-touch-icon.png")).metadata();
    expect([meta.width, meta.height]).toEqual([180, 180]);
    expect(meta.hasAlpha).toBe(false);
  });

  it("maskable icon is opaque, full-bleed, with artwork inside the 80% safe zone", async () => {
    const { data, info } = await sharp(pub("icons/icon-maskable-512.png"))
      .removeAlpha().raw().toBuffer({ resolveWithObject: true });
    const meta = await sharp(pub("icons/icon-maskable-512.png")).metadata();
    expect(meta.hasAlpha).toBe(false);

    const px = (x: number, y: number) => {
      const i = (y * info.width + x) * info.channels;
      return [data[i], data[i + 1], data[i + 2]];
    };
    const bg = px(0, 0);
    // All four corners are the background colour (full bleed).
    for (const [x, y] of [[0, 0], [511, 0], [0, 511], [511, 511]]) expect(px(x, y)).toEqual(bg);

    // Nothing but background outside the safe-zone circle (radius 40%).
    const c = info.width / 2, r = info.width * 0.4;
    let stray = 0;
    for (let y = 0; y < info.height; y++) {
      for (let x = 0; x < info.width; x++) {
        if (Math.hypot(x + 0.5 - c, y + 0.5 - c) <= r) continue;
        const p = px(x, y);
        if (p.some((v, k) => Math.abs(v - bg[k]) > 8)) stray++;
      }
    }
    expect(stray).toBe(0);
  });
});

// ---------------------------------------------------------------------------
// <head> metadata (root layout wraps every page, including /login)
// ---------------------------------------------------------------------------

vi.mock("next/font/google", () => {
  const font = () => ({ variable: "font" });
  return { Geist: font, Geist_Mono: font, Instrument_Serif: font };
});
vi.mock("@/components/pwa-register", () => ({ PwaRegister: () => null }));
vi.mock("@/components/pwa-install-banner", () => ({ PwaInstallBanner: () => null }));

describe("root layout head tags", () => {
  it("declares manifest, icons, Apple and theme-color tags", async () => {
    const { metadata, viewport } = await import("@/app/layout");
    expect(metadata.manifest).toBe("/manifest.webmanifest");

    const icons = metadata.icons as { icon: { url: string; type?: string; sizes?: string }[]; apple: { url: string }[] };
    expect(icons.icon).toContainEqual({ url: "/favicon.svg", type: "image/svg+xml" });
    expect(icons.icon).toContainEqual({ url: "/favicon.ico", sizes: "32x32" });
    expect(icons.apple[0].url).toBe("/icons/apple-touch-icon.png");
    for (const i of [...icons.icon, ...icons.apple]) expect(existsSync(pub(i.url)), i.url).toBe(true);

    // appleWebApp → mobile-web-app-capable, apple-mobile-web-app-title, -status-bar-style
    const apple = metadata.appleWebApp as { capable: boolean; title: string; statusBarStyle: string };
    expect(apple.capable).toBe(true);
    expect(apple.title).toBe(manifest.short_name);
    expect(apple.statusBarStyle).toBeTruthy();
    expect((metadata.other as Record<string, string>)["apple-mobile-web-app-capable"]).toBe("yes");

    expect(viewport.width).toBe("device-width");
    expect(viewport.viewportFit).toBe("cover");
    const theme = viewport.themeColor as { media: string; color: string }[];
    expect(theme.map((t) => t.media).sort()).toEqual([
      "(prefers-color-scheme: dark)",
      "(prefers-color-scheme: light)",
    ]);
  });

  it("no nested layout overrides the PWA metadata", () => {
    const layouts: string[] = [];
    const walk = (dir: string) => {
      for (const name of readdirSync(dir)) {
        const p = path.join(dir, name);
        if (statSync(p).isDirectory()) walk(p);
        else if (name === "layout.tsx" && dir !== path.join(ROOT, "src/app")) layouts.push(p);
      }
    };
    walk(path.join(ROOT, "src/app"));
    expect(layouts.length).toBeGreaterThan(0);
    for (const file of layouts) {
      const src = readFileSync(file, "utf8");
      expect(src, file).not.toMatch(/\b(manifest|icons|appleWebApp|themeColor)\s*:/);
    }
  });
});

// ---------------------------------------------------------------------------
// Service worker — run public/sw.js in a sandbox with fake caches and fetch
// ---------------------------------------------------------------------------

const ORIGIN = "https://farm.example";
type FakeReq = { url: string; method: string; mode: string };
type Handler = (event: unknown) => void;

function loadServiceWorker(fetchImpl: (req: FakeReq) => Promise<unknown>) {
  const listeners: Record<string, Handler> = {};
  const store = new Map<string, Map<string, unknown>>();
  const puts: string[] = [];
  const key = (r: string | FakeReq) => new URL(typeof r === "string" ? r : r.url, ORIGIN).href;

  const openSync = (name: string) => {
    if (!store.has(name)) store.set(name, new Map());
    const m = store.get(name)!;
    return {
      addAll: async (reqs: FakeReq[]) => { for (const r of reqs) m.set(key(r), { precached: key(r) }); },
      match: async (r: FakeReq) => m.get(key(r)),
      put: async (r: FakeReq, res: unknown) => { puts.push(key(r)); m.set(key(r), res); },
      keys: async () => [...m.keys()].map((url) => ({ url })),
      delete: async (r: FakeReq) => m.delete(key(r)),
    };
  };
  const caches = {
    open: async (name: string) => openSync(name),
    keys: async () => [...store.keys()],
    delete: async (name: string) => store.delete(name),
    match: async (r: FakeReq | string) => {
      for (const m of store.values()) if (m.has(key(r))) return m.get(key(r));
      return undefined;
    },
  };
  class SwRequest {
    url: string; method = "GET"; mode = "cors";
    constructor(input: string) { this.url = new URL(input, ORIGIN).href; }
  }
  const self = {
    location: new URL(`${ORIGIN}/sw.js`),
    addEventListener: (type: string, fn: Handler) => { listeners[type] = fn; },
    skipWaiting: vi.fn(async () => {}),
    clients: { claim: vi.fn(async () => {}) },
  };
  const source = read("public/sw.js");
  vm.runInNewContext(source, {
    self, caches, fetch: vi.fn(fetchImpl), Request: SwRequest, Response, URL, console,
  });

  async function lifecycle(type: "install" | "activate") {
    const waits: Promise<unknown>[] = [];
    listeners[type]({ waitUntil: (p: Promise<unknown>) => waits.push(p) });
    await Promise.all(waits);
  }
  async function request(pathOrUrl: string, init: Partial<FakeReq> = {}) {
    const req: FakeReq = { url: new URL(pathOrUrl, ORIGIN).href, method: "GET", mode: "cors", ...init };
    let responded: Promise<unknown> | null = null;
    listeners.fetch({ request: req, respondWith: (p: Promise<unknown>) => { responded = p; } });
    return { handled: responded !== null, response: responded ? await responded : undefined };
  }
  return { source, store, puts, self, caches, lifecycle, request };
}

const okResponse = (body: string) => ({ ok: true, type: "basic", body, clone() { return this; } });

describe("service worker (public/sw.js)", () => {
  let sw: ReturnType<typeof loadServiceWorker>;
  let network: "up" | "down";

  beforeEach(async () => {
    network = "up";
    sw = loadServiceWorker(async (req) => {
      if (network === "down") throw new TypeError("Failed to fetch");
      return okResponse(`network:${new URL(req.url).pathname}`);
    });
    await sw.lifecycle("install");
  });

  it("has a VERSION constant used in the cache name", () => {
    expect(sw.source).toMatch(/const VERSION = "[^"]+";/);
    expect(sw.source).toMatch(/STATIC_CACHE = `\$\{CACHE_PREFIX\}static-\$\{VERSION\}`/);
  });

  it("precaches the offline page and icons, all of which exist", () => {
    const [cacheName] = [...sw.store.keys()];
    const urls = [...sw.store.get(cacheName)!.keys()].map((u) => new URL(u).pathname);
    expect(urls).toContain("/offline.html");
    for (const u of urls) expect(existsSync(pub(u)), u).toBe(true);
    // Only the offline page may be HTML; never the app's own pages.
    expect(urls.filter((u) => !/\.(png|svg|ico)$/.test(u))).toEqual(["/offline.html"]);
    expect(sw.self.skipWaiting).toHaveBeenCalled();
  });

  it("serves navigations from the network and never stores them", async () => {
    const { handled, response } = await sw.request("/groups/123", { mode: "navigate" });
    expect(handled).toBe(true);
    expect(response).toMatchObject({ body: "network:/groups/123" });
    expect(sw.puts).toEqual([]);
  });

  it("shows the cached offline page when a navigation fails", async () => {
    network = "down";
    const { response } = await sw.request("/", { mode: "navigate" });
    expect(response).toEqual({ precached: `${ORIGIN}/offline.html` });
  });

  it.each([
    "/api/groups/1/export",
    "/auth/callback?code=x",
    "/groups/123?_rsc=abc",
    "/_next/image?url=%2Fx.png&w=64",
    "/balances",
    "/manifest.webmanifest",
    "/sw.js",
  ])("leaves %s to the browser (not cached, not intercepted)", async (p) => {
    const { handled } = await sw.request(p);
    expect(handled).toBe(false);
    expect(sw.puts).toEqual([]);
  });

  it("ignores non-GET and cross-origin requests", async () => {
    expect((await sw.request("/_next/static/chunks/a.js", { method: "POST" })).handled).toBe(false);
    expect((await sw.request("https://abc.supabase.co/rest/v1/expenses")).handled).toBe(false);
  });

  it("caches hashed build assets cache-first", async () => {
    const first = await sw.request("/_next/static/chunks/app-abc123.js");
    expect(first.handled).toBe(true);
    expect(sw.puts).toEqual([`${ORIGIN}/_next/static/chunks/app-abc123.js`]);
    network = "down";
    const second = await sw.request("/_next/static/chunks/app-abc123.js");
    expect(second.response).toMatchObject({ body: "network:/_next/static/chunks/app-abc123.js" });
  });

  it("does not store failed or opaque asset responses", async () => {
    const failing = loadServiceWorker(async () => ({ ok: false, type: "basic", clone() { return this; } }));
    await failing.request("/_next/static/chunks/missing.js");
    expect(failing.puts).toEqual([]);
  });

  it("on activate deletes older Chukta caches (incl. chukta-v1) and claims clients", async () => {
    await sw.caches.open("chukta-v1");
    await sw.caches.open("chukta-static-old");
    await sw.caches.open("some-other-app");
    await sw.lifecycle("activate");
    const names = [...sw.store.keys()];
    expect(names).not.toContain("chukta-v1");
    expect(names).not.toContain("chukta-static-old");
    expect(names).toContain("some-other-app");
    expect(names.filter((n) => n.startsWith("chukta-static-"))).toHaveLength(1);
    expect(sw.self.clients.claim).toHaveBeenCalled();
  });
});

// ---------------------------------------------------------------------------
// Offline page
// ---------------------------------------------------------------------------

describe("offline.html", () => {
  const html = read("public/offline.html");

  it("is self-contained (no external requests)", () => {
    expect(html).not.toMatch(/\b(src|href)\s*=\s*["']?(https?:)?\/\//i);
    expect(html).not.toMatch(/\b(src|href)\s*=\s*["']\/(?!\/)/i); // no same-origin files either
    expect(html).not.toMatch(/<link[^>]+rel=["']?stylesheet/i);
    expect(html).not.toMatch(/@import|url\(/i);
  });

  it("names the app, offers Try again, and says nothing is stored", () => {
    expect(html).toContain("Chukta");
    expect(html).toMatch(/Try again/);
    expect(html).toMatch(/Nothing from your farm's data is stored on this device/);
    expect(html).toMatch(/prefers-color-scheme: dark/);
  });
});

// ---------------------------------------------------------------------------
// Response headers
// ---------------------------------------------------------------------------

describe("next.config headers", () => {
  it("serves sw.js, the manifest and the offline page with no-cache and the right types", async () => {
    const { default: config } = await import("../../../next.config");
    const rules = await config.headers!();
    const headersFor = (source: string) =>
      Object.fromEntries((rules.find((r) => r.source === source)?.headers ?? []).map((h) => [h.key, h.value]));

    for (const p of ["/sw.js", "/manifest.webmanifest", "/offline.html"]) {
      expect(headersFor(p)["Cache-Control"], p).toBe("no-cache");
    }
    expect(headersFor("/manifest.webmanifest")["Content-Type"]).toMatch(/^application\/manifest\+json/);
    expect(headersFor("/sw.js")["Content-Type"]).toMatch(/^application\/javascript/);
  });
});

// ---------------------------------------------------------------------------
// Reachable while signed out
// ---------------------------------------------------------------------------

vi.mock("@supabase/ssr", () => ({
  createServerClient: () => ({
    auth: { getUser: async () => ({ data: { user: null } }) },
    rpc: async () => ({ data: null }),
  }),
}));

const PWA_PATHS = [
  "/sw.js",
  "/manifest.webmanifest",
  "/offline.html",
  "/favicon.svg",
  "/favicon.ico",
  "/icons/icon-192.png",
  "/icons/icon-512.png",
  "/icons/icon-maskable-512.png",
  "/icons/apple-touch-icon.png",
];

describe("signed-out access", () => {
  it("the middleware matcher skips every PWA file but still covers app pages", async () => {
    const { config } = await import("@/middleware");
    const matcher = new RegExp(`^${config.matcher[0]}$`);
    for (const p of PWA_PATHS) expect(matcher.test(p), p).toBe(false);
    for (const p of ["/", "/groups", "/balances", "/api/groups/1/export"]) expect(matcher.test(p), p).toBe(true);
  });

  it("even if the middleware runs, it doesn't redirect PWA files to /login", async () => {
    process.env.NEXT_PUBLIC_SUPABASE_URL = "http://127.0.0.1:54321";
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "anon";
    const { NextRequest } = await import("next/server");
    const { updateSession } = await import("@/lib/supabase/middleware");

    for (const p of PWA_PATHS) {
      const res = await updateSession(new NextRequest(`${ORIGIN}${p}`));
      expect(res.headers.get("location"), p).toBeNull();
    }
    // Sanity: a private page still bounces to /login.
    const priv = await updateSession(new NextRequest(`${ORIGIN}/groups`));
    expect(priv.headers.get("location")).toMatch(/\/login$/);
  });
});
