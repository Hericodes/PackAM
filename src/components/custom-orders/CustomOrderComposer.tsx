"use client";

import Link from "next/link";
import { type FormEvent, useId, useRef, useState } from "react";
import { Icon } from "../ui/Icon";
import { looksLikeFood } from "../../lib/food/food-intent";
import { ITEM_DETAILS_MAX, ITEM_NAME_MAX, ITEM_QUANTITY_MAX, MAX_CUSTOM_ORDER_ITEMS, ORDER_NOTE_MAX } from "../../lib/custom-orders/custom-order-rules";
import type { CustomOrderView } from "./custom-order-view";

type Draft = { key: number; name: string; details: string; quantity: number };

/** Things students often can't find, for a quick start. None of them are food (food is ordered from food shops). */
const IDEAS = [
  { emoji: "🥼", name: "Lab coat" },
  { emoji: "🧮", name: "Scientific calculator" },
  { emoji: "🔌", name: "Extension box" },
  { emoji: "📐", name: "Drawing set" },
  { emoji: "🧼", name: "Detergent" },
  { emoji: "🔋", name: "AA batteries" },
];

const PLACEHOLDERS = ["e.g. Lab coat", "e.g. Scientific calculator", "e.g. Extension box", "e.g. Drawing set", "e.g. Bedsheet"];

const blankRow = (key: number, name = ""): Draft => ({ key, name, details: "", quantity: 1 });

const field = "min-h-12 w-full rounded-xl border border-black/15 bg-white px-3.5 text-base outline-none transition placeholder:text-black/40 focus:border-black focus:shadow-[0_0_0_3px_rgba(254,184,10,0.45)]";

/**
 * Where a student builds a custom order: up to MAX_CUSTOM_ORDER_ITEMS things, each with a quantity and optional
 * details, plus one note. Asking is free: nothing is charged until they accept the price.
 */
