// Reset password dari terminal di laptop server (SPEC § 9.1):
//   npm run user:reset-password -- admin@jastip.test
// Password diminta dua kali lewat input tersembunyi, tidak lewat argumen, supaya tidak tersimpan di riwayat terminal.
import "dotenv/config";
import { prisma } from "../src/lib/db";
import { hashPassword } from "../src/lib/password";

function readHiddenLine(prompt: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const { stdin, stdout } = process;
    stdout.write(prompt);
    stdin.setRawMode(true);
    stdin.resume();
    stdin.setEncoding("utf8");

    let value = "";
    const onData = (chunk: string) => {
      for (const char of chunk) {
        if (char === "\u0003") {
          cleanup();
          stdout.write("\n");
          reject(new Error("Dibatalkan."));
          return;
        }
        if (char === "\r" || char === "\n") {
          cleanup();
          stdout.write("\n");
          resolve(value);
          return;
        }
        if (char === "\u007f" || char === "\b") value = value.slice(0, -1);
        else value += char;
      }
    };
    const cleanup = () => {
      stdin.off("data", onData);
      stdin.setRawMode(false);
      stdin.pause();
    };
    stdin.on("data", onData);
  });
}

// Tanpa terminal (mis. dari tes), dua baris pertama stdin dipakai sebagai password dan ulangannya.
async function readPipedLines(): Promise<string[]> {
  let input = "";
  for await (const chunk of process.stdin) input += chunk;
  return input.split(/\r?\n/);
}

async function askPasswords(): Promise<[string, string]> {
  if (process.stdin.isTTY) {
    const password = await readHiddenLine("Password baru: ");
    const confirmation = await readHiddenLine("Ulangi password: ");
    return [password, confirmation];
  }
  const [password = "", confirmation = ""] = await readPipedLines();
  return [password, confirmation];
}

async function main() {
  const email = process.argv[2]?.trim().toLowerCase();
  if (!email) {
    console.error("Pemakaian: npm run user:reset-password -- <email>");
    return 1;
  }

  const user = await prisma.user.findUnique({ where: { email }, select: { id: true, email: true } });
  if (!user) {
    console.error(`Akun dengan email ${email} tidak ditemukan. Tidak ada yang diubah.`);
    return 1;
  }

  const [password, confirmation] = await askPasswords();
  if (password.length < 8) {
    console.error("Password minimal 8 karakter. Tidak ada yang diubah.");
    return 1;
  }
  if (password !== confirmation) {
    console.error("Konfirmasi password tidak cocok. Tidak ada yang diubah.");
    return 1;
  }

  const hash = await hashPassword(password);
  const account = await prisma.account.findFirst({ where: { userId: user.id, providerId: "credential" }, select: { id: true } });
  if (account) {
    await prisma.account.update({ where: { id: account.id }, data: { password: hash } });
  } else {
    await prisma.account.create({ data: { userId: user.id, accountId: String(user.id), providerId: "credential", password: hash } });
  }

  console.log(`Password ${user.email} berhasil direset.`);
  return 0;
}

main()
  .then((code) => {
    process.exitCode = code;
  })
  .catch((error: Error) => {
    console.error(error.message);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
