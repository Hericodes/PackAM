import { requireRole } from "../../../lib/auth-guard";
import { ProductRequestList } from "../../../components/student/ProductRequestList";
import { OrdersTabs } from "../../../components/orders/OrdersTabs";

type ProductRequestsPageProps = { searchParams: Promise<{ name?: string }> };

const STEPS = [
  { emoji: "📝", title: "List it", body: "Up to 10 things, any shop on campus." },
  { emoji: "🔎", title: "We find it", body: "We check shops and send you one price." },
  { emoji: "🛵", title: "Pay, we bring it", body: "Pick a delivery speed, pay, relax." },
];

/** Custom orders: anything that isn't in the marketplace. */
export default async function ProductRequestsPage({ searchParams }: ProductRequestsPageProps) {
  await requireRole("STUDENT", "/product-requests");
  const params = await searchParams;
  const initialProductName = (params.name ?? "").trim().slice(0, 120);
  return (
    <main className="min-h-screen">
      <div className="packam-container py-6 sm:py-10">
        <OrdersTabs current="custom" />
        <header className="mb-6 sm:mb-8">
          <p className="pk-eyebrow">Not in the marketplace?</p>
          <h1 className="pk-page-title mt-2">Custom order</h1>
          <p className="pk-muted mt-2 max-w-xl text-sm leading-6 sm:text-base">
            Tell us wetin you need. We go find am, send you the price, and bring am come. Asking is free: you only pay if you like the price.
          </p>
          <ol className="mt-5 grid grid-cols-3 gap-2 sm:max-w-2xl sm:gap-3" aria-label="How custom orders work">
            {STEPS.map((step, index) => (
              <li key={step.title} className="rounded-2xl border border-black/[0.06] bg-white p-3 sm:p-4">
                <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#fff4c7] text-lg sm:h-10 sm:w-10 sm:text-xl" aria-hidden="true">{step.emoji}</span>
                <p className="mt-2 text-xs font-black leading-tight sm:text-sm"><span className="sr-only">Step {index + 1}: </span>{step.title}</p>
                <p className="mt-0.5 hidden text-xs leading-5 text-black/55 sm:block">{step.body}</p>
              </li>
            ))}
          </ol>
        </header>
        <ProductRequestList initialProductName={initialProductName} />
      </div>
    </main>
  );
}
