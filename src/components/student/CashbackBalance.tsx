import Link from "next/link";
import { db } from "../../lib/db";
import { readCashbackBalance, readCashbackSettings } from "../../lib/cashback/cashback-store";

/**
 * The student's cashback balance as a small chip in the header, linking to Settings → Cashback. Shown when they have
 * some, or when cashback is switched on (so ₦0 invites them to earn). Nothing before the cashback migration, and never
 * a reason for the header to fail.
 */
export async function CashbackBalance({ userId }: { userId: string }) {
  let balance: number | null = null;
  let earning = false;
  try {
    balance = await readCashbackBalance(db, userId);
    if (balance !== null && balance <= 0) earning = (await readCashbackSettings(db)).enabled;
  } catch {
    return null;
  }
  if (balance === null || (balance <= 0 && !earning)) return null;
  const amount = `₦${Math.max(0, balance).toLocaleString("en-NG")}`;
  return (
    <Link
      href="/settings#cashback"
      aria-label={`Cashback balance ${amount}`}
      data-tip="Your cashback"
      className="pk-tip inline-flex min-h-9 shrink-0 items-center gap-1.5 rounded-full bg-[#1f1300] px-3 text-xs font-black text-[#feb80a] transition hover:bg-[#2c1c00] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-black sm:min-h-10 sm:text-sm"
    >
      <span aria-hidden="true">🎁</span>
      <span className="tabular-nums">{amount}</span>
      <span className="hidden text-white/70 sm:inline">cashback</span>
    </Link>
  );
}
