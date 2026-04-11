import { Router } from "express";
import mongoose from "mongoose";
import { Idea } from "../models/Idea.js";
import { IdeaComment } from "../models/IdeaComment.js";
import { IdeaLike } from "../models/IdeaLike.js";
import { IdeaOwnership } from "../models/IdeaOwnership.js";
import { Transaction } from "../models/Transaction.js";
import { User } from "../models/User.js";
import { Wallet } from "../models/Wallet.js";
import { requireAuth } from "../middleware/auth.js";
import { splitSaleAmount } from "../utils/commission.js";
import {
  ideaDocToCard,
  typeToCategory,
  normalizeUiLevel,
} from "../utils/ideaCard.js";

const router = Router();

const FIVE_DAYS_MS = 5 * 24 * 60 * 60 * 1000;

const MAX_FILES_PER_IDEA = 20;

function sanitizeIdeaFiles(raw) {
  if (!Array.isArray(raw)) return [];
  const out = [];
  for (const f of raw) {
    if (out.length >= MAX_FILES_PER_IDEA) break;
    const url = String(f?.url ?? "").trim().slice(0, 2000);
    if (!url || !/^https?:\/\//i.test(url)) continue;
    out.push({
      name: String(f?.name ?? "").trim().slice(0, 200),
      url,
      mimeType: String(f?.mimeType ?? "").trim().slice(0, 120),
    });
  }
  return out;
}

const MAX_STEPS = 25;
const MAX_STEP_LEN = 600;
const MAX_BULLETS = 20;
const MAX_BULLET_LEN = 500;
const MAX_COMPONENT_ITEMS = 40;
const MAX_COMPONENT_LINE = 200;
const MAX_DETAIL_PARA = 4000;
const DESC_MAX_LEN = 10000;

function sanitizeSteps(raw) {
  const out = [];
  if (Array.isArray(raw)) {
    for (const x of raw) {
      if (out.length >= MAX_STEPS) break;
      const s = String(x ?? "").trim().slice(0, MAX_STEP_LEN);
      if (s) out.push(s);
    }
    return out;
  }
  if (typeof raw === "string") {
    return raw
      .split(/\r?\n/)
      .map((l) => l.trim().slice(0, MAX_STEP_LEN))
      .filter(Boolean)
      .slice(0, MAX_STEPS);
  }
  return [];
}

function sanitizeBulletList(
  raw,
  maxItems = MAX_BULLETS,
  maxLen = MAX_BULLET_LEN
) {
  const out = [];
  if (Array.isArray(raw)) {
    for (const x of raw) {
      if (out.length >= maxItems) break;
      const s = String(x ?? "").trim().slice(0, maxLen);
      if (s) out.push(s);
    }
    return out;
  }
  if (typeof raw === "string") {
    return raw
      .split(/\r?\n/)
      .map((l) => l.trim().slice(0, maxLen))
      .filter(Boolean)
      .slice(0, maxItems);
  }
  return [];
}

function sanitizeComponentsPayload(body) {
  const c = body?.components;
  if (!c || typeof c !== "object") {
    return { hardware: [], software: [] };
  }
  return {
    hardware: sanitizeBulletList(
      c.hardware,
      MAX_COMPONENT_ITEMS,
      MAX_COMPONENT_LINE
    ),
    software: sanitizeBulletList(
      c.software,
      MAX_COMPONENT_ITEMS,
      MAX_COMPONENT_LINE
    ),
  };
}

function sanitizeDetailParagraph(raw) {
  return String(raw ?? "")
    .trim()
    .slice(0, MAX_DETAIL_PARA);
}

function ideaDetailExtras(body) {
  return {
    steps: sanitizeSteps(body?.steps),
    advantages: sanitizeBulletList(body?.advantages),
    limitations: sanitizeBulletList(body?.limitations),
    futureScope: sanitizeDetailParagraph(body?.futureScope),
    hardwareSoftware: sanitizeDetailParagraph(body?.hardwareSoftware),
    components: sanitizeComponentsPayload(body),
  };
}

function filterMediaFiles(files) {
  if (!Array.isArray(files)) return [];
  return files.filter((f) => {
    const mt = String(f?.mimeType ?? "").toLowerCase();
    const url = String(f?.url ?? "");
    if (mt.startsWith("image/") || mt.startsWith("video/")) return true;
    if (/\.(png|jpe?g|gif|webp|svg)(\?|$)/i.test(url)) return true;
    if (/\.(mp4|webm|mov|m4v)(\?|$)/i.test(url)) return true;
    return false;
  });
}

const TYPES = ["Startup Idea", "Project", "Research"];
const LEVELS_UI = ["Beginner", "Intermediate", "Advanced"];

/** Public explore list — UI card shape */
router.get("/", async (req, res) => {
  try {
    const { category, level, type, branch } = req.query;
    const q = { approvalStatus: "approved" };
    if (category && ["startup", "project", "research"].includes(category)) {
      q.category = category;
    }
    if (level && ["beginner", "intermediate", "advanced"].includes(level)) {
      q.level = level;
    }
    if (branch && typeof branch === "string" && branch !== "all") {
      q.branch = branch;
    }
    const ideas = await Idea.find(q)
      .sort({ createdAt: -1 })
      .populate("creatorId", "name email username")
      .lean();
    let cards = ideas.map((idea) => ideaDocToCard(idea, idea.creatorId));
    if (type && TYPES.includes(String(type))) {
      cards = cards.filter((c) => c.type === type);
    }
    res.json({ ideas: cards });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: "Failed to list ideas" });
  }
});

