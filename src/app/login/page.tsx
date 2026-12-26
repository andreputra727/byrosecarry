import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { GuestLayout } from "@/components/layout/guest-layout";
import { getCurrentUser } from "@/lib/session";
import { LoginForm } from "./login-form";

export const metadata: Metadata = { title: "Masuk" };

export default async function LoginPage({ searchParams }: PageProps<"/login">) {
  if (await getCurrentUser()) redirect("/dashboard");

  const { next, status } = await searchParams;

  return (
    <GuestLayout>
      <div className="mb-8">
        <h1 className="text-[2rem] leading-tight font-bold tracking-tight text-ink sm:text-4xl sm:leading-10">Masuk</h1>
        <p className="mt-1.5 text-sm text-gray-600">Masuk ke dashboard BYROSECARRY</p>
      </div>

      {status === "nonaktif" && (
        <p role="alert" className="alert-error mb-5">
          Akun Anda dinonaktifkan. Hubungi admin.
        </p>
      )}

      <LoginForm next={typeof next === "string" ? next : undefined} />
    </GuestLayout>
  );
}
