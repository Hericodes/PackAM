"use client";

import { type FormEvent, useState } from "react";
import { SITE_MESSAGE_MAX, SITE_MODE_LABELS, siteMessage, type SiteModeCode, type SiteStatusValue } from "../../lib/site-status/site-status";

const MODES: SiteModeCode[] = ["OPEN", "ORDERS_PAUSED", "MAINTENANCE"];
const TONES: Record<SiteModeCode, string> = { OPEN: "bg-[#e9f8ee] text-[#16803c]", ORDERS_PAUSED: "bg-[#fff3d6] text-[#6b4700]", MAINTENANCE: "bg-[#ffe9e7] text-[#a8241d]" };

/** Choose the mode and the message students see. Big, phone-friendly controls for emergencies. */
export function SiteStatusControl({ initial }: { initial: SiteStatusValue }) {
  const [current, setCurrent] = useState(initial);
  const [mode, setMode] = useState<SiteModeCode>(initial.mode);
  const [message, setMessage] = useState(initial.message ?? "");
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<{ tone: "ok" | "error"; text: string } | null>(null);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    if (mode !== current.mode && mode !== "OPEN" && !window.confirm(mode === "MAINTENANCE" ? "Put PackAM under maintenance? Students will only see the maintenance notice." : "Pause orders? Nobody will be able to pay until you open again.")) return;
    setBusy(true); setNote(null);
    try {
      const response = await fetch("/api/admin/site-status", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ mode, message }) });
      const data = await response.json().catch(() => ({}));
      if (!response.ok || !data.status) throw new Error(typeof data.error === "string" ? data.error : "We couldn’t save that. Try again.");
      setCurrent({ mode: data.status.mode, message: data.status.message });
      setNote({ tone: "ok", text: data.status.mode === "OPEN" ? "Saved. PackAM is open." : data.status.mode === "MAINTENANCE" ? "Saved. Students now see the maintenance notice." : "Saved. Orders are paused." });
    } catch (error) {
      setNote({ tone: "error", text: error instanceof Error ? error.message : "We couldn’t save that. Try again." });
    } finally {
      setBusy(false);
    }
  }

  const preview = siteMessage({ mode, message: message.trim() || null });

  return (
    <form onSubmit={(event) => void save(event)} className="mt-6 space-y-5">
      <p className={`inline-flex rounded-full px-3 py-1.5 text-sm font-black ${TONES[current.mode]}`}>Now: {SITE_MODE_LABELS[current.mode].title}</p>

      <fieldset className="grid gap-2">
        <legend className="mb-2 text-sm font-black">Mode</legend>
        {MODES.map((value) => (
          <label key={value} className={`flex cursor-pointer items-start gap-3 rounded-2xl border p-4 transition ${mode === value ? "border-black bg-white" : "border-black/10 bg-white/60 hover:border-black/25"}`}>
            <input type="radio" name="site-mode" value={value} checked={mode === value} onChange={() => setMode(value)} className="mt-1 h-5 w-5 accent-black" />
            <span>
              <span className="block font-black">{SITE_MODE_LABELS[value].title}</span>
              <span className="mt-0.5 block text-sm text-black/60">{SITE_MODE_LABELS[value].description}</span>
            </span>
          </label>
        ))}
      </fieldset>

      <div>
        <label htmlFor="site-message" className="block text-sm font-black">Message for students <span className="font-medium text-black/50">(optional)</span></label>
        <textarea id="site-message" value={message} onChange={(event) => setMessage(event.target.value.slice(0, SITE_MESSAGE_MAX))} maxLength={SITE_MESSAGE_MAX} rows={3} placeholder="e.g. Our runners are on a short break. We’ll be back by 2pm." className="pk-input mt-2 min-h-24 w-full py-3" />
        <p className="mt-1 text-right text-xs text-black/50">{message.length}/{SITE_MESSAGE_MAX}</p>
      </div>

      <div className="rounded-2xl bg-white p-4 text-sm">
        <p className="text-xs font-black uppercase tracking-wider text-black/45">What students will see</p>
        <p className="mt-1 leading-6">{preview ?? "Nothing: no banner, PackAM works as normal."}</p>
      </div>

      <button type="submit" disabled={busy} aria-busy={busy} className="pk-btn pk-btn-primary pk-btn-lg w-full">{busy ? "Saving…" : "Save"}</button>
      {note && <p role={note.tone === "error" ? "alert" : "status"} className={`text-sm font-semibold ${note.tone === "error" ? "text-red-700" : "text-[#16803c]"}`}>{note.text}</p>}
    </form>
  );
}
