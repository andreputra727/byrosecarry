import "dotenv/config";
import { prisma } from "../src/lib/db";
import { hashPassword } from "../src/lib/password";
import type { UserRole } from "../src/generated/prisma/client";

type SeedUser = { name: string; email: string; role: UserRole; passwordEnv: string };

const USERS: SeedUser[] = [
  { name: "Admin Jastip", email: "admin@jastip.test", role: "admin", passwordEnv: "SEED_ADMIN_PASSWORD" },
  { name: "Tim Jastip", email: "tim@jastip.test", role: "tim", passwordEnv: "SEED_TIM_PASSWORD" },
];

async function seedUser({ name, email, role, passwordEnv }: SeedUser) {
  // Akun yang sudah ada dilewati, supaya password yang sudah diganti tidak tertimpa saat seed diulang.
  if (await prisma.user.findUnique({ where: { email } })) {
    console.log(`Lewati ${email}: sudah ada`);
    return;
  }

  const password = process.env[passwordEnv];
  if (!password || password.length < 8) {
    throw new Error(`${passwordEnv} di .env harus diisi, minimal 8 karakter`);
  }

  const user = await prisma.user.create({ data: { name, email, role, emailVerified: true } });
  await prisma.account.create({
    data: {
      accountId: String(user.id),
      providerId: "credential",
      userId: user.id,
      password: await hashPassword(password),
    },
  });
  console.log(`Dibuat ${email} (${role})`);
}

async function main() {
  for (const user of USERS) await seedUser(user);
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
