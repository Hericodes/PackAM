/**
 * Emergency controls: what students see, set from Admin → Site status (from any phone, no laptop needed).
 * - OPEN: normal. An optional message shows as a banner (an announcement).
 * - ORDERS_PAUSED: browsing, carts and quotes work; no payment can start (shop, food, printing, admin orders). A
 *   banner says why.
 * - MAINTENANCE: students and visitors see a full-screen notice instead of the app; payments are refused; staff can
 *   still sign in and use the admin and runner pages.
 * Payments already started can still finish, as with ordering hours.
 *
 * Works on a database without migration 20261118090000_site_status_memes: the site is then always OPEN. The probe
 * (to_regclass) never fails, so it is safe inside a transaction; only "ready" is remembered.
 */
import type { Prisma } from "@prisma/client";
import { DEFAULT_ORDERING_HOURS, OrderingClosedError } from "../ordering-hours";
import { isSchemaBehindCode } from "../db-errors";

export type SiteModeCode = "OPEN" | "ORDERS_PAUSED" | "MAINTENANCE";
export type SiteStatusValue = { mode: SiteModeCode; message: string | null };
export const OPEN_SITE: SiteStatusValue = { mode: "OPEN", message: null };
export const SITE_MESSAGE_MAX = 300;

export const SITE_MODE_LABELS: Record<SiteModeCode, { title: string; description: string }> = {
  OPEN: { title: "Open", description: "Everything works. Add a message to show a banner, e.g. an announcement." },
  ORDERS_PAUSED: { title: "Pause orders", description: "Students can still browse and fill carts, but nobody can pay. A banner tells them why." },
  MAINTENANCE: { title: "Maintenance", description: "Students see a full-screen notice instead of the app. Staff can still sign in." },
};

/** What students read when the admin wrote nothing. */
export function siteMessage(status: SiteStatusValue): string | null {
  if (status.message) return status.message;
  if (status.mode === "ORDERS_PAUSED") return "We’re not taking orders right now. You can still look around, and we’ll be back soon.";
  if (status.mode === "MAINTENANCE") return "PackAM is under maintenance. We’ll be back shortly. Thanks for your patience!";
  return null;
}

export function parseSiteStatusInput(raw: unknown): { ok: true; data: SiteStatusValue } | { ok: false; error: string } {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return { ok: false, error: "Choose a mode." };
  const input = raw as Record<string, unknown>;
  const mode = input.mode;
  if (mode !== "OPEN" && mode !== "ORDERS_PAUSED" && mode !== "MAINTENANCE") return { ok: false, error: "Choose Open, Pause orders or Maintenance." };
  const message = typeof input.message === "string" ? input.message.trim() : "";
  if (message.length > SITE_MESSAGE_MAX) return { ok: false, error: `Keep the message under ${SITE_MESSAGE_MAX} characters.` };
  return { ok: true, data: { mode, message: message || null } };
}

/** A payment refused because orders are paused (or the site is under maintenance). Handled like ordering hours. */
export class OrdersPausedError extends OrderingClosedError {
  constructor(status: SiteStatusValue) {
    super(DEFAULT_ORDERING_HOURS, { open: false, opensAt: new Date(Date.now() + 60 * 60_000), opensToday: true });
    this.message = siteMessage(status) ?? "We’re not taking orders right now.";
    this.name = "OrdersPausedError";
  }
}

type ProbeClient = Pick<Prisma.TransactionClient, "$queryRaw">;
type Client = ProbeClient & Pick<Prisma.TransactionClient, "siteStatus">;

let tableReady = false;
let cached: { at: number; value: SiteStatusValue } | null = null;
/** Pages read the status at most this often per server instance; payments always read it fresh. */
const CACHE_MS = 10_000;

async function siteStatusReady(client: ProbeClient) {
  if (tableReady) return true;
  const rows = await client.$queryRaw<Array<{ ready: boolean | null }>>`SELECT (to_regclass('public."SiteStatus"') IS NOT NULL) AS "ready"`;
  tableReady = rows[0]?.ready === true;
  return tableReady;
}

/** The current status. `fresh` skips the short page cache (payments). Never throws: anything wrong reads as OPEN. */
export async function readSiteStatus(client: Client, options: { fresh?: boolean } = {}): Promise<SiteStatusValue> {
  if (!options.fresh && cached && Date.now() - cached.at < CACHE_MS) return cached.value;
  try {
    if (!(await siteStatusReady(client))) return OPEN_SITE;
    const row = await client.siteStatus.findUnique({ where: { id: "default" }, select: { mode: true, message: true } });
    const value: SiteStatusValue = row ? { mode: row.mode, message: row.message } : OPEN_SITE;
    cached = { at: Date.now(), value };
    return value;
  } catch (error) {
    if (isSchemaBehindCode(error)) tableReady = false;
    else console.error("SITE STATUS READ ERROR:", error instanceof Error ? error.name : "Unknown error");
    return cached?.value ?? OPEN_SITE;
  }
}

/** Throws OrdersPausedError when no new payment may start. Call next to assertOrderingOpen(). */
export async function assertOrdersAccepted(client: Client) {
  const status = await readSiteStatus(client, { fresh: true });
  if (status.mode !== "OPEN") throw new OrdersPausedError(status);
}

/** After an admin saves: the next page read sees it straight away on this instance (others within 10 seconds). */
export function forgetCachedSiteStatus() {
  cached = null;
}

/** Tests only. */
export function resetSiteStatusProbe() {
  tableReady = false;
  cached = null;
}
