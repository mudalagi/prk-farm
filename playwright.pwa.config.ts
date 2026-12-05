import { defineConfig, devices } from "@playwright/test";

// Real-browser PWA check: `npm run test:pwa`.
//
// The service worker only registers in production builds, so this builds the
// app into .next-pwa/ (leaving your normal .next/ alone) and runs `next start`
// on port 3100. Supabase points at an unused local address: the test only
// visits pages that don't need a database, and it must never touch the
// hosted project.
const PORT = 3100;

export default defineConfig({
  testDir: "./tests/pwa",
  reporter: "list",
  use: {
    ...devices["Desktop Chrome"],
    baseURL: `http://localhost:${PORT}`,
  },
  webServer: {
    command: `npx next build && npx next start -p ${PORT}`,
    url: `http://localhost:${PORT}/manifest.webmanifest`,
    reuseExistingServer: false,
    timeout: 5 * 60 * 1000,
    env: {
      NEXT_DIST_DIR: ".next-pwa",
      NEXT_PUBLIC_SUPABASE_URL: "http://127.0.0.1:59999",
      NEXT_PUBLIC_SUPABASE_ANON_KEY: "pwa-test-anon-key",
      SUPABASE_SERVICE_ROLE_KEY: "pwa-test-service-key",
    },
  },
});
