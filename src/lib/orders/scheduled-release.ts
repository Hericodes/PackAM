import "server-only";

import { Prisma } from "@prisma/client";
import { db } from "../db";
import { retrySerializable } from "../db-retry";
import { consumeRateLimit } from "../rate-limit";
import { transitionOrderInTransaction } from "./transition";
import { offerFindingOrderToAvailableRunners, offerFindingPrintJobToAvailableRunners } from "./runner-assignments";
import { transitionPrintJobInTransaction } from "../printing/status";
import { SCHEDULED_NOTE_PREFIX } from "./scheduled-orders";

const RELEASE_BATCH = 25;

export type ReleaseSummary = { orders: number; printJobs: number; failed: number };

/**
 * Delivery hours have started: scheduled orders and print jobs whose time has come move to FINDING_RUNNER and are
 * offered to available runners, exactly like an order paid during the day. Safe to run repeatedly and concurrently:
 * each one moves in its own guarded serializable transaction, and one that already moved is skipped.
 *
 * Called by the scheduler (run-due) and, so a stalled scheduler can't hold deliveries back, whenever a runner opens
 * their mission board or goes online (releaseScheduledWorkSoon).
 */
export async function releaseScheduledWork(now = new Date(), limit = RELEASE_BATCH): Promise<ReleaseSummary> {
  const summary: ReleaseSummary = { orders: 0, printJobs: 0, failed: 0 };
  const scheduledNote = { status: "PAYMENT_CONFIRMED" as const, note: { startsWith: SCHEDULED_NOTE_PREFIX } };
  const [orders, printJobs] = await Promise.all([
    db.order.findMany({
      where: { status: "PAYMENT_CONFIRMED", findingRunnerAt: { lte: now }, payment: { is: { status: "SUCCESS" } }, statusHistory: { some: scheduledNote } },
      select: { id: true },
      orderBy: { findingRunnerAt: "asc" },
      take: limit,
    }),
    db.printJob.findMany({
      where: { status: "PAYMENT_CONFIRMED", findingRunnerAt: { lte: now }, payments: { some: { status: "SUCCESS" } }, statusHistory: { some: scheduledNote } },
      select: { id: true },
      orderBy: { findingRunnerAt: "asc" },
      take: limit,
    }),
  ]);

  for (const { id } of orders) {
    try {
      await retrySerializable(() => db.$transaction(async (tx) => {
        const current = await tx.order.findUnique({ where: { id }, select: { status: true } });
        if (current?.status !== "PAYMENT_CONFIRMED") return;
        await transitionOrderInTransaction(tx, {
          orderId: id,
          toStatus: "FINDING_RUNNER",
          note: "Delivery hours started: the scheduled order is ready for runner assignment.",
          guard: { findingRunnerAt: { lte: now } },
        });
        await offerFindingOrderToAvailableRunners(tx, id);
      }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable }));
      summary.orders += 1;
    } catch (error) {
      summary.failed += 1;
      console.error("SCHEDULED ORDER RELEASE ERROR:", error instanceof Error ? error.name : "Unknown error");
    }
  }

  for (const { id } of printJobs) {
    try {
      await retrySerializable(() => db.$transaction(async (tx) => {
        const current = await tx.printJob.findUnique({ where: { id }, select: { status: true } });
        if (current?.status !== "PAYMENT_CONFIRMED") return;
        await transitionPrintJobInTransaction(tx, {
          printJobId: id,
          toStatus: "FINDING_RUNNER",
          note: "Delivery hours started: the scheduled print job is ready for a runner.",
          guard: { findingRunnerAt: { lte: now } },
        });
        await offerFindingPrintJobToAvailableRunners(tx, id);
      }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable }));
      summary.printJobs += 1;
    } catch (error) {
      summary.failed += 1;
      console.error("SCHEDULED PRINT RELEASE ERROR:", error instanceof Error ? error.name : "Unknown error");
    }
  }
  return summary;
}

/**
 * The same release, at most once a minute across all callers, and never a reason for the caller to fail: for runner
 * pages and the availability switch, which call it on the way in.
 */
export async function releaseScheduledWorkSoon(now = new Date()) {
  try {
    const lease = await consumeRateLimit("scheduled-release", 1, 60_000);
    if (!lease.allowed) return null;
    return await releaseScheduledWork(now);
  } catch (error) {
    console.error("SCHEDULED RELEASE ERROR:", error instanceof Error ? error.name : "Unknown error");
    return null;
  }
}
