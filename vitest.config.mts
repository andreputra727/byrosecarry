import path from "node:path";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";

// Tes tidak boleh menyentuh database kerja.
const TEST_DATABASE_URL = "mysql://root@127.0.0.1:3306/jastip_china_next_test";

const alias = {
  "@": path.resolve(import.meta.dirname, "src"),
  // Di luar Next, "server-only" melempar error; di tes cukup modul kosong.
  "server-only": path.resolve(import.meta.dirname, "tests/helpers/empty.ts"),
};

export default defineConfig({
  plugins: [react()],
  resolve: { alias },
  test: {
    // Foto tes ditulis ke folder terpisah, tidak pernah ke folder foto asli.
    env: { DATABASE_URL: TEST_DATABASE_URL, UPLOAD_DIR: "storage/test-uploads/vitest" },
    projects: [
      {
        extends: true,
        test: {
          name: "unit",
          environment: "jsdom",
          include: ["tests/unit/**/*.test.{ts,tsx}"],
          setupFiles: ["tests/setup.ts"],
        },
      },
      {
        extends: true,
        test: {
          name: "server",
          environment: "node",
          include: ["tests/server/**/*.test.ts"],
          globalSetup: ["tests/server/global-setup.ts"],
          setupFiles: ["tests/server/setup.ts"],
          // Satu database dipakai bersama, jadi berkas tes dijalankan berurutan.
          fileParallelism: false,
          testTimeout: 30_000,
          hookTimeout: 60_000,
        },
      },
    ],
  },
});
