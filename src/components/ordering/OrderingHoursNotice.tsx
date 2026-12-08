"use client";

import { closureOn, openingPhrase, orderingHoursLabel, type OrderingClock } from "../../lib/ordering-hours";
import { Icon } from "../ui/Icon";
import { useOrderingStatus } from "./useOrderingStatus";

/**
 * A slim strip under the header outside delivery hours (evenings, early mornings and weekends). With pre-orders on it
 * says shop items and printing can still be ordered and when delivery starts; food waits for delivery hours. On a
 * closed day, or with pre-orders off, it says ordering is closed and when it opens. Renders nothing while open.
 */
export function OrderingHoursNotice({ clock }: { clock: OrderingClock }) {
  const status = useOrderingStatus(clock);
  if (status.open) return null;
  const hours = orderingHoursLabel(clock.hours);
  const opening = openingPhrase(status, clock.hours);
  const preorders = clock.preorders === true && !closureOn(clock.hours, new Date(clock.serverNow));

  if (preorders) {
    return (
      <div role="status" className="border-b border-[#e8c238]/50 bg-[#fff8df]">
        <div className="packam-container flex items-start gap-2.5 py-2 text-[0.8125rem] leading-5 sm:items-center sm:text-sm">
          <Icon name="clock" className="mt-0.5 h-4 w-4 shrink-0 text-[#875a00] sm:mt-0" />
          <p>
            <span className="font-black">Pre-order now, delivery starts {opening}.</span>{" "}
            {status.note && <span className="font-semibold">{status.note} </span>}
            <span className="text-black/70">We deliver {hours}. Food from campus shops is taken during delivery hours.</span>
          </p>
        </div>
      </div>
    );
  }

  return (
    <div role="status" className="border-b border-[#e8c238]/50 bg-[#fff8df]">
      <div className="packam-container flex items-start gap-2.5 py-2.5 text-sm leading-5 sm:items-center">
        <Icon name="clock" className="mt-0.5 h-4 w-4 shrink-0 text-[#875a00] sm:mt-0" />
        <p>
          <span className="font-black">Ordering is closed right now.</span>{" "}
          {status.note && <span className="font-semibold">{status.note} </span>}
          <span className="text-black/70">We take orders {hours}. You fit still browse and fill your cart, then order when we open {opening}.</span>
        </p>
      </div>
    </div>
  );
}
