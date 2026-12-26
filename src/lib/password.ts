import bcrypt from "bcryptjs";

const COST = 12;

export function hashPassword(password: string) {
  return bcrypt.hash(password, COST);
}

// bcryptjs menerima prefix $2y$ dari Laravel, jadi akun lama tetap bisa login setelah data dipindahkan.
export function verifyPassword({ hash, password }: { hash: string; password: string }) {
  return bcrypt.compare(password, hash);
}
