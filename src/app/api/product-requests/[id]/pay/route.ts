import { auth } from "../../../../../auth";
import { db } from "../../../../../lib/db";
import { createCustomOrderPaymentAttempt } from "../../../../../lib/payments/payment-lifecycle";
import { checkoutProvider, createHostedCheckout } from "../../../../../lib/payments/gateways";
import { consumeRateLimit } from "../../../../../lib/rate-limit";
import { CheckoutAttemptMismatchError, DeliveryTierUnavailableError, PriceChangedError } from "../../../../../lib/payments/payment-errors";
import { isSchemaBehindCode, schemaBehindCodeResponse } from "../../../../../lib/db-errors";
import { parseCheckoutDeliveryRequest } from "../../../../../lib/delivery-tiers";
import { manualTransferAccount } from "../../../../../lib/payments/manual-transfer";
import { ensureManualCheckout } from "../../../../../lib/payments/manual-transfer-store";
import { OrderingClosedError, orderingClosedBody } from "../../../../../lib/ordering-hours";
import { OutsideServiceAreaError } from "../../../../../lib/service-area";
import { CustomOrderError } from "../../../../../lib/custom-orders/custom-order-store";

type Context = { params: Promise<{ id: string }> };

/**
 * Starts (or resumes) payment for one of the student's priced custom orders: the quoted price times the quantity, plus
 * the fee of the delivery speed they chose. Same contract as /api/payments/create: the browser sends the delivery
 * location, speed and the total it showed; the amount charged is the server's, and never one the student hasn't seen.
 */
