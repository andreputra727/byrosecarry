import { defineConfig, devices } from "@playwright/test";

// Uji performa (SPEC § 11.6), terpisah dari suite biasa. Database HARUS jastip_china_next_perf yang sudah diisi
// tests/perf/seed-perf.ts. Build produksi harus sudah ada (npm run build).
//   $env:PERF_PASSWORD="..."; npx playwright test -c playwright.perf.config.ts
const PORT = 3200;
const PERF_DATABASE_URL = "mysql://root@127.0.0.1:3306/jastip_china_next_perf";
process.env.DATABASE_URL = PERF_DATABASE_URL;

export default defineConfig({
  testDir: "tests/perf",
  workers: 1,
  timeout: 600_000,
  reporter: "line",
  use: { baseURL: `http://127.0.0.1:${PORT}` },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  webServer: {
    command: `node server.mjs -p ${PORT} -H 127.0.0.1`,
    url: `http://127.0.0.1:${PORT}/login`,
    reuseExistingServer: false,
    timeout: 120_000,
    env: { DATABASE_URL: PERF_DATABASE_URL, NEXT_TELEMETRY_DISABLED: "1", UPLOAD_DIR: "storage/test-uploads/perf" },
  },
});
