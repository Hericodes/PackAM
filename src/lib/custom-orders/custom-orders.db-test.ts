/**
 * Custom orders against a disposable database, through the real routes and payment lifecycle: an admin prices a
 * student's custom order; the student pays the item price plus the chosen speed's fee; the paid order carries the
 * item and the custom order links to it exactly once. An expired price can't be paid and can be asked for again; a
 * second payment for the same custom order never makes a second order (it goes to review).
 * Payment boundary: no money moves and nothing calls a payment provider.
 * Run with `npm run test:db` (see src/test-support/db-harness.ts for the safety rules).
 */
import {
  APPROVED_DELIVERY_TIERS,
  asUser,
  callRoute,
  cleanupTestData,
  createTestLocation,
  createTestUser,
  dbTestSkip as skip,
  signInAs,
  testDb,
  testClientIp,
  trackForCleanup,
  trustedTestVerifiedPayment,
} from "../../test-support/db-harness";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, before, test } from "node:test";

type App = {
  db: Awaited<ReturnType<typeof testDb>>;
  adminRequest: typeof import("../../app/api/admin/product-requests/[id]/route");
  studentRequests: typeof import("../../app/api/product-requests/route");
  pay: typeof import("../../app/api/product-requests/[id]/pay/route");
  requote: typeof import("../../app/api/product-requests/[id]/requote/route");
  payments: typeof import("../payments/payment-lifecycle");
  store: typeof import("./custom-order-store");
};
let app: App;

before(async () => {
  if (skip) return;
  const db = await testDb();
  const [adminRequest, studentRequests, pay, requote, payments, store] = await Promise.all([
    import("../../app/api/admin/product-requests/[id]/route"),
    import("../../app/api/product-requests/route"),
    import("../../app/api/product-requests/[id]/pay/route"),
    import("../../app/api/product-requests/[id]/requote/route"),
    import("../payments/payment-lifecycle"),
    import("./custom-order-store"),
  ]);
  app = { db, adminRequest, studentRequests, pay, requote, payments, store };
});
after(async () => {
  if (!skip) {
    // The hidden products the quotes made go with the rest of this run's rows.
    const products = await app.db.product.findMany({ where: { slug: { in: requestIds.map((id) => app.store.customOrderProductSlug(id)) } }, select: { id: true } });
    trackForCleanup({ products: products.map((row) => row.id) });
  }
  await cleanupTestData();
});

type User = Awaited<ReturnType<typeof createTestUser>>;
const requestIds: string[] = [];
const cruiseFee = APPROVED_DELIVERY_TIERS.find((row) => row.tier === "CRUISE")!.fee;

async function customOrder(student: User, name = "Blue lab coat", quantity = 2) {
  const row = await app.db.productRequest.create({ data: { userId: student.userId, requestedName: name, quantity, variant: "Size L" }, select: { id: true } });
  requestIds.push(row.id);
  return row.id;
}

function sendPrice(admin: User, id: string, unitPrice: number, note?: string) {
  return asUser(admin, () => callRoute(app.adminRequest.PATCH, { method: "PATCH", path: `/api/admin/product-requests/${id}`, params: { id }, body: { status: "QUOTED", unitPrice, ...(note ? { note } : {}) } }));
}

function attempt(student: User, id: string, locationId: string, total: number, key = randomUUID()) {
  signInAs(student);
  return app.payments.createCustomOrderPaymentAttempt("OPAY", { requestId: id, deliveryLocationId: locationId, idempotencyKey: key, reviewedTotal: total, tier: "CRUISE", reviewedDeliveryFee: cruiseFee });
}

test("an admin prices a custom order; the student pays item price plus delivery and gets one order", { skip }, async () => {
  const [admin, student] = await Promise.all([createTestUser("ADMIN"), createTestUser("STUDENT")]);
  const location = await createTestLocation(student.userId);
  const id = await customOrder(student);

  const priced = await sendPrice(admin, id, 3500, "Only the cotton one was left");
  assert.equal(priced.status, 200, JSON.stringify(priced.json));
  const request = await app.db.productRequest.findUniqueOrThrow({ where: { id }, include: { product: { include: { category: true } } } });
  assert.equal(request.status, "QUOTED");
  assert.equal(request.quotedUnitPrice, 3500);
  assert.equal(request.quoteNote, "Only the cotton one was left");
  assert.ok(request.quoteExpiresAt && Math.abs(request.quoteExpiresAt.getTime() - Date.now() - 24 * 3_600_000) < 60_000, "the price holds for 24 hours");
  assert.equal(request.product?.status, "INACTIVE", "the hidden product never shows in the marketplace");
  assert.equal(request.product?.category.slug, "custom-orders");
  assert.equal(request.product?.customerPrice, 3500);
  const told = await app.db.notification.findMany({ where: { userId: student.userId, relatedId: id } });
  assert.equal(told.length, 1, "the student is told the price is ready");

  // The student's list carries the quote.
  const list = await asUser(student, () => callRoute(app.studentRequests.GET, { path: "/api/product-requests" }));
  const mine = (list.json.requests as Array<{ id: string; quotedUnitPrice: number; status: string }>).find((row) => row.id === id);
  assert.equal(mine?.status, "QUOTED");
  assert.equal(mine?.quotedUnitPrice, 3500);

  // The route refuses a total the student didn't see, with nothing created.
  const wrong = await asUser(student, () => callRoute(app.pay.POST, { method: "POST", path: `/api/product-requests/${id}/pay`, params: { id }, headers: { "Idempotency-Key": randomUUID(), "x-real-ip": testClientIp() }, body: { deliveryLocationId: location.id, reviewedTotal: 7000, deliveryTier: "CRUISE", reviewedDeliveryFee: cruiseFee } }));
  assert.equal(wrong.status, 409, JSON.stringify(wrong.json));
  assert.equal(wrong.json.code, "PRICE_CHANGED");
  assert.equal(await app.db.payment.count({ where: { userId: student.userId } }), 0);

  const total = 3500 * 2 + cruiseFee;
  const paying = await attempt(student, id, location.id, total);
  assert.equal(paying.amount, total, "item price × quantity + the speed's fee");
  const { orderId } = await app.payments.completeVerifiedPayment(trustedTestVerifiedPayment(paying));
  assert.ok(orderId);
  const order = await app.db.order.findUniqueOrThrow({ where: { id: orderId! }, include: { items: true } });
  assert.equal(order.total, total);
  assert.equal(order.subtotal, 7000);
  assert.equal(order.deliveryFee, cruiseFee);
  assert.equal(order.items.length, 1);
  assert.equal(order.items[0].productName, "Blue lab coat (Size L)");
  assert.equal(order.items[0].quantity, 2);
  assert.equal(order.items[0].unitPrice, 3500);
  const ordered = await app.db.productRequest.findUniqueOrThrow({ where: { id } });
  assert.equal(ordered.status, "ORDERED");
  assert.equal(ordered.orderId, orderId);

  // Paid: no new price, no new payment.
  const again = await sendPrice(admin, id, 100);
  assert.equal(again.status, 409);
  await assert.rejects(attempt(student, id, location.id, total), /no longer|can’t|isn’t|paid/i);
});

