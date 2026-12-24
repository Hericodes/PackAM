/**
 * Avenz payment hub rules with no network or database access, so they are unit-tested directly.
 *
 * The hub (Avenz Lab's own payment service) runs the OPay checkout, verifies OPay's callback and re-queries
 * OPay itself, then tells PackAM. PackAM keeps its usual trust model on top of that:
 * - A webhook is only a signed *trigger*. Its body is authenticated with HMAC-SHA256 over `${t}.${rawBody}`
 *   (header `X-Avenz-Signature: t=<unix>,v1=<hex>`), then PackAM re-fetches the payment from the hub's API
 *   and trusts only that record.
 * - A browser redirect back from the hub is never evidence of payment.
 * - Amounts are whole naira in PackAM and kobo at the hub; both sides are compared exactly.
 */
import { createHmac, timingSafeEqual } from "node:crypto";
import { AvenzConfigurationError, AvenzVerificationMismatchError } from "../payment-errors";

export function toAvenzKobo(amountInNaira: number) {
  if (!Number.isSafeInteger(amountInNaira) || amountInNaira <= 0 || amountInNaira > Math.floor(Number.MAX_SAFE_INTEGER / 100)) {
    throw new Error("PackAM payment amount must be a positive whole-naira amount.");
  }
  return amountInNaira * 100;
}

/** How far a webhook's signed timestamp may be from now. The hub signs each delivery attempt afresh. */
export const AVENZ_SIGNATURE_TOLERANCE_SECONDS = 300;

/**
 * Valid only if the header carries a fresh timestamp and `v1` is the hex HMAC-SHA256 of `${t}.${rawBody}`
 * with the webhook secret. Constant-time comparison; any missing or malformed input is simply invalid.
 */
export function verifyAvenzSignature(rawBody: string, header: string | null | undefined, secret: string, nowMs = Date.now()) {
  if (!header || !secret) return false;
  const parts = new Map<string, string>();
  for (const piece of header.split(",")) {
    const at = piece.indexOf("=");
    if (at > 0) parts.set(piece.slice(0, at).trim(), piece.slice(at + 1).trim());
  }
  const t = parts.get("t") ?? "";
  const v1 = parts.get("v1") ?? "";
  if (!/^\d{1,12}$/.test(t) || !/^[0-9a-f]{64}$/i.test(v1)) return false;
  if (Math.abs(nowMs / 1000 - Number(t)) > AVENZ_SIGNATURE_TOLERANCE_SECONDS) return false;
  const expected = createHmac("sha256", secret).update(`${t}.${rawBody}`, "utf8").digest();
  const given = Buffer.from(v1, "hex");
  return given.length === expected.length && timingSafeEqual(given, expected);
}

/**
 * Hub payment statuses → PackAM. SUCCESS is paid and FAILED is final (the hub fails a payment only when its
 * checkout window has closed or OPay's verified amount was wrong). REFUNDED is money returned after a success:
 * never treated as paid or failed automatically. Anything else stays pending.
 */
export function mapAvenzStatus(status: unknown): "SUCCESS" | "FAILED" | "PENDING" | "REFUNDED" {
  const normalized = typeof status === "string" ? status.toUpperCase() : "";
  if (normalized === "SUCCESS") return "SUCCESS";
  if (normalized === "FAILED") return "FAILED";
  if (normalized === "REFUNDED") return "REFUNDED";
  return "PENDING";
}

/** The fields PackAM reads from the hub's payment record (GET /api/payments/...). */
export type AvenzPayment = {
  avenz_ref?: string;
  product_id?: string;
  product_ref?: string;
  amount?: number | string;
  currency?: string;
  status?: string;
  checkout_url?: string;
  paid_at?: string | null;
};

/**
 * Checks the hub's record against the attempt. Disagreement on product, reference, amount, currency or Avenz
 * reference throws a mismatch (sent to manual review). The Avenz reference is PackAM's provider reference.
 */
