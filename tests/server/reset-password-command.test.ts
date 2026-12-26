import { spawnSync } from "node:child_process";
import { describe, expect, it } from "vitest";
import { prisma } from "@/lib/db";
import { verifyPassword } from "@/lib/password";
import { createUser, passwordHashOf } from "../helpers/factories";

function runReset(email: string | null, input: string) {
  const args = ["node_modules/tsx/dist/cli.mjs", "scripts/reset-password.ts", ...(email === null ? [] : [email])];
  return spawnSync(process.execPath, args, { input, encoding: "utf8", env: { ...process.env } });
}

describe("Perintah reset password (SPEC § 9.1)", () => {
  it("mengganti password tanpa mengubah role dan status akun", async () => {
    const admin = await createUser({ role: "admin", email: "admin@jastip.test" });

    const result = runReset("admin@jastip.test", "password-terminal\npassword-terminal\n");

    expect(result.status).toBe(0);
    expect(result.stdout).toContain("Password admin@jastip.test berhasil direset.");
    expect(result.stdout + result.stderr).not.toContain("password-terminal");
    expect(await verifyPassword({ hash: (await passwordHashOf(admin.id))!, password: "password-terminal" })).toBe(true);
    expect(await prisma.user.findUniqueOrThrow({ where: { id: admin.id } })).toMatchObject({ role: "admin", isActive: true });
  });

  it("email tidak ditemukan: keluar dengan kode gagal tanpa mengubah apa pun", async () => {
    const result = runReset("tidak-ada@jastip.test", "password-terminal\npassword-terminal\n");

    expect(result.status).toBe(1);
    expect(result.stderr).toContain("tidak ditemukan");
  });

  it("menolak password pendek atau tidak cocok", async () => {
    const user = await createUser({ email: "tim@jastip.test" });
    const before = await passwordHashOf(user.id);

    expect(runReset("tim@jastip.test", "pendek\npendek\n").status).toBe(1);
    expect(runReset("tim@jastip.test", "password-satu\npassword-dua\n").status).toBe(1);
    expect(await passwordHashOf(user.id)).toBe(before);
  });

  it("tanpa email menampilkan cara pakai", () => {
    const result = runReset(null, "");
    expect(result.status).toBe(1);
    expect(result.stderr).toContain("npm run user:reset-password -- <email>");
  });
});
