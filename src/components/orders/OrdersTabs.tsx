import Link from "next/link";

/**
 * Orders | Custom orders, at the top of both pages: custom orders live with the student's orders. A dot marks
 * Custom orders when a price is ready to pay.
 */
export function OrdersTabs({ current, customOrderReady = false }: { current: "orders" | "custom"; customOrderReady?: boolean }) {
  const tab = (active: boolean) =>
    `relative inline-flex min-h-11 flex-1 items-center justify-center gap-1.5 rounded-full px-4 text-sm font-black transition sm:flex-none ${active ? "bg-black text-white" : "text-black/60 hover:text-black"}`;
  return (
    <nav aria-label="Orders and custom orders" className="mb-5 inline-flex w-full rounded-full border border-black/[0.08] bg-white p-1 sm:w-auto">
      <Link href="/orders" aria-current={current === "orders" ? "page" : undefined} className={tab(current === "orders")}>Orders</Link>
      <Link href="/product-requests" aria-current={current === "custom" ? "page" : undefined} className={tab(current === "custom")}>
        Custom orders
        {customOrderReady && (
          <span className="flex h-2.5 w-2.5 rounded-full bg-[#e5484d]">
            <span className="sr-only">, a price is ready to pay</span>
          </span>
        )}
      </Link>
    </nav>
  );
}
