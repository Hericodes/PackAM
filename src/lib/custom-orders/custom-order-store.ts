import "server-only";

import { Prisma } from "@prisma/client";
import { db } from "../db";
import { writeAuditLog } from "../audit";
import { createNotification, notifyAdmins } from "../notifications";
import { CUSTOM_ORDER_CATEGORY } from "../products/catalogue";
import {
  canQuote,
  canRequestNewQuote,
  customOrderItemName,
  customOrderSummary,
  naira,
  QUOTE_NOTE_MAX,
  QUOTE_VALID_HOURS,
  quoteExpiry,
  type CustomOrderItemInput,
  type QuoteDecision,
} from "./custom-order-rules";

/** A custom-order action that can't happen in the order's current state. Nothing was changed. */
export class CustomOrderError extends Error {
  constructor(message: string, readonly status: 404 | 409 = 409) {
    super(message);
    this.name = "CustomOrderError";
  }
}

/** The hidden product a found item is paid and fulfilled through: one per item, never sold elsewhere. */
export const customOrderItemProductSlug = (itemId: string) => `custom-order-item-${itemId}`;

const ITEM_SELECT = { id: true, name: true, details: true, quantity: true, status: true, unitPrice: true } satisfies Prisma.ProductRequestItemSelect;

/** What every custom-order screen reads: the order and its items in the student's order. */
export const CUSTOM_ORDER_SELECT = {
  id: true,
  requestedName: true,
  quantity: true,
  variant: true,
  description: true,
  status: true,
  createdAt: true,
  quoteNote: true,
  quoteExpiresAt: true,
  orderId: true,
  product: { select: { id: true, name: true, status: true } },
  items: { orderBy: { position: "asc" }, select: ITEM_SELECT },
} satisfies Prisma.ProductRequestSelect;

/**
 * A student's new custom order. requestedName, quantity and variant summarise the items for older screens; the items
 * themselves are the order. The student and admins are notified.
 */
export async function createCustomOrder(input: { userId: string; items: CustomOrderItemInput[]; note: string | null }) {
  const summary = customOrderSummary(input.items);
  const units = input.items.reduce((sum, item) => sum + item.quantity, 0);
  return db.$transaction(async (tx) => {
    const request = await tx.productRequest.create({
      data: {
        userId: input.userId,
        requestedName: summary.slice(0, 160),
        quantity: input.items.length === 1 ? input.items[0].quantity : units,
        variant: input.items.length === 1 ? input.items[0].details : null,
        description: input.note,
        items: { create: input.items.map((item, position) => ({ position, name: item.name, details: item.details, quantity: item.quantity })) },
      },
      select: CUSTOM_ORDER_SELECT,
    });
    const count = input.items.length;
    await createNotification(tx, {
      userId: input.userId,
      type: "PRODUCT_REQUEST",
      title: "Custom order sent",
      message: `Got it! We’ll find ${count === 1 ? "it" : `your ${count} items`} and send you a price 👀`,
      relatedType: "PRODUCT_REQUEST",
      relatedId: request.id,
      idempotencyKey: `product-request-received:${request.id}`,
    });
    await notifyAdmins(tx, {
      type: "PRODUCT_REQUEST",
      title: "New custom order",
      message: input.items.map((item) => `${customOrderItemName(item)} × ${item.quantity}`).join(" · ").slice(0, 480),
      relatedType: "PRODUCT_REQUEST",
      relatedId: request.id,
      idempotencyKey: `product-request:${request.id}`,
    });
    return request;
  });
}

/**
 * An admin answers every item: found at a price per unit, or not found. Each found item's hidden product gets its
 * price, the order becomes QUOTED for QUOTE_VALID_HOURS, and the student is notified. Prices can be changed until the
 * order is paid; a payment already started keeps the prices it was started with.
 */
