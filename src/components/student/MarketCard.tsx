import Link from "next/link";
import type { ReactNode } from "react";
import { ProductVisual } from "../products/ProductVisual";

export type CardStatus = { tone: "ok" | "muted" | "warn"; text: string };

const STATUS_TONE: Record<CardStatus["tone"], string> = {
  ok: "text-[#16803c]",
  muted: "text-black/50",
  warn: "text-[#a15c00]",
};

type MarketCardProps = {
  href: string;
  name: string;
  imageUrl?: string | null;
  /** Picks the illustration when there is no photo. */
  imageCategory?: string | null;
  /** Small line above the name: the category, or the food shop. */
  subtitle?: string | null;
  /** Admin badges, e.g. Popular. */
  labels?: string[];
  price: number;
  /** "From" before the price (options or plates cost more). */
  priceFrom?: boolean;
  /** Small note after the price, e.g. "+ ₦300 pack". */
  priceNote?: string | null;
  status: CardStatus;
  /** Over the photo's corner (save for later). */
  corner?: ReactNode;
  /** The card's main action: add to cart, choose options, or why it can't be bought now. */
  action: ReactNode;
  /** Sold out or closed: the photo is dimmed. */
  dimmed?: boolean;
};

/**
 * The one shopping card, for marketplace products and food from campus shops alike, so every grid on PackAM reads
 * the same way: photo, where it's from, name, price, whether you can get it, and one action. Only the photo and the
 * name are links; the corner and action buttons sit outside them, so tapping either never opens the page.
 */
export function MarketCard({ href, name, imageUrl, imageCategory, subtitle, labels = [], price, priceFrom = false, priceNote, status, corner, action, dimmed = false }: MarketCardProps) {
  return (
    <article className="group flex h-full flex-col overflow-hidden rounded-2xl border border-black/[0.08] bg-white transition duration-200 hover:border-black/[0.18] hover:shadow-[0_14px_30px_-20px_rgba(36,22,0,0.5)] focus-within:border-black/25">
      <div className="relative">
        <Link href={href} tabIndex={-1} aria-hidden="true" className="block">
          <ProductVisual
            name={name}
            imageUrl={imageUrl}
            category={imageCategory}
            sizes="(min-width: 1280px) 220px, (min-width: 1024px) 25vw, (min-width: 768px) 33vw, 50vw"
            className={`aspect-square transition duration-300 motion-safe:group-hover:scale-[1.02] ${dimmed ? "opacity-55 grayscale-[35%]" : ""}`}
          />
        </Link>
        {labels.length > 0 && (
          <ul className="pointer-events-none absolute left-2 top-2 flex max-w-[65%] flex-col items-start gap-1" aria-label="Labels">
            {labels.slice(0, 2).map((label) => <li key={label} className="truncate rounded-md bg-packam-yellow px-1.5 py-0.5 text-[0.625rem] font-black uppercase tracking-wide text-packam-brown">{label}</li>)}
          </ul>
        )}
        {corner && <div className="absolute right-2 top-2">{corner}</div>}
      </div>

      <div className="flex flex-1 flex-col p-2.5 sm:p-3">
        {subtitle && <p className="truncate text-[0.6875rem] font-semibold text-black/50 sm:text-xs">{subtitle}</p>}
        <h3 className="mt-0.5 text-[0.8125rem] font-bold leading-[1.15rem] text-black sm:text-sm sm:leading-5">
          <Link
            href={href}
            title={name}
            className="line-clamp-2 rounded-sm decoration-2 underline-offset-2 hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-black"
          >
            {name}
          </Link>
        </h3>
        <div className="mt-auto flex items-end justify-between gap-2 pt-2">
          <div className="min-w-0">
            <p className="flex flex-wrap items-baseline gap-x-1 font-black leading-tight tracking-tight text-black">
              {priceFrom && <span className="text-[0.6875rem] font-bold text-black/50">From</span>}
              <span className="whitespace-nowrap text-[0.9375rem] sm:text-base">₦{price.toLocaleString("en-NG")}</span>
              {priceNote && <span className="whitespace-nowrap text-[0.625rem] font-bold text-black/45 sm:text-[0.6875rem]">{priceNote}</span>}
            </p>
            <p className={`mt-0.5 flex items-center gap-1 text-[0.6875rem] font-semibold ${STATUS_TONE[status.tone]}`}>
              <span aria-hidden="true" className="h-1.5 w-1.5 shrink-0 rounded-full bg-current" />
              <span className="truncate">{status.text}</span>
            </p>
          </div>
          <div className="shrink-0">{action}</div>
        </div>
      </div>
    </article>
  );
}

/** Placeholder with the card's real proportions, so a grid does not jump when products arrive. */
export function MarketCardSkeleton() {
  return (
    <div className="flex h-full flex-col overflow-hidden rounded-2xl border border-black/[0.08] bg-white" aria-hidden="true">
      <div className="pk-skeleton aspect-square rounded-none" />
      <div className="flex flex-1 flex-col gap-1.5 p-2.5 sm:p-3">
        <div className="pk-skeleton h-3 w-2/5" />
        <div className="pk-skeleton h-4 w-4/5" />
        <div className="mt-auto flex items-end justify-between pt-2"><div className="pk-skeleton h-5 w-1/3" /><div className="pk-skeleton h-10 w-10 rounded-full" /></div>
      </div>
    </div>
  );
}

/** The quiet, unclickable action for something that can't be bought right now. */
export function CardUnavailable({ text }: { text: string }) {
  return <span className="flex h-10 items-center rounded-full bg-black/[0.06] px-3 text-xs font-black text-black/55">{text}</span>;
}