export function verifyAvenzPayment(
  payment: AvenzPayment,
  expected: { reference: string; amount: number; currency: string; providerCheckoutReference?: string | null },
  productId: string,
) {
  if (payment.product_id !== productId) throw new AvenzVerificationMismatchError("Avenz payment belongs to another product.");
  if (payment.product_ref !== expected.reference) throw new AvenzVerificationMismatchError("Avenz reference does not match the payment attempt.");
  const avenzRef = typeof payment.avenz_ref === "string" && payment.avenz_ref.trim() ? payment.avenz_ref : undefined;
  if (expected.providerCheckoutReference && avenzRef !== expected.providerCheckoutReference) {
    throw new AvenzVerificationMismatchError("Avenz payment is not the one created for this attempt.");
  }
  const amount = Number(payment.amount);
  if (!Number.isSafeInteger(amount) || amount !== toAvenzKobo(expected.amount)) throw new AvenzVerificationMismatchError("Avenz amount does not match the payment attempt.");
  const currency = (payment.currency ?? "").toUpperCase();
  if (currency !== expected.currency.toUpperCase() || currency !== "NGN") throw new AvenzVerificationMismatchError("Avenz currency does not match the payment attempt.");
  const status = mapAvenzStatus(payment.status);
  if (status === "REFUNDED") throw new AvenzVerificationMismatchError("Avenz reports this payment as refunded.");
  if (status === "SUCCESS" && !avenzRef) throw new AvenzVerificationMismatchError("Avenz success response has no Avenz reference.");
  return { status, providerReference: avenzRef };
}

export type AvenzConfig = { baseUrl: URL; productId: string; apiKey: string; webhookSecret: string; mode: "test" | "live" };

/**
 * Reads the hub settings. Live keys are refused unless AVENZ_LIVE_APPROVED=true is set deliberately, so a
 * misplaced live key can't take real money before the hub and tests are ready.
 */
export function parseAvenzConfig(env: Record<string, string | undefined>): AvenzConfig {
  const rawBase = env.AVENZ_BASE_URL?.trim() ?? "";
  const productId = env.AVENZ_PRODUCT_ID?.trim() ?? "";
  const apiKey = env.AVENZ_API_KEY?.trim() ?? "";
  const webhookSecret = env.AVENZ_WEBHOOK_SECRET?.trim() ?? "";
  const missing = [!rawBase && "AVENZ_BASE_URL", !productId && "AVENZ_PRODUCT_ID", !apiKey && "AVENZ_API_KEY", !webhookSecret && "AVENZ_WEBHOOK_SECRET"].filter(Boolean);
  if (missing.length) throw new AvenzConfigurationError(`The Avenz payment hub is not configured. Set ${missing.join(", ")}.`);
  let baseUrl: URL;
  try { baseUrl = new URL(rawBase); } catch { throw new AvenzConfigurationError("AVENZ_BASE_URL must be a full URL, e.g. https://pay.avenzlab.com."); }
  if (baseUrl.protocol !== "https:" && !(baseUrl.protocol === "http:" && env.NODE_ENV !== "production")) {
    throw new AvenzConfigurationError("AVENZ_BASE_URL must use HTTPS.");
  }
  if (baseUrl.pathname !== "/" || baseUrl.search || baseUrl.hash) {
    throw new AvenzConfigurationError("AVENZ_BASE_URL must be just the hub's address, with no path (e.g. https://pay.avenzlab.com).");
  }
  if (!/^[a-z0-9][a-z0-9-]{1,31}$/.test(productId)) throw new AvenzConfigurationError("AVENZ_PRODUCT_ID must be the hub's product id, e.g. packam.");
  const mode = apiKey.startsWith("avz_live_") ? "live" : apiKey.startsWith("avz_test_") ? "test" : null;
  if (!mode) throw new AvenzConfigurationError("AVENZ_API_KEY must be an Avenz API key (avz_test_… or avz_live_…).");
  if (!webhookSecret.startsWith("whsec_")) {
    throw new AvenzConfigurationError(`AVENZ_WEBHOOK_SECRET must be the webhook secret (whsec_…)${webhookSecret.startsWith("avz_") ? " — AVENZ_API_KEY and AVENZ_WEBHOOK_SECRET look swapped" : ""}.`);
  }
  if (mode === "live" && env.AVENZ_LIVE_APPROVED !== "true") {
    throw new AvenzConfigurationError("A live Avenz key is set but live payments aren't approved. Use an avz_test_ key, or set AVENZ_LIVE_APPROVED=true once the hub is live.");
  }
  return { baseUrl, productId, apiKey, webhookSecret, mode };
}

