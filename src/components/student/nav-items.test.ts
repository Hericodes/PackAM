import assert from "node:assert/strict";
import { test } from "node:test";
import { activeBottomNavHref, bottomNavItemsFor, isNavItemActive, navItemsFor } from "./nav-items";

test("every signed-in role reaches Settings from its menu; visitors who aren't signed in don't", () => {
  for (const role of ["STUDENT", "RUNNER", "ADMIN"] as const) {
    const { primary, secondary } = navItemsFor(role);
    const settings = secondary.filter((item) => item.href === "/settings");
    assert.equal(settings.length, 1, `${role}: one Settings item in the menu`);
    assert.deepEqual(settings[0], { href: "/settings", label: "Settings", icon: "settings" });
    assert.ok(!primary.some((item) => item.href === "/settings"), `${role}: not in the main bar`);
  }
  const visitor = navItemsFor(null);
  assert.ok(![...visitor.primary, ...visitor.secondary].some((item) => item.href === "/settings"));
});

test("students keep their account pages, with Settings before help; Wahala Corner is gone everywhere", () => {
  assert.deepEqual(navItemsFor("STUDENT").secondary.map((item) => item.href), ["/account", "/saved", "/product-requests", "/settings", "/support"]);
  assert.deepEqual(navItemsFor(null).secondary.map((item) => item.href), []);
  assert.deepEqual(navItemsFor("RUNNER").secondary.map((item) => item.href), ["/settings", "/support"]);
  assert.deepEqual(navItemsFor("ADMIN").secondary.map((item) => item.href), ["/settings"]);
  for (const role of ["STUDENT", "RUNNER", "ADMIN", null] as const) {
    const { primary, secondary } = navItemsFor(role);
    assert.ok(![...primary, ...secondary, ...(bottomNavItemsFor(role) ?? [])].some((item) => item.href.includes("wahala")), String(role));
    assert.deepEqual(primary.slice(0, 3).map((item) => item.href), ["/search", "/food", "/printing"], `${role}: shopping comes first`);
  }
});

test("phones get Home, Explore, Orders, Cart and Account at the bottom; staff keep their own tools", () => {
  assert.deepEqual(bottomNavItemsFor("STUDENT")?.map((item) => item.label), ["Home", "Explore", "Orders", "Cart", "Account"]);
  assert.equal(bottomNavItemsFor("STUDENT")?.[4].href, "/account");
  assert.equal(bottomNavItemsFor(null)?.[4].href, "/login", "visitors sign in from Account");
  assert.equal(bottomNavItemsFor("RUNNER"), null);
  assert.equal(bottomNavItemsFor("ADMIN"), null);
});

test("exactly one bottom item is current, and the most specific one wins", () => {
  const items = bottomNavItemsFor("STUDENT")!;
  assert.equal(activeBottomNavHref(items, "/"), "/");
  assert.equal(activeBottomNavHref(items, "/search"), "/search");
  assert.equal(activeBottomNavHref(items, "/products/abc"), "/search");
  assert.equal(activeBottomNavHref(items, "/food/shop1"), "/search");
  assert.equal(activeBottomNavHref(items, "/printing/jobs/123"), "/orders", "a print job is an order");
  assert.equal(activeBottomNavHref(items, "/checkout/food"), "/cart");
  assert.equal(activeBottomNavHref(items, "/settings"), "/account");
  assert.equal(activeBottomNavHref(items, "/in-memory"), null);
  assert.equal(isNavItemActive(items[0], "/search"), false, "Home is exact");
});

test("the Settings item is marked current on /settings only", () => {
  const settings = navItemsFor("RUNNER").secondary[0];
  assert.equal(isNavItemActive(settings, "/settings"), true);
  assert.equal(isNavItemActive(settings, "/settings/anything"), true);
  assert.equal(isNavItemActive(settings, "/settingsx"), false);
  assert.equal(isNavItemActive(settings, "/account"), false);
});

test("custom orders live under Orders, which shows a dot when a price is ready to pay", () => {
  const items = bottomNavItemsFor("STUDENT")!;
  assert.equal(activeBottomNavHref(items, "/product-requests"), "/orders");
  assert.equal(activeBottomNavHref(items, "/product-requests/abc/pay"), "/orders");
  assert.ok(!items.some((item) => item.dot), "no dot by default");
  const ready = bottomNavItemsFor("STUDENT", { customOrderReady: true })!;
  assert.deepEqual(ready.filter((item) => item.dot).map((item) => item.href), ["/orders"]);
});
