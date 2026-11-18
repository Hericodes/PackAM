"use client";

import { type FormEvent, useRef, useState } from "react";
import { MEME_BUTTONS, MEME_PUNCHLINE_MAX, MEME_TEASER_MAX } from "../../lib/memes/meme-rules";
import { UPLOAD_ABORTED, browserUploadDeps, uploadProductImage } from "../../lib/products/product-image-upload";
import { MemeCard } from "../memes/MemeCard";

type Meme = { id: string; teaser: string; punchline: string; imageUrl: string | null; ctaLabel: string | null; ctaHref: string | null; published: boolean; createdAt: string };

/** Post a meme (with a live preview), and show, hide or delete the ones already posted. */
export function MemeManager({ initial }: { initial: Meme[] }) {
  const [memes, setMemes] = useState(initial);
  const [teaser, setTeaser] = useState("");
  const [punchline, setPunchline] = useState("");
  const [button, setButton] = useState<string>("food");
  const [imageUrl, setImageUrl] = useState<string | null>(null);
  const [uploading, setUploading] = useState<number | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [note, setNote] = useState<{ tone: "ok" | "error"; text: string } | null>(null);
  const abortUpload = useRef<(() => void) | null>(null);

  async function pickImage(file: File | undefined) {
    if (!file) return;
    setNote(null);
    setUploading(0);
    try {
      const url = await uploadProductImage(file, setUploading, (abort) => { abortUpload.current = abort; }, browserUploadDeps);
      setImageUrl(url);
    } catch (error) {
      if (!(error instanceof Error && error.message === UPLOAD_ABORTED)) setNote({ tone: "error", text: error instanceof Error ? error.message : "The photo didn’t upload. Try again." });
    } finally {
      setUploading(null);
      abortUpload.current = null;
    }
  }

  async function post(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || uploading !== null) return;
    setBusy("post"); setNote(null);
    try {
      const response = await fetch("/api/admin/memes", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ teaser, punchline, imageUrl, button: button || null }) });
      const data = await response.json().catch(() => ({}));
      if (!response.ok || !data.meme) throw new Error(typeof data.error === "string" ? data.error : "We couldn’t post that meme.");
      setMemes((current) => [{ ...data.meme, createdAt: String(data.meme.createdAt) }, ...current]);
      setTeaser(""); setPunchline(""); setImageUrl(null);
      setNote({ tone: "ok", text: "Posted! Students can see it on Wahala Corner now." });
    } catch (error) {
      setNote({ tone: "error", text: error instanceof Error ? error.message : "We couldn’t post that meme." });
    } finally {
      setBusy(null);
    }
  }

  async function setPublished(meme: Meme, published: boolean) {
    setBusy(meme.id); setNote(null);
    try {
      const response = await fetch(`/api/admin/memes/${encodeURIComponent(meme.id)}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ published }) });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(typeof data.error === "string" ? data.error : "We couldn’t change that.");
      setMemes((current) => current.map((item) => (item.id === meme.id ? { ...item, published } : item)));
    } catch (error) {
      setNote({ tone: "error", text: error instanceof Error ? error.message : "We couldn’t change that." });
    } finally {
      setBusy(null);
    }
  }

  async function remove(meme: Meme) {
    if (!window.confirm("Delete this meme for good?")) return;
    setBusy(meme.id); setNote(null);
    try {
      const response = await fetch(`/api/admin/memes/${encodeURIComponent(meme.id)}`, { method: "DELETE" });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(typeof data.error === "string" ? data.error : "We couldn’t delete it.");
      setMemes((current) => current.filter((item) => item.id !== meme.id));
    } catch (error) {
      setNote({ tone: "error", text: error instanceof Error ? error.message : "We couldn’t delete it." });
    } finally {
      setBusy(null);
    }
  }

  const chosen = MEME_BUTTONS.find((item) => item.id === button) ?? null;
  const previewReady = teaser.trim().length >= 3 && punchline.trim().length >= 3;

  return (
    <div className="mt-6 space-y-6">
      <form onSubmit={(event) => void post(event)} className="space-y-4 rounded-2xl bg-white p-4 sm:p-5">
        <h2 className="text-lg font-black">Post a meme</h2>
        <label className="block text-sm font-bold">Teaser (what they see first)
          <input value={teaser} onChange={(event) => setTeaser(event.target.value.slice(0, MEME_TEASER_MAX))} maxLength={MEME_TEASER_MAX} placeholder="You dey find girlfriend? 👀" className="pk-input mt-1 min-h-12 w-full" />
        </label>
        <label className="block text-sm font-bold">Punchline (after they tap)
          <textarea value={punchline} onChange={(event) => setPunchline(event.target.value.slice(0, MEME_PUNCHLINE_MAX))} maxLength={MEME_PUNCHLINE_MAX} rows={3} placeholder="Nothing for you 😂 But no worry, order food make your body come down." className="pk-input mt-1 min-h-24 w-full py-3" />
        </label>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="block text-sm font-bold">Button under the punchline
            <select value={button} onChange={(event) => setButton(event.target.value)} className="pk-input mt-1 min-h-12 w-full">
              {MEME_BUTTONS.map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}
              <option value="">No button</option>
            </select>
          </label>
          <div className="text-sm font-bold">Photo or meme image <span className="font-medium text-black/50">(optional)</span>
            <div className="mt-1 flex items-center gap-2">
              <label className="pk-btn pk-btn-secondary min-h-12 cursor-pointer">
                {uploading !== null ? `Uploading ${uploading}%` : imageUrl ? "Change photo" : "Choose photo"}
                <input type="file" accept="image/jpeg,image/png,image/webp" className="sr-only" disabled={uploading !== null} onChange={(event) => { void pickImage(event.target.files?.[0]); event.target.value = ""; }} />
              </label>
              {imageUrl && <button type="button" onClick={() => setImageUrl(null)} className="pk-btn pk-btn-ghost pk-btn-sm">Remove</button>}
              {uploading !== null && <button type="button" onClick={() => abortUpload.current?.()} className="pk-btn pk-btn-ghost pk-btn-sm">Cancel</button>}
            </div>
          </div>
        </div>
        {previewReady && (
          <div>
            <p className="mb-2 text-xs font-black uppercase tracking-wider text-black/45">Preview (tap it)</p>
            <MemeCard key={`${teaser}|${punchline}|${imageUrl}|${button}`} meme={{ id: teaser, teaser: teaser.trim(), punchline: punchline.trim(), imageUrl, ctaLabel: chosen?.label ?? null, ctaHref: chosen?.href ?? null }} />
          </div>
        )}
        <button type="submit" disabled={busy !== null || uploading !== null || !previewReady} aria-busy={busy === "post"} className="pk-btn pk-btn-primary">{busy === "post" ? "Posting…" : "Post to Wahala Corner"}</button>
        {note && <p role={note.tone === "error" ? "alert" : "status"} className={`text-sm font-semibold ${note.tone === "error" ? "text-red-700" : "text-[#16803c]"}`}>{note.text}</p>}
      </form>

      <section aria-labelledby="memes-posted" className="rounded-2xl bg-white p-4 sm:p-5">
        <h2 id="memes-posted" className="text-lg font-black">Posted ({memes.length})</h2>
        {memes.length ? (
          <ul className="mt-3 divide-y divide-black/5">
            {memes.map((meme) => (
              <li key={meme.id} className="flex flex-col gap-2 py-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="min-w-0">
                  <p className="font-black">{meme.teaser}</p>
                  <p className="line-clamp-2 text-sm text-black/60">{meme.punchline}</p>
                  <p className="mt-0.5 text-xs text-black/45">{meme.published ? "Showing" : "Hidden"}{meme.imageUrl ? " · with photo" : ""}{meme.ctaLabel ? ` · ${meme.ctaLabel}` : ""}</p>
                </div>
                <div className="flex shrink-0 gap-2">
                  <button type="button" onClick={() => void setPublished(meme, !meme.published)} disabled={busy !== null} className="pk-btn pk-btn-secondary pk-btn-sm">{meme.published ? "Hide" : "Show"}</button>
                  <button type="button" onClick={() => void remove(meme)} disabled={busy !== null} className="pk-btn pk-btn-ghost pk-btn-sm text-red-700">Delete</button>
                </div>
              </li>
            ))}
          </ul>
        ) : <p className="mt-2 text-sm text-black/55">Nothing posted yet. Your first meme goes here.</p>}
      </section>
    </div>
  );
}
