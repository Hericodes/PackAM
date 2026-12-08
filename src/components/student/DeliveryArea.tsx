import { SERVICE_AREA } from "../../config/service-area";
import { Icon } from "../ui/Icon";

/** "OOU main campus": where every PackAM order can go. */
export const DELIVERY_AREA_LABEL = `${SERVICE_AREA.shortName} main campus`;

/**
 * "Delivering to OOU main campus", with a small panel that explains how the exact spot is chosen.
 *
 * PackAM delivers anywhere inside the campus geofence (config/service-area.ts), and every checkout takes the phone's
 * live location there (CheckoutLocationStep), so the area is the honest answer here: no saved address is pretended
 * to be "selected". A <details> element, so it opens without JavaScript on a slow connection.
 */
export function DeliveryArea({ variant }: { variant: "header" | "inline" }) {
  const header = variant === "header";
  return (
    <details className="group relative min-w-0">
      <summary
        className={`flex cursor-pointer list-none items-center gap-2 rounded-full transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-black [&::-webkit-details-marker]:hidden ${
          header ? "min-h-11 border border-black/[0.08] bg-white px-3 hover:border-black/20" : "min-h-9 -ml-1 px-1 hover:bg-black/[0.04]"
        }`}
      >
        <span className={`flex shrink-0 items-center justify-center rounded-full bg-packam-yellow/25 text-packam-brown ${header ? "h-7 w-7" : "h-6 w-6"}`}>
          <Icon name="mapPin" className={header ? "h-4 w-4" : "h-3.5 w-3.5"} strokeWidth={2.2} />
        </span>
        <span className="min-w-0 text-left leading-tight">
          <span className="block text-[0.6875rem] font-semibold text-black/55">Delivering to</span>
          <span className="block truncate text-[0.8125rem] font-black text-black">{DELIVERY_AREA_LABEL}</span>
        </span>
        <Icon name="chevronDown" className="h-4 w-4 shrink-0 text-black/50 transition-transform group-open:rotate-180" />
      </summary>
      <div className="absolute left-0 z-50 mt-2 w-[min(20rem,calc(100vw-2rem))] rounded-2xl border border-black/10 bg-white p-4 text-sm leading-6 shadow-[0_14px_40px_-12px_rgba(36,22,0,0.28)]">
        <p className="font-black">We deliver anywhere on {SERVICE_AREA.placeLabel}.</p>
        <p className="mt-1 text-black/65">Hostels, faculties, lecture theatres, gates: at checkout you share your phone’s live location, and your runner comes straight to that spot.</p>
      </div>
    </details>
  );
}
