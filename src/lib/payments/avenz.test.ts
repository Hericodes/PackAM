import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { test } from "node:test";
import { avenzCustomer, avenzRejectionCode, mapAvenzStatus, parseAvenzConfig, parseAvenzWebhook, toAvenzKobo, verifyAvenzPayment, verifyAvenzSignature, type AvenzPayment } from "./providers/avenz-core";
import { avenzRecordRules, handleAvenzWebhook, type AvenzWebhookDeps } from "./avenz-verification";
import { checkOpayPaymentStatus, type CompletionResult } from "./opay-verification";
import { AvenzConfigurationError, AvenzProviderUnavailableError, ProviderRejectedError, classifyPaymentError } from "./payment-errors";
import { activeCheckoutProvider, activePrintCheckoutProvider, providerName } from "./provider-selection";

const SECRET = "whsec_unit_secret_never_real";
const PRODUCT = "packam";
const NOW = 1_800_000_000_000;
const ATTEMPT = { reference: "packam_avenz-0001", amount: 1300, currency: "NGN", providerCheckoutReference: "AVZ-261212-ABCDEFGHJK" };
const sign = (body: string, t = Math.floor(NOW / 1000), secret = SECRET) => `t=${t},v1=${createHmac("sha256", secret).update(`${t}.${body}`, "utf8").digest("hex")}`;
const record = (overrides: Partial<AvenzPayment> = {}): AvenzPayment => ({
  avenz_ref: ATTEMPT.providerCheckoutReference, product_id: PRODUCT, product_ref: ATTEMPT.reference, amount: 130_000, currency: "NGN", status: "SUCCESS", ...overrides,
});
const webhookBody = (overrides: { event?: string; product_ref?: string; avenz_ref?: string; product_id?: string } = {}) => JSON.stringify({
  event_id: "evt_1", event: overrides.event ?? "payment.succeeded", avenz_ref: overrides.avenz_ref ?? ATTEMPT.providerCheckoutReference,
  product_id: overrides.product_id ?? PRODUCT, product_ref: overrides.product_ref ?? ATTEMPT.reference, amount: 130_000, currency: "NGN", status: "SUCCESS",
});
const ENV = { AVENZ_BASE_URL: "https://pay.avenzlab.com", AVENZ_PRODUCT_ID: PRODUCT, AVENZ_API_KEY: "avz_test_abc", AVENZ_WEBHOOK_SECRET: SECRET };

/** In-memory store mirroring the lifecycle, as in paystack.test.ts. */
function harness(hubApi: AvenzPayment | (() => AvenzPayment | Promise<AvenzPayment>) = record(), initial: "PENDING" | "FAILED" = "PENDING") {
  const state = { status: initial as string, fulfilments: 0, queries: 0, fails: 0, reviews: 0 };
  const deps: AvenzWebhookDeps = {
    ...avenzRecordRules(() => PRODUCT),
    queryStatus: async () => { state.queries++; return typeof hubApi === "function" ? hubApi() : hubApi; },
    complete: async (): Promise<CompletionResult> => {
      if (state.status === "SUCCESS") return { orderId: "order-1", alreadyProcessed: true };
      if (state.status !== "PENDING") throw new Error("Payment attempt is no longer pending.");
      state.status = "SUCCESS"; state.fulfilments++;
      return { orderId: "order-1", alreadyProcessed: false };
    },
    fail: async () => { state.fails++; if (state.status !== "PENDING") return false; state.status = "FAILED"; return true; },
    markReview: async () => { state.reviews++; return true; },
    log: { info: () => {}, warn: () => {}, error: () => {} },
    settings: () => ({ productId: PRODUCT, webhookSecret: SECRET }),
    findAttempt: async (reference) => (reference === ATTEMPT.reference ? ATTEMPT : null),
  };
  return { deps, state };
}

// ------------------------------------------------------------------ signatures

test("accepts the hub's signature and rejects tampering, other secrets, stale or malformed headers", () => {
  const body = webhookBody();
  assert.equal(verifyAvenzSignature(body, sign(body), SECRET, NOW), true);
  assert.equal(verifyAvenzSignature(body.replace("130000", "130001"), sign(body), SECRET, NOW), false);
  assert.equal(verifyAvenzSignature(body, sign(body, undefined, "whsec_other"), SECRET, NOW), false);
  assert.equal(verifyAvenzSignature(body, sign(body, Math.floor(NOW / 1000) - 301), SECRET, NOW), false);
  assert.equal(verifyAvenzSignature(body, sign(body, Math.floor(NOW / 1000) - 299), SECRET, NOW), true);
  for (const header of [null, "", "v1=abc", `t=${Math.floor(NOW / 1000)}`, "t=x,v1=y"]) assert.equal(verifyAvenzSignature(body, header, SECRET, NOW), false);
  assert.equal(verifyAvenzSignature(body, sign(body), "", NOW), false);
});

