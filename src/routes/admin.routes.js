import { Router } from "express";
import mongoose from "mongoose";
import { User } from "../models/User.js";
import { Idea } from "../models/Idea.js";
import { Transaction } from "../models/Transaction.js";
import { Withdrawal } from "../models/Withdrawal.js";
import { Wallet } from "../models/Wallet.js";
import { requireAuth, requireAdmin } from "../middleware/auth.js";

const router = Router();

function isAdminOpenMode() {
  return (
    process.env.NODE_ENV !== "production" &&
    String(process.env.ADMIN_OPEN_MODE || "").trim() === "1"
  );
}

router.use((req, res, next) => {
  if (isAdminOpenMode()) {
    req.user = {
      id: "000000000000000000000000",
      email: "open-mode@local",
      role: "admin",
      name: "Open mode",
    };
    return next();
  }
  requireAuth(true)(req, res, () => requireAdmin(req, res, next));
});

function escapeRegex(str) {
  return String(str).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

router.get("/stats", async (_req, res) => {
  try {
    const now = new Date();
    const day7 = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
    const day30 = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);

    const [
      totalUsers,
      totalIdeas,
      totalTransactions,
      agg,
      pendingIdeas,
      approvedIdeas,
      rejectedIdeas,
      pendingWithdrawals,
      newUsers7d,
      newIdeas7d,
      transactions7d,
      newUsers30d,
      newIdeas30d,
      totalWalletAvailable,
    ] = await Promise.all([
      User.countDocuments(),
      Idea.countDocuments(),
      Transaction.countDocuments(),
      Transaction.aggregate([
        { $group: { _id: null, revenue: { $sum: "$platformCommission" } } },
      ]),
      Idea.countDocuments({ approvalStatus: "pending" }),
      Idea.countDocuments({ approvalStatus: "approved" }),
      Idea.countDocuments({ approvalStatus: "rejected" }),
      Withdrawal.countDocuments({ status: "pending" }),
      User.countDocuments({ createdAt: { $gte: day7 } }),
      Idea.countDocuments({ createdAt: { $gte: day7 } }),
      Transaction.countDocuments({ createdAt: { $gte: day7 } }),
      User.countDocuments({ createdAt: { $gte: day30 } }),
      Idea.countDocuments({ createdAt: { $gte: day30 } }),
      Wallet.aggregate([{ $group: { _id: null, sum: { $sum: "$availableBalance" } } }]),
    ]);

    const totalRevenue = agg[0]?.revenue ?? 0;
    const walletSum = totalWalletAvailable[0]?.sum ?? 0;

    res.json({
      totalUsers,
      totalIdeas,
      totalTransactions,
      totalRevenue: Math.round(totalRevenue * 100) / 100,
      pendingIdeas,
      approvedIdeas,
      rejectedIdeas,
      pendingWithdrawals,
      newUsers7d,
      newIdeas7d,
      transactions7d,
      newUsers30d,
      newIdeas30d,
      totalWalletAvailable: Math.round(Number(walletSum) * 100) / 100,
    });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: "Failed to load stats" });
  }
});

router.get("/ideas", async (req, res) => {
  try {
    const status = String(req.query.status ?? "all").toLowerCase();
    const q = {};
    if (["pending", "approved", "rejected"].includes(status)) {
      q.approvalStatus = status;
    }
    const ideas = await Idea.find(q)
      .sort({ createdAt: -1 })
      .populate("creatorId", "name email username")
      .lean();
    res.json({ ideas });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: "Failed to list ideas" });
  }
});

router.patch("/ideas/:id/status", async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) {
      return res.status(400).json({ error: "Invalid id" });
    }
    const { status } = req.body || {};
    if (!["pending", "approved", "rejected"].includes(status)) {
      return res.status(400).json({ error: "Invalid status" });
    }
    const idea = await Idea.findByIdAndUpdate(
      req.params.id,
      { approvalStatus: status },
      { new: true }
    )
      .populate("creatorId", "name email username")
      .lean();
    if (!idea) return res.status(404).json({ error: "Not found" });
    res.json({ idea });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: "Update failed" });
  }
});

router.get("/users", async (req, res) => {
  try {
    const rawQ = String(req.query.q ?? "").trim();
    const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 25));
    const skip = Math.max(0, Number(req.query.skip) || 0);
    const filter = {};
    if (rawQ) {
      const rx = new RegExp(escapeRegex(rawQ), "i");
      filter.$or = [{ name: rx }, { email: rx }, { username: rx }];
    }
    const roleFilter = String(req.query.role ?? "").trim();
    if (roleFilter === "admin" || roleFilter === "user") {
      filter.role = roleFilter;
    }

    const [users, total] = await Promise.all([
      User.find(filter)
        .select("-password")
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .lean(),
      User.countDocuments(filter),
    ]);

    res.json({
      users: users.map((u) => ({
        id: String(u._id),
        name: u.name,
        email: u.email,
        username: u.username ?? "",
        role: u.role,
        profileRole: u.profileRole ?? "",
        createdAt: u.createdAt ? new Date(u.createdAt).toISOString() : null,
      })),
      total,
      skip,
      limit,
    });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: "Failed to list users" });
  }
});

