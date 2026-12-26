import { defineConfig, devices } from "@playwright/test";
import { TEST_DATABASE_URL } from "./tests/helpers/test-database";

const PORT = 3100;

// Server tes dan tes sendiri memakai database tes, tidak pernah database kerja.
process.env.DATABASE_URL = TEST_DATABASE_URL;
// Foto yang diupload ke server tes masuk folder terpisah, tidak pernah ke folder foto asli.
const UPLOAD_DIR = "storage/test-uploads/e2e";
process.env.UPLOAD_DIR = UPLOAD_DIR;

export default defineConfig({
  testDir: "tests/e2e",
  globalSetup: "./tests/e2e/global-setup.ts",
  // Satu database dipakai bersama dan tes mengubah akun, jadi dijalankan berurutan.
  workers: 1,
  fullyParallel: false,
  expect: { timeout: 10_000 },
  use: { baseURL: `http://127.0.0.1:${PORT}` },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  webServer: {
    // Build produksi: tanpa kompilasi saat jalan dan tanpa muat ulang otomatis milik server dev.
    // server.mjs = server produksi yang dipakai jalankan.bat (IP klien dari soket, bukan dari header).
    command: `npm run build && node server.mjs -p ${PORT} -H 127.0.0.1`,
    url: `http://127.0.0.1:${PORT}/login`,
    // Jangan memakai server lain yang mungkin terhubung ke database kerja.
    reuseExistingServer: false,
    timeout: 300_000,
    // LARAVEL_APP_KEY di sini kunci uji palsu (bukan APP_KEY asli), untuk menguji link invoice lama bertanda tangan.
    env: {
      DATABASE_URL: TEST_DATABASE_URL,
      NEXT_TELEMETRY_DISABLED: "1",
      UPLOAD_DIR,
      LARAVEL_APP_KEY: "base64:dGVzdC1rdW5jaS1wYWxzdS11bnR1ay11amktc2FqYQ==",
    },
  },
});