// ------------------------------------------------------------------ record rules

test("maps hub statuses; only SUCCESS is paid, only FAILED fails", () => {
  assert.equal(mapAvenzStatus("SUCCESS"), "SUCCESS");
  assert.equal(mapAvenzStatus("FAILED"), "FAILED");
  assert.equal(mapAvenzStatus("REFUNDED"), "REFUNDED");
  for (const s of ["PENDING", "", undefined, "weird"]) assert.equal(mapAvenzStatus(s), "PENDING");
});

test("verifies the hub record against the attempt", () => {
  assert.deepEqual(verifyAvenzPayment(record(), ATTEMPT, PRODUCT), { status: "SUCCESS", providerReference: ATTEMPT.providerCheckoutReference });
  assert.equal(verifyAvenzPayment(record({ status: "PENDING" }), ATTEMPT, PRODUCT).status, "PENDING");
  assert.equal(verifyAvenzPayment(record({ status: "FAILED" }), ATTEMPT, PRODUCT).status, "FAILED");
  const bad: Partial<AvenzPayment>[] = [
    { amount: 1300 }, { amount: 130_001 }, { amount: "abc" }, { currency: "USD" }, { product_ref: "packam_other" },
    { product_id: "other" }, { avenz_ref: "AVZ-261212-ZZZZZZZZZZ" }, { status: "REFUNDED" },
  ];
  for (const overrides of bad) assert.throws(() => verifyAvenzPayment(record(overrides), ATTEMPT, PRODUCT), (error) => classifyPaymentError(error) === "mismatch", JSON.stringify(overrides));
  assert.throws(() => verifyAvenzPayment(record({ avenz_ref: "" }), { ...ATTEMPT, providerCheckoutReference: null }, PRODUCT), (error) => classifyPaymentError(error) === "mismatch");
  assert.equal(toAvenzKobo(1300), 130_000);
  assert.throws(() => toAvenzKobo(12.5));
});

// ------------------------------------------------------------------ configuration

test("reads the hub settings and refuses unsafe ones", () => {
  const config = parseAvenzConfig(ENV);
  assert.equal(config.mode, "test");
  assert.equal(config.baseUrl.origin, "https://pay.avenzlab.com");
  const refused: Record<string, string | undefined>[] = [
    { AVENZ_API_KEY: undefined }, { AVENZ_WEBHOOK_SECRET: undefined }, { AVENZ_BASE_URL: "not a url" },
    { AVENZ_BASE_URL: "http://pay.avenzlab.com", NODE_ENV: "production" }, { AVENZ_BASE_URL: "https://pay.avenzlab.com/api" },
    { AVENZ_API_KEY: "sk_test_x" }, { AVENZ_WEBHOOK_SECRET: "avz_test_abc" }, { AVENZ_PRODUCT_ID: "PackAM!" },
    { AVENZ_API_KEY: "avz_live_abc" },
  ];
  for (const overrides of refused) assert.throws(() => parseAvenzConfig({ ...ENV, ...overrides }), AvenzConfigurationError, JSON.stringify(overrides));
  assert.equal(parseAvenzConfig({ ...ENV, AVENZ_API_KEY: "avz_live_abc", AVENZ_LIVE_APPROVED: "true" }).mode, "live");
  assert.equal(parseAvenzConfig({ ...ENV, AVENZ_BASE_URL: "http://localhost:3000" }).baseUrl.port, "3000");
});

test("PAYMENT_PROVIDER=AVENZ selects the hub for new checkouts and printing; students see Avenz Lab", () => {
  assert.equal(activeCheckoutProvider({ PAYMENT_PROVIDER: "avenz" }), "AVENZ");
  assert.equal(activePrintCheckoutProvider({ PAYMENT_PROVIDER: "AVENZ" }), "AVENZ");
  assert.equal(activeCheckoutProvider({}), "OPAY");
  assert.equal(providerName("AVENZ"), "Avenz Lab");
});

test("customer details fit the hub's rules", () => {
  assert.deepEqual(avenzCustomer({ name: "  ", email: "a@b.co", phone: "0803-000" }), { name: "PackAM student", email: "a@b.co" });
  assert.deepEqual(avenzCustomer({ name: "Ada", email: "a@b.co", phone: "+234 803 000 0000" }), { name: "Ada", email: "a@b.co", phone: "+234 803 000 0000" });
});

test("parses only well-formed webhook bodies", () => {
  assert.deepEqual(parseAvenzWebhook(webhookBody()), { event: "payment.succeeded", productId: PRODUCT, productRef: ATTEMPT.reference, avenzRef: ATTEMPT.providerCheckoutReference });
  for (const raw of ["", "null", "[]", "{}", JSON.stringify({ event: "payment.succeeded", product_id: PRODUCT, product_ref: ATTEMPT.reference })]) assert.equal(parseAvenzWebhook(raw), null);
});

