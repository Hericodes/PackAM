import Link from "next/link";
import { Icon } from "../ui/Icon";

const IDEAS = [
  { emoji: "🥼", name: "Lab coat" },
  { emoji: "🔌", name: "Extension box" },
  { emoji: "🧮", name: "Scientific calculator" },
];

/**
 * The home page's way into custom orders: anything not in the marketplace. An idea opens a custom order with it
 * already filled in.
 */
export function CustomOrderPromo() {
  return (
    <section aria-labelledby="home-custom-order" className="relative mt-6 overflow-hidden rounded-3xl bg-[#fff4c7] p-5 sm:mt-8 sm:p-7">
      <div aria-hidden="true" className="pointer-events-none absolute -right-3 -top-3 select-none text-[5.5rem] leading-none opacity-90 sm:right-6 sm:top-1/2 sm:-translate-y-1/2 sm:text-[7rem]">🛍️</div>
      <div className="relative max-w-[15rem] sm:max-w-md">
        <p className="text-xs font-black uppercase tracking-wide text-[#6b4700]">Not in the marketplace?</p>
        <h2 id="home-custom-order" className="mt-1.5 text-2xl font-black leading-tight">Can’t find it? We go find am.</h2>
      </div>
      <p className="relative mt-2 max-w-md text-sm leading-6 text-black/70">List anything you need. We check shops around campus, send you one price, and bring it to you. Asking is free.</p>
      <ul className="relative mt-4 flex flex-wrap gap-1.5" aria-label="Ideas">
        {IDEAS.map((idea) => (
          <li key={idea.name}>
            <Link href={`/product-requests?name=${encodeURIComponent(idea.name)}`} className="inline-flex min-h-10 items-center gap-1.5 rounded-full bg-white/80 px-3 text-xs font-bold transition hover:bg-white">
              <span aria-hidden="true">{idea.emoji}</span> {idea.name}
            </Link>
          </li>
        ))}
      </ul>
      <Link href="/product-requests" className="relative mt-4 inline-flex min-h-12 items-center gap-2 rounded-full bg-black px-5 text-sm font-black text-white transition hover:bg-[#262626]">
        Start a custom order
        <span className="flex h-5 w-5 items-center justify-center rounded-full bg-[#feb80a] text-black"><Icon name="arrowRight" className="h-3 w-3" strokeWidth={3} /></span>
      </Link>
    </section>
  );
}