/**
 * Live counts for Explore stat cards (approved ideas only).
 * Uses document counts, not sum(likes), so numbers match what users expect.
 */
router.get("/home-stats", async (_req, res) => {
  try {
    const approved = { approvalStatus: "approved" };
    const now = new Date();
    const last24h = new Date(now.getTime() - 24 * 60 * 60 * 1000);
    const last30d = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);

    const [trendingToday, newStartups, projects, research] = await Promise.all([
      Idea.countDocuments({ ...approved, createdAt: { $gte: last24h } }),
      Idea.countDocuments({
        ...approved,
        category: "startup",
        createdAt: { $gte: last30d },
      }),
      Idea.countDocuments({ ...approved, category: "project" }),
      Idea.countDocuments({ ...approved, category: "research" }),
    ]);

    res.json({
      trendingToday,
      newStartups,
      projects,
      research,
    });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: "Failed to load home stats" });
  }
});

function assertIdeaVisibleForRequest(req, idea) {
  if (idea.approvalStatus === "approved") return true;
  const creatorIdStr = String(idea.creatorId?._id ?? idea.creatorId ?? "");
  const isOwner = req.user && creatorIdStr === req.user.id;
  return Boolean(req.user && (req.user.role === "admin" || isOwner));
}

router.get("/:id/comments", requireAuth(false), async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) {
      return res.status(400).json({ error: "Invalid idea id" });
    }
    const idea = await Idea.findById(req.params.id)
      .select("approvalStatus creatorId")
      .lean();
    if (!idea) return res.status(404).json({ error: "Idea not found" });
    if (!assertIdeaVisibleForRequest(req, idea)) {
      return res.status(404).json({ error: "Idea not found" });
    }
    const rows = await IdeaComment.find({ ideaId: idea._id })
      .sort({ createdAt: -1 })
      .limit(200)
      .populate("userId", "name username")
      .lean();
    const uid = req.user?.id;
    res.json({
      comments: rows.map((row) => ({
        id: String(row._id),
        text: row.text,
        rating: typeof row.rating === "number" ? row.rating : undefined,
        name:
          row.userId?.name?.trim() ||
          row.userId?.username?.trim() ||
          "Member",
        ts: row.createdAt ? new Date(row.createdAt).toISOString() : "",
        mine: uid ? String(row.userId?._id ?? row.userId) === uid : false,
      })),
    });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: "Failed to load comments" });
  }
});

router.get("/:id", requireAuth(false), async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) {
      return res.status(400).json({ error: "Invalid idea id" });
    }
    const idea = await Idea.findById(req.params.id)
      .populate("creatorId", "name email username")
      .lean();
    if (!idea) return res.status(404).json({ error: "Idea not found" });
    if (idea.approvalStatus !== "approved") {
      const creatorIdStr = String(idea.creatorId?._id ?? idea.creatorId ?? "");
      const isOwner = req.user && creatorIdStr === req.user.id;
      if (!req.user || (req.user.role !== "admin" && !isOwner)) {
        return res.status(404).json({ error: "Idea not found" });
      }
    }
    let owned = false;
    if (req.user) {
      const o = await IdeaOwnership.findOne({
        userId: req.user.id,
        ideaId: idea._id,
      });
      owned = !!o;
    }
    const isFree = idea.isFree;
    const showFiles = isFree || owned || (req.user && String(idea.creatorId?._id) === req.user.id);
    let likedByMe = false;
    if (req.user) {
      likedByMe = !!(await IdeaLike.exists({
        userId: req.user.id,
        ideaId: idea._id,
      }));
    }
    const commentCount = await IdeaComment.countDocuments({ ideaId: idea._id });
    const card = ideaDocToCard(idea, idea.creatorId);
    card.comments = commentCount;
    const mediaFiles = filterMediaFiles(idea.files || []);
    res.json({
      idea: {
        ...idea,
        files: showFiles ? idea.files : [],
        mediaFiles,
      },
      card,
      owned,
      filesRedacted: !showFiles,
      likedByMe,
    });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: "Failed to load idea" });
  }
});

