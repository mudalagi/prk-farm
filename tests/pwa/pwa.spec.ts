import { test, expect } from "@playwright/test";

// Run with `npm run test:pwa` (see playwright.pwa.config.ts).
// /preview/dashboard is a public demo page that needs no database.
const PAGE = "/preview/dashboard";

test("PWA files load while signed out, with the right headers", async ({ request }) => {
  const manifest = await request.get("/manifest.webmanifest");
  expect(manifest.status()).toBe(200);
  expect(manifest.headers()["content-type"]).toMatch(/^application\/manifest\+json/);
  expect(manifest.headers()["cache-control"]).toBe("no-cache");
  const json = await manifest.json();

  for (const icon of json.icons as { src: string }[]) {
    const res = await request.get(icon.src);
    expect(res.status(), icon.src).toBe(200);
    expect(res.headers()["content-type"]).toBe("image/png");
  }

  const sw = await request.get("/sw.js");
  expect(sw.status()).toBe(200);
  expect(sw.headers()["content-type"]).toMatch(/javascript/);
  expect(sw.headers()["cache-control"]).toBe("no-cache");

  const offline = await request.get("/offline.html");
  expect(offline.status()).toBe(200);
  expect(offline.headers()["cache-control"]).toBe("no-cache");

  for (const p of ["/favicon.svg", "/favicon.ico", "/icons/apple-touch-icon.png"]) {
    const res = await request.get(p, { maxRedirects: 0 });
    expect(res.status(), p).toBe(200);
  }
});

test("head tags are rendered", async ({ page }) => {
  await page.goto(PAGE);
  const head = page.locator("head");
  await expect(head.locator('link[rel="manifest"][href="/manifest.webmanifest"]')).toHaveCount(1);
  await expect(head.locator('link[rel="icon"][href="/favicon.svg"][type="image/svg+xml"]')).toHaveCount(1);
  await expect(head.locator('link[rel="icon"][href="/favicon.ico"][sizes="32x32"]')).toHaveCount(1);
  await expect(head.locator('link[rel="apple-touch-icon"][href="/icons/apple-touch-icon.png"]')).toHaveCount(1);
  await expect(head.locator('meta[name="theme-color"][media="(prefers-color-scheme: light)"]')).toHaveCount(1);
  await expect(head.locator('meta[name="theme-color"][media="(prefers-color-scheme: dark)"]')).toHaveCount(1);
  await expect(head.locator('meta[name="mobile-web-app-capable"][content="yes"]')).toHaveCount(1);
  await expect(head.locator('meta[name="apple-mobile-web-app-capable"][content="yes"]')).toHaveCount(1);
  await expect(head.locator('meta[name="apple-mobile-web-app-title"][content="Chukta"]')).toHaveCount(1);
  await expect(head.locator('meta[name="apple-mobile-web-app-status-bar-style"]')).toHaveCount(1);
  await expect(head.locator('meta[name="viewport"]')).toHaveAttribute("content", /viewport-fit=cover/);
});

test("service worker registers, caches only static files, and serves the offline page", async ({ page, context }) => {
  await page.goto(PAGE);

  const scope = await page.evaluate(async () => (await navigator.serviceWorker.ready).scope);
  expect(scope).toBe(new URL("/", page.url()).href);

  // Reload so this page's assets go through the now-active worker.
  await page.reload();
  await page.waitForLoadState("networkidle");

  const cached = await page.evaluate(async () => {
    const out: string[] = [];
    for (const name of await caches.keys()) {
      for (const req of await (await caches.open(name)).keys()) out.push(new URL(req.url).pathname);
    }
    return { names: await caches.keys(), paths: out };
  });

  expect(cached.names).toHaveLength(1);
  expect(cached.names[0]).toMatch(/^chukta-static-/);
  expect(cached.paths).toContain("/offline.html");
  expect(cached.paths.some((p) => p.startsWith("/_next/static/"))).toBe(true);
  for (const p of cached.paths) {
    expect(p, `unexpected cache entry ${p}`).toMatch(
      /^(\/_next\/static\/.+|\/icons\/[\w-]+\.png|\/favicon\.svg|\/offline\.html)$/,
    );
  }
  expect(cached.paths).not.toContain(PAGE);

  await context.setOffline(true);
  await page.goto("/groups");
  await expect(page.getByRole("heading", { name: "You're offline" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Try again" })).toBeVisible();
  await context.setOffline(false);
});
