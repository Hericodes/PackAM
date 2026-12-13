import assert from "node:assert/strict";
import { test } from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { PrintStudio } from "./PrintStudio";
import { isDedicatedWorkflowCategory, studentCatalogueCategoryWhere, studentCatalogueProductWhere } from "../../lib/products/catalogue";

test("printing is a dedicated workflow, never a catalogue category or cart item", () => {
  assert.equal(isDedicatedWorkflowCategory("printing"), true);
  assert.equal(isDedicatedWorkflowCategory("food-drinks"), false);
  assert.equal(isDedicatedWorkflowCategory("food"), true, "food shop menus are ordered through /food only");
  assert.equal(isDedicatedWorkflowCategory("custom-orders"), true, "a custom order's hidden product is paid for through its own page only");
  assert.deepEqual(studentCatalogueCategoryWhere.slug.notIn, ["printing", "food", "custom-orders"], "catalogue filters exclude printing, food menus and custom orders");
  assert.deepEqual(studentCatalogueProductWhere.category.slug.notIn, ["printing", "food", "custom-orders"], "catalogue products exclude printing, food menus and custom orders");
  assert.equal(studentCatalogueProductWhere.shopId, null, "no food shop's menu item is ever an Order Stuff product");
  assert.equal(studentCatalogueProductWhere.status, "ACTIVE");
});

test("the printing experience renders its upload entry before a document is selected", () => {
  const page = renderToStaticMarkup(createElement(PrintStudio, { initialJob: null, ordering: { hours: { opensAtMinute: 0, closesAtMinute: 1_440, days: [0, 1, 2, 3, 4, 5, 6] }, serverNow: 0 } }));
  assert.match(page, /Your document/);
  assert.match(page, /Upload Document/);
  assert.match(page, /Up to 15 MB/);
});
