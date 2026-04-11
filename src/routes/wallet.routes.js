import { Router } from "express";
import { Wallet } from "../models/Wallet.js";
import { Withdrawal } from "../models/Withdrawal.js";
import { User } from "../models/User.js";
import { requireAuth } from "../middleware/auth.js";

const router = Router();

const MIN_WITHDRAW = 100;
const COOLDOWN_DAYS = 7;

function randomFeePercent() {
  return 2 + Math.floor(Math.random() * 4);
}

router.get("/", requireAuth(true), async (req, res) => {
  try {
    let wallet = await Wallet.findOne({ userId: req.user.id }).lean();
    if (!wallet) {
      wallet = await Wallet.create({
        userId: req.user.id,
        availableBalance: 0,
        pendingBalance: 0,
      });
      wallet = wallet.toObject();
    }
    res.json({
      availableBalance: wallet.availableBalance,
      pendingBalance: wallet.pendingBalance,
      lastWithdrawalDate: wallet.lastWithdrawalDate,
    });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: "Failed to load wallet" });
  }
});

export async function withdrawRequestHandler(req, res) {
  try {
    const amount = Number(req.body?.amount);
    if (!Number.isFinite(amount) || amount < MIN_WITHDRAW) {
      return res.status(400).json({
        error: `Minimum withdrawal is ₹${MIN_WITHDRAW}`,
      });
    }
    const wallet = await Wallet.findOne({ userId: req.user.id });
    if (!wallet) {
      return res.status(400).json({ error: "Wallet not found" });
    }
    if (wallet.availableBalance < amount) {
      return res.status(400).json({ error: "Insufficient available balance" });
    }
    if (wallet.lastWithdrawalDate) {
      const days =
        (Date.now() - new Date(wallet.lastWithdrawalDate).getTime()) /
        (24 * 60 * 60 * 1000);
      if (days < COOLDOWN_DAYS) {
        return res.status(400).json({
          error: `Withdrawal allowed once every ${COOLDOWN_DAYS} days since last withdrawal`,
        });
      }
    }
    const user = await User.findById(req.user.id).lean();
    const hasPayout =
      (user.upiId && user.upiId.trim()) ||
      (user.bankAccount && user.bankAccount.trim());
    if (!hasPayout) {
      return res.status(400).json({
        error: "Add UPI or bank details on your profile before withdrawing",
      });
    }
    const feePercent = randomFeePercent();
    const feeAmount = Math.round((amount * feePercent) / 100 * 100) / 100;
    const finalAmount = Math.round((amount - feeAmount) * 100) / 100;

    const w = await Withdrawal.create({
      userId: req.user.id,
      amount,
      feePercent,
      feeAmount,
      finalAmount,
      status: "pending",
      requestDate: new Date(),
    });
    res.status(201).json({
      withdrawal: {
        id: w._id,
        amount: w.amount,
        feePercent: w.feePercent,
        feeAmount: w.feeAmount,
        finalAmount: w.finalAmount,
        status: w.status,
        requestDate: w.requestDate,
      },
    });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: "Withdrawal request failed" });
  }
}

router.post("/withdraw-request", requireAuth(true), withdrawRequestHandler);

export default router;
