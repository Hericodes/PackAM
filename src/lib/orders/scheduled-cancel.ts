import "server-only";

import { Prisma } from "@prisma/client";
import { db } from "../db";
import { retrySerializable } from "../db-retry";
import { notifyAdmins } from "../notifications";
import { startRefundWorkflow } from "./refunds";
import { startPrintRefundProcessing } from "../printing/fulfilment-recovery";
import { SCHEDULED_NOTE_PREFIX } from "./scheduled-orders";

/** A cancellation the student can't make (with the reason in plain words). Nothing was changed. */
export class ScheduledCancelError extends Error {
  constructor(message: string, readonly status = 409) {
    super(message);
    this.name = "ScheduledCancelError";
  }
}

const NOT_SCHEDULED = "Runners are already on this one, so it can’t be cancelled here. Contact support and we’ll help.";
const scheduledMarker = { status: "PAYMENT_CONFIRMED" as const, note: { startsWith: SCHEDULED_NOTE_PREFIX } };

/**
 * A student cancels their own pre-order before it reaches runners: it moves to refund processing (the full amount
 * paid) and operations are told to refund it. Serializable, so it can't cross the 8am release: whichever commits
 * first wins, and once runners have it this refuses.
 */
export async function cancelScheduledOrder(userId: string, orderId: string) {
  return retrySerializable(() => db.$transaction(async (tx) => {
    const order = await tx.order.findFirst({
      where: { id: orderId, userId },
      select: { id: true, status: true, total: true, statusHistory: { where: scheduledMarker, select: { id: true }, take: 1 } },
    });
    if (!order) throw new ScheduledCancelError("Order not found.", 404);
    if (order.status !== "PAYMENT_CONFIRMED" || !order.statusHistory.length) throw new ScheduledCancelError(NOT_SCHEDULED);
    await startRefundWorkflow(tx, {
      orderId: order.id,
      reason: "Student cancelled a scheduled order before delivery",
      actorId: userId,
      note: "Cancelled by the student before delivery started.",
    });
    await notifyAdmins(tx, {
      type: "PAYMENT",
      title: "Refund needed: pre-order cancelled",
      message: `A student cancelled scheduled order ${order.id} (₦${order.total.toLocaleString()}) before delivery. Refund the full amount.`,
      orderId: order.id,
      idempotencyKey: `scheduled-order-cancel:${order.id}`,
    });
    return { status: "REFUND_PROCESSING" as const };
  }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable }));
}

/** The same for a print job booked outside delivery hours. Operations refund it by hand, as for any print refund. */
export async function cancelScheduledPrintJob(userId: string, printJobId: string) {
  return retrySerializable(() => db.$transaction(async (tx) => {
    const job = await tx.printJob.findFirst({
      where: { id: printJobId, userId },
      select: { id: true, status: true, statusHistory: { where: scheduledMarker, select: { id: true }, take: 1 } },
    });
    if (!job) throw new ScheduledCancelError("Print job not found.", 404);
    if (job.status !== "PAYMENT_CONFIRMED" || !job.statusHistory.length) throw new ScheduledCancelError(NOT_SCHEDULED);
    await startPrintRefundProcessing(tx, {
      printJobId: job.id,
      reason: "student cancelled a scheduled print job before delivery",
      actorId: userId,
      note: "Cancelled by the student before delivery started.",
    });
    return { status: "REFUND_PROCESSING" as const };
  }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable }));
}

/** Whether a print job is a booked pre-order still waiting for delivery hours (so Cancel means "refund"). */
export async function isScheduledPrintJob(userId: string, printJobId: string) {
  const job = await db.printJob.findFirst({
    where: { id: printJobId, userId, status: "PAYMENT_CONFIRMED", statusHistory: { some: scheduledMarker } },
    select: { id: true },
  });
  return Boolean(job);
}