export async function quoteCustomOrder(input: { adminId: string; requestId: string; decisions: QuoteDecision[]; note?: string | null }) {
  const note = input.note?.trim().slice(0, QUOTE_NOTE_MAX) || null;
  return db.$transaction(async (tx) => {
    const request = await tx.productRequest.findUnique({
      where: { id: input.requestId },
      select: { id: true, userId: true, status: true, description: true, items: { orderBy: { position: "asc" }, select: ITEM_SELECT } },
    });
    if (!request) throw new CustomOrderError("Custom order not found.", 404);
    if (!canQuote(request.status)) throw new CustomOrderError("This custom order can’t be priced any more.");
    const ids = request.items.map((item) => item.id);
    if (input.decisions.length !== ids.length || input.decisions.some((decision, index) => decision.itemId !== ids[index])) {
      throw new CustomOrderError("These items don’t match the order. Refresh and try again.");
    }

    // Created on first use: inactive, and a dedicated-workflow category, so nothing under it is ever listed or sellable.
    const category = await tx.category.upsert({
      where: { slug: CUSTOM_ORDER_CATEGORY.slug },
      create: { name: CUSTOM_ORDER_CATEGORY.name, slug: CUSTOM_ORDER_CATEGORY.slug, isActive: false, sortOrder: 9999, description: "Hidden products for priced custom orders. Not sold in the marketplace." },
      update: {},
      select: { id: true },
    });

    let itemsTotal = 0;
    let foundCount = 0;
    for (const [index, decision] of input.decisions.entries()) {
      const item = request.items[index];
      if (decision.found) {
        const name = customOrderItemName(item);
        const slug = customOrderItemProductSlug(item.id);
        const product = await tx.product.upsert({
          where: { slug },
          create: { categoryId: category.id, name, slug, customerPrice: decision.unitPrice, status: "INACTIVE", description: request.description },
          update: { categoryId: category.id, name, customerPrice: decision.unitPrice, status: "INACTIVE" },
          select: { id: true },
        });
        await tx.productRequestItem.update({ where: { id: item.id }, data: { status: "FOUND", unitPrice: decision.unitPrice, productId: product.id } });
        itemsTotal += decision.unitPrice * item.quantity;
        foundCount += 1;
      } else {
        await tx.productRequestItem.update({ where: { id: item.id }, data: { status: "NOT_FOUND", unitPrice: null, productId: null } });
      }
    }

    const quotedAt = new Date();
    const changed = await tx.productRequest.updateMany({
      where: { id: request.id, status: request.status },
      data: { status: "QUOTED", quoteNote: note, quotedAt, quoteExpiresAt: quoteExpiry(quotedAt) },
    });
    if (changed.count !== 1) throw new CustomOrderError("This custom order just changed. Refresh and try again.");

    const all = request.items.length;
    await createNotification(tx, {
      userId: request.userId,
      type: "PRODUCT_REQUEST",
      title: "Your custom order has a price",
      message: `${all === 1 ? "We found it" : foundCount === all ? `We found all ${all} items` : `We found ${foundCount} of ${all} items`}: ${naira(itemsTotal)} plus delivery. Pay within ${QUOTE_VALID_HOURS} hours to place your order.`,
      relatedType: "PRODUCT_REQUEST",
      relatedId: request.id,
      idempotencyKey: `custom-order-quote:${request.id}:${quotedAt.getTime()}`,
    });
    await writeAuditLog(tx, {
      actorId: input.adminId,
      action: "CUSTOM_ORDER_QUOTED",
      resource: "ProductRequest",
      resourceId: request.id,
      previousState: { status: request.status, items: request.items.map((item) => ({ id: item.id, status: item.status, unitPrice: item.unitPrice })) },
      newState: { status: "QUOTED", itemsTotal, items: input.decisions },
    });
    return { id: request.id, status: "QUOTED" as const, itemsTotal, quoteExpiresAt: quoteExpiry(quotedAt) };
  }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
}

/** The student's price expired: back to CHECKING, and admins are asked for a new price (the last answers stay as a hint). */
export async function requestNewQuote(input: { userId: string; requestId: string }) {
  return db.$transaction(async (tx) => {
    const request = await tx.productRequest.findFirst({
      where: { id: input.requestId, userId: input.userId },
      select: { id: true, status: true, quoteExpiresAt: true, items: { orderBy: { position: "asc" }, select: ITEM_SELECT } },
    });
    if (!request) throw new CustomOrderError("Custom order not found.", 404);
    const now = new Date();
    if (!canRequestNewQuote(request, now)) throw new CustomOrderError("This price can still be paid, or the order has moved on.");
    const changed = await tx.productRequest.updateMany({
      where: { id: request.id, status: "QUOTED", quoteExpiresAt: { lte: now } },
      data: { status: "CHECKING", quoteNote: null, quotedAt: null, quoteExpiresAt: null },
    });
    if (changed.count !== 1) throw new CustomOrderError("This custom order just changed. Refresh and try again.");
    await notifyAdmins(tx, {
      type: "PRODUCT_REQUEST",
      title: "Custom order needs a new price",
      message: `${customOrderSummary(request.items)}: the last price expired and the student wants a fresh one.`,
      relatedType: "PRODUCT_REQUEST",
      relatedId: request.id,
      idempotencyKey: `custom-order-requote:${request.id}:${now.getTime()}`,
    });
    return { id: request.id, status: "CHECKING" as const };
  }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
}

/**
 * How many of the student's custom orders have a price ready to pay now (the dot on Orders). Never throws: the
 * header must render even if this can't be read.
 */
export async function countPayableCustomOrders(userId: string) {
  try {
    return await db.productRequest.count({ where: { userId, status: "QUOTED", quoteExpiresAt: { gt: new Date() }, items: { some: { status: "FOUND" } } } });
  } catch {
    return 0;
  }
}
