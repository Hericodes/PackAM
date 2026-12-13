"use client";

import { useEffect, useRef } from "react";
import { mapsLink, type Coordinates } from "../../lib/delivery-location";
import { offCampusQuestion } from "../../lib/checkout-location-step";
import { Icon } from "../ui/Icon";

/**
 * Shown when the phone's live location is reliably off campus. The student decides: continue and type the delivery
 * location by hand, or go back. Nothing is saved or sent either way; Escape or tapping outside means No.
 */
export function OffCampusDialog({ coordinates, onContinue, onCancel }: { coordinates: Coordinates; onContinue: () => void; onCancel: () => void }) {
  const continueRef = useRef<HTMLButtonElement>(null);
  // Focus once when it opens; the Escape handler follows the latest onCancel.
  useEffect(() => { continueRef.current?.focus(); }, []);
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => { if (event.key === "Escape") onCancel(); };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onCancel]);

  return (
    <div className="fixed inset-0 z-[60] flex items-end justify-center bg-black/40 p-3 sm:items-center" onClick={(event) => { if (event.target === event.currentTarget) onCancel(); }}>
      <div role="alertdialog" aria-modal="true" aria-labelledby="off-campus-title" aria-describedby="off-campus-body" className="w-full max-w-md rounded-3xl bg-white p-5 shadow-xl">
        <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#ffe9e7] text-[#a3241c]"><Icon name="mapPin" className="h-5 w-5" /></span>
        <h2 id="off-campus-title" className="mt-3 text-lg font-black">You’re not on campus</h2>
        <p id="off-campus-body" className="mt-2 text-sm leading-6 text-black/70">{offCampusQuestion(coordinates)}</p>
        <a href={mapsLink(coordinates)} target="_blank" rel="noopener noreferrer" className="mt-1 inline-flex min-h-9 items-center gap-1 text-xs font-bold underline underline-offset-2">See where your phone put you <Icon name="arrowRight" className="h-3 w-3" /></a>
        <div className="mt-4 grid gap-2">
          <button ref={continueRef} type="button" onClick={onContinue} className="pk-btn pk-btn-primary">Yes, enter location manually</button>
          <button type="button" onClick={onCancel} className="pk-btn pk-btn-ghost">No, go back</button>
        </div>
      </div>
    </div>
  );
}
