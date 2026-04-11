import { Transaction } from "../models/Transaction.js";
import { Wallet } from "../models/Wallet.js";

/**
 * Move creator earnings from pending to available after 5 days (payoutReleaseAt).
 */
export async function releasePendingEarnings() {
  const now = new Date();
  const due = await Transaction.find({
    payoutReleased: false,
    payoutReleaseAt: { $lte: now },
  }).lean();

  for (const tx of due) {
    const wallet = await Wallet.findOne({ userId: tx.creatorId });
    if (!wallet) continue;
    const earning = tx.creatorEarning;
    if (wallet.pendingBalance < earning) {
      continue;
    }
    wallet.pendingBalance = Math.round((wallet.pendingBalance - earning) * 100) / 100;
    wallet.availableBalance =
      Math.round((wallet.availableBalance + earning) * 100) / 100;
    await wallet.save();
    await Transaction.updateOne(
      { _id: tx._id },
      { $set: { payoutReleased: true } }
    );
  }

  return { processed: due.length };
}

export function scheduleDailyWalletJob(cron) {
  cron.schedule(
    "0 2 * * *",
    async () => {
      try {
        const r = await releasePendingEarnings();
        console.log("[cron] releasePendingEarnings", r);
      } catch (e) {
        console.error("[cron] releasePendingEarnings failed", e);
      }
    },
    { timezone: "Asia/Kolkata" }
  );
}
