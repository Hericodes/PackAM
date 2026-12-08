/**
 * The homepage banner. Change the words or links here; the page reads nothing else. Its photos are real product
 * photos from the catalogue (popular items first), so it never shows a stock image of something PackAM doesn't sell.
 */
export const HOME_HERO = {
  eyebrow: "Need something? WE PackAM.",
  title: "Campus wahala? Leave am for us.",
  body: "Your everyday needs, delivered without the waka.",
  cta: { label: "Start shopping", href: "/search" },
  secondary: { label: "Order food", href: "/food" },
} as const;

/** The search box's hint, homepage and Explore alike. */
export const SEARCH_PLACEHOLDER = "Search food, drinks, provisions, printing...";
