import assert from "node:assert/strict";
import { test } from "node:test";
import { orderCheckoutSummary, printCheckoutSummary } from "./checkout-summary";
import { avenzDetails, shortenText } from "./providers/avenz-core";

const item = (productName: string, quantity = 1) => ({ productName, quantity, unitPrice: 100, totalPrice: 100 * quantity });

test("several items: a short count as the title, the first item and the delivery place underneath", () => {
  const summary = orderCheckoutSummary({
    items: [item("60-Leaf Exercise Book (Single)"), item("40-Leaf Exercise Book (Dozen)"), item("Biro (Blue, Single)", 3), item("Nylon File (Thick)", 2)],
    deliveryLocationLabel: "Moremi Hall",
  });
  assert.deepEqual(summary, {
    title: "7 items",
    details: [
      { label: "Items", value: "60-Leaf Exercise Book (Single) × 1 + 3 more" },
      { label: "Delivery", value: "Moremi Hall" },
    ],
  });
});

test("one kind of item is named outright", () => {
  assert.deepEqual(orderCheckoutSummary({ items: [item("Biro (Blue, Single)", 3)] }), { title: "Biro (Blue, Single) × 3", details: [] });
});

test("a long first item name gives way so the line fits the hub's 60 characters", () => {
  const name = "Extra Large Premium Hardcover Spiral Bound Engineering Notebook With Graph Pages";
  const { details } = orderCheckoutSummary({ items: [item(name, 2), item("Eraser")] });
  const value = details[0].value;
  assert.ok([...value].length <= 60, value);
  assert.match(value, /^Extra Large Premium .*… × 2 \+ 1 more$/);
});

test("an odd or empty snapshot still gives a sensible title", () => {
  assert.deepEqual(orderCheckoutSummary(null), { title: "PackAM campus order", details: [] });
  assert.deepEqual(orderCheckoutSummary({ items: [{ productName: "  " }, { quantity: 2 }] }), { title: "PackAM campus order", details: [] });
  assert.equal(orderCheckoutSummary({ items: [{ productName: "Pen", quantity: -4 }] }).title, "Pen × 1");
});

test("extra lines go after the order's own, four at most", () => {
  const { details } = orderCheckoutSummary(
    { items: [item("Pen"), item("Ruler")], deliveryLocationLabel: "Jaja Hall" },
    [{ label: "Placed by", value: "PackAM team" }, { label: "A", value: "1" }, { label: "B", value: "2" }],
  );
  assert.deepEqual(details.map((d) => d.label), ["Items", "Delivery", "Placed by", "A"]);
});

test("a print job: the document as the title, pages and copies underneath", () => {
  assert.deepEqual(printCheckoutSummary({ documentName: "CSC 201 Assignment.pdf", selectedPageCount: 12, copies: 2 }), {
    title: "CSC 201 Assignment.pdf",
    details: [{ label: "Printing", value: "12 pages" }, { label: "Copies", value: "2" }],
  });
  assert.equal(printCheckoutSummary({ documentName: "x.pdf", selectedPageCount: 1, copies: 1 }).details[0].value, "1 page");
});

test("text is cut at a whole word, never mid-word, with nothing dangling", () => {
  assert.equal(shortenText("Short", 10), "Short");
  assert.equal(shortenText("Biro (Blue, Single) × 3, Plastic Ruler × 1", 26), "Biro (Blue, Single) × 3…");
  assert.equal(shortenText("Biro (Blue, Single) × 3, Plastic Ruler × 1", 22), "Biro (Blue, Single)…");
  assert.equal(shortenText("a".repeat(30), 10), `${"a".repeat(9)}…`);
  assert.equal([...shortenText("word ".repeat(80), 200)].length <= 200, true);
});

test("details sent to the hub keep to its limits", () => {
  const out = avenzDetails([
    { label: "A label that is far too long", value: "v" },
    { label: "Value", value: "x ".repeat(50) },
    { label: "", value: "dropped" },
    { label: "C", value: "3" },
    { label: "D", value: "4" },
    { label: "E", value: "5" },
  ]);
  assert.equal(out.length, 4);
  assert.ok(out.every((d) => [...d.label].length <= 20 && [...d.value].length <= 60));
  assert.deepEqual(out.map((d) => d.label.slice(0, 5)), ["A lab", "Value", "C", "D"]);
  assert.deepEqual(avenzDetails(undefined), []);
});
