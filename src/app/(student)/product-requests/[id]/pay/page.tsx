import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { requireRole } from "../../../../../lib/auth-guard";
import { db } from "../../../../../lib/db";
import { readDeliveryTierQuotes } from "../../../../../lib/delivery-tier-store";
import { orderingClock } from "../../../../../lib/ordering-hours";
import { checkoutProvider } from "../../../../../lib/payments/gateways";
import { providerName } from "../../../../../lib/payments/provider-selection";
import { quoteState } from "../../../../../lib/custom-orders/custom-order-rules";
import { CustomOrderPayClient } from "../../../../../components/student/CustomOrderPayClient";

type PageProps = { params: Promise<{ id: string }> };

/** Pay for a priced custom order: the items PackAM found, at their prices, plus the delivery speed the student picks. */
export default async function CustomOrderPayPage({ params }: PageProps) {
  const { id } = await params;
  const session = await requireRole("STUDENT", `/product-requests/${id}/pay`);
  const request = await db.productRequest.findFirst({
    where: { id, userId: session.user.id },
    select: { id: true, status: true, quoteNote: true, quoteExpiresAt: true, orderId: true, items: { orderBy: { position: "asc" }, select: { id: true, name: true, details: true, quantity: true, status: true, unitPrice: true } } },
  });
  if (!request) notFound();
  if (request.status === "ORDERED" && request.orderId) redirect(`/orders/${request.orderId}`);
  const quote = quoteState(request);
  if (quote.kind !== "payable") redirect("/product-requests");

  const [tierQuotes, unconfirmed] = await Promise.all([
    readDeliveryTierQuotes(db),
    // A payment for this custom order that we haven't confirmed yet: warn before the student pays twice.
    db.payment.findFirst({
      where: { userId: session.user.id, orderId: null, status: { in: ["PENDING", "RECONCILIATION_REQUIRED"] }, cashierUrl: { not: null }, checkoutSnapshot: { path: ["customOrderId"], equals: request.id } },
      orderBy: { createdAt: "desc" },
      select: { transactionReference: true, amount: true },
    }),
  ]);
  const payWith = providerName(checkoutProvider());

  return (
    <main className="min-h-screen pb-32 lg:pb-20">
      <div className="packam-container pt-5 sm:pt-10">
        <Link href="/product-requests" className="inline-flex min-h-11 items-center text-sm font-bold text-black/55 transition hover:text-black focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-black">← Custom orders</Link>
        <div className="mt-4 max-w-2xl">
          <p className="pk-eyebrow">🧾 Custom order</p>
          <h1 className="pk-page-title mt-2">Pay for your custom order</h1>
          <p className="pk-muted mt-2 text-sm leading-6">We found {quote.found.length === 1 ? "it" : quote.notFound.length ? `${quote.found.length} of your ${quote.found.length + quote.notFound.length} items` : `all ${quote.found.length} items`}! Choose where to deliver and how fast, then pay securely with {payWith}.</p>
        </div>
        {unconfirmed?.transactionReference && (
          <section role="status" className="mt-5 max-w-2xl rounded-2xl border border-[#e8c238] bg-[#fff8df] p-4 text-sm leading-6">
            <p className="font-black">Hold on — you have a payment we’re still confirming (₦{unconfirmed.amount.toLocaleString()}).</p>
            <p className="mt-1 text-black/70">If you already paid, check it first so you don’t pay twice.</p>
            <Link href={`/checkout/payment-result?reference=${encodeURIComponent(unconfirmed.transactionReference)}`} className="mt-2 inline-flex min-h-11 items-center font-bold underline underline-offset-4">Check that payment →</Link>
          </section>
        )}
        <div className="mt-5 sm:mt-7">
          <CustomOrderPayClient
            request={{ id: request.id, note: request.quoteNote, found: quote.found, notFound: quote.notFound, itemsTotal: quote.itemsTotal, expiresAt: quote.expiresAt.toISOString() }}
            tiers={tierQuotes.quotes}
            ordering={orderingClock()}
            providerName={payWith}
            payByTransfer={checkoutProvider() === "MANUAL"}
          />
        </div>
      </div>
    </main>
  );
}
