/**
 * Custom orders against a disposable database, through the real routes and payment lifecycle: a student lists several
 * items; an admin finds some, prices them and marks the rest not found; the student pays for the found items plus the
 * chosen speed's fee; the paid order has one line per found item and the custom order links to it exactly once. An
 * expired price can't be paid and can be asked for again; a second payment never makes a second order (it goes to
 * review); an order priced before items existed still pays.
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
};
let app: App;

before(async () => {
  if (skip) return;
  const db = await testDb();
  const [adminRequest, studentRequests, pay, requote, payments] = await Promise.all([
    import("../../app/api/admin/product-requests/[id]/route"),
    import("../../app/api/product-requests/route"),
    import("../../app/api/product-requests/[id]/pay/route"),
    import("../../app/api/product-requests/[id]/requote/route"),
    import("../payments/payment-lifecycle"),
  ]);
  app = { db, adminRequest, studentRequests, pay, requote, payments };
});
after(async () => {
  if (!skip) {
    // The hidden products the prices made go with the rest of this run's rows.
    const products = await app.db.product.findMany({ where: { OR: [{ customOrderItems: { some: { request: { id: { in: requestIds } } } } }, { slug: { in: requestIds.map((id) => `custom-order-${id}`) } }] }, select: { id: true } });
    trackForCleanup({ products: products.map((row) => row.id) });
  }
  await cleanupTestData();
});

type User = Awaited<ReturnType<typeof createTestUser>>;
type Items = Array<{ name: string; details?: string; quantity?: number }>;
const requestIds: string[] = [];
const cruiseFee = APPROVED_DELIVERY_TIERS.find((row) => row.tier === "CRUISE")!.fee;

/** A custom order through the real route, as the student sends it. */
async function customOrder(student: User, items: Items, note?: string) {
  const sent = await asUser(student, () => callRoute(app.studentRequests.POST, { method: "POST", path: "/api/product-requests", body: { items, ...(note ? { note } : {}) } }));
  assert.equal(sent.status, 201, JSON.stringify(sent.json));
  const order = sent.json.request as { id: string; items: Array<{ id: string; name: string }> };
  requestIds.push(order.id);
  return order;
}

/** An admin's answer: a price per found item, or null for not found, in the order's item order. */
async function sendPrices(admin: User, order: { id: string; items: Array<{ id: string }> }, prices: Array<number | null>, note?: string) {
  const items = order.items.map((item, index) => (prices[index] === null ? { itemId: item.id, found: false } : { itemId: item.id, found: true, unitPrice: prices[index] }));
  return asUser(admin, () => callRoute(app.adminRequest.PATCH, { method: "PATCH", path: `/api/admin/product-requests/${order.id}`, params: { id: order.id }, body: { status: "QUOTED", items, ...(note ? { note } : {}) } }));
}

function attempt(student: User, id: string, locationId: string, total: number, key = randomUUID()) {
  signInAs(student);
  return app.payments.createCustomOrderPaymentAttempt("OPAY", { requestId: id, deliveryLocationId: locationId, idempotencyKey: key, reviewedTotal: total, tier: "CRUISE", reviewedDeliveryFee: cruiseFee });
}

