import "@testing-library/jest-dom/vitest";
import { cleanup } from "@testing-library/react";
import { afterEach } from "vitest";

const database = new URL(process.env.DATABASE_URL ?? "").pathname.slice(1);
if (!database.endsWith("_test")) {
  throw new Error(`Tes dibatalkan: database "${database}" bukan database tes`);
}

afterEach(cleanup);
