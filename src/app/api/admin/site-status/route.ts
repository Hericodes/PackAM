import { db } from "../../../../lib/db";
import { adminApiAccess } from "../../../../lib/admin/admin-access";
import { writeAuditLog } from "../../../../lib/audit";
import { isSchemaBehindCode } from "../../../../lib/db-errors";
import { forgetCachedSiteStatus, parseSiteStatusInput, readSiteStatus } from "../../../../lib/site-status/site-status";

export const runtime = "nodejs";

/** Admin → Site status: { mode: "OPEN" | "ORDERS_PAUSED" | "MAINTENANCE", message? }. Any admin; logged. */
export async function PATCH(request: Request) {
  const allowed = await adminApiAccess();
  if (!allowed.ok) return allowed.response;
  let body: unknown;
  try { body = await request.json(); } catch { return Response.json({ error: "Choose a mode." }, { status: 400 }); }
  const parsed = parseSiteStatusInput(body);
  if (!parsed.ok) return Response.json({ error: parsed.error }, { status: 400 });
  try {
    const before = await readSiteStatus(db, { fresh: true });
    const saved = await db.$transaction(async (tx) => {
      const row = await tx.siteStatus.upsert({
        where: { id: "default" },
        create: { id: "default", ...parsed.data, updatedById: allowed.access.userId },
        update: { ...parsed.data, updatedById: allowed.access.userId },
        select: { mode: true, message: true, updatedAt: true },
      });
      await writeAuditLog(tx, { actorId: allowed.access.userId, action: "site.status_changed", resource: "SiteStatus", resourceId: "default", previousState: before, newState: { mode: row.mode, message: row.message } });
      return row;
    });
    forgetCachedSiteStatus();
    return Response.json({ status: saved });
  } catch (error) {
    if (isSchemaBehindCode(error)) return Response.json({ error: "Site status isn’t set up on this database yet (migration 20261118090000_site_status_memes)." }, { status: 503 });
    console.error("SITE STATUS SAVE ERROR:", error instanceof Error ? error.name : "Unknown error");
    return Response.json({ error: "We couldn’t save that. Try again." }, { status: 500 });
  }
}