export async function POST(request: Request, context: Context) {
  const session = await auth();
  if (!session?.user) return Response.json({ error: "Sign in to continue." }, { status: 401 });
  if (session.user.role !== "STUDENT") return Response.json({ error: "Only students can pay for a PackAM order." }, { status: 403 });
  const rate = await consumeRateLimit(`opay-create:${session.user.id}`, 10, 10 * 60 * 1000);
  if (!rate.allowed) return Response.json({ error: "Please wait a little before trying payment again." }, { status: 429, headers: { "Retry-After": String(rate.retryAfterSeconds) } });

  const { id } = await context.params;
  const idempotencyKey = request.headers.get("Idempotency-Key");
  let body: unknown;
  try { body = await request.json(); } catch { return Response.json({ error: "Choose a delivery location to continue." }, { status: 400 }); }
  const record = body && typeof body === "object" && !Array.isArray(body) ? body as Record<string, unknown> : {};
  const deliveryLocationId = record.deliveryLocationId;
  const deliveryInstructions = record.deliveryInstructions;
  if (!id || id.length > 64 || typeof deliveryLocationId !== "string" || !deliveryLocationId || !idempotencyKey) {
    return Response.json({ error: "Choose a delivery location to continue." }, { status: 400 });
  }
  if (deliveryInstructions !== undefined && (typeof deliveryInstructions !== "string" || deliveryInstructions.length > 500)) {
    return Response.json({ error: "Delivery instructions must be 500 characters or fewer." }, { status: 400 });
  }
  const reviewedTotal = record.reviewedTotal;
  if (typeof reviewedTotal !== "number" || !Number.isSafeInteger(reviewedTotal) || reviewedTotal < 0) {
    return Response.json({ error: "Refresh this page to see your total, then pay." }, { status: 400 });
  }
  const delivery = parseCheckoutDeliveryRequest(body);
  if (!delivery.ok) return Response.json({ error: delivery.error, code: delivery.code }, { status: 400 });

  const transferAccount = manualTransferAccount(process.env);
  if (checkoutProvider() === "MANUAL" && !transferAccount) {
    console.error("CUSTOM ORDER PAY: PAYMENT_PROVIDER is MANUAL but MANUAL_TRANSFER_* is incomplete; refusing checkout.");
    return Response.json({ error: "Payment is unavailable right now. Please try again a little later." }, { status: 503 });
  }

  try {
    const attempt = await createCustomOrderPaymentAttempt(checkoutProvider(), {
      requestId: id,
      deliveryLocationId,
      idempotencyKey,
      deliveryInstructions: typeof deliveryInstructions === "string" ? deliveryInstructions.trim() || null : undefined,
      reviewedTotal,
      tier: delivery.tier,
      reviewedDeliveryFee: delivery.reviewedDeliveryFee,
    });
    if (attempt.status === "SUCCESS" || attempt.status === "FAILED") {
      return Response.json({ error: "Start a new payment from your custom order." }, { status: 409 });
    }
    const reference = attempt.transactionReference!;
    const stored = await db.payment.findUnique({ where: { transactionReference: reference }, select: { cashierUrl: true } });
    if (stored?.cashierUrl) return Response.json({ cashierUrl: stored.cashierUrl, provider: attempt.provider });
    if (attempt.provider === "MANUAL") {
      if (!transferAccount) return Response.json({ error: "Payment is unavailable right now. Please try again a little later." }, { status: 503 });
      return Response.json({ cashierUrl: await ensureManualCheckout(reference), provider: attempt.provider });
    }

    const [student, customOrder] = await Promise.all([
      db.user.findUnique({ where: { id: session.user.id }, select: { id: true, firstName: true, lastName: true, email: true, phone: true } }),
      db.productRequest.findUnique({ where: { id }, select: { requestedName: true, quantity: true } }),
    ]);
    if (!student) throw new Error("Authenticated student account not found.");
    const appUrl = process.env.APP_URL;
    if (!appUrl) throw new Error("APP_URL is required for payment return and webhook URLs.");
    const baseUrl = new URL(appUrl);
    if (baseUrl.protocol !== "https:" && process.env.NODE_ENV === "production") throw new Error("APP_URL must use HTTPS in production.");
    const checkout = await createHostedCheckout(attempt.provider, {
      reference,
      amount: attempt.amount,
      productName: "PackAM custom order",
      description: customOrder ? `Custom order: ${customOrder.requestedName} × ${customOrder.quantity}` : "PackAM custom order",
      customer: { id: student.id, name: [student.firstName, student.lastName].filter(Boolean).join(" "), email: student.email, phone: student.phone ?? undefined },
      returnPath: "/checkout/payment-result",
      returnQuery: { reference },
      baseUrl,
      metadata: { packamReference: reference, kind: "CUSTOM_ORDER", customOrderId: id },
    });
    // Only the first checkout for an attempt is stored; a concurrent duplicate keeps the original link.
    const saved = await db.payment.updateMany({
      where: { transactionReference: reference, cashierUrl: null, status: "PENDING" },
      data: { cashierUrl: checkout.checkoutUrl, providerCheckoutReference: checkout.providerCheckoutReference },
    });
    if (saved.count !== 1) {
      const current = await db.payment.findUnique({ where: { transactionReference: reference }, select: { cashierUrl: true } });
      if (current?.cashierUrl) return Response.json({ cashierUrl: current.cashierUrl, provider: attempt.provider });
      throw new Error("Checkout details could not be saved.");
    }
    return Response.json({ cashierUrl: checkout.checkoutUrl, provider: attempt.provider });
  } catch (error) {
    if (error instanceof CustomOrderError) return Response.json({ error: `${error.message} Nothing has been charged.`, code: "CUSTOM_ORDER_NOT_PAYABLE" }, { status: error.status });
    if (error instanceof OrderingClosedError) return Response.json(orderingClosedBody(error), { status: 409 });
    if (error instanceof OutsideServiceAreaError) return Response.json({ error: `${error.message} Nothing has been charged.`, code: "OUTSIDE_SERVICE_AREA" }, { status: 409 });
    if (error instanceof PriceChangedError) {
      return Response.json({ error: "The delivery price changed. Check the new total before paying.", code: "PRICE_CHANGED", revised: error.revised }, { status: 409 });
    }
    if (error instanceof DeliveryTierUnavailableError) {
      return Response.json({ error: `${error.label} isn’t available right now. Choose another delivery speed. Nothing has been charged.`, code: "DELIVERY_TIER_UNAVAILABLE", tier: error.tier }, { status: 409 });
    }
    if (error instanceof CheckoutAttemptMismatchError) {
      return Response.json({ error: "This payment was started with a different delivery speed. Refresh, then pay. Nothing has been charged.", code: "CHECKOUT_CHANGED" }, { status: 409 });
    }
    if (isSchemaBehindCode(error)) return schemaBehindCodeResponse(error, "POST /api/product-requests/[id]/pay");
    console.error("CUSTOM ORDER PAY ERROR:", error instanceof Error ? error.name : "Unknown error");
    const message = error instanceof Error && /delivery location|not active|orders are paused|paused/i.test(error.message)
      ? error.message
      : "We couldn't start your payment. Please try again.";
    return Response.json({ error: message }, { status: 400 });
  }
}
