/**
 * Pre-orders ("scheduled" orders and print jobs): paid outside delivery hours, held in PAYMENT_CONFIRMED with
 * findingRunnerAt set to when delivery opens, then released to runners (scheduled-release.ts). Pure, so pages,
 * routes and tests share one definition.
 *
 * The status-history note marks them, so the release pass can only ever pick up orders that were booked on
 * purpose, never some other order that happens to sit in PAYMENT_CONFIRMED.
 */
import { formatCampusClock } from "../ordering-hours";

export const SCHEDULED_NOTE_PREFIX = "Scheduled:";

type Mission = { status: string; findingRunnerAt: Date | string | null };

const time = (value: Date | string | null) => (value === null ? null : new Date(value).getTime());

/** Booked and still waiting for delivery hours: not offered to runners yet, and the student may still cancel it. */
export function isScheduled(mission: Mission, now: Date = new Date()) {
  const startsAt = time(mission.findingRunnerAt);
  return mission.status === "PAYMENT_CONFIRMED" && startsAt !== null && startsAt > now.getTime();
}

/** When delivery of a scheduled mission starts, or null when it isn't scheduled. */
export function scheduledStart(mission: Mission, now: Date = new Date()): Date | null {
  return isScheduled(mission, now) ? new Date(mission.findingRunnerAt as Date | string) : null;
}

/**
 * "Monday 14 Dec, 8am" in campus time: when a scheduled delivery starts. A date, not "tomorrow", so a page left open
 * past midnight is never wrong.
 */
export function formatDeliveryStart(date: Date | string) {
  const value = new Date(date);
  const day = value.toLocaleDateString("en-NG", { timeZone: "Africa/Lagos", weekday: "long", day: "numeric", month: "short" });
  // Lagos is UTC+1 all year; formatCampusClock gives "8am" / "8:30am".
  const minuteOfDay = (((value.getUTCHours() + 1) % 24) * 60) + value.getUTCMinutes();
  return `${day}, ${formatCampusClock(minuteOfDay)}`;
}