test("a second payment for the same custom order goes to review instead of making a second order", { skip }, async () => {
  const [admin, student] = await Promise.all([createTestUser("ADMIN"), createTestUser("STUDENT")]);
  const location = await createTestLocation(student.userId);
  const id = await customOrder(student, "Graph book", 1);
  assert.equal((await sendPrice(admin, id, 800)).status, 200);
  const total = 800 + cruiseFee;
  const first = await attempt(student, id, location.id, total);
  const second = await attempt(student, id, location.id, total);
  assert.notEqual(first.id, second.id);

  await app.payments.completeVerifiedPayment(trustedTestVerifiedPayment(first));
  await assert.rejects(app.payments.completeVerifiedPayment(trustedTestVerifiedPayment(second)), /already paid/i);
  assert.equal(await app.db.order.count({ where: { userId: student.userId } }), 1, "one order only");
  assert.equal((await app.db.payment.findUniqueOrThrow({ where: { id: second.id } })).status, "RECONCILIATION_REQUIRED", "the extra money is flagged for a refund");
});

test("an expired price can't be paid, and the student can ask for a new one", { skip }, async () => {
  const [admin, student, other] = await Promise.all([createTestUser("ADMIN"), createTestUser("STUDENT"), createTestUser("STUDENT")]);
  const location = await createTestLocation(student.userId);
  const id = await customOrder(student, "Calculator fx-991", 1);
  assert.equal((await sendPrice(admin, id, 12000)).status, 200);

  // Another student can neither pay for it nor ask for a new price.
  const otherLocation = await createTestLocation(other.userId);
  await assert.rejects(attempt(other, id, otherLocation.id, 12000 + cruiseFee), /not found|couldn’t find/i);

  // While the price is valid, asking again is refused.
  const early = await asUser(student, () => callRoute(app.requote.POST, { method: "POST", path: `/api/product-requests/${id}/requote`, params: { id }, headers: { "x-real-ip": testClientIp() } }));
  assert.equal(early.status, 409, JSON.stringify(early.json));

  await app.db.productRequest.update({ where: { id }, data: { quoteExpiresAt: new Date(Date.now() - 1000) } });
  await assert.rejects(attempt(student, id, location.id, 12000 + cruiseFee), /expired/i);
  assert.equal(await app.db.payment.count({ where: { userId: student.userId } }), 0, "nothing is created for an expired price");

  const requoted = await asUser(student, () => callRoute(app.requote.POST, { method: "POST", path: `/api/product-requests/${id}/requote`, params: { id }, headers: { "x-real-ip": testClientIp() } }));
  assert.equal(requoted.status, 200, JSON.stringify(requoted.json));
  const back = await app.db.productRequest.findUniqueOrThrow({ where: { id } });
  assert.equal(back.status, "CHECKING");
  assert.equal(back.quotedUnitPrice, null);
  assert.equal(back.quoteExpiresAt, null);

  // A fresh price can be paid again.
  assert.equal((await sendPrice(admin, id, 11500)).status, 200);
  const paying = await attempt(student, id, location.id, 11500 + cruiseFee);
  assert.equal(paying.amount, 11500 + cruiseFee);
});

test("a hidden custom-order product can't be added to a cart", { skip }, async () => {
  const [admin, student] = await Promise.all([createTestUser("ADMIN"), createTestUser("STUDENT")]);
  const id = await customOrder(student, "Extension box", 1);
  assert.equal((await sendPrice(admin, id, 4000)).status, 200);
  const { productId } = await app.db.productRequest.findUniqueOrThrow({ where: { id }, select: { productId: true } });
  const cart = await import("../../app/api/cart/route");
  const added = await asUser(student, () => callRoute(cart.POST, { method: "POST", path: "/api/cart", body: { productId, quantity: 1 } }));
  assert.notEqual(added.status, 200, "only the custom-order payment can sell it");
});