// ------------------------------------------------------------------ webhook

test("a signed success webhook re-fetches the hub record and fulfils exactly once", async () => {
  const { deps, state } = harness();
  const body = webhookBody();
  assert.equal((await handleAvenzWebhook(body, sign(body), deps, NOW)).status, 200);
  assert.equal((await handleAvenzWebhook(body, sign(body), deps, NOW)).status, 200);
  assert.equal(state.fulfilments, 1);
  assert.equal(state.queries, 2);
});

test("never trusts the webhook: a pending hub record changes nothing", async () => {
  const { deps, state } = harness(record({ status: "PENDING" }));
  const body = webhookBody();
  assert.equal((await handleAvenzWebhook(body, sign(body), deps, NOW)).status, 200);
  assert.equal(state.status, "PENDING");
});

test("a failed hub record fails the attempt", async () => {
  const { deps, state } = harness(record({ status: "FAILED" }));
  const body = webhookBody({ event: "payment.failed" });
  assert.equal((await handleAvenzWebhook(body, sign(body), deps, NOW)).status, 200);
  assert.equal(state.status, "FAILED");
});

test("forged, foreign or malformed webhooks change nothing", async () => {
  const { deps, state } = harness();
  const body = webhookBody();
  assert.equal((await handleAvenzWebhook(body, sign(body, undefined, "whsec_forged"), deps, NOW)).status, 401);
  const foreign = webhookBody({ product_id: "other" });
  assert.equal((await handleAvenzWebhook(foreign, sign(foreign), deps, NOW)).status, 400);
  assert.equal((await handleAvenzWebhook("not json", sign("not json"), deps, NOW)).status, 400);
  assert.equal(state.queries, 0);
});

test("refund and unknown events are acknowledged without action; unknown references too", async () => {
  const { deps, state } = harness();
  const refund = webhookBody({ event: "payment.refunded" });
  assert.equal((await handleAvenzWebhook(refund, sign(refund), deps, NOW)).status, 200);
  const unknown = webhookBody({ product_ref: "packam_unknown" });
  assert.equal((await handleAvenzWebhook(unknown, sign(unknown), deps, NOW)).status, 200);
  assert.equal(state.queries, 0);
});

test("a webhook whose Avenz reference differs from the verified one goes to review", async () => {
  const { deps, state } = harness();
  const body = webhookBody({ avenz_ref: "AVZ-261212-ZZZZZZZZZZ" });
  assert.equal((await handleAvenzWebhook(body, sign(body), deps, NOW)).status, 200);
  assert.equal(state.reviews, 1);
  assert.equal(state.fulfilments, 0);
});

test("an amount mismatch goes to review, never to SUCCESS", async () => {
  const { deps, state } = harness(record({ amount: 100 }));
  const body = webhookBody();
  assert.equal((await handleAvenzWebhook(body, sign(body), deps, NOW)).status, 200);
  assert.equal(state.reviews, 1);
  assert.equal(state.status, "PENDING");
});

test("hub outages, rejections and missing settings ask the hub to retry", async () => {
  for (const failure of [new AvenzProviderUnavailableError("down"), new ProviderRejectedError("404:not_found", "Avenz hub")]) {
    const { deps, state } = harness(() => { throw failure; });
    const body = webhookBody();
    assert.equal((await handleAvenzWebhook(body, sign(body), deps, NOW)).status, 503);
    assert.equal(state.reviews, 0);
  }
  const { deps } = harness();
  const body = webhookBody();
  assert.equal((await handleAvenzWebhook(body, sign(body), { ...deps, settings: () => { throw new AvenzConfigurationError("missing"); } }, NOW)).status, 503);
});

test("the student's status poll uses the same hub rules", async () => {
  const { deps, state } = harness();
  const result = await checkOpayPaymentStatus(ATTEMPT, deps);
  assert.equal(result.status, 200);
  assert.equal(result.body?.status, "SUCCESS");
  assert.equal(state.fulfilments, 1);
});

test("a hub refusal keeps its reason for the log", () => {
  assert.equal(avenzRejectionCode({ error: "invalid_api_key", message: "Missing or invalid API key" }), "invalid_api_key | Missing or invalid API key");
  assert.equal(avenzRejectionCode({ error: "request_failed", message: "success_url must be on one of the product's registered domains" }), "request_failed | success_url must be on one of the product's registered domains");
  assert.equal(avenzRejectionCode({ error: "validation_failed", details: [{ field: "customer.email", message: "Invalid email" }, { field: "amount" }] }), "validation_failed | fields: customer.email, amount");
  assert.equal(avenzRejectionCode(null), "no_body");
  assert.ok(avenzRejectionCode({ error: "x", message: "y".repeat(500) }).length <= 200);
});