export function CustomOrderComposer({ initialProductName = "", onCreated }: { initialProductName?: string; onCreated: (order: CustomOrderView) => void }) {
  // Row keys count up per form (never shared across renders), so the server's HTML and the browser's agree.
  const nextKey = useRef(1);
  const blank = (name = "") => blankRow(nextKey.current++, name);
  const [items, setItems] = useState<Draft[]>(() => [blankRow(0, initialProductName)]);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [sent, setSent] = useState<{ count: number } | null>(null);
  const [notFood, setNotFood] = useState(false);
  const foodPrompt = useRef<HTMLDivElement>(null);
  const sentPanel = useRef<HTMLElement>(null);
  const formId = useId();

  const named = items.filter((item) => item.name.trim());
  const pieces = named.reduce((sum, item) => sum + item.quantity, 0);
  const full = items.length >= MAX_CUSTOM_ORDER_ITEMS;
  // Food isn't custom-ordered: it's ordered from a campus food shop. A food-sounding list points there first; the
  // student can still send it when it isn't cooked food.
  const showFoodPrompt = !notFood && looksLikeFood(...items.flatMap((item) => [item.name, item.details]), note);

  const update = (key: number, patch: Partial<Draft>) => setItems((current) => current.map((item) => (item.key === key ? { ...item, ...patch } : item)));

  function focusName(key: number) {
    window.setTimeout(() => document.getElementById(`${formId}-name-${key}`)?.focus(), 0);
  }

  function addItem(name = "") {
    if (full) return;
    const item = blank(name);
    setItems((current) => [...current, item]);
    if (!name) focusName(item.key);
  }

  function removeItem(key: number) {
    setItems((current) => (current.length > 1 ? current.filter((item) => item.key !== key) : current));
  }

  /** An idea fills the first empty row, or adds one. */
  function pickIdea(name: string) {
    setError("");
    const empty = items.find((item) => !item.name.trim());
    if (empty) update(empty.key, { name });
    else addItem(name);
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    if (!named.length) {
      setError("Add at least one item.");
      focusName(items[0].key);
      return;
    }
    if (showFoodPrompt) {
      setError("This looks like food. Order it from a food shop, or tap “It’s not food” to send your list.");
      foodPrompt.current?.scrollIntoView({ behavior: "smooth", block: "center" });
      foodPrompt.current?.focus();
      return;
    }
    setBusy(true);
    try {
      const response = await fetch("/api/product-requests", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ items: named.map((item) => ({ name: item.name, details: item.details, quantity: item.quantity })), note }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok || !data.request) throw new Error(data.error || "We couldn’t send that. Please try again.");
      onCreated(data.request as CustomOrderView);
      setSent({ count: named.length });
      // The form shrinks to the "Sent!" panel: bring it into view so the student sees it worked.
      window.requestAnimationFrame(() => sentPanel.current?.scrollIntoView({ behavior: "smooth", block: "center" }));
      setItems([blank()]);
      setNote("");
      setNotFood(false);
    } catch (e) {
      setError(e instanceof Error ? e.message : "We couldn’t send that. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  if (sent) {
    return (
      <section ref={sentPanel} aria-live="polite" className="pk-anim-pop scroll-mt-24 overflow-hidden rounded-3xl bg-[#241600] p-6 text-white shadow-sm sm:p-8">
        <p className="text-5xl" aria-hidden="true">🎉</p>
        <h2 className="mt-3 text-2xl font-black">Sent! We’re on it.</h2>
        <p className="mt-2 max-w-md text-sm leading-6 text-white/80">
          We’re checking shops around campus for {sent.count === 1 ? "your item" : `your ${sent.count} items`}. You’ll get a notification as soon as your price is ready, then you choose delivery and pay right here.
        </p>
        <div className="mt-5 flex flex-wrap gap-2">
          <a href="#your-custom-orders" className="inline-flex min-h-11 items-center rounded-full bg-[#feb80a] px-5 text-sm font-black text-black transition hover:bg-[#ffc933]">See my custom orders</a>
          <button type="button" onClick={() => setSent(null)} className="inline-flex min-h-11 items-center rounded-full border border-white/30 px-5 text-sm font-bold transition hover:bg-white/10">Order something else</button>
        </div>
      </section>
    );
  }

  return (
    <form onSubmit={submit} noValidate className="h-fit rounded-3xl border border-black/[0.06] bg-white p-4 shadow-sm sm:p-6" aria-labelledby={`${formId}-title`}>
      <div className="flex items-start gap-3">
        <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-[#fff4c7] text-2xl" aria-hidden="true">🛍️</span>
        <div>
          <h2 id={`${formId}-title`} className="text-xl font-black leading-tight">Wetin you need?</h2>
          <p className="mt-1 text-sm leading-6 text-black/65">List anything that isn’t in the marketplace. We find it, send you one price, and bring it to you.</p>
        </div>
      </div>

      <ol className="mt-5 grid gap-3" aria-label="Your items">
        {items.map((item, index) => (
          <li key={item.key} className="pk-anim-rise rounded-2xl border border-black/10 bg-[#fffdf7] p-3 sm:p-4">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-2 text-xs font-black uppercase tracking-wide text-black/55">
                <span className="flex h-6 w-6 items-center justify-center rounded-full bg-black text-[0.7rem] text-[#feb80a]">{index + 1}</span>
                Item {index + 1}
              </span>
              {items.length > 1 && (
                <button type="button" onClick={() => removeItem(item.key)} aria-label={`Remove item ${index + 1}${item.name.trim() ? `, ${item.name.trim()}` : ""}`} className="flex h-10 w-10 items-center justify-center rounded-full text-black/50 transition hover:bg-black/5 hover:text-black">
                  <Icon name="trash" className="h-[18px] w-[18px]" />
                </button>
              )}
            </div>
            <label htmlFor={`${formId}-name-${item.key}`} className="sr-only">Item {index + 1} name</label>
            <input
              id={`${formId}-name-${item.key}`}
              value={item.name}
              maxLength={ITEM_NAME_MAX}
              onChange={(event) => update(item.key, { name: event.target.value })}
              placeholder={PLACEHOLDERS[index % PLACEHOLDERS.length]}
              autoComplete="off"
              className={`${field} mt-2 font-semibold`}
            />
            <div className="mt-2 flex items-stretch gap-2">
              <label htmlFor={`${formId}-details-${item.key}`} className="sr-only">Item {index + 1} details (optional)</label>
              <input
                id={`${formId}-details-${item.key}`}
                value={item.details}
                maxLength={ITEM_DETAILS_MAX}
                onChange={(event) => update(item.key, { details: event.target.value })}
                placeholder="Size, brand, colour"
                autoComplete="off"
                className={`${field} min-w-0 flex-1 text-sm`}
              />
              <div className="flex shrink-0 items-center rounded-xl border border-black/15 bg-white" role="group" aria-label={`Quantity for item ${index + 1}`}>
                <button type="button" onClick={() => update(item.key, { quantity: Math.max(1, item.quantity - 1) })} disabled={item.quantity <= 1} aria-label="One less" className="flex h-12 w-10 items-center justify-center rounded-l-xl text-black/70 transition hover:bg-black/5 disabled:opacity-30">
                  <Icon name="minus" className="h-4 w-4" strokeWidth={2.4} />
                </button>
                <output aria-live="polite" aria-label={`Quantity ${item.quantity}`} className="w-7 text-center text-base font-black tabular-nums">{item.quantity}</output>
                <button type="button" onClick={() => update(item.key, { quantity: Math.min(ITEM_QUANTITY_MAX, item.quantity + 1) })} disabled={item.quantity >= ITEM_QUANTITY_MAX} aria-label="One more" className="flex h-12 w-10 items-center justify-center rounded-r-xl text-black/70 transition hover:bg-black/5 disabled:opacity-30">
                  <Icon name="plus" className="h-4 w-4" strokeWidth={2.4} />
                </button>
              </div>
            </div>
          </li>
        ))}
      </ol>

      <button type="button" onClick={() => addItem()} disabled={full} className="mt-3 flex min-h-12 w-full items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-black/15 text-sm font-black text-black/70 transition hover:border-black/40 hover:bg-black/[0.02] hover:text-black disabled:cursor-not-allowed disabled:opacity-50">
        <Icon name="plus" className="h-4 w-4" strokeWidth={2.4} />
        {full ? `That’s the max: ${MAX_CUSTOM_ORDER_ITEMS} items` : "Add another item"}
        <span className="font-semibold text-black/40">{items.length}/{MAX_CUSTOM_ORDER_ITEMS}</span>
      </button>

      <div className="mt-4">
        <p className="text-xs font-bold text-black/50">Need ideas? Tap to add</p>
        <div className="mt-2 flex flex-wrap gap-1.5">
          {IDEAS.map((idea) => (
            <button key={idea.name} type="button" onClick={() => pickIdea(idea.name)} disabled={full && !items.some((item) => !item.name.trim())} className="pk-chip text-xs disabled:opacity-40">
              <span aria-hidden="true">{idea.emoji}</span> {idea.name}
            </button>
          ))}
        </div>
      </div>

      {showFoodPrompt && (
        <div ref={foodPrompt} tabIndex={-1} role="status" className="pk-anim-rise mt-4 rounded-2xl bg-[#1f1300] p-4 text-white outline-none focus-visible:ring-2 focus-visible:ring-[#feb80a]">
          <p className="text-base font-black">🍲 Looks like food!</p>
          <p className="mt-1 text-sm leading-6 text-white/80">No need for a custom order. Order it straight from a campus food shop: pick a shop, choose your food and pay. PackAM brings it to you.</p>
          <div className="mt-3 flex flex-wrap gap-2">
            <Link href="/food" className="inline-flex min-h-11 items-center rounded-full bg-[#feb80a] px-5 text-sm font-black text-black transition hover:bg-[#ffc933]">Order food now →</Link>
            <button type="button" onClick={() => { setNotFood(true); setError(""); }} className="inline-flex min-h-11 items-center rounded-full border border-white/30 px-4 text-sm font-bold text-white transition hover:bg-white/10">It’s not food</button>
          </div>
        </div>
      )}

      <label htmlFor={`${formId}-note`} className="mt-5 block text-sm font-black">Anything else we should know? <span className="font-medium text-black/45">(optional)</span></label>
      <textarea id={`${formId}-note`} value={note} maxLength={ORDER_NOTE_MAX} onChange={(event) => setNote(event.target.value)} rows={2} placeholder="e.g. Any brand is fine. Need it before Friday." className={`${field} mt-2 min-h-20 py-3 text-sm`} />

      {error && <p role="alert" className="mt-3 rounded-xl bg-red-50 px-3 py-2 text-sm font-semibold text-red-800">{error}</p>}

      <button type="submit" disabled={busy} aria-busy={busy} className="mt-5 flex min-h-[3.25rem] w-full items-center justify-center gap-2 rounded-full bg-black px-5 text-base font-black text-white transition hover:bg-[#262626] disabled:opacity-50">
        {busy ? <span className="h-4 w-4 animate-spin rounded-full border-2 border-current border-r-transparent" aria-hidden="true" /> : null}
        {busy ? "Sending…" : named.length > 1 ? `Send my list · ${named.length} items` : "Send custom order"}
        {!busy && <span className="flex h-6 w-6 items-center justify-center rounded-full bg-[#feb80a] text-black"><Icon name="arrowRight" className="h-3.5 w-3.5" strokeWidth={3} /></span>}
      </button>
      <p className="mt-2.5 text-center text-xs text-black/55">
        {pieces > 0 ? `${pieces} ${pieces === 1 ? "piece" : "pieces"} · ` : ""}Free to ask. You only pay if you like the price.
      </p>
    </form>
  );
}
