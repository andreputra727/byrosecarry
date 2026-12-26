// Dipakai jalankan.bat: perlu `npm run build` lagi atau tidak?
// Keluar 0 bila hasil build (.next/BUILD_ID) lebih baru dari semua kode, 1 bila belum ada atau sudah usang.
import { existsSync, readdirSync, statSync } from "node:fs";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "..");
const buildId = path.join(root, ".next", "BUILD_ID");

const SOURCES = ["src", "public", "prisma/schema.prisma", "next.config.ts", "package-lock.json", "tsconfig.json"];
const SKIP = new Set(["generated", "node_modules"]);

function newest(target) {
  if (!existsSync(target)) return 0;
  const stat = statSync(target);
  if (!stat.isDirectory()) return stat.mtimeMs;
  let latest = 0;
  for (const entry of readdirSync(target)) {
    if (SKIP.has(entry)) continue;
    latest = Math.max(latest, newest(path.join(target, entry)));
  }
  return latest;
}

if (!existsSync(buildId)) {
  console.log("Build    : belum ada hasil build");
  process.exit(1);
}
const built = statSync(buildId).mtimeMs;
const changed = Math.max(...SOURCES.map((source) => newest(path.join(root, source))));
if (changed > built) {
  console.log("Build    : kode lebih baru dari hasil build");
  process.exit(1);
}
process.exit(0);
