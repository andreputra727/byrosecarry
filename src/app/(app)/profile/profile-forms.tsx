"use client";

import { useHydrated } from "@/lib/use-hydrated";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { SavedNote } from "@/components/ui/saved-note";
import {
  type PasswordChangeInput,
  type ProfileInput,
  passwordChangeSchema,
  profileSchema,
} from "@/lib/validation/account";
import { updatePassword, updateProfile } from "./actions";

function FieldError({ message }: { message?: string }) {
  return message ? <p className="field-error">{message}</p> : null;
}

export function ProfileForm({ name, email }: { name: string; email: string }) {
  const hydrated = useHydrated();
  const [savedToken, setSavedToken] = useState(0);
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<ProfileInput>({ resolver: zodResolver(profileSchema), defaultValues: { name, email } });

  const onSubmit = handleSubmit(async (values) => {
    const result = await updateProfile(values);
    if (result.ok) return setSavedToken((value) => value + 1);
    for (const [field, message] of Object.entries(result.errors)) setError(field as keyof ProfileInput, { message });
  });

  return (
    <form method="post" onSubmit={onSubmit} noValidate>
      <fieldset disabled={!hydrated} className="min-w-0 space-y-4">
      <div>
        <label htmlFor="name" className="field-label">
          Nama
        </label>
        <input id="name" type="text" autoComplete="name" className="field mt-1" aria-invalid={!!errors.name || undefined} {...register("name")} />
        <FieldError message={errors.name?.message} />
      </div>
      <div>
        <label htmlFor="email" className="field-label">
          Email
        </label>
        <input id="email" type="email" autoComplete="username" className="field mt-1" aria-invalid={!!errors.email || undefined} {...register("email")} />
        <FieldError message={errors.email?.message} />
      </div>
      <div className="flex items-center gap-4">
        <button type="submit" disabled={isSubmitting} className="btn-primary">
          {isSubmitting ? "Menyimpan…" : "Simpan"}
        </button>
        <SavedNote token={savedToken} />
      </div>
      </fieldset>
    </form>
  );
}

export function PasswordForm({ email }: { email: string }) {
  const hydrated = useHydrated();
  const [savedToken, setSavedToken] = useState(0);
  const {
    register,
    handleSubmit,
    setError,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<PasswordChangeInput>({
    resolver: zodResolver(passwordChangeSchema),
    defaultValues: { currentPassword: "", password: "", passwordConfirmation: "" },
  });

  const onSubmit = handleSubmit(async (values) => {
    const result = await updatePassword(values);
    if (result.ok) {
      reset();
      return setSavedToken((value) => value + 1);
    }
    for (const [field, message] of Object.entries(result.errors)) setError(field as keyof PasswordChangeInput, { message });
  });

  return (
    <form method="post" onSubmit={onSubmit} noValidate>
      <fieldset disabled={!hydrated} className="min-w-0 space-y-4">
      {/* Agar pengelola password tahu password ini milik akun mana */}
      <input type="text" value={email} autoComplete="username" hidden readOnly />
      <div>
        <label htmlFor="current-password" className="field-label">
          Password Saat Ini
        </label>
        <input id="current-password" type="password" autoComplete="current-password" className="field mt-1" aria-invalid={!!errors.currentPassword || undefined} {...register("currentPassword")} />
        <FieldError message={errors.currentPassword?.message} />
      </div>
      <div>
        <label htmlFor="new-password" className="field-label">
          Password Baru
        </label>
        <input id="new-password" type="password" autoComplete="new-password" className="field mt-1" aria-invalid={!!errors.password || undefined} {...register("password")} />
        <FieldError message={errors.password?.message} />
      </div>
      <div>
        <label htmlFor="new-password-confirmation" className="field-label">
          Ulangi Password
        </label>
        <input id="new-password-confirmation" type="password" autoComplete="new-password" className="field mt-1" {...register("passwordConfirmation")} />
      </div>
      <div className="flex items-center gap-4">
        <button type="submit" disabled={isSubmitting} className="btn-primary">
          {isSubmitting ? "Menyimpan…" : "Simpan"}
        </button>
        <SavedNote token={savedToken} />
      </div>
      </fieldset>
    </form>
  );
}
