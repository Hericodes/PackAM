import type { IconName } from "../ui/Icon";

export type NavRole = "STUDENT" | "RUNNER" | "ADMIN" | null;

export type NavItem = {
  href: string;
  label: string;
  icon: IconName;
  /** Extra path prefixes that should mark this item active (e.g. product pages under Explore). */
  match?: string[];
  /** Something needs the student here (a custom order price ready to pay). */
  dot?: boolean;
};

/** Exact match only: "/" must not light up on every page. */
const exactHome = (pathname: string) => pathname === "/";

/**
 * Destinations are role-aware so nobody is shown a link that will only send them to /unauthorized.
 * `primary` sits in the navbar (tablets and up); `secondary` lives in the profile menu (desktop) and mobile sheet.
 * Settings (name, email, password, devices) is for every signed-in role.
 */
export function navItemsFor(role: NavRole): { primary: NavItem[]; secondary: NavItem[] } {
  const explore: NavItem = { href: "/search", label: "Explore", icon: "search", match: ["/products"] };
  const food: NavItem = { href: "/food", label: "Food", icon: "food" };
  const printing: NavItem = { href: "/printing", label: "Printing", icon: "printer" };
  const saved: NavItem = { href: "/saved", label: "Saved", icon: "heart" };
  const support: NavItem = { href: "/support", label: "Help & support", icon: "help" };
  const settings: NavItem = { href: "/settings", label: "Settings", icon: "settings" };

  switch (role) {
    case "STUDENT":
      return {
        primary: [explore, food, printing, { href: "/orders", label: "Orders", icon: "package" }],
        secondary: [
          { href: "/account", label: "Account", icon: "user" },
          saved,
          { href: "/product-requests", label: "Custom orders", icon: "requests" },
          settings,
          support,
        ],
      };
    case "RUNNER":
      return { primary: [explore, food, printing, { href: "/runner", label: "Runner hub", icon: "truck" }], secondary: [settings, support] };
    case "ADMIN":
      return { primary: [explore, food, printing, { href: "/admin", label: "Operations", icon: "dashboard" }], secondary: [settings] };
    default:
      return { primary: [explore, food, printing, saved], secondary: [] };
  }
}

/**
 * The fixed bar at the bottom of phone screens, for students and visitors (runners and operations keep their own
 * tools). Visitors' Orders, Cart and Account lead to sign-in, which brings them back afterwards.
 */
export function bottomNavItemsFor(role: NavRole, options: { customOrderReady?: boolean } = {}): NavItem[] | null {
  if (role !== null && role !== "STUDENT") return null;
  return [
    { href: "/", label: "Home", icon: "home" },
    { href: "/search", label: "Explore", icon: "search", match: ["/products", "/food", "/printing", "/saved"] },
    // Custom orders live under Orders (Orders | Custom orders), with a dot when a price is ready to pay.
    { href: "/orders", label: "Orders", icon: "package", match: ["/printing/jobs", "/product-requests"], ...(options.customOrderReady ? { dot: true } : {}) },
    { href: "/cart", label: "Cart", icon: "cart", match: ["/checkout"] },
    role === "STUDENT"
      ? { href: "/account", label: "Account", icon: "user", match: ["/settings", "/notifications", "/support"] }
      : { href: "/login", label: "Account", icon: "user", match: ["/register"] },
  ];
}

export function isNavItemActive(item: NavItem, pathname: string) {
  if (item.href === "/") return exactHome(pathname);
  return [item.href, ...(item.match ?? [])].some((prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`));
}

/**
 * The one bottom-bar item that is current. Orders beats Explore on /printing/jobs (a print job is an order), so
 * the most specific match wins.
 */
export function activeBottomNavHref(items: NavItem[], pathname: string): string | null {
  let best: { href: string; length: number } | null = null;
  for (const item of items) {
    if (item.href === "/") {
      if (exactHome(pathname)) return "/";
      continue;
    }
    for (const prefix of [item.href, ...(item.match ?? [])]) {
      if ((pathname === prefix || pathname.startsWith(`${prefix}/`)) && (!best || prefix.length > best.length)) best = { href: item.href, length: prefix.length };
    }
  }
  return best?.href ?? null;
}
