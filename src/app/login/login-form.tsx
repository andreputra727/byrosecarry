"use client";

import { useHydrated } from "@/lib/use-hydrated";
import { type KeyboardEvent, useEffect, useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { EnvelopeIcon, ExclamationTriangleIcon, EyeIcon, EyeSlashIcon, LockClosedIcon } from "@heroicons/react/24/outline";
import { type LoginInput, loginSchema } from "@/lib/validation/account";
import { login } from "./actions";

export function LoginForm({ next }: { next?: string }) {
  const hydrated = useHydrated();
  const [showPassword, setShowPassword] = useState(false);
  const [capsLock, setCapsLock] = useState(false);
  const {
    register,
    handleSubmit,
    setError,
    setFocus,
    formState: { errors, isSubmitting },
  } = useForm<LoginInput>({
    resolver: zodResolver(loginSchema),
    defaultValues: { email: "", password: "", remember: false, next },
  });

  useEffect(() => {
    if (hydrated) setFocus("email");
  }, [hydrated, setFocus]);

  const onSubmit = handleSubmit(async (values) => {
    const result = await login(values);
    for (const [field, message] of Object.entries(result?.errors ?? {})) {
      setError(field as keyof LoginInput, { message });
    }
  });

  const trackCapsLock = (event: KeyboardEvent<HTMLInputElement>) =>
    setCapsLock(event.getModifierState?.("CapsLock") ?? false);

  const toggleLabel = showPassword ? "Sembunyikan password" : "Tampilkan password";

  return (
    <form method="post" onSubmit={onSubmit} noValidate>
      <fieldset disabled={!hydrated} className="min-w-0 space-y-5">
      <div>
        <label htmlFor="email" className="field-label">
          Email
        </label>
        <div className="relative mt-1.5">
          <EnvelopeIcon
            className="pointer-events-none absolute inset-s-3.5 top-1/2 z-10 h-5 w-5 -translate-y-1/2 text-gray-500"
            aria-hidden
          />
          <input
            id="email"
            type="email"
            autoComplete="username"
            required
            className="field h-12 ps-11"
            aria-invalid={errors.email ? true : undefined}
            aria-describedby={errors.email ? "email-error" : undefined}
            {...register("email")}
          />
        </div>
        {errors.email && (
          <p id="email-error" className="mt-1.5 text-sm font-medium text-berry-700">
            {errors.email.message}
          </p>
        )}
      </div>

      <div>
        <label htmlFor="password" className="field-label">
          Password
        </label>
        <div className="relative mt-1.5">
          <LockClosedIcon
            className="pointer-events-none absolute inset-s-3.5 top-1/2 z-10 h-5 w-5 -translate-y-1/2 text-gray-500"
            aria-hidden
          />
          <input
            id="password"
            type={showPassword ? "text" : "password"}
            autoComplete="current-password"
            required
            className="field h-12 ps-11 pe-12"
            aria-invalid={errors.password ? true : undefined}
            aria-describedby={errors.password ? "password-error" : undefined}
            onKeyDown={trackCapsLock}
            onKeyUp={trackCapsLock}
            {...register("password", { onBlur: () => setCapsLock(false) })}
          />
          <button
            type="button"
            onClick={() => setShowPassword((value) => !value)}
            aria-pressed={showPassword}
            aria-label={toggleLabel}
            title={toggleLabel}
            aria-controls="password"
            className="absolute inset-e-1.5 top-1/2 z-10 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-lg text-gray-500 transition hover:bg-blush hover:text-berry-700"
          >
            {showPassword ? <EyeSlashIcon className="h-5 w-5" aria-hidden /> : <EyeIcon className="h-5 w-5" aria-hidden />}
          </button>
        </div>
        {capsLock && (
          <p role="status" className="mt-1.5 inline-flex items-center gap-1.5 rounded-md bg-jasmine/60 px-2 py-1 text-xs font-medium text-ink">
            <ExclamationTriangleIcon className="h-3.5 w-3.5" aria-hidden /> Caps Lock aktif
          </p>
        )}
        {errors.password && (
          <p id="password-error" className="mt-1.5 text-sm font-medium text-berry-700">
            {errors.password.message}
          </p>
        )}
      </div>

      <label htmlFor="remember" className="inline-flex items-center gap-2">
        <input id="remember" type="checkbox" className="check" {...register("remember")} />
        <span className="text-sm text-gray-700">Ingat saya</span>
      </label>

      <input type="hidden" {...register("next")} />

      <div className="space-y-3 pt-1">
        <button type="submit" disabled={isSubmitting} className="btn-primary h-12 w-full text-base">
          {isSubmitting ? "Masuk…" : "Masuk"}
        </button>
        <p className="text-center text-xs text-gray-600">Lupa password? Hubungi admin untuk reset.</p>
      </div>
      </fieldset>
    </form>
  );
}
