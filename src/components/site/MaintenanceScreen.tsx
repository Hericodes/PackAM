"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect } from "react";
import { PackAMLogo } from "../brand/PackAMLogo";

/** Pages that stay usable during maintenance, so staff can sign in (and reset a forgotten password). */
const OPEN_DURING_MAINTENANCE = ["/login", "/forgot-password", "/reset-password", "/admin", "/runner", "/settings"];

/** The full-screen maintenance notice. It covers the app underneath and stops it scrolling. */
export function MaintenanceScreen({ message }: { message: string }) {
  const pathname = usePathname();
  const open = OPEN_DURING_MAINTENANCE.some((path) => pathname === path || pathname.startsWith(`${path}/`));

  useEffect(() => {
    if (open) return;
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { document.body.style.overflow = previous; };
  }, [open]);

  if (open) return null;
  return (
    <div role="alertdialog" aria-modal="true" aria-labelledby="maintenance-title" aria-describedby="maintenance-message" className="fixed inset-0 z-[200] flex items-center justify-center overflow-y-auto bg-[#fffdf7] px-4 py-10">
      <div className="w-full max-w-md text-center">
        <PackAMLogo width={96} className="mx-auto" />
        <p className="mt-8 text-6xl" aria-hidden="true">🛠️</p>
        <h1 id="maintenance-title" className="mt-4 text-2xl font-black sm:text-3xl">We’ll be right back</h1>
        <p id="maintenance-message" className="mt-3 text-base leading-7 text-black/70">{message}</p>
        <p className="mt-8 text-xs text-black/45">PackAM team? <Link href="/login" className="font-bold underline underline-offset-4">Sign in</Link></p>
      </div>
    </div>
  );
}
