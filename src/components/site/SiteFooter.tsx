"use client";

import { usePathname } from "next/navigation";
import { siteConfig } from "../../config/site";

/** Staff tools have their own shells; the footer is for the public and student pages. */
const hiddenOn = (pathname: string) => /^\/(admin|runner)(\/|$)/.test(pathname);

/** Checkout keeps a fixed pay bar at the bottom on phones; leave room so it never covers the footer. */
const underPayBar = (pathname: string) => pathname === "/checkout" || pathname.startsWith("/checkout/");

/**
 * Who runs PackAM and takes its payments, with links to the legal pages on the Avenz Lab site. Rendered into the
 * page's HTML on the server (usePathname works there too), so it is visible without JavaScript.
 */
export function SiteFooter() {
  const pathname = usePathname() ?? "/";
  if (hiddenOn(pathname)) return null;
  const { company } = siteConfig;
  const link = (path: string) => new URL(path, company.siteUrl).toString();

  return (
    <footer className={`border-t border-black/[0.08] bg-[#fffbf1] text-black/65 ${underPayBar(pathname) ? "pb-28 lg:pb-0" : ""}`}>
      <div className="packam-container py-6 text-xs leading-5 sm:text-[0.8125rem] sm:leading-6">
        <p>
          PackAM is a product of <a href={link("/")} className="font-semibold text-black underline-offset-2 hover:underline">{company.name}</a> ({company.registration}), {company.address}. Payments are processed by {company.name} through licensed payment partners.
        </p>
        <nav aria-label="Legal" className="mt-3">
          <ul className="flex flex-wrap gap-x-5 gap-y-2 font-semibold text-black">
            <li><a href={link("/terms")} className="underline-offset-2 hover:underline">Terms of Service</a></li>
            <li><a href={link("/privacy")} className="underline-offset-2 hover:underline">Privacy Policy</a></li>
            <li><a href={link("/refund-policy")} className="underline-offset-2 hover:underline">Refund Policy</a></li>
          </ul>
        </nav>
        <p className="mt-3 text-black/45">© {new Date().getFullYear()} {company.name}</p>
      </div>
    </footer>
  );
}
