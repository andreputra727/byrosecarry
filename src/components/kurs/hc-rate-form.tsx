"use client";

import { useState, useTransition } from "react";
import { saveHcRateAction } from "@/app/(app)/hc-rate/actions";
import { showToast } from "@/components/ui/toast";
import { formatIdr, formatTanggalPendek } from "@/lib/format";
import { DEFAULT_HC_RATE, type HcRateView } from "@/lib/hc/config";
import { today } from "@/lib/order/form";
import { BATAS, saring } from "@/lib/order/parse";
import { useHydrated } from "@/lib/use-hydrated";

/**
 * Form pengaturan Tarif Fee HC (Rp/kg) khusus admin, dengan tanggal mulai berlaku.
 * Perubahan tarif baru hanya berlaku untuk pesanan mulai tanggal tersebut; pesanan lama tetap memakai snapshot-nya.
 */
export function HcRateForm({
  hcRate,
  variant,
  onSaved,
}: {
  hcRate: HcRateView;
  variant: "popover" | "menu";
  onSaved?: () => void;
}) {
  const hydrated = useHydrated();
  const [pending, startTransition] = useTransition();
  const [rate, setRate] = useState(hcRate.currentRate || DEFAULT_HC_RATE);
  const [effectiveFrom, setEffectiveFrom] = useState(today());
  const [error, setError] = useState("");
  const inputId = variant === "popover" ? "hc-rate-input" : "hc-rate-input-menu";
  const dateId = variant === "popover" ? "hc-rate-date" : "hc-rate-date-menu";

  function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    setError("");
    startTransition(async () => {
      const result = await saveHcRateAction({
        rate_per_kg: rate,
        effective_from: effectiveFrom,
      });
      const firstErr = result.errors.rate_per_kg ?? result.errors.effective_from;
      if (firstErr) {
        setError(firstErr);
        return;
      }
      if (result.message) showToast(result.message);
      onSaved?.();
    });
  }

  return (
    <form method="post" onSubmit={handleSubmit} className="space-y-2.5">
      <fieldset disabled={!hydrated || pending} className="space-y-2.5">
        <div>
          <label htmlFor={inputId} className="field-label">
            Tarif Fee HC (Rp / kg)
          </label>
          <input
            id={inputId}
            type="text"
            inputMode="numeric"
            maxLength={BATAS.inputHcRate}
            value={rate}
            onChange={(e) => setRate(saring(e.target.value, "angka"))}
            placeholder="35.000"
            className={variant === "popover" ? "field mt-1 tabular-nums" : "field mt-1 px-2 py-1 text-sm tabular-nums"}
            required
          />
        </div>
        <div>
          <label htmlFor={dateId} className="field-label">
            Berlaku mulai tanggal
          </label>
          <input
            id={dateId}
            type="date"
            value={effectiveFrom}
            onChange={(e) => setEffectiveFrom(e.target.value)}
            className={variant === "popover" ? "field mt-1" : "field mt-1 px-2 py-1 text-sm"}
            required
          />
        </div>
        {error && <p className="field-error">{error}</p>}
        <button type="submit" className={variant === "popover" ? "btn-primary w-full" : "btn-primary w-full py-1.5 text-xs"}>
          {pending ? "Menyimpan…" : "Simpan Tarif HC"}
        </button>
        <p className="field-hint">
          Tarif berlaku sesuai tanggal pesanan. Pesanan bulan sebelumnya tidak ikut berubah saat tarif diperbarui.
        </p>
        {hcRate.history.length > 0 && variant === "popover" && (
          <div className="border-t border-ink/10 pt-2">
            <p className="text-[11px] font-semibold text-gray-600">Riwayat tarif terakhir</p>
            <ul className="mt-1 space-y-0.5 text-[11px] tabular-nums text-gray-600">
              {hcRate.history.slice(0, 3).map((item) => (
                <li key={item.id} className="flex justify-between gap-2">
                  <span>Mulai {formatTanggalPendek(item.effectiveFrom)}</span>
                  <span className="font-semibold text-gray-900">{formatIdr(item.ratePerKg)}/kg</span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </fieldset>
    </form>
  );
}
