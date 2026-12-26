"use client";

import { useHydrated } from "@/lib/use-hydrated";
import { useEffect } from "react";
import Link from "next/link";
import { type Resolver, useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Card } from "@/components/ui/card";
import { type UserUpdateInput, userCreateSchema, userUpdateSchema } from "@/lib/validation/account";
import { createUser, updateUser } from "./actions";

type EditableUser = { id: number; name: string; email: string; role: "admin" | "tim"; isActive: boolean };
type Values = UserUpdateInput;

const ROLE_OPTIONS = [
  { value: "tim", label: "Tim", description: "Input & update pesanan, katalog, pabrik. Tidak bisa melihat profit." },
  { value: "admin", label: "Admin", description: "Akses penuh: profit, ubah kurs, rekap keuangan, kelola pengguna." },
] as const;

function FieldError({ message }: { message?: string }) {
  return message ? <p className="field-error">{message}</p> : null;
}

export function UserForm({ user, isSelf = false }: { user?: EditableUser; isSelf?: boolean }) {
  const hydrated = useHydrated();
  const editing = Boolean(user);
  const {
    register,
    handleSubmit,
    setError,
    setFocus,
    formState: { errors, isSubmitting },
  } = useForm<Values>({
    resolver: zodResolver(editing ? userUpdateSchema : userCreateSchema) as unknown as Resolver<Values>,
    defaultValues: {
      name: user?.name ?? "",
      email: user?.email ?? "",
      role: user?.role ?? "tim",
      isActive: user?.isActive ?? true,
      password: "",
      passwordConfirmation: "",
    },
  });

  // Tombol "Reset password" di daftar pengguna membuka form ini dengan #reset-password.
  useEffect(() => {
    if (hydrated && window.location.hash === "#reset-password") setFocus("password");
  }, [hydrated, setFocus]);

  const onSubmit = handleSubmit(async (values) => {
    const result = user ? await updateUser(user.id, values) : await createUser(values);
    for (const [field, message] of Object.entries(result?.errors ?? {})) setError(field as keyof Values, { message });
  });

  return (
    <form method="post" onSubmit={onSubmit} noValidate>
      <fieldset disabled={!hydrated} className="min-w-0 max-w-2xl space-y-4 sm:space-y-6">
      {errors.role && (
        <div role="alert" className="alert-error">
          {errors.role.message}
        </div>
      )}

      <Card pekat title="Akun">
        <div className="grid gap-4">
          <div>
            <label htmlFor="name" className="field-label">
              Nama
            </label>
            <input id="name" type="text" autoComplete="off" className="field mt-1" aria-invalid={!!errors.name || undefined} {...register("name")} />
            <FieldError message={errors.name?.message} />
          </div>
          <div>
            <label htmlFor="email" className="field-label">
              Email (untuk login)
            </label>
            <input id="email" type="email" autoComplete="off" className="field mt-1" aria-invalid={!!errors.email || undefined} {...register("email")} />
            <FieldError message={errors.email?.message} />
          </div>
          {editing && (
            <div>
              <label className="flex items-center gap-2 text-sm text-gray-700">
                <input type="checkbox" className="check" disabled={isSelf} {...register("isActive")} />
                Akun aktif (bisa login)
              </label>
              {isSelf && <p className="field-hint">Anda tidak bisa menonaktifkan akun Anda sendiri.</p>}
            </div>
          )}
        </div>
      </Card>

      <Card pekat title="Role" subtitle="Menentukan halaman dan angka apa saja yang bisa dilihat.">
        <fieldset disabled={isSelf}>
          <legend className="sr-only">Role</legend>
          <div className="grid gap-2 sm:grid-cols-2">
            {ROLE_OPTIONS.map((option) => (
              <label
                key={option.value}
                className="flex gap-3 rounded-2xl border border-gray-200 p-3 transition has-checked:border-berry has-checked:bg-blush"
              >
                <input type="radio" value={option.value} className="mt-0.5 accent-berry" {...register("role")} />
                <span>
                  <span className="block text-sm font-semibold text-gray-900">{option.label}</span>
                  <span className="block text-xs text-gray-600">{option.description}</span>
                </span>
              </label>
            ))}
          </div>
          {isSelf && <p className="field-hint">Anda tidak bisa menurunkan role akun Anda sendiri.</p>}
        </fieldset>
      </Card>

      <Card
        id="reset-password"
        className="scroll-mt-6"
        pekat
        title={editing ? "Reset Password" : "Password"}
        subtitle={editing ? "Kosongkan jika tidak ingin mengganti password." : undefined}
      >
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="password" className="field-label">
              Password {editing ? "baru" : ""}
            </label>
            <input id="password" type="password" autoComplete="new-password" className="field mt-1" aria-invalid={!!errors.password || undefined} {...register("password")} />
            <FieldError message={errors.password?.message} />
          </div>
          <div>
            <label htmlFor="password-confirmation" className="field-label">
              Ulangi password
            </label>
            <input id="password-confirmation" type="password" autoComplete="new-password" className="field mt-1" {...register("passwordConfirmation")} />
          </div>
        </div>
      </Card>

      <div className="flex justify-end gap-2">
        <Link href="/users" className="btn-secondary">
          Batal
        </Link>
        <button type="submit" disabled={isSubmitting} className="btn-primary">
          {isSubmitting ? "Menyimpan…" : editing ? "Simpan Perubahan" : "Buat Akun"}
        </button>
      </div>
      </fieldset>
    </form>
  );
}
