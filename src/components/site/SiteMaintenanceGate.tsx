import { connection } from "next/server";
import { auth } from "../../auth";
import { db } from "../../lib/db";
import { readSiteStatus, siteMessage } from "../../lib/site-status/site-status";
import { MaintenanceScreen } from "./MaintenanceScreen";

/**
 * In the root layout: while Admin → Site status is set to Maintenance, students and visitors see a full-screen notice
 * instead of the app. Admins and runners carry on as normal, and the sign-in pages stay reachable so staff can log in.
 * Payments are refused on the server either way (assertOrdersAccepted), so this screen is the message, not the lock.
 */
export async function SiteMaintenanceGate() {
  await connection();
  const status = await readSiteStatus(db);
  if (status.mode !== "MAINTENANCE") return null;
  const session = await auth().catch(() => null);
  const role = session?.user?.role;
  if (role === "ADMIN" || role === "RUNNER") return null;
  return <MaintenanceScreen message={siteMessage(status) ?? ""} />;
}
