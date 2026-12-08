import assert from "node:assert/strict";
import { test } from "node:test";
import { DEFAULT_ORDERING_HOURS, assertPreorderAllowed, deliveryStartAt, deliveryStartPhrase, OrderingClosedError, orderingClock, preordersEnabled } from "../ordering-hours";
import { formatDeliveryStart, isScheduled, scheduledStart } from "./scheduled-orders";

// Campus time is UTC+1: 2026-12-09 is a Wednesday, 2026-12-11 a Friday.
const lagos = (iso: string) => new Date(`${iso}+01:00`);
const hours = DEFAULT_ORDERING_HOURS; // Monday to Friday, 8am–5pm

test("during delivery hours an order goes out straight away", () => {
  const now = lagos("2026-12-09T10:15:00");
  assert.equal(deliveryStartAt(now, hours).getTime(), now.getTime());
  assert.equal(deliveryStartPhrase(now, hours), "now");
});

test("a pre-order starts at the next opening: tonight → 8am tomorrow, Friday night → Monday 8am", () => {
  assert.equal(deliveryStartAt(lagos("2026-12-09T21:30:00"), hours).toISOString(), lagos("2026-12-10T08:00:00").toISOString());
  assert.equal(deliveryStartAt(lagos("2026-12-10T06:00:00"), hours).toISOString(), lagos("2026-12-10T08:00:00").toISOString());
  assert.equal(deliveryStartAt(lagos("2026-12-11T17:00:00"), hours).toISOString(), lagos("2026-12-14T08:00:00").toISOString(), "5pm itself is closed");
  assert.equal(deliveryStartAt(lagos("2026-12-12T12:00:00"), hours).toISOString(), lagos("2026-12-14T08:00:00").toISOString(), "Saturday");
  assert.equal(deliveryStartPhrase(lagos("2026-12-10T06:00:00"), hours), "at 8am");
  assert.equal(deliveryStartPhrase(lagos("2026-12-11T20:00:00"), hours), "Monday at 8am");
});

test("a closed day is skipped: delivery starts the next ordinary day", () => {
  const withClosure = { ...hours, closures: [{ date: "2026-12-10", note: "Closed Thursday." }] };
  assert.equal(deliveryStartAt(lagos("2026-12-09T20:00:00"), withClosure).toISOString(), lagos("2026-12-11T08:00:00").toISOString());
});

test("pre-orders are refused only on a closed day, or everywhere outside hours when switched off", () => {
  const withClosure = { ...hours, closures: [{ date: "2026-12-10", note: "Closed Thursday." }] };
  assert.doesNotThrow(() => assertPreorderAllowed(lagos("2026-12-09T22:00:00"), hours, {}));
  assert.doesNotThrow(() => assertPreorderAllowed(lagos("2026-12-12T09:00:00"), hours, {}), "weekends too");
  assert.throws(() => assertPreorderAllowed(lagos("2026-12-10T22:00:00"), withClosure, {}), OrderingClosedError);
  assert.throws(() => assertPreorderAllowed(lagos("2026-12-09T22:00:00"), hours, { PREORDERS: "off" }), OrderingClosedError);
  assert.doesNotThrow(() => assertPreorderAllowed(lagos("2026-12-09T10:00:00"), hours, { PREORDERS: "off" }), "open hours always work");
});

test("pre-orders are on unless PREORDERS=off, and the page clock says so", () => {
  assert.equal(preordersEnabled({}), true);
  assert.equal(preordersEnabled({ PREORDERS: " OFF " }), false);
  assert.equal(orderingClock({}, Date.now()).preorders, true);
  assert.equal(orderingClock({ PREORDERS: "off" }, Date.now()).preorders, false);
});

test("scheduled means paid, waiting in PAYMENT_CONFIRMED for a start time still ahead", () => {
  const now = lagos("2026-12-09T21:00:00");
  const start = lagos("2026-12-10T08:00:00");
  assert.equal(isScheduled({ status: "PAYMENT_CONFIRMED", findingRunnerAt: start }, now), true);
  assert.equal(isScheduled({ status: "PAYMENT_CONFIRMED", findingRunnerAt: start.toISOString() }, now), true, "a date from JSON works too");
  assert.equal(isScheduled({ status: "FINDING_RUNNER", findingRunnerAt: start }, now), false);
  assert.equal(isScheduled({ status: "PAYMENT_CONFIRMED", findingRunnerAt: now }, now), false, "time has come");
  assert.equal(isScheduled({ status: "PAYMENT_CONFIRMED", findingRunnerAt: null }, now), false);
  assert.equal(scheduledStart({ status: "PAYMENT_CONFIRMED", findingRunnerAt: start }, now)?.getTime(), start.getTime());
});

test("the start is shown as a campus date, never 'tomorrow'", () => {
  const text = formatDeliveryStart(lagos("2026-12-14T08:00:00"));
  assert.match(text, /Monday/);
  assert.match(text, /14/);
  assert.match(text, /8\s?am/i);
});
