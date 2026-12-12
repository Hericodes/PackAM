import { db } from "../../../../lib/db";
import { avenzStatusDeps } from "../../../../lib/payments/gateways";
import { handleAvenzWebhook } from "../../../../lib/payments/avenz-verification";
import { avenzConfig } from "../../../../lib/payments/providers/avenz";
import type { AvenzPayment } from "../../../../lib/payments/providers/avenz-core";
import type { VerificationDeps } from "../../../../lib/payments/opay-verification";

export const runtime = "nodejs";

/**
 * Avenz payment hub webhook (register https://www.packam.app/api/webhooks/avenz as PackAM's webhook URL in the
 * hub's admin). The signature is checked against the exact raw bytes, so the body is read as text, never re-serialised.
 */
export async function POST(request: Request) {
  const rawBody = await request.text();
  if (rawBody.length > 100_000) return Response.json({ error: "Webhook too large." }, { status: 413 });

  const result = await handleAvenzWebhook(rawBody, request.headers.get("x-avenz-signature"), {
    ...(avenzStatusDeps as VerificationDeps<AvenzPayment>),
    settings: () => {
      const { productId, webhookSecret } = avenzConfig();
      return { productId, webhookSecret };
    },
    findAttempt: async (reference) => {
      const attempt = await db.payment.findFirst({
        where: { transactionReference: reference, provider: "AVENZ" },
        select: { amount: true, currency: true, providerCheckoutReference: true },
      });
      return attempt && { reference, amount: attempt.amount, currency: attempt.currency, providerCheckoutReference: attempt.providerCheckoutReference };
    },
  });
  return result.body ? Response.json(result.body, { status: result.status }) : new Response(null, { status: result.status });
}