export const AVENZ_PAYMENT_EVENTS = ["payment.succeeded", "payment.failed"] as const;

/** The webhook body fields PackAM reads. Everything else is ignored. */
export type AvenzWebhookEvent = { event: string; productId: string; productRef: string; avenzRef: string };

export function parseAvenzWebhook(rawBody: string): AvenzWebhookEvent | null {
  let body: unknown;
  try { body = JSON.parse(rawBody); } catch { return null; }
  if (!body || typeof body !== "object") return null;
  const record = body as { event?: unknown; product_id?: unknown; product_ref?: unknown; avenz_ref?: unknown };
  if (typeof record.event !== "string" || typeof record.product_id !== "string") return null;
  if (typeof record.product_ref !== "string" || !record.product_ref || record.product_ref.length > 100) return null;
  if (typeof record.avenz_ref !== "string" || !record.avenz_ref || record.avenz_ref.length > 100) return null;
  return { event: record.event, productId: record.product_id, productRef: record.product_ref, avenzRef: record.avenz_ref };
}

/** Text cut to at most `max` characters, at the last whole word where it can, ending in "…". */
export function shortenText(text: string, max: number) {
  const chars = [...text.replace(/\s+/g, " ").trim()];
  if (chars.length <= max) return chars.join("");
  const cut = chars.slice(0, max - 1).join("");
  const space = cut.lastIndexOf(" ");
  const kept = space >= max / 2 ? cut.slice(0, space) : cut;
  // Whatever dangles after the last word ("× ", ", ") goes, so it ends on a word or a closing bracket.
  return `${kept.replace(/[^\p{L}\p{N})\]"'’]+$/u, "")}…`;
}

/** A line on the hub's checkout ticket, e.g. { label: "Delivery", value: "Moremi Hall" }. */
export type AvenzDetail = { label: string; value: string };

/** The hub takes at most 4 details, labels up to 20 characters and values up to 60; anything longer is shortened. */
export function avenzDetails(details: AvenzDetail[] | undefined): AvenzDetail[] {
  return (details ?? [])
    .map((d) => ({ label: shortenText(d.label, 20), value: shortenText(d.value, 60) }))
    .filter((d) => d.label && d.value)
    .slice(0, 4);
}

/** The hub accepts names up to 100 characters and phones of 7–20 digits; anything else is left out or replaced. */
export function avenzCustomer(customer: { name: string; email: string; phone?: string }) {
  const name = customer.name.trim().slice(0, 100) || "PackAM student";
  const phone = customer.phone?.trim();
  return { name, email: customer.email, ...(phone && /^\+?[0-9 ]{7,20}$/.test(phone) ? { phone } : {}) };
}

/**
 * Why the hub refused a request, short enough to log: its error code, its message (e.g. "success_url must be on one
 * of the product's registered domains") and, for a validation failure, the field names. The hub never puts keys or
 * customer details in these, so the result is safe for the server log.
 */
export function avenzRejectionCode(body: unknown) {
  if (!body || typeof body !== "object") return "no_body";
  const b = body as { error?: unknown; message?: unknown; details?: unknown };
  const parts = [typeof b.error === "string" ? b.error : "unknown"];
  if (typeof b.message === "string" && b.message) parts.push(b.message);
  if (Array.isArray(b.details)) {
    const fields = b.details.map((d) => (d && typeof d === "object" && typeof (d as { field?: unknown }).field === "string" ? (d as { field: string }).field : "")).filter(Boolean);
    if (fields.length) parts.push(`fields: ${fields.join(", ")}`);
  }
  return parts.join(" | ").replace(/[\r\n]+/g, " ").slice(0, 200);
}
