import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";
import { headers } from "next/headers";
import { prisma } from "@/lib/db";
import { randomString } from "@/lib/random";

// Link invoice publik (SPEC § 2.10): /invoice/{token acak 40 karakter}, tanpa login dan tanpa nomor urut.
export const INVOICE_TOKEN_PATTERN = /^[A-Za-z0-9]{40}$/;

const MAX_ID = BigInt("18446744073709551615");

/**
 * Token invoice pesanan. Pesanan lama tanpa token dibuatkan saat link pertama kali diminta.
 * Token hanya boleh keluar ke browser sebagai bagian dari URL invoice.
 */
export async function ensureInvoiceToken(order: { id: bigint; invoiceToken: string | null }) {
  if (order.invoiceToken) return order.invoiceToken;
  // Bila dua permintaan membuat token bersamaan, yang pertama menang dan keduanya memakai token yang sama.
  await prisma.order.updateMany({
    where: { id: order.id, invoiceToken: null },
    data: { invoiceToken: randomString(40) },
  });
  const row = await prisma.order.findUniqueOrThrow({ where: { id: order.id }, select: { invoiceToken: true } });
  return row.invoiceToken!;
}

/** Alamat yang sedang dibuka (.test atau alamat Tailscale), bukan alamat tetap. */
export function originOf(requestHeaders: Headers) {
  const host = requestHeaders.get("x-forwarded-host") ?? requestHeaders.get("host") ?? "localhost";
  const proto = requestHeaders.get("x-forwarded-proto")?.split(",")[0]?.trim() || "http";
  return `${proto}://${host}`;
}

export async function requestOrigin() {
  return originOf(await headers());
}

/**
 * Alamat dasar link invoice (SPEC § 11.13). jalankan.bat mengisi env INVOICE_BASE_URL dengan alamat tim
 * (http://<nama Tailscale>:<port>), jadi link yang dikirim ke pelanggan lewat WA tidak pernah berisi localhost walau
 * admin membuka aplikasi dari localhost. Tanpa env itu (atau isinya bukan URL http/https), alamat yang sedang dibuka.
 */
export function invoiceBase(origin: string, base = process.env.INVOICE_BASE_URL) {
  if (!base) return origin;
  try {
    const url = new URL(base);
    if (url.protocol !== "http:" && url.protocol !== "https:") return origin;
    return url.origin;
  } catch {
    return origin;
  }
}

export const invoiceUrl = (origin: string, token: string) => `${invoiceBase(origin)}/invoice/${token}`;

/**
 * Tanda tangan link lama Laravel (`URL::signedRoute`): HMAC-SHA256 dari URL lengkap tanpa parameter `signature`,
 * dengan kunci teks APP_KEY Laravel apa adanya (termasuk awalan "base64:"). Kunci dibawa lewat env
 * LARAVEL_APP_KEY dan tidak pernah ditulis di repo. Tanpa kunci, semua link lama ditolak.
 */
export function hasValidLegacySignature(
  origin: string,
  pathname: string,
  rawQuery: string,
  key = process.env.LARAVEL_APP_KEY,
) {
  if (!key) return false;
  const params = rawQuery.replace(/^\?/, "").split("&");
  const signature = new URLSearchParams(rawQuery).get("signature") ?? "";
  const rest = params.filter((part) => part.split("=")[0] !== "signature").join("&");
  const original = `${origin}${pathname}`.replace(/\/+$/, "") + (rest ? `?${rest}` : "");

  const expected = createHmac("sha256", key).update(original).digest("hex");
  const given = Buffer.from(signature);
  if (given.length !== expected.length || !timingSafeEqual(given, Buffer.from(expected))) return false;

  // Link bertanda tangan bisa punya masa berlaku (?expires=detik).
  const expires = new URLSearchParams(rawQuery).get("expires");
  return !expires || Math.floor(Date.now() / 1000) <= Number(expires);
}

/**
 * Link lama /invoice/{id}?signature=… → URL link token, atau null.
 * Tanda tangan dicek lebih dulu, baru keberadaan pesanan, jadi semua kegagalan terlihat sama (404).
 */
export async function legacyInvoiceTarget(origin: string, pathname: string, rawQuery: string) {
  const match = pathname.match(/^\/invoice\/(\d+)$/);
  if (!match || !hasValidLegacySignature(origin, pathname, rawQuery)) return null;
  const id = BigInt(match[1]);
  if (id > MAX_ID) return null;
  const order = await prisma.order.findFirst({ where: { id, deletedAt: null }, select: { id: true, invoiceToken: true } });
  if (!order) return null;
  return invoiceUrl(origin, await ensureInvoiceToken(order));
}
