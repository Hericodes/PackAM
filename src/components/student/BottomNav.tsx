"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useCartExperience } from "../cart/CartExperience";
import { Icon } from "../ui/Icon";
import { activeBottomNavHref, type NavItem } from "./nav-items";

/** Checkout has its own fixed pay bar at the bottom: the nav would cover it. */
const hiddenOn = (pathname: string) => pathname === "/checkout" || pathname.startsWith("/checkout/");

/**
 * The fixed tab bar on phones (hidden from md up, where the header carries the same links). The page gets room for
 * it through `.pk-bottom-nav` in globals.css, so it never covers the last thing on the page.
 */
export function BottomNav({ items }: { items: NavItem[] }) {
  const pathname = usePathname();
  const { count } = useCartExperience();
  if (hiddenOn(pathname)) return null;
  const active = activeBottomNavHref(items, pathname);

  return (
    <nav aria-label="Main" className="pk-bottom-nav fixed inset-x-0 bottom-0 z-40 border-t border-black/[0.08] bg-white/95 pb-[env(safe-area-inset-bottom,0px)] backdrop-blur-md md:hidden">
      <ul className="mx-auto grid h-[3.75rem] max-w-lg grid-cols-5 pk-safe-x">
        {items.map((item) => {
          const current = item.href === active;
          const isCart = item.href === "/cart";
          return (
            <li key={item.label}>
              <Link
                href={item.href}
                aria-current={current ? "page" : undefined}
                aria-label={isCart ? (count ? `Cart, ${count} ${count === 1 ? "item" : "items"}` : "Cart, empty") : item.dot ? `${item.label}, a price is ready to pay` : undefined}
                className={`relative flex h-full flex-col items-center justify-center gap-0.5 text-[0.6875rem] font-bold transition focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-black ${current ? "text-packam-brown" : "text-black/55 hover:text-black"}`}
              >
                <span className={`relative flex h-7 w-12 items-center justify-center rounded-full transition ${current ? "bg-packam-yellow" : ""}`}>
                  <Icon name={item.icon} className="h-[1.2rem] w-[1.2rem]" strokeWidth={current ? 2.3 : 1.9} />
                  {item.dot && !isCart && (
                    <span aria-hidden="true" className="absolute right-2 top-0.5 h-2.5 w-2.5 rounded-full bg-[#e5484d] ring-2 ring-white" />
                  )}
                  {isCart && count > 0 && (
                    <span aria-hidden="true" className="absolute -right-0.5 -top-1 flex h-[1.125rem] min-w-[1.125rem] items-center justify-center rounded-full bg-packam-brown px-1 text-[0.625rem] font-black leading-none text-white ring-2 ring-white">
                      {count > 99 ? "99+" : count}
                    </span>
                  )}
                </span>
                <span>{item.label}</span>
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
