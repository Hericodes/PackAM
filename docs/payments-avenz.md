# Payments through the Avenz payment hub

The Avenz payment hub is Avenz Lab's own payment service. It runs the OPay checkout for every Avenz Lab product, so PackAM no longer needs OPay keys of its own. It plugs into the same payment core as OPay and Paystack (`src/lib/payments`). The core keeps the same attempt references (`packam_<uuid>`), idempotent finalisation, the review queue and the status poll.

## How a payment is confirmed

1. At checkout PackAM calls the hub's `POST /api/payments/create` with the attempt reference (`product_ref`), the amount in kobo, and return links to `/checkout/payment-result?reference=…` (or the print page). It stores the hub's `avenz_ref` as `providerCheckoutReference`, then sends the student to the hub's `checkout_url`.
2. The student pays on OPay's page. The hub verifies OPay's callback, re-queries OPay, and marks the payment SUCCESS or FAILED.
3. The hub POSTs a signed webhook to `/api/webhooks/avenz` (`X-Avenz-Signature: t=…,v1=HMAC-SHA256(secret, "t.body")`, valid for 5 minutes).
4. PackAM acts on a webhook only when the signature is valid, the product id matches, and the event is `payment.succeeded` or `payment.failed`. It then **re-fetches** the payment from the hub with `GET /api/payments/by-product-ref/:reference` and checks every field against the attempt:
   - product
   - reference
   - `avenz_ref`
   - amount in kobo
   - NGN
5. Any disagreement goes to the review queue (`RECONCILIATION_REQUIRED`). Hub outages answer 503, so the hub retries (backoff for about two days).
6. The student's status poll (`/api/payments/status`) asks the hub the same way. The browser redirect back from the hub is never treated as proof of payment.

Hub statuses map as follows:

| Hub status | Effect in PackAM |
| --- | --- |
| SUCCESS | Paid |
| FAILED | Failed. The hub fails a payment only after its 60-minute window closes, so a declined card can be retried on the same checkout. |
| PENDING | Pending |
| REFUNDED | Sent to review |

`payment.refunded` events are acknowledged and logged only. Refunds are started from the hub's admin, and whoever refunds handles the PackAM order.

## Setup

1. **Database:** apply migration `20261212090000_avenz_payment_hub`, which adds the enum value `AVENZ`:
   - Command: `npx prisma migrate deploy --config prisma7.config.ts`, with `DIRECT_URL` set.
   - Do this before setting `PAYMENT_PROVIDER=AVENZ`.
   - The code is safe to deploy first: nothing uses the new value until then.
2. **Hub admin → Products → PackAM:**
   - Website `https://www.packam.app`
   - Webhook URL `https://www.packam.app/api/webhooks/avenz`
   - The return links PackAM sends must be on a registered address, so `APP_URL` must be `https://www.packam.app`. The hub does not follow redirects, so use `www`.
3. **Environment variables** (Vercel, for both Production and Preview):

   | Variable | Value |
   | --- | --- |
   | `AVENZ_BASE_URL` | The hub's address, no path, e.g. `https://avenzlab-production.up.railway.app` |
   | `AVENZ_PRODUCT_ID` | `packam` |
   | `AVENZ_API_KEY` | The `avz_test_…` key shown once when the product was registered |
   | `AVENZ_WEBHOOK_SECRET` | The `whsec_…` secret shown with it |
   | `PAYMENT_PROVIDER` | `AVENZ` (switches *new* checkouts; existing attempts keep their provider) |

   Live keys (`avz_live_…`) are refused unless `AVENZ_LIVE_APPROVED=true` is also set.
4. **Test:** place one order in test mode. Use OPay's sandbox card on the hub's checkout:
   - Card 5061 4604 1012 1111 104
   - Expiry 12/99
   - CVV 560
   - PIN 1104
   - OTP 543210

   Then check that the order reaches PAYMENT_CONFIRMED and that the hub's admin shows the webhook delivered.

**Rollback:** set `PAYMENT_PROVIDER` back to `OPAY`, `PAYSTACK` or `MANUAL`. Payments already started through the hub keep being confirmed through it.
