import "server-only";

import { AvenzProviderUnavailableError, ProviderRejectedError } from "../payment-errors";
import { avenzCustomer, avenzDetails, avenzRejectionCode, parseAvenzConfig, shortenText, toAvenzKobo, type AvenzDetail, type AvenzPayment } from "./avenz-core";

/**
 * Calls to the Avenz payment hub, server-side only. The API key is read from the environment on each call
 * and never leaves the server. Hub API: POST /api/payments/create, GET /api/payments/by-product-ref/:ref.
 */
const TIMEOUT_MS = 15_000;

export function avenzConfig() {
  return parseAvenzConfig(process.env);
}

async function request<T>(path: string, init: { method: "GET" | "POST"; body?: unknown }): Promise<T> {
  const { baseUrl, apiKey } = avenzConfig();
  let response: Response;
  try {
    response = await fetch(new URL(path, baseUrl), {
      method: init.method,
      headers: { Authorization: `Bearer ${apiKey}`, Accept: "application/json", ...(init.body ? { "Content-Type": "application/json" } : {}) },
      ...(init.body ? { body: JSON.stringify(init.body) } : {}),
      signal: AbortSignal.timeout(TIMEOUT_MS),
      redirect: "error",
      cache: "no-store",
    });
  } catch (error) {
    // Network failure or timeout: the payment state is unknown, so this must stay retryable.
    const timedOut = error instanceof Error && (error.name === "TimeoutError" || error.name === "AbortError");
    throw new AvenzProviderUnavailableError(timedOut ? "Avenz hub request timed out." : "Avenz hub could not be reached.");
  }
  let body: unknown = null;
  try { body = await response.json(); } catch { /* checked below */ }
  if (response.status >= 500 || response.status === 429) throw new AvenzProviderUnavailableError(`Avenz hub request failed with HTTP ${response.status}.`);
  if (!response.ok) {
    // 4xx is the hub declining the request (bad key, unknown reference, validation); the code is safe to log.
    throw new ProviderRejectedError(`${response.status}:${avenzRejectionCode(body)}`, "Avenz hub");
  }
  if (!body || typeof body !== "object") throw new AvenzProviderUnavailableError("Avenz hub returned an unreadable response.");
  return body as T;
}

export type AvenzCreateInput = {
  reference: string;
  amount: number; // whole NGN; sent to the hub in kobo
  /** The checkout's title: short, e.g. "11 items" or "Biro (Blue) × 3". */
  description: string;
  /** Lines under the title on the checkout (at most 4). */
  details?: AvenzDetail[];
  customer: { name: string; email: string; phone?: string };
  successUrl: string;
  cancelUrl: string;
  metadata: Record<string, string>;
};

/** Creates (or, for the same reference and amount, returns again) the hub payment and its checkout link. */
export async function createAvenzPayment(input: AvenzCreateInput) {
  const { baseUrl, productId } = avenzConfig();
  const details = avenzDetails(input.details);
  const payment = await request<AvenzPayment>("/api/payments/create", {
    method: "POST",
    body: {
      product_id: productId,
      product_ref: input.reference,
      amount: toAvenzKobo(input.amount),
      currency: "NGN",
      description: shortenText(input.description, 200) || "PackAM order",
      ...(details.length ? { details } : {}),
      customer: avenzCustomer(input.customer),
      success_url: input.successUrl,
      cancel_url: input.cancelUrl,
      metadata: input.metadata,
    },
  });
  if (!payment.avenz_ref || payment.product_ref !== input.reference || !payment.checkout_url) {
    throw new AvenzProviderUnavailableError("Avenz hub returned an incomplete payment.");
  }
  const url = new URL(payment.checkout_url);
  // The student is sent only to the hub's own checkout page.
  if (url.origin !== baseUrl.origin) throw new AvenzProviderUnavailableError("Avenz hub returned an unexpected checkout URL.");
  return { checkoutUrl: url.toString(), providerCheckoutReference: payment.avenz_ref };
}

/** The hub's current record for a PackAM reference. */
export async function queryAvenzPayment(reference: string): Promise<AvenzPayment> {
  return request<AvenzPayment>(`/api/payments/by-product-ref/${encodeURIComponent(reference)}`, { method: "GET" });
}