router.patch("/users/:id/role", async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) {
      return res.status(400).json({ error: "Invalid id" });
    }
    if (String(req.params.id) === req.user.id) {
      return res.status(400).json({ error: "You cannot change your own role" });
    }
    const { role } = req.body || {};
    if (!["user", "admin"].includes(role)) {
      return res.status(400).json({ error: "Invalid role" });
    }
    const u = await User.findByIdAndUpdate(req.params.id, { role }, { new: true })
      .select("-password")
      .lean();
    if (!u) return res.status(404).json({ error: "Not found" });
    res.json({
      user: {
        id: String(u._id),
        name: u.name,
        email: u.email,
        username: u.username ?? "",
        role: u.role,
        createdAt: u.createdAt ? new Date(u.createdAt).toISOString() : null,
      },
    });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: "Update failed" });
  }
});

router.get("/transactions", async (req, res) => {
  try {
    const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 40));
    const skip = Math.max(0, Number(req.query.skip) || 0);
    const [rows, total] = await Promise.all([
      Transaction.find()
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .populate("buyerId", "name email")
        .populate("creatorId", "name email")
        .populate("ideaId", "title approvalStatus")
        .lean(),
      Transaction.countDocuments(),
    ]);

    const transactions = rows.map((t) => ({
      id: String(t._id),
      amount: t.amount,
      platformCommission: t.platformCommission,
      creatorEarning: t.creatorEarning,
      payoutReleased: Boolean(t.payoutReleased),
      payoutReleaseAt: t.payoutReleaseAt ? new Date(t.payoutReleaseAt).toISOString() : null,
      createdAt: t.createdAt ? new Date(t.createdAt).toISOString() : null,
      buyer: t.buyerId
        ? { name: t.buyerId.name, email: t.buyerId.email }
        : null,
      creator: t.creatorId
        ? { name: t.creatorId.name, email: t.creatorId.email }
        : null,
      idea: t.ideaId
        ? { title: t.ideaId.title, approvalStatus: t.ideaId.approvalStatus }
        : null,
    }));

    res.json({ transactions, total, skip, limit });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: "Failed to list transactions" });
  }
});

router.get("/withdrawals", async (req, res) => {
  try {
    const list = await Withdrawal.find()
      .sort({ requestDate: -1 })
      .populate("userId", "name email upiId bankAccount bankIfsc")
      .lean();
    const rows = list.map((w) => {
      const u = w.userId;
      return {
        id: w._id,
        userName: u?.name ?? "",
        userEmail: u?.email ?? "",
        amount: w.amount,
        feePercent: w.feePercent,
        feeAmount: w.feeAmount,
        finalAmount: w.finalAmount,
        upiId: u?.upiId || "",
        bankAccount: u?.bankAccount || "",
        bankIfsc: u?.bankIfsc || "",
        requestDate: w.requestDate,
        status: w.status,
      };
    });
    res.json({ withdrawals: rows });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: "Failed to list withdrawals" });
  }
});

router.post("/withdrawals/:id/approve", async (req, res) => {
  try {
    const w = await Withdrawal.findById(req.params.id);
    if (!w) return res.status(404).json({ error: "Not found" });
    if (w.status !== "pending") {
      return res.status(400).json({ error: "Only pending requests can be approved" });
    }
    const wallet = await Wallet.findOne({ userId: w.userId });
    if (!wallet) return res.status(400).json({ error: "User wallet missing" });
    if (wallet.availableBalance < w.amount) {
      return res.status(400).json({ error: "User no longer has sufficient balance" });
    }
    wallet.availableBalance =
      Math.round((wallet.availableBalance - w.amount) * 100) / 100;
    await wallet.save();
    w.status = "approved";
    await w.save();
    res.json({ withdrawal: w });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: "Approve failed" });
  }
});

router.post("/withdrawals/:id/reject", async (req, res) => {
  try {
    const w = await Withdrawal.findById(req.params.id);
    if (!w) return res.status(404).json({ error: "Not found" });
    if (w.status !== "pending") {
      return res.status(400).json({ error: "Only pending requests can be rejected" });
    }
    w.status = "rejected";
    await w.save();
    res.json({ withdrawal: w });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: "Reject failed" });
  }
});

router.post("/withdrawals/:id/paid", async (req, res) => {
  try {
    const w = await Withdrawal.findById(req.params.id);
    if (!w) return res.status(404).json({ error: "Not found" });
    if (w.status !== "approved") {
      return res
        .status(400)
        .json({ error: "Only approved requests can be marked paid" });
    }
    w.status = "paid";
    await w.save();
    const wallet = await Wallet.findOne({ userId: w.userId });
    if (wallet) {
      wallet.lastWithdrawalDate = new Date();
      await wallet.save();
    }
    res.json({ withdrawal: w });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: "Update failed" });
  }
});

export default router;