test("a three-item order: two found, one not; the student pays for the two and gets one order with two lines", { skip }, async () => {
  const [admin, student] = await Promise.all([createTestUser("ADMIN"), createTestUser("STUDENT")]);
  const location = await createTestLocation(student.userId);
  const order = await customOrder(student, [{ name: "Lab coat", details: "Size L", quantity: 2 }, { name: "Drawing set" }, { name: "Extension box", quantity: 1 }], "Any brand is fine");
  assert.deepEqual(order.items.map((item) => item.name), ["Lab coat", "Drawing set", "Extension box"], "items keep the student's order");
  const stored = await app.db.productRequest.findUniqueOrThrow({ where: { id: order.id } });
  assert.equal(stored.requestedName, "Lab coat + 2 more");
  assert.equal(stored.description, "Any brand is fine");

  // Every item must be answered.
  const partial = await asUser(admin, () => callRoute(app.adminRequest.PATCH, { method: "PATCH", path: `/api/admin/product-requests/${order.id}`, params: { id: order.id }, body: { status: "QUOTED", items: [{ itemId: order.items[0].id, found: true, unitPrice: 3500 }] } }));
  assert.equal(partial.status, 400);

  const priced = await sendPrices(admin, order, [3500, null, 4200], "Drawing sets are sold out everywhere");
  assert.equal(priced.status, 200, JSON.stringify(priced.json));
  const items = await app.db.productRequestItem.findMany({ where: { requestId: order.id }, orderBy: { position: "asc" }, include: { product: { include: { category: true } } } });
  assert.deepEqual(items.map((item) => [item.status, item.unitPrice]), [["FOUND", 3500], ["NOT_FOUND", null], ["FOUND", 4200]]);
  for (const item of [items[0], items[2]]) {
    assert.equal(item.product?.status, "INACTIVE", "hidden products never show in the marketplace");
    assert.equal(item.product?.category.slug, "custom-orders");
    assert.equal(item.product?.customerPrice, item.unitPrice);
  }
  assert.equal(items[1].productId, null);
  const told = await app.db.notification.findFirstOrThrow({ where: { userId: student.userId, relatedId: order.id, title: "Your custom order has a price" } });
  assert.match(told.message, /found 2 of 3 items/);

  const list = await asUser(student, () => callRoute(app.studentRequests.GET, { path: "/api/product-requests" }));
  const mine = (list.json.requests as Array<{ id: string; status: string; items: Array<{ status: string }> }>).find((row) => row.id === order.id);
  assert.equal(mine?.status, "QUOTED");
  assert.deepEqual(mine?.items.map((item) => item.status), ["FOUND", "NOT_FOUND", "FOUND"]);

  // The route refuses a total the student didn't see, with nothing created.
  const wrong = await asUser(student, () => callRoute(app.pay.POST, { method: "POST", path: `/api/product-requests/${order.id}/pay`, params: { id: order.id }, headers: { "Idempotency-Key": randomUUID(), "x-real-ip": testClientIp() }, body: { deliveryLocationId: location.id, reviewedTotal: 99999, deliveryTier: "CRUISE", reviewedDeliveryFee: cruiseFee } }));
  assert.equal(wrong.status, 409, JSON.stringify(wrong.json));
  assert.equal(wrong.json.code, "PRICE_CHANGED");
  assert.equal(await app.db.payment.count({ where: { userId: student.userId } }), 0);

  const itemsTotal = 3500 * 2 + 4200;
  const paying = await attempt(student, order.id, location.id, itemsTotal + cruiseFee);
  assert.equal(paying.amount, itemsTotal + cruiseFee, "found items × quantities + one delivery fee");
  const { orderId } = await app.payments.completeVerifiedPayment(trustedTestVerifiedPayment(paying));
  const paid = await app.db.order.findUniqueOrThrow({ where: { id: orderId! }, include: { items: { orderBy: { totalPrice: "desc" } } } });
  assert.equal(paid.total, itemsTotal + cruiseFee);
  assert.equal(paid.subtotal, itemsTotal);
  assert.equal(paid.deliveryFee, cruiseFee);
  assert.deepEqual(paid.items.map((line) => [line.productName, line.quantity, line.unitPrice, line.totalPrice]), [["Lab coat (Size L)", 2, 3500, 7000], ["Extension box", 1, 4200, 4200]]);
  assert.deepEqual(paid.items.map((line) => line.productId).sort(), [items[0].productId, items[2].productId].sort());
  const done = await app.db.productRequest.findUniqueOrThrow({ where: { id: order.id } });
  assert.equal(done.status, "ORDERED");
  assert.equal(done.orderId, orderId);

  // Paid: no new prices, no new payment.
  assert.equal((await sendPrices(admin, order, [1, null, 1])).status, 409);
  await assert.rejects(attempt(student, order.id, location.id, itemsTotal + cruiseFee), /can’t be paid/i);
});

test("a second payment for the same custom order goes to review instead of making a second order", { skip }, async () => {
  const [admin, student] = await Promise.all([createTestUser("ADMIN"), createTestUser("STUDENT")]);
  const location = await createTestLocation(student.userId);
  const order = await customOrder(student, [{ name: "Graph book" }, { name: "Set square", quantity: 2 }]);
  assert.equal((await sendPrices(admin, order, [800, 300])).status, 200);
  const total = 800 + 600 + cruiseFee;
  const first = await attempt(student, order.id, location.id, total);
  const second = await attempt(student, order.id, location.id, total);
  assert.notEqual(first.id, second.id);

  await app.payments.completeVerifiedPayment(trustedTestVerifiedPayment(first));
  await assert.rejects(app.payments.completeVerifiedPayment(trustedTestVerifiedPayment(second)), /already paid/i);
  assert.equal(await app.db.order.count({ where: { userId: student.userId } }), 1, "one order only");
  assert.equal((await app.db.payment.findUniqueOrThrow({ where: { id: second.id } })).status, "RECONCILIATION_REQUIRED", "the extra money is flagged for a refund");
});

