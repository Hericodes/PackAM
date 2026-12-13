import "server-only";

import { Prisma } from "@prisma/client";
import { db } from "../db";
import { writeAuditLog } from "../audit";
import { createNotification, notifyAdmins } from "../notifications";
import { CUSTOM_ORDER_CATEGORY } from "../products/catalogue";
import { canQuote, canRequestNewQuote, customOrderItemName, naira, QUOTE_NOTE_MAX, QUOTE_VALID_HOURS, quoteExpiry } from "./custom-order-rules";

/** A custom-order action that can't happen in the request's current state. Nothing was changed. */
export class CustomOrderError extends Error {
  constructor(message: string, readonly status: 404 | 409 = 409) {
    super(message);
    this.name = "CustomOrderError";
  }
}

/** The hidden product a priced custom order is paid and fulfilled through: one per request, never sold elsewhere. */
export const customOrderProductSlug = (requestId: string) => `custom-order-${requestId}`;

/**
 * An admin sets (or changes) the price per unit. The request's hidden product gets that price, the request becomes
 * QUOTED for QUOTE_VALID_HOURS, and the student is notified. A price can be changed until the order is paid; a payment
 * already started keeps the price it was started with.
 */
export async function quoteCustomOrder(input: { adminId: string; requestId: string; unitPrice: number; note?: string | null }) {
  const note = input.note?.trim().slice(0, QUOTE_NOTE_MAX) || null;
  return db.$transaction(async (tx) => {
    const request = await tx.productRequest.findUnique({
      where: { id: input.requestId },
      select: { id: true, userId: true, status: true, quantity: true, requestedName: true, variant: true, description: true, quotedUnitPrice: true },
    });
    if (!request) throw new CustomOrderError("Custom order not found.", 404);
    if (!canQuote(request.status)) throw new CustomOrderError("This custom order can’t be priced any more.");

    // Created on first use: inactive, and a dedicated-workflow category, so nothing under it is ever listed or sellable.
    const category = await tx.category.upsert({
      where: { slug: CUSTOM_ORDER_CATEGORY.slug },
      create: { name: CUSTOM_ORDER_CATEGORY.name, slug: CUSTOM_ORDER_CATEGORY.slug, isActive: false, sortOrder: 9999, description: "Hidden products for priced custom orders. Not sold in the marketplace." },
      update: {},
      select: { id: true },
    });
    const name = customOrderItemName(request);
    const product = await tx.product.upsert({
      where: { slug: customOrderProductSlug(request.id) },
      create: { categoryId: category.id, name, slug: customOrderProductSlug(request.id), customerPrice: input.unitPrice, status: "INACTIVE", description: request.description },
      update: { categoryId: category.id, name, customerPrice: input.unitPrice, status: "INACTIVE" },
      select: { id: true },
    });

    const quotedAt = new Date();
    const changed = await tx.productRequest.updateMany({
      where: { id: request.id, status: request.status },
      data: { status: "QUOTED", quotedUnitPrice: input.unitPrice, quoteNote: note, quotedAt, quoteExpiresAt: quoteExpiry(quotedAt), productId: product.id },
    });
    if (changed.count !== 1) throw new CustomOrderError("This custom order just changed. Refresh and try again.");

    const total = input.unitPrice * request.quantity;
    await createNotification(tx, {
      userId: request.userId,
      type: "PRODUCT_REQUEST",
      title: "Your custom order has a price",
      message: `${name}${request.quantity > 1 ? ` × ${request.quantity}` : ""}: ${naira(total)} plus delivery. Pay within ${QUOTE_VALID_HOURS} hours to place your order.`,
      relatedType: "PRODUCT_REQUEST",
      relatedId: request.id,
      idempotencyKey: `custom-order-quote:${request.id}:${quotedAt.getTime()}`,
    });
    await writeAuditLog(tx, {
      actorId: input.adminId,
      action: "CUSTOM_ORDER_QUOTED",
      resource: "ProductRequest",
      resourceId: request.id,
      previousState: { status: request.status, quotedUnitPrice: request.quotedUnitPrice },
      newState: { status: "QUOTED", quotedUnitPrice: input.unitPrice, productId: product.id },
    });
    return { id: request.id, status: "QUOTED" as const, quotedUnitPrice: input.unitPrice, quoteExpiresAt: quoteExpiry(quotedAt) };
  }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
}

/** The student's price expired: back to CHECKING, and admins are asked for a new price. */
export async function requestNewQuote(input: { userId: string; requestId: string }) {
  return db.$transaction(async (tx) => {
    const request = await tx.productRequest.findFirst({
      where: { id: input.requestId, userId: input.userId },
      select: { id: true, status: true, quantity: true, quotedUnitPrice: true, quoteExpiresAt: true, requestedName: true, variant: true },
    });
    if (!request) throw new CustomOrderError("Custom order not found.", 404);
    const now = new Date();
    if (!canRequestNewQuote(request, now)) throw new CustomOrderError("This price can still be paid, or the order has moved on.");
    const changed = await tx.productRequest.updateMany({
      where: { id: request.id, status: "QUOTED", quoteExpiresAt: { lte: now } },
      data: { status: "CHECKING", quotedUnitPrice: null, quoteNote: null, quotedAt: null, quoteExpiresAt: null },
    });
    if (changed.count !== 1) throw new CustomOrderError("This custom order just changed. Refresh and try again.");
    await notifyAdmins(tx, {
      type: "PRODUCT_REQUEST",
      title: "Custom order needs a new price",
      message: `${customOrderItemName(request)} × ${request.quantity}: the last price expired and the student wants a new one.`,
      relatedType: "PRODUCT_REQUEST",
      relatedId: request.id,
      idempotencyKey: `custom-order-requote:${request.id}:${now.getTime()}`,
    });
    return { id: request.id, status: "CHECKING" as const };
  }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
}
