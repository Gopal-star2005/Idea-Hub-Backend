import { Router } from "express";
import { User } from "../models/User.js";
import { Idea } from "../models/Idea.js";
import { ideaDocToCard } from "../utils/ideaCard.js";

const router = Router();

function escapeRegex(str) {
  return String(str).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/**
 * Unified Explore search: profiles (users), idea cards, matching tags.
 * Query: q (min 2 chars), optional limitUsers, limitIdeas, limitTags
 */
router.get("/", async (req, res) => {
  try {
    const raw = String(req.query.q ?? "").trim();
    if (raw.length < 2) {
      return res.json({ users: [], ideas: [], tags: [] });
    }
    const limitUsers = Math.min(20, Math.max(1, Number(req.query.limitUsers) || 12));
    const limitIdeas = Math.min(40, Math.max(1, Number(req.query.limitIdeas) || 24));
    const limitTags = Math.min(30, Math.max(1, Number(req.query.limitTags) || 16));
    const pattern = escapeRegex(raw);
    const regex = new RegExp(pattern, "i");

    const usersPromise = User.find({
      $or: [{ name: regex }, { username: regex }],
    })
      .select("name username profilePhoto bio")
      .limit(limitUsers)
      .lean();

    const creatorIdPromise = User.find({
      $or: [{ name: regex }, { username: regex }],
    })
      .select("_id")
      .limit(80)
      .lean();

    const ideasTextPromise = Idea.find({
      approvalStatus: "approved",
      $or: [
        { title: regex },
        { description: regex },
        { tags: regex },
        { branch: regex },
      ],
    })
      .populate("creatorId", "name email username")
      .sort({ createdAt: -1 })
      .limit(limitIdeas)
      .lean();

    const tagsPromise = Idea.aggregate([
      { $match: { approvalStatus: "approved", tags: { $exists: true, $ne: [] } } },
      { $unwind: "$tags" },
      { $match: { tags: regex } },
      { $group: { _id: "$tags" } },
      { $sort: { _id: 1 } },
      { $limit: limitTags },
    ]);

    const [users, creatorRows, ideasByText, tagRows] = await Promise.all([
      usersPromise,
      creatorIdPromise,
      ideasTextPromise,
      tagsPromise,
    ]);

    const creatorIds = creatorRows.map((u) => u._id);
    let ideasByCreator = [];
    if (creatorIds.length > 0) {
      ideasByCreator = await Idea.find({
        approvalStatus: "approved",
        creatorId: { $in: creatorIds },
      })
        .populate("creatorId", "name email username")
        .sort({ createdAt: -1 })
        .limit(limitIdeas)
        .lean();
    }

    const seen = new Set();
    const merged = [];
    for (const idea of [...ideasByText, ...ideasByCreator]) {
      const id = String(idea._id);
      if (seen.has(id)) continue;
      seen.add(id);
      merged.push(idea);
      if (merged.length >= limitIdeas) break;
    }

    const ideas = merged.map((idea) => ideaDocToCard(idea, idea.creatorId));
    const tags = tagRows.map((r) => r._id).filter((t) => typeof t === "string" && t.trim());

    res.json({
      users: users.map((u) => ({
        id: String(u._id),
        name: u.name ?? "",
        username: u.username || "",
        profilePhoto: u.profilePhoto || "",
        bio: String(u.bio || "").slice(0, 160),
      })),
      ideas,
      tags,
    });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: "Search failed" });
  }
});

export default router;
