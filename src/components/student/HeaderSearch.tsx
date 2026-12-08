"use client";

import { usePathname } from "next/navigation";
import { Icon } from "../ui/Icon";

/** The homepage and Explore have their own big search bar, so the header leaves it out there. */
const OWN_SEARCH = new Set(["/", "/search"]);

/** A compact search box in the header on wide screens. A plain GET form: it works before JavaScript loads. */
export function HeaderSearch() {
  const pathname = usePathname();
  if (OWN_SEARCH.has(pathname)) return null;
  return (
    <form action="/search" role="search" className="relative hidden xl:block">
      <label htmlFor="nav-search" className="sr-only">Search PackAM</label>
      <Icon name="search" className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-black/45" />
      <input
        id="nav-search"
        name="q"
        type="search"
        placeholder="Search PackAM"
        className="h-11 w-56 rounded-full border border-black/10 bg-white pl-10 pr-4 text-sm outline-none transition placeholder:text-black/50 focus:w-72 focus:border-black focus:shadow-[0_0_0_3px_rgba(255,185,0,0.45)]"
      />
    </form>
  );
}
