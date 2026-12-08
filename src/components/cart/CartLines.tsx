"use client";

import Image from "next/image";
import Link from "next/link";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { useCartExperience } from "./CartExperience";
import { Icon } from "../ui/Icon";
import { productImageDeliveryUrl } from "../../lib/cloudinary-url";
import { productGlyph } from "../../lib/products/category-display";

export type CartLineView = {
  id: string;
  name: string;
  /** Plate contents or chosen options, in words. */
  detail: string | null;
  href: string;
  imageUrl: string | null;
  category: string;
  quantity: number;
  unitPrice: number;
  /** Why it can't be bought right now. */
  problem: string | null;
};

const naira = (amount: number) => `₦${amount.toLocaleString("en-NG")}`;

/**
 * One cart's lines with quantity controls. Changes go through the cart API (PATCH / DELETE /api/cart, the same calls
 * checkout makes); the page then re-renders from the server, so every price and total shown is the server's.
 */
export function CartLines({ lines: initial, food }: { lines: CartLineView[]; food: boolean }) {
  const router = useRouter();
  const { setSummary } = useCartExperience();
  const [lines, setLines] = useState(initial);
  const [synced, setSynced] = useState(initial);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState("");
  // Fresh server lines after a refresh replace the local copy.
  if (initial !== synced) {
    setSynced(initial);
    setLines(initial);
  }

  async function change(id: string, quantity: number) {
    if (busy) return;
    const previous = lines;
    setBusy(id);
    setError("");
    setLines(quantity < 1 ? lines.filter((line) => line.id !== id) : lines.map((line) => (line.id === id ? { ...line, quantity } : line)));
    try {
      const removing = quantity < 1;
      const response = await fetch("/api/cart", {
        method: removing ? "DELETE" : "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(removing ? { itemId: id } : { itemId: id, quantity }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(typeof data.error === "string" ? data.error : "We couldn’t update your cart. Try again.");
      if (data.summary) setSummary(data.summary);
      router.refresh();
    } catch (e) {
      setLines(previous);
      setError(e instanceof Error ? e.message : "We couldn’t update your cart. Try again.");
    } finally {
      setBusy(null);
    }
  }

  return (
    <div>
      {error && <p role="alert" className="mb-3 rounded-xl bg-red-50 px-3 py-2 text-sm font-semibold text-red-700">{error}</p>}
      <ul className="divide-y divide-black/[0.07]">
        {lines.map((line) => (
          <li key={line.id} className="flex gap-3 py-3.5 first:pt-0 last:pb-0 sm:gap-4">
            <Link href={line.href} tabIndex={-1} aria-hidden="true" className="pk-media pk-media-cream relative h-[4.5rem] w-[4.5rem] shrink-0 overflow-hidden rounded-xl sm:h-20 sm:w-20">
              {line.imageUrl
                ? <Image src={productImageDeliveryUrl(line.imageUrl)} alt="" fill sizes="80px" className="object-cover" />
                : <span className="flex h-full items-center justify-center text-2xl">{food ? "🍲" : productGlyph(line.name, line.category)}</span>}
            </Link>
            <div className="min-w-0 flex-1">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <Link href={line.href} className="line-clamp-2 text-sm font-bold leading-5 hover:underline sm:text-[0.9375rem]">{line.name}</Link>
                  {line.detail && <p className="mt-0.5 text-xs leading-5 text-black/60 sm:text-sm">{line.detail}</p>}
                  {line.problem
                    ? <p className="mt-0.5 text-xs font-semibold text-[#c92d24] sm:text-sm">{line.problem}</p>
                    : <p className="mt-0.5 text-xs text-black/55 sm:text-sm">{naira(line.unitPrice)} each</p>}
                </div>
                <p className="shrink-0 text-right text-sm font-black sm:text-base">{naira(line.unitPrice * line.quantity)}</p>
              </div>
              <div className="mt-2 flex items-center justify-between gap-2">
                <div className="flex h-10 items-center rounded-full border border-black/10 bg-white" role="group" aria-label={`${line.name} quantity`}>
                  <button type="button" onClick={() => void change(line.id, line.quantity - 1)} disabled={busy !== null} aria-label={line.quantity === 1 ? `Remove ${line.name}` : `Decrease ${line.name} quantity`} className="flex h-10 w-10 items-center justify-center rounded-l-full transition hover:bg-black/5 focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-black disabled:opacity-40">
                    <Icon name={line.quantity === 1 ? "trash" : "minus"} className="h-4 w-4" strokeWidth={2.4} />
                  </button>
                  <span className="w-8 text-center text-sm font-black" aria-live="polite">{busy === line.id ? "…" : line.quantity}</span>
                  <button type="button" onClick={() => void change(line.id, line.quantity + 1)} disabled={busy !== null || line.quantity >= 99} aria-label={`Increase ${line.name} quantity`} className="flex h-10 w-10 items-center justify-center rounded-r-full transition hover:bg-black/5 focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-black disabled:opacity-40">
                    <Icon name="plus" className="h-4 w-4" strokeWidth={2.4} />
                  </button>
                </div>
                <button type="button" onClick={() => void change(line.id, 0)} disabled={busy !== null} className="min-h-10 px-1 text-xs font-bold text-black/55 underline underline-offset-4 transition hover:text-red-700 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-black disabled:opacity-40 sm:text-sm">Remove</button>
              </div>
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}