/** Post a comment/review (persisted; increments idea.comments for list cards). */
router.post("/:id/comments", requireAuth(true), async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) {
      return res.status(400).json({ error: "Invalid idea id" });
    }
    const text = String(req.body?.text ?? "")
      .trim()
      .slice(0, 2000);
    if (!text) {
      return res.status(400).json({ error: "Comment text is required" });
    }
    let rating;
    const rawR = req.body?.rating;
    if (rawR !== undefined && rawR !== null && rawR !== "") {
      const n = Number(rawR);
      if (!Number.isInteger(n) || n < 1 || n > 5) {
        return res.status(400).json({ error: "Rating must be an integer from 1 to 5" });
      }
      rating = n;
    }
    const exists = await Idea.findOne({
      _id: req.params.id,
      approvalStatus: "approved",
    })
      .select("_id")
      .lean();
    if (!exists) {
      return res.status(404).json({ error: "Idea not found" });
    }
    await IdeaComment.create({
      ideaId: exists._id,
      userId: req.user.id,
      text,
      ...(rating !== undefined ? { rating } : {}),
    });
    const idea = await Idea.findByIdAndUpdate(
      req.params.id,
      { $inc: { comments: 1 } },
      { new: true }
    ).lean();
    const commentCount = await IdeaComment.countDocuments({ ideaId: exists._id });
    res.json({
      ok: true,
      comments: commentCount,
      likes: Number(idea?.likes) || 0,
    });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: "Failed to record comment" });
  }
});

/** Toggle like: one per user (dedup via IdeaLike). */
router.post("/:id/like", requireAuth(true), async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) {
      return res.status(400).json({ error: "Invalid idea id" });
    }
    const exists = await Idea.findOne({
      _id: req.params.id,
      approvalStatus: "approved",
    })
      .select("_id")
      .lean();
    if (!exists) {
      return res.status(404).json({ error: "Idea not found" });
    }
    try {
      await IdeaLike.create({
        userId: req.user.id,
        ideaId: exists._id,
      });
    } catch (e) {
      if (e?.code === 11000) {
        const idea = await Idea.findById(req.params.id).lean();
        return res.status(400).json({
          error: "Already liked",
          likes: Number(idea?.likes) || 0,
          liked: true,
        });
      }
      throw e;
    }
    const idea = await Idea.findByIdAndUpdate(
      req.params.id,
      { $inc: { likes: 1 } },
      { new: true }
    ).lean();
    res.json({ ok: true, likes: Number(idea?.likes) || 0, liked: true });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: "Failed to like idea" });
  }
});

router.delete("/:id/like", requireAuth(true), async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) {
      return res.status(400).json({ error: "Invalid idea id" });
    }
    const del = await IdeaLike.deleteOne({
      userId: req.user.id,
      ideaId: req.params.id,
    });
    if (del.deletedCount > 0) {
      await Idea.updateOne(
        { _id: req.params.id, likes: { $gt: 0 } },
        { $inc: { likes: -1 } }
      );
    }
    const idea = await Idea.findById(req.params.id).lean();
    res.json({ ok: true, likes: Number(idea?.likes) || 0, liked: false });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: "Failed to remove like" });
  }
});

