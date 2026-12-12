/**
 * Avenz payment hub webhook handling on top of the shared provider verification core (opay-verification.ts).
 *
 * Order of checks: HMAC-SHA256 signature over `${t}.${rawBody}` → product id → event type → PackAM attempt
 * lookup → the hub's payment API (the only authority) → shared, idempotent finalisation. Responses follow the
 * hub's retry contract: 2xx means handled (applied, safely ignored, or sent to review), anything else means
 * "retry later" (the hub retries for about two days).
 *
 * Dependencies are injected so the logic is testable without a database or network.
 */
import { describePaymentError } from "./payment-errors";
import { AVENZ_PAYMENT_EVENTS, parseAvenzWebhook, verifyAvenzPayment, verifyAvenzSignature, type AvenzPayment } from "./providers/avenz-core";
import { referenceTail, routeVerificationError, verifyAndApplyOpayPayment, type PaymentAttemptForVerification, type VerificationDeps } from "./opay-verification";

type HandlerResponse = { status: number; body?: Record<string, unknown> };

/** The hub's record rules, plugged into the shared verification core. */
export function avenzRecordRules(productId: () => string): Pick<VerificationDeps<AvenzPayment>, "verifyTransaction" | "provider"> {
  return {
    provider: "AVENZ",
    verifyTransaction: (payment, expected) => verifyAvenzPayment(payment, expected, productId()),
  };
}

export type AvenzWebhookDeps = VerificationDeps<AvenzPayment> & {
  /** Returns the hub product id and webhook secret; throws if the hub isn't configured. */
  settings: () => { productId: string; webhookSecret: string };
  findAttempt: (reference: string) => Promise<PaymentAttemptForVerification | null>;
};

const ACTIONABLE_EVENTS = new Set<string>(AVENZ_PAYMENT_EVENTS);

export async function handleAvenzWebhook(rawBody: string, signature: string | null, deps: AvenzWebhookDeps, nowMs = Date.now()): Promise<HandlerResponse> {
  let settings: { productId: string; webhookSecret: string };
  try {
    settings = deps.settings();
  } catch (error) {
    // Nothing can be authenticated yet, so nothing may be applied; ask the hub to retry later.
    deps.log.error("avenz_webhook_unconfigured", describePaymentError(error));
    return { status: 503, body: { error: "Webhook could not be verified yet." } };
  }
  if (!verifyAvenzSignature(rawBody, signature, settings.webhookSecret, nowMs)) {
    deps.log.warn("avenz_webhook_signature_rejected", {});
    return { status: 401, body: { error: "Invalid signature." } };
  }
  const event = parseAvenzWebhook(rawBody);
  if (!event) return { status: 400, body: { error: "Invalid webhook." } };
  if (event.productId !== settings.productId) {
    deps.log.error("avenz_webhook_wrong_product", { refTail: referenceTail(event.productRef) });
    return { status: 400, body: { error: "Webhook is for another product." } };
  }
  const reference = event.productRef;
  if (!ACTIONABLE_EVENTS.has(event.event)) {
    // e.g. payment.refunded: refunds are started by an Avenz admin, who handles the PackAM order by hand.
    deps.log.info("avenz_webhook_ignored", { event: event.event.slice(0, 40), refTail: referenceTail(reference) });
    return { status: 200 };
  }

  let attempt: PaymentAttemptForVerification | null;
  try {
    attempt = await deps.findAttempt(reference);
  } catch (error) {
    deps.log.warn("avenz_webhook_lookup_failed", { refTail: referenceTail(reference), ...describePaymentError(error) });
    return { status: 503, body: { error: "Webhook could not be processed yet." } };
  }
  if (!attempt) {
    deps.log.error("avenz_webhook_unknown_reference", { refTail: referenceTail(reference) });
    return { status: 200 };
  }

  try {
    // The webhook's own amount and status are never trusted: the hub's payment API decides.
    await verifyAndApplyOpayPayment(attempt, deps, { callbackTransactionId: event.avenzRef });
    return { status: 200 };
  } catch (error) {
    const routed = await routeVerificationError(error, reference, "avenz verification mismatch", deps);
    return routed.underReview ? { status: 200 } : { status: 503, body: { error: "Webhook could not be processed yet." } };
  }
}
