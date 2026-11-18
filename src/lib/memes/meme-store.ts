import "server-only";

import { db } from "../db";
import { writeAuditLog } from "../audit";
import { isSchemaBehindCode } from "../db-errors";
import { verifyProductImageForSave } from "../products/product-image-server";
import { parseMemeInput } from "./meme-rules";

/**
 * Wahala Corner storage. Works on a database without migration 20261118090000_site_status_memes: students then see
 * an empty corner and admins are told the migration is pending.
 */
export const MEME_MIGRATION = "20261118090000_site_status_memes";

const MEME_SELECT = { id: true, teaser: true, punchline: true, imageUrl: true, ctaLabel: true, ctaHref: true, published: true, createdAt: true } as const;
export type MemeCardData = { id: string; teaser: string; punchline: string; imageUrl: string | null; ctaLabel: string | null; ctaHref: string | null; published: boolean; createdAt: Date };

let tableReady = false;
export async function memesReady() {
  if (tableReady) return true;
  const rows = await db.$queryRaw<Array<{ ready: boolean | null }>>`SELECT (to_regclass('public."Meme"') IS NOT NULL) AS "ready"`;
  tableReady = rows[0]?.ready === true;
  return tableReady;
}

async function safely<T>(fallback: T, read: () => Promise<T>): Promise<T> {
  try {
    if (!(await memesReady())) return fallback;
    return await read();
  } catch (error) {
    if (!isSchemaBehindCode(error)) throw error;
    tableReady = false;
    return fallback;
  }
}

/** Published cards, newest first (Wahala Corner). */
export function listPublishedMemes(take = 60): Promise<MemeCardData[]> {
  return safely([], () => db.meme.findMany({ where: { published: true }, orderBy: { createdAt: "desc" }, take, select: MEME_SELECT }));
}

/** One published card (its share link). */
export function getPublishedMeme(id: string): Promise<MemeCardData | null> {
  if (!id || id.length > 100) return Promise.resolve(null);
  return safely(null, () => db.meme.findFirst({ where: { id, published: true }, select: MEME_SELECT }));
}

/** Every card, for the admin page. */
export function listAllMemes(): Promise<MemeCardData[]> {
  return safely([], () => db.meme.findMany({ orderBy: { createdAt: "desc" }, take: 200, select: MEME_SELECT }));
}

export type MemeResult = { status: number; body: Record<string, unknown> };
const NOT_READY: MemeResult = { status: 503, body: { error: `Wahala Corner isn’t set up on this database yet (migration ${MEME_MIGRATION}).` } };

/** A new photo must be a real image uploaded to PackAM's image storage. */
async function checkImage(url: string | null, previous: string | null): Promise<MemeResult | null> {
  if (!url || url === previous) return null;
  const check = await verifyProductImageForSave(url);
  return check.ok ? null : { status: check.status, body: { error: check.error } };
}

export async function createMeme(adminId: string, raw: unknown): Promise<MemeResult> {
  const parsed = parseMemeInput(raw);
  if (!parsed.ok) return { status: 400, body: { error: parsed.error } };
  if (!(await memesReady())) return NOT_READY;
  const imageProblem = await checkImage(parsed.data.imageUrl, null);
  if (imageProblem) return imageProblem;
  const meme = await db.$transaction(async (tx) => {
    const created = await tx.meme.create({ data: { ...parsed.data, createdById: adminId }, select: MEME_SELECT });
    await writeAuditLog(tx, { actorId: adminId, action: "meme.created", resource: "Meme", resourceId: created.id, newState: { teaser: created.teaser, published: created.published } });
    return created;
  });
  return { status: 201, body: { meme } };
}

export async function updateMeme(adminId: string, id: string, raw: unknown): Promise<MemeResult> {
  if (!(await memesReady())) return NOT_READY;
  const existing = await db.meme.findUnique({ where: { id }, select: MEME_SELECT });
  if (!existing) return { status: 404, body: { error: "That meme no longer exists." } };
  // Only the publish switch: keep the rest as it is.
  const input = raw && typeof raw === "object" && !Array.isArray(raw) && Object.keys(raw).length === 1 && typeof (raw as { published?: unknown }).published === "boolean"
    ? { ...existing, button: existing.ctaHref ? undefined : null, published: (raw as { published: boolean }).published }
    : raw;
  const parsed = parseMemeInput(input);
  if (!parsed.ok) return { status: 400, body: { error: parsed.error } };
  const data = input === raw ? parsed.data : { ...parsed.data, ctaLabel: existing.ctaLabel, ctaHref: existing.ctaHref };
  const imageProblem = await checkImage(data.imageUrl, existing.imageUrl);
  if (imageProblem) return imageProblem;
  const meme = await db.$transaction(async (tx) => {
    const saved = await tx.meme.update({ where: { id }, data, select: MEME_SELECT });
    await writeAuditLog(tx, { actorId: adminId, action: "meme.updated", resource: "Meme", resourceId: id, previousState: { teaser: existing.teaser, published: existing.published }, newState: { teaser: saved.teaser, published: saved.published } });
    return saved;
  });
  return { status: 200, body: { meme } };
}

export async function deleteMeme(adminId: string, id: string): Promise<MemeResult> {
  if (!(await memesReady())) return NOT_READY;
  const removed = await db.$transaction(async (tx) => {
    const existing = await tx.meme.findUnique({ where: { id }, select: { teaser: true } });
    if (!existing) return false;
    await tx.meme.delete({ where: { id } });
    await writeAuditLog(tx, { actorId: adminId, action: "meme.deleted", resource: "Meme", resourceId: id, previousState: { teaser: existing.teaser } });
    return true;
  });
  return removed ? { status: 200, body: { deleted: true } } : { status: 404, body: { error: "That meme no longer exists." } };
}
