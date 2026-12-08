"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

/**
 * Cancels a pre-order (an order or print job booked for delivery hours) before runners get it. Asks once, then the
 * server moves it to refund processing; the page refreshes to show the refund.
 */
export function CancelScheduledButton({ kind, id }: { kind: "order" | "print"; id: string }) {
  const router = useRouter();
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function cancel() {
    setBusy(true);
    setError("");
    try {
      const response = kind === "order"
        ? await fetch(`/api/orders/${encodeURIComponent(id)}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "cancel-scheduled" }) })
        : await fetch(`/api/print-jobs/${encodeURIComponent(id)}/cancel`, { method: "POST" });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(typeof data.error === "string" ? data.error : "We couldn’t cancel it right now. Nothing has changed — please try again.");
      router.refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : "We couldn’t cancel it right now. Nothing has changed — please try again.");
      setBusy(false);
    }
  }

  return (
    <div className="mt-4">
      {confirming ? (
        <div className="rounded-2xl border border-black/10 bg-white p-4">
          <p className="text-sm font-bold">Cancel this {kind === "order" ? "order" : "print job"}?</p>
          <p className="mt-1 text-sm leading-5 text-black/65">You’ll get a full refund of what you paid. This can’t be undone.</p>
          <div className="mt-3 flex flex-wrap gap-2">
            <button type="button" onClick={() => void cancel()} disabled={busy} aria-busy={busy} className="pk-btn pk-btn-sm bg-[#c92d24] text-white hover:bg-[#a8241d] disabled:opacity-60">{busy ? "Cancelling…" : "Yes, cancel and refund"}</button>
            <button type="button" onClick={() => setConfirming(false)} disabled={busy} className="pk-btn pk-btn-secondary pk-btn-sm">Keep it</button>
          </div>
        </div>
      ) : (
        <button type="button" onClick={() => setConfirming(true)} className="min-h-11 text-sm font-bold text-black/65 underline underline-offset-4 hover:text-[#c92d24] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-black">
          Cancel {kind === "order" ? "order" : "print job"} for a full refund
        </button>
      )}
      {error && <p role="alert" className="mt-2 rounded-xl bg-red-50 px-3 py-2 text-sm font-semibold text-red-700">{error}</p>}
    </div>
  );
}
