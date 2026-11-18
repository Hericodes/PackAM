import type { Metadata } from "next";
import { db } from "../../../lib/db";
import { requireAdminAccess } from "../../../lib/admin/admin-access";
import { readSiteStatus } from "../../../lib/site-status/site-status";
import { SiteStatusControl } from "../../../components/admin/SiteStatusControl";

export const metadata: Metadata = { title: "Site status" };
export const dynamic = "force-dynamic";

/** Admin → Site status: pause orders or put PackAM under maintenance in an emergency, from any phone. */
export default async function AdminSiteStatusPage() {
  await requireAdminAccess("/admin/site-status");
  const ready = (await db.$queryRaw<Array<{ ready: boolean | null }>>`SELECT (to_regclass('public."SiteStatus"') IS NOT NULL) AS "ready"`)[0]?.ready === true;
  const status = await readSiteStatus(db, { fresh: true });
  return (
    <main className="min-h-screen">
      <div className="packam-container max-w-2xl py-8">
        <p className="text-xs font-black uppercase tracking-widest text-black/40">Emergency controls</p>
        <h1 className="mt-1 text-3xl font-black">Site status</h1>
        <p className="mt-2 text-sm leading-6 text-black/60">Control what students see when something goes wrong. Changes show within seconds. Payments already started can still finish.</p>
        {ready ? <SiteStatusControl initial={status} /> : (
          <p role="status" className="mt-5 rounded-2xl bg-[#fff3d6] p-4 text-sm font-semibold text-[#6b4700]">Site status isn’t set up on this database yet. It turns on once migration 20261118090000_site_status_memes is applied.</p>
        )}
      </div>
    </main>
  );
}
