"use client";

import { useTransition } from "react";
import { type Resolver, useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import Decimal from "decimal.js";
import { saveManualKurs } from "@/app/(app)/kurs/actions";
import { showToast } from "@/components/ui/toast";
import { KURS_MAX, KURS_MIN } from "@/lib/kurs/config";
import { useHydrated } from "@/lib/use-hydrated";
import { kursSchema } from "@/lib/validation/kurs";

type Values = { rate: string };

/**
 * Form kurs manual khusus admin. Dipakai di popover chip kurs (layar ≥ 1280px)
 * dan di menu akun (layar lebih kecil). Server tetap memeriksa role sendiri.
 */
export function KursForm({
  variant,
  rate,
  onPendingChange,
  onSaved,
  onError,
}: {
  variant: "popover" | "menu";
  rate: string | null;
  onPendingChange?: (pending: boolean) => void;
  onSaved?: () => void;
  onError?: () => void;
}) {
  const hydrated = useHydrated();
  const [pending, startTransition] = useTransition();
  const inputId = variant === "popover" ? "kurs-rate" : "kurs-rate-menu";
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors },
  } = useForm<Values>({
    // Nilai awal seperti Laravel: kurs berlaku tanpa nol berlebih (2710.0271, 2700).
    defaultValues: { rate: rate ? new Decimal(rate).toString() : "" },
    resolver: zodResolver(kursSchema) as unknown as Resolver<Values>,
  });

  const submit = handleSubmit((values) => {
    onPendingChange?.(true);
    startTransition(async () => {
      const result = await saveManualKurs(values);
      onPendingChange?.(false);
      if (result.errors.rate) {
        setError("rate", { message: result.errors.rate });
        onError?.();
        return;
      }
      if (result.message) showToast(result.message);
      onSaved?.();
    });
  });

  const error = errors.rate?.message;
  const field = register("rate");
  const input = (
    <input
      id={inputId}
      type="number"
      // 4 desimal seperti kurs API, jadi kurs berlaku (mis. 2710.0271) bisa langsung disimpan (SPEC § 9.12).
      step="0.0001"
      min={KURS_MIN}
      max={KURS_MAX}
      required
      aria-invalid={error ? true : undefined}
      aria-describedby={error ? `${inputId}-error` : undefined}
      {...field}
      className={variant === "popover" ? "field mt-1 tabular-nums" : "field min-w-0 flex-1 px-2 py-1 text-sm tabular-nums"}
    />
  );
  const errorText = error && (
    <p id={`${inputId}-error`} className="field-error">
      {error}
    </p>
  );

  if (variant === "menu") {
    return (
      <form method="post" onSubmit={submit} className="mt-2">
        <fieldset disabled={!hydrated || pending}>
          <div className="flex gap-1.5">
            <label htmlFor={inputId} className="sr-only">
              Kurs manual, Rp per ¥1
            </label>
            {input}
            <button type="submit" className="btn-primary px-3 py-1 text-xs">
              {pending ? "Menyimpan…" : "Ubah"}
            </button>
          </div>
          {errorText}
        </fieldset>
      </form>
    );
  }

  return (
    <form method="post" onSubmit={submit} className="space-y-3">
      <fieldset disabled={!hydrated || pending} className="space-y-3">
        <div>
          <label htmlFor={inputId} className="field-label">
            Rp per ¥1
          </label>
          {input}
          {errorText}
        </div>
        <button type="submit" className="btn-primary w-full">
          {pending ? "Menyimpan…" : "Simpan Kurs"}
        </button>
        <p className="field-hint">
          Kurs otomatis dari API akan menggantikan kurs manual pada pembaruan berikutnya (tiap 1 jam).
        </p>
      </fieldset>
    </form>
  );
}