/** GitHub ShareIdeaWizard + legacy body */
router.post("/", requireAuth(true), async (req, res) => {
  try {
    const body = req.body || {};
    const title = String(body.title ?? "").trim();
    const description = String(body.description ?? "").trim();

    let category;
    let levelNorm;
    let ideaType = "";
    let tags = [];
    let branch = "";
    let isFree = true;
    let price = 0;

    if (body.type && TYPES.includes(body.type)) {
      ideaType = body.type;
      category = typeToCategory(body.type);
      levelNorm = normalizeUiLevel(body.level ?? "Beginner");
      tags = Array.isArray(body.tags)
        ? body.tags.map((t) => String(t).trim()).filter(Boolean).slice(0, 8)
        : [];
      branch = String(body.branch ?? "").trim();
      const isPaid = Boolean(body.isPaid);
      price = isPaid ? Math.max(0, Number(body.price) || 0) : 0;
      isFree = !isPaid || price <= 0;
      if (isPaid && price < 49) {
        return res.status(400).json({ error: "Premium ideas require a price of at least ₹49" });
      }
    } else {
      const cat = body.category;
      const lev = body.level;
      if (!title || !description || !cat || !lev) {
        return res
          .status(400)
          .json({ error: "title, description, category, level required" });
      }
      if (!["startup", "project", "research"].includes(cat)) {
        return res.status(400).json({ error: "Invalid category" });
      }
      if (!["beginner", "intermediate", "advanced"].includes(lev)) {
        return res.status(400).json({ error: "Invalid level" });
      }
      category = cat;
      levelNorm = lev;
      isFree = Boolean(body.isFree);
      price = isFree ? 0 : Math.max(0, Number(body.price) || 0);
      if (!isFree && price <= 0) {
        return res.status(400).json({ error: "Paid ideas need price > 0" });
      }
      tags = Array.isArray(body.tags) ? body.tags : [];
      branch = String(body.branch ?? "").trim();
    }

    if (!title || title.length > 120) {
      return res.status(400).json({ error: "Title must be 1–120 characters" });
    }
    if (!description || description.length > DESC_MAX_LEN) {
      return res
        .status(400)
        .json({ error: `Description must be 1–${DESC_MAX_LEN} characters` });
    }
    if (body.type && !branch) {
      return res.status(400).json({ error: "Engineering domain is required" });
    }
    if (body.type && body.level && !LEVELS_UI.includes(String(body.level))) {
      return res.status(400).json({ error: "Invalid difficulty level" });
    }

    const extras = ideaDetailExtras(body);
    const idea = await Idea.create({
      title,
      description,
      category,
      level: levelNorm,
      ideaType: ideaType || "",
      tags,
      branch,
      price,
      isFree,
      creatorId: req.user.id,
      files: sanitizeIdeaFiles(body.files),
      ...extras,
      approvalStatus:
        String(process.env.IDEA_MODERATION || "").trim() === "1"
          ? "pending"
          : "approved",
    });

    res.status(201).json({
      ok: true,
      idea: {
        id: String(idea._id),
        title: idea.title,
        type: idea.ideaType || ideaDocToCard(idea, { name: "" }).type,
        branch: idea.branch,
        level: ideaDocToCard(idea, { name: "" }).level,
        isPaid: !idea.isFree,
        price: idea.price,
      },
    });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: "Failed to create idea" });
  }
});

router.post("/:id/purchase", requireAuth(true), async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) {
    return res.status(400).json({ error: "Invalid idea id" });
  }
  const session = await mongoose.startSession();
  session.startTransaction();
  try {
    const idea = await Idea.findById(req.params.id).session(session);
    if (!idea || idea.approvalStatus !== "approved") {
      await session.abortTransaction();
      return res.status(404).json({ error: "Idea not available" });
    }
    if (idea.isFree) {
      await session.abortTransaction();
      return res.status(400).json({ error: "This idea is free; use claim-free instead" });
    }
    if (String(idea.creatorId) === req.user.id) {
      await session.abortTransaction();
      return res.status(400).json({ error: "You cannot buy your own idea" });
    }
    const existing = await IdeaOwnership.findOne({
      userId: req.user.id,
      ideaId: idea._id,
    }).session(session);
    if (existing) {
      await session.abortTransaction();
      return res.status(400).json({ error: "Already purchased" });
    }
    const amount = idea.price;
    const { platformCommission, creatorEarning } = splitSaleAmount(amount);
    const payoutReleaseAt = new Date(Date.now() + FIVE_DAYS_MS);

    await IdeaOwnership.create(
      [{ userId: req.user.id, ideaId: idea._id }],
      { session }
    );
    await Transaction.create(
      [
        {
          buyerId: req.user.id,
          ideaId: idea._id,
          creatorId: idea.creatorId,
          amount,
          platformCommission,
          creatorEarning,
          payoutReleaseAt,
          payoutReleased: false,
        },
      ],
      { session }
    );
    const creatorWallet = await Wallet.findOne({
      userId: idea.creatorId,
    }).session(session);
    if (creatorWallet) {
      creatorWallet.pendingBalance =
        Math.round((creatorWallet.pendingBalance + creatorEarning) * 100) / 100;
      await creatorWallet.save({ session });
    }

    await session.commitTransaction();
    res.json({
      ok: true,
      message: "Purchase completed (simulated payment)",
      transaction: { amount, platformCommission, creatorEarning },
    });
  } catch (e) {
    await session.abortTransaction();
    console.error(e);
    res.status(500).json({ error: "Purchase failed" });
  } finally {
    session.endSession();
  }
});