test("an expired price can't be paid; the student asks for a fresh one and pays the new prices", { skip }, async () => {
  const [admin, student, other] = await Promise.all([createTestUser("ADMIN"), createTestUser("STUDENT"), createTestUser("STUDENT")]);
  const location = await createTestLocation(student.userId);
  const order = await customOrder(student, [{ name: "Calculator fx-991" }, { name: "Batteries", details: "AA", quantity: 4 }]);
  assert.equal((await sendPrices(admin, order, [12000, 250])).status, 200);

  // Another student can neither pay for it nor ask for a new price.
  const otherLocation = await createTestLocation(other.userId);
  await assert.rejects(attempt(other, order.id, otherLocation.id, 13000 + cruiseFee), /not found/i);

  const requote = () => asUser(student, () => callRoute(app.requote.POST, { method: "POST", path: `/api/product-requests/${order.id}/requote`, params: { id: order.id }, headers: { "x-real-ip": testClientIp() } }));
  assert.equal((await requote()).status, 409, "the price can still be paid");

  await app.db.productRequest.update({ where: { id: order.id }, data: { quoteExpiresAt: new Date(Date.now() - 1000) } });
  await assert.rejects(attempt(student, order.id, location.id, 13000 + cruiseFee), /expired/i);
  assert.equal(await app.db.payment.count({ where: { userId: student.userId } }), 0, "nothing is created for an expired price");

  const asked = await requote();
  assert.equal(asked.status, 200, JSON.stringify(asked.json));
  const back = await app.db.productRequest.findUniqueOrThrow({ where: { id: order.id } });
  assert.equal(back.status, "CHECKING");
  assert.equal(back.quoteExpiresAt, null);

  // New prices (the calculator went down, the batteries ran out).
  assert.equal((await sendPrices(admin, order, [11500, null])).status, 200);
  const paying = await attempt(student, order.id, location.id, 11500 + cruiseFee);
  assert.equal(paying.amount, 11500 + cruiseFee);
});

test("“Couldn’t find any” closes the order and marks every item not found", { skip }, async () => {
  const [admin, student] = await Promise.all([createTestUser("ADMIN"), createTestUser("STUDENT")]);
  const location = await createTestLocation(student.userId);
  const order = await customOrder(student, [{ name: "Rare textbook" }, { name: "Vintage lamp" }]);
  assert.equal((await sendPrices(admin, order, [null, null])).status, 400, "nothing found isn't a price");
  assert.equal((await sendPrices(admin, order, [5000, null])).status, 200);
  const closed = await asUser(admin, () => callRoute(app.adminRequest.PATCH, { method: "PATCH", path: `/api/admin/product-requests/${order.id}`, params: { id: order.id }, body: { status: "UNAVAILABLE" } }));
  assert.equal(closed.status, 200, JSON.stringify(closed.json));
  const items = await app.db.productRequestItem.findMany({ where: { requestId: order.id } });
  assert.deepEqual(items.map((item) => [item.status, item.unitPrice]), [["NOT_FOUND", null], ["NOT_FOUND", null]]);
  await assert.rejects(attempt(student, order.id, location.id, 5000 + cruiseFee), /can’t be paid/i);
});

test("an order priced before multi-item custom orders (one item, its own hidden product) still pays", { skip }, async () => {
  const student = await createTestUser("STUDENT");
  const location = await createTestLocation(student.userId);
  // As the migration leaves it: the request's own hidden product, and one FOUND item pointing at it.
  const category = await app.db.category.upsert({ where: { slug: "custom-orders" }, create: { name: "Custom orders", slug: "custom-orders", isActive: false }, update: {} });
  const request = await app.db.productRequest.create({ data: { userId: student.userId, requestedName: "Blue lab coat", quantity: 2, status: "QUOTED", quotedUnitPrice: 3500, quotedAt: new Date(), quoteExpiresAt: new Date(Date.now() + 3_600_000) } });
  requestIds.push(request.id);
  const product = await app.db.product.create({ data: { categoryId: category.id, name: "Blue lab coat", slug: `custom-order-${request.id}`, customerPrice: 3500, status: "INACTIVE" } });
  await app.db.productRequest.update({ where: { id: request.id }, data: { productId: product.id } });
  await app.db.productRequestItem.create({ data: { requestId: request.id, position: 0, name: "Blue lab coat", quantity: 2, status: "FOUND", unitPrice: 3500, productId: product.id } });

  const paying = await attempt(student, request.id, location.id, 7000 + cruiseFee);
  const { orderId } = await app.payments.completeVerifiedPayment(trustedTestVerifiedPayment(paying));
  const line = await app.db.orderItem.findFirstOrThrow({ where: { orderId: orderId! } });
  assert.equal(line.productId, product.id);
  assert.equal(line.totalPrice, 7000);
});

test("an older app's single item is still accepted, and hidden products can't be added to a cart", { skip }, async () => {
  const [admin, student] = await Promise.all([createTestUser("ADMIN"), createTestUser("STUDENT")]);
  const sent = await asUser(student, () => callRoute(app.studentRequests.POST, { method: "POST", path: "/api/product-requests", body: { productName: "Extension box", quantity: 2, variant: "4-way", note: "" } }));
  assert.equal(sent.status, 201, JSON.stringify(sent.json));
  const order = sent.json.request as { id: string; items: Array<{ id: string; name: string; details: string; quantity: number }> };
  requestIds.push(order.id);
  assert.deepEqual(order.items.map((item) => [item.name, item.details, item.quantity]), [["Extension box", "4-way", 2]]);

  assert.equal((await sendPrices(admin, order, [4000])).status, 200);
  const { productId } = await app.db.productRequestItem.findFirstOrThrow({ where: { requestId: order.id }, select: { productId: true } });
  const cart = await import("../../app/api/cart/route");
  const added = await asUser(student, () => callRoute(cart.POST, { method: "POST", path: "/api/cart", body: { productId, quantity: 1 } }));
  assert.notEqual(added.status, 200, "only the custom-order payment can sell it");
});
