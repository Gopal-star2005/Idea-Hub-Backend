import { Router } from "express";
import { User } from "../models/User.js";
import { Idea } from "../models/Idea.js";
import { Transaction } from "../models/Transaction.js";

const router = Router();

/**
 * Public landing-page metrics (no auth). Used so hero stats reflect real signups / ideas / creator earnings.
 */
router.get("/stats", async (req, res) => {
  try {
    const [userCount, ideaCount, earnAgg, categoryAgg] = await Promise.all([
      User.countDocuments(),
      Idea.countDocuments(),
      Transaction.aggregate([
        { $group: { _id: null, total: { $sum: "$creatorEarning" } } },
      ]),
      Idea.aggregate([
        { $match: { approvalStatus: "approved" } },
        { $group: { _id: "$category", count: { $sum: 1 } } },
      ]),
    ]);
    const byCategory = Object.fromEntries(
      categoryAgg.map((row) => [row._id, row.count])
    );
    const creatorEarningsTotal = Math.round((earnAgg[0]?.total ?? 0) * 100) / 100;
    res.json({
      userCount,
      ideaCount,
      creatorEarningsTotal,
      ideasStartup: byCategory.startup ?? 0,
      ideasProject: byCategory.project ?? 0,
      ideasResearch: byCategory.research ?? 0,
    });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: "Failed to load stats" });
  }
});

export default router;