router.post("/:id/claim-free", requireAuth(true), async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) {
      return res.status(400).json({ error: "Invalid idea id" });
    }
    const idea = await Idea.findById(req.params.id);
    if (!idea || idea.approvalStatus !== "approved") {
      return res.status(404).json({ error: "Idea not found" });
    }
    if (!idea.isFree) {
      return res.status(400).json({ error: "Not a free idea" });
    }
    await IdeaOwnership.findOneAndUpdate(
      { userId: req.user.id, ideaId: idea._id },
      { userId: req.user.id, ideaId: idea._id },
      { upsert: true }
    );
    res.json({ ok: true });
  } catch (e) {
    if (e.code === 11000) {
      return res.json({ ok: true });
    }
    console.error(e);
    res.status(500).json({ error: "Failed to claim" });
  }
});

/** Owner updates their post (same shape as POST / with wizard fields). Re-queues moderation. */
router.put("/:id", requireAuth(true), async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) {
      return res.status(400).json({ error: "Invalid idea id" });
    }
    const idea = await Idea.findById(req.params.id);
    if (!idea) return res.status(404).json({ error: "Idea not found" });
    if (String(idea.creatorId) !== req.user.id) {
      return res.status(403).json({ error: "You can only edit your own posts" });
    }

    const body = req.body || {};
    const title = String(body.title ?? "").trim();
    const description = String(body.description ?? "").trim();
    if (!title || title.length > 120) {
      return res.status(400).json({ error: "Title must be 1–120 characters" });
    }
    if (!description || description.length > DESC_MAX_LEN) {
      return res
        .status(400)
        .json({ error: `Description must be 1–${DESC_MAX_LEN} characters` });
    }
    if (!body.type || !TYPES.includes(body.type)) {
      return res.status(400).json({ error: "Invalid or missing type" });
    }
    if (body.level && !LEVELS_UI.includes(String(body.level))) {
      return res.status(400).json({ error: "Invalid difficulty level" });
    }
    const branch = String(body.branch ?? "").trim();
    if (!branch) {
      return res.status(400).json({ error: "Engineering domain is required" });
    }
    const ideaType = body.type;
    const category = typeToCategory(ideaType);
    const levelNorm = normalizeUiLevel(body.level ?? "Beginner");
    const tags = Array.isArray(body.tags)
      ? body.tags.map((t) => String(t).trim()).filter(Boolean).slice(0, 8)
      : [];
    const isPaid = Boolean(body.isPaid);
    const price = isPaid ? Math.max(0, Number(body.price) || 0) : 0;
    const isFree = !isPaid || price <= 0;
    if (isPaid && price < 49) {
      return res.status(400).json({ error: "Premium ideas require a price of at least ₹49" });
    }

    const extras = ideaDetailExtras(body);
    idea.title = title;
    idea.description = description;
    idea.category = category;
    idea.level = levelNorm;
    idea.ideaType = ideaType;
    idea.tags = tags;
    idea.branch = branch;
    idea.price = price;
    idea.isFree = isFree;
    idea.steps = extras.steps;
    idea.advantages = extras.advantages;
    idea.limitations = extras.limitations;
    idea.futureScope = extras.futureScope;
    idea.hardwareSoftware = extras.hardwareSoftware;
    if (body.components != null && typeof body.components === "object") {
      idea.components = extras.components;
    }
    idea.approvalStatus = "pending";

    await idea.save();
    const user = await User.findById(req.user.id).lean();
    res.json({ ok: true, card: ideaDocToCard(idea, user || { name: "" }) });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: "Failed to update idea" });
  }
});

router.delete("/:id", requireAuth(true), async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) {
      return res.status(400).json({ error: "Invalid idea id" });
    }
    const idea = await Idea.findById(req.params.id);
    if (!idea) return res.status(404).json({ error: "Idea not found" });
    if (String(idea.creatorId) !== req.user.id) {
      return res.status(403).json({ error: "You can only delete your own posts" });
    }
    const ideaObjectId = idea._id;
    await IdeaLike.deleteMany({ ideaId: ideaObjectId });
    await IdeaComment.deleteMany({ ideaId: ideaObjectId });
    await IdeaOwnership.deleteMany({ ideaId: ideaObjectId });
    await Transaction.deleteMany({ ideaId: ideaObjectId });
    await Idea.deleteOne({ _id: ideaObjectId });
    res.json({ ok: true });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: "Failed to delete idea" });
  }
});

export default router;
