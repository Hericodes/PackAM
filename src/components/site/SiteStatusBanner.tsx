import { db } from "../../lib/db";
import { readSiteStatus, siteMessage } from "../../lib/site-status/site-status";

/**
 * The strip under the header when Admin → Site status has something to say: a paused-orders notice (red), or an
 * announcement while open (yellow). Never a reason for a page to fail.
 */
export async function SiteStatusBanner() {
  const status = await readSiteStatus(db);
  const message = siteMessage(status);
  if (!message) return null;
  const paused = status.mode !== "OPEN";
  return (
    <div role="status" className={paused ? "border-b border-[#c92d24]/20 bg-[#ffe9e7]" : "border-b border-[#e8c238]/50 bg-[#fff8df]"}>
      <div className="packam-container flex items-start gap-2.5 py-2.5 text-sm leading-5">
        <span aria-hidden="true" className="mt-px shrink-0">{paused ? "⛔" : "📣"}</span>
        <p>
          {paused && <span className="font-black">Orders are paused. </span>}
          <span className={paused ? "text-[#7a1a14]" : "text-black/75"}>{message}</span>
        </p>
      </div>
    </div>
  );
}
