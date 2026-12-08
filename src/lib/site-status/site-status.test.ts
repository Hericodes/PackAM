import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { OrderingClosedError, orderingClosedBody } from "../ordering-hours";
import { OrdersPausedError, assertOrdersAccepted, parseSiteStatusInput, readSiteStatus, resetSiteStatusProbe, siteMessage } from "./site-status";

afterEach(resetSiteStatusProbe);

test("site status: three modes and an optional message, checked", () => {
  assert.deepEqual(parseSiteStatusInput({ mode: "ORDERS_PAUSED", message: "  Runners on break till 2pm " }), { ok: true, data: { mode: "ORDERS_PAUSED", message: "Runners on break till 2pm" } });
  assert.deepEqual(parseSiteStatusInput({ mode: "OPEN", message: "" }), { ok: true, data: { mode: "OPEN", message: null } });
  assert.equal(parseSiteStatusInput({ mode: "CLOSED" }).ok, false);
  assert.equal(parseSiteStatusInput({ mode: "OPEN", message: "x".repeat(301) }).ok, false);
});

test("students always get a sentence while orders are paused or under maintenance; open with no message shows nothing", () => {
  assert.equal(siteMessage({ mode: "OPEN", message: null }), null);
  assert.equal(siteMessage({ mode: "OPEN", message: "New shop on Food!" }), "New shop on Food!");
  assert.match(siteMessage({ mode: "ORDERS_PAUSED", message: null }) ?? "", /not taking orders/);
  assert.match(siteMessage({ mode: "MAINTENANCE", message: null }) ?? "", /maintenance/);
});

test("a paused payment is refused like ordering hours, so every checkout shows the message and keeps the cart", () => {
  const error = new OrdersPausedError({ mode: "ORDERS_PAUSED", message: "Back by 2pm." });
  assert.ok(error instanceof OrderingClosedError);
  const body = orderingClosedBody(error);
  assert.equal(body.code, "ORDERING_CLOSED");
  assert.match(body.error, /^Back by 2pm\. Your cart is saved, and nothing has been charged\.$/);
});

const client = (ready: boolean, row: { mode: string; message: string | null } | null) => ({
  $queryRaw: async () => [{ ready }],
  siteStatus: { findUnique: async () => row },
}) as never as Parameters<typeof readSiteStatus>[0];

test("before the migration the site is always open; afterwards a pause blocks new payments", async () => {
  assert.deepEqual(await readSiteStatus(client(false, null), { fresh: true }), { mode: "OPEN", message: null });
  await assert.doesNotReject(assertOrdersAccepted(client(false, null)));
  resetSiteStatusProbe();
  await assert.rejects(assertOrdersAccepted(client(true, { mode: "ORDERS_PAUSED", message: null })), OrdersPausedError);
  resetSiteStatusProbe();
  await assert.rejects(assertOrdersAccepted(client(true, { mode: "MAINTENANCE", message: null })), OrdersPausedError);
  resetSiteStatusProbe();
  await assert.doesNotReject(assertOrdersAccepted(client(true, { mode: "OPEN", message: "Hello" })));
});
