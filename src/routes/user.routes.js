import { Router } from "express";
import bcrypt from "bcryptjs";
import mongoose from "mongoose";
import { User } from "../models/User.js";
import { Idea } from "../models/Idea.js";
import { Wallet } from "../models/Wallet.js";
import { Withdrawal } from "../models/Withdrawal.js";
import { IdeaOwnership } from "../models/IdeaOwnership.js";
import { Transaction } from "../models/Transaction.js";
import { Follow } from "../models/Follow.js";
import { ProfileUnlock } from "../models/ProfileUnlock.js";
import { requireAuth } from "../middleware/auth.js";
import { ideaDocToCard } from "../utils/ideaCard.js";
import { splitSaleAmount } from "../utils/commission.js";

const router = Router();
const FIVE_DAYS_MS = 5 * 24 * 60 * 60 * 1000;

const MIN_WITHDRAW = 100;
const COOLDOWN_DAYS = 7;

function randomFeePercent() {
  return 2 + Math.floor(Math.random() * 4);
}

function countWords(text) {
  return String(text).trim().split(/\s+/).filter(Boolean).length;
}

function toHubProfile(user, wallet) {
  const available = wallet ? Number(wallet.availableBalance) : 0;
  return {
    id: String(user._id),
    profilePhoto: user.profilePhoto ?? "",
    coverPhoto: user.coverPhoto ?? "",
    name: user.name ?? "",
    email: user.email ?? "",
    phone: user.phone ?? "",
    bio: user.bio ?? "",
    role: user.profileRole ?? "",
    highestEducation: user.highestEducation ?? "",
    institution: user.institution ?? "",
    education: Array.isArray(user.education) ? user.education : [],
    skills: Array.isArray(user.skills) ? user.skills : [],
    socialLinks: user.socialLinks ?? {
      portfolio: "",
      linkedin: "",
      github: "",
      twitter: "",
      googleScholar: "",
    },
    isPublic: Boolean(user.isPublic),
    paidContact: Boolean(user.paidContact),
    profileUnlockPrice: Math.round(Number(user.profileUnlockPrice ?? 0) * 100) / 100,
    walletBalance: Math.round(available * 100) / 100,
    joinedAt: user.createdAt ? new Date(user.createdAt).toISOString() : null,
  };
}

/** All ideas by this user (matches GET /user/posts). Public profiles still use approved-only via engagementCounts. */
async function hubOwnerPostCount(creatorObjectId) {
  return Idea.countDocuments({ creatorId: creatorObjectId });
}

async function followCounts(profileUserId) {
  const [followersCount, followingCount] = await Promise.all([
    Follow.countDocuments({ followingId: profileUserId }),
    Follow.countDocuments({ followerId: profileUserId }),
  ]);
  return { followersCount, followingCount };
}

async function loadProfilePayload(userId) {
  const user = await User.findById(userId).lean();
  if (!user) return null;
  const wallet = await Wallet.findOne({ userId }).lean();
  const [postCount, { followersCount, followingCount }] = await Promise.all([
    hubOwnerPostCount(user._id),
    followCounts(user._id),
  ]);
  return {
    profile: toHubProfile(user, wallet),
    postCount,
    followersCount,
    followingCount,
  };
}

/** Public-safe fields for another user’s profile (no email, phone, wallet). */
async function findPublicUserById(userIdRaw) {
  const id = String(userIdRaw ?? "").trim();
  if (!id || !mongoose.isValidObjectId(id)) return null;
  return User.findById(id).lean();
}

function toPublicProfile(user) {
  return {
    id: String(user._id),
    username: user.username || "",
    profilePhoto: user.profilePhoto ?? "",
    coverPhoto: user.coverPhoto ?? "",
    name: user.name ?? "",
    bio: user.bio ?? "",
    role: user.profileRole ?? "",
    highestEducation: user.highestEducation ?? "",
    institution: user.institution ?? "",
    education: Array.isArray(user.education) ? user.education : [],
    skills: Array.isArray(user.skills) ? user.skills : [],
    socialLinks: user.socialLinks ?? {
      portfolio: "",
      linkedin: "",
      github: "",
      twitter: "",
      googleScholar: "",
    },
    joinedAt: user.createdAt ? new Date(user.createdAt).toISOString() : null,
  };
}

async function engagementCounts(profileUserId) {
  const [postCount, followersCount, followingCount] = await Promise.all([
    Idea.countDocuments({ creatorId: profileUserId, approvalStatus: "approved" }),
    Follow.countDocuments({ followingId: profileUserId }),
    Follow.countDocuments({ followerId: profileUserId }),
  ]);
  return { postCount, followersCount, followingCount };
}

async function viewerHasProfileUnlock(viewerId, profileUserId) {
  if (!viewerId) return false;
  const row = await ProfileUnlock.findOne({
    viewerId,
    profileUserId,
  }).lean();
  return !!row;
}

async function viewerCanSeeFullProfile(user, req) {
  const uid = String(user._id);
  const isOwner = req.user && req.user.id === uid;
  if (user.isPublic || isOwner) return true;
  return viewerHasProfileUnlock(req.user?.id, user._id);
}

async function buildPublicProfilePayload(user, req) {
  const uid = String(user._id);
  const counts = await engagementCounts(user._id);
  const price = Math.round(Number(user.profileUnlockPrice ?? 0) * 100) / 100;
  const full = await viewerCanSeeFullProfile(user, req);

  if (!full) {
    return {
      preview: true,
      profile: {
        id: uid,
        name: user.name ?? "",
        username: user.username || "",
        postCount: counts.postCount,
        followersCount: counts.followersCount,
        followingCount: counts.followingCount,
        profileUnlockPrice: price,
        isPrivate: true,
      },
      postCount: counts.postCount,
      followersCount: counts.followersCount,
      followingCount: counts.followingCount,
    };
  }

  return {
    preview: false,
    profile: toPublicProfile(user),
    postCount: counts.postCount,
    followersCount: counts.followersCount,
    followingCount: counts.followingCount,
  };
}

function escapeRegex(str) {
  return String(str).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/** Public user search for Home (name + username). Min 2 chars. */
router.get("/search", requireAuth(false), async (req, res) => {
  try {
    const raw = String(req.query.q ?? "").trim();
    if (raw.length < 2) {
      return res.json({ users: [] });
    }
    const limit = Math.min(25, Math.max(1, Number(req.query.limit) || 15));
    const regex = new RegExp(escapeRegex(raw), "i");
    const users = await User.find({
      $or: [{ name: regex }, { username: regex }],
    })
      .select("name username profilePhoto bio")
      .limit(limit)
      .lean();
    res.json({
      users: users.map((u) => ({
        id: String(u._id),
        name: u.name ?? "",
        username: u.username || "",
        profilePhoto: u.profilePhoto || "",
        bio: String(u.bio || "").slice(0, 160),
      })),
    });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: "Search failed" });
  }
});

router.post("/profile-unlock/:targetUserId", requireAuth(true), async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.targetUserId)) {
    return res.status(400).json({ error: "Invalid user id" });
  }
  const session = await mongoose.startSession();
  session.startTransaction();
  try {
    const target = await User.findById(req.params.targetUserId).session(session);
    if (!target) {
      await session.abortTransaction();
      return res.status(404).json({ error: "User not found" });
    }
    if (String(target._id) === req.user.id) {
      await session.abortTransaction();
      return res.status(400).json({ error: "You already have access to your profile" });
    }
    if (target.isPublic) {
      await session.abortTransaction();
      return res.status(400).json({ error: "This profile is already public" });
    }
    const amount = Math.round(Number(target.profileUnlockPrice) * 100) / 100;
    if (!Number.isFinite(amount) || amount <= 0) {
      await session.abortTransaction();
      return res.status(400).json({ error: "Paid unlock is not enabled for this profile" });
    }
    const existing = await ProfileUnlock.findOne({
      viewerId: req.user.id,
      profileUserId: target._id,
    }).session(session);
    if (existing) {
      await session.abortTransaction();
      return res.status(400).json({ error: "You already unlocked this profile" });
    }
    const { platformCommission, creatorEarning } = splitSaleAmount(amount);
    await ProfileUnlock.create(
      [
        {
          viewerId: req.user.id,
          profileUserId: target._id,
          amountPaid: amount,
        },
      ],
      { session }
    );
    const creatorWallet = await Wallet.findOne({ userId: target._id }).session(session);
    if (creatorWallet) {
      creatorWallet.pendingBalance =
        Math.round((creatorWallet.pendingBalance + creatorEarning) * 100) / 100;
      await creatorWallet.save({ session });
    }
    await session.commitTransaction();
    res.json({
      ok: true,
      message: "Profile unlocked",
      paid: amount,
      platformCommission,
      creatorEarning,
    });
  } catch (e) {
    await session.abortTransaction();
    console.error(e);
    res.status(500).json({ error: "Unlock failed" });
  } finally {
    session.endSession();
  }
});

router.post("/follow/:userId", requireAuth(true), async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.userId)) {
      return res.status(400).json({ error: "Invalid user id" });
    }
    if (String(req.params.userId) === req.user.id) {
      return res.status(400).json({ error: "Cannot follow yourself" });
    }
    const target = await User.findById(req.params.userId).lean();
    if (!target) return res.status(404).json({ error: "User not found" });
    await Follow.create({
      followerId: req.user.id,
      followingId: target._id,
    });
    res.json({ ok: true });
  } catch (e) {
    if (e.code === 11000) {
      return res.status(400).json({ error: "Already following" });
    }
    console.error(e);
    res.status(500).json({ error: "Follow failed" });
  }
});

router.delete("/follow/:userId", requireAuth(true), async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.userId)) {
      return res.status(400).json({ error: "Invalid user id" });
    }
    await Follow.deleteOne({
      followerId: req.user.id,
      followingId: req.params.userId,
    });
    res.json({ ok: true });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: "Unfollow failed" });
  }
});

router.get("/public-id/:userId/posts", requireAuth(false), async (req, res) => {
  try {
    const user = await findPublicUserById(req.params.userId);
    if (!user) return res.status(404).json({ error: "User not found" });
    const can = await viewerCanSeeFullProfile(user, req);
    if (!can) return res.json({ preview: true, posts: [] });
    const ideas = await Idea.find({ creatorId: user._id, approvalStatus: "approved" })
      .sort({ createdAt: -1 })
      .lean();
    const posts = ideas.map((idea) => ideaDocToCard(idea, user));
    res.json({ preview: false, posts });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: "Failed to load posts" });
  }
});

router.get("/public-id/:userId", requireAuth(false), async (req, res) => {
  try {
    const user = await findPublicUserById(req.params.userId);
    if (!user) return res.status(404).json({ error: "User not found" });
    const payload = await buildPublicProfilePayload(user, req);
    res.json(payload);
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: "Failed to load profile" });
  }
});

router.get("/public/:username/posts", requireAuth(false), async (req, res) => {
  try {
    const username = String(req.params.username || "").trim().toLowerCase();
    if (!username) return res.status(400).json({ error: "Invalid username" });
    const user = await User.findOne({ username }).lean();
    if (!user) return res.status(404).json({ error: "User not found" });
    const can = await viewerCanSeeFullProfile(user, req);
    if (!can) return res.json({ preview: true, posts: [] });
    const ideas = await Idea.find({ creatorId: user._id, approvalStatus: "approved" })
      .sort({ createdAt: -1 })
      .lean();
    const posts = ideas.map((idea) => ideaDocToCard(idea, user));
    res.json({ preview: false, posts });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: "Failed to load posts" });
  }
});

router.get("/public/:username", requireAuth(false), async (req, res) => {
  try {
    const username = String(req.params.username || "").trim().toLowerCase();
    if (!username) return res.status(400).json({ error: "Invalid username" });
    const user = await User.findOne({ username }).lean();
    if (!user) return res.status(404).json({ error: "User not found" });
    const payload = await buildPublicProfilePayload(user, req);
    res.json(payload);
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: "Failed to load profile" });
  }
});

router.get("/profile", requireAuth(true), async (req, res) => {
  try {
    const payload = await loadProfilePayload(req.user.id);
    if (!payload) return res.status(404).json({ error: "User not found" });
    res.json(payload);
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: "Failed to load profile" });
  }
});

router.put("/profile", requireAuth(true), async (req, res) => {
  try {
    const body = req.body || {};
    const name = String(body.name ?? "").trim();
    if (!name) return res.status(400).json({ error: "Name is required" });
    const bio = String(body.bio ?? "").trim();
    if (bio && countWords(bio) > 100) {
      return res.status(400).json({ error: "Bio must be at most 100 words" });
    }
    const pr = String(body.role ?? "").trim();
    if (
      pr &&
      !["student", "mentor_guide_professor_teacher", "industrialists_employee"].includes(pr)
    ) {
      return res.status(400).json({ error: "Invalid role" });
    }
    const he = String(body.highestEducation ?? "").trim();
    if (
      he &&
      ![
        "high_school",
        "diploma",
        "bachelor",
        "master",
        "doctorate",
        "post_doctorate",
        "other",
      ].includes(he)
    ) {
      return res.status(400).json({ error: "Invalid highest education value" });
    }

    const education = Array.isArray(body.education)
      ? body.education.map((e) => ({
          degree: String(e?.degree ?? "").trim(),
          field: String(e?.field ?? "").trim(),
          institution: String(e?.institution ?? "").trim(),
          year: String(e?.year ?? "").trim(),
        }))
      : [];

    const skills = Array.isArray(body.skills)
      ? body.skills.map((s) => String(s).trim()).filter(Boolean)
      : [];

    const socialLinks = {
      portfolio: String(body?.socialLinks?.portfolio ?? "").trim(),
      linkedin: String(body?.socialLinks?.linkedin ?? "").trim(),
      github: String(body?.socialLinks?.github ?? "").trim(),
      twitter: String(body?.socialLinks?.twitter ?? "").trim(),
      googleScholar: String(body?.socialLinks?.googleScholar ?? "").trim(),
    };

    const $set = {
      name,
      profilePhoto: String(body.profilePhoto ?? "").trim(),
      coverPhoto: String(body.coverPhoto ?? "").trim(),
      phone: String(body.phone ?? "").trim(),
      bio,
      profileRole: pr,
      highestEducation: he,
      institution: String(body.institution ?? "").trim(),
      education,
      skills,
      socialLinks,
    };
    if (body.isPublic !== undefined) $set.isPublic = Boolean(body.isPublic);
    if (body.paidContact !== undefined) $set.paidContact = Boolean(body.paidContact);
    if (body.profileUnlockPrice !== undefined) {
      const p = Number(body.profileUnlockPrice);
      if (!Number.isFinite(p) || p < 0 || p > 500_000) {
        return res.status(400).json({ error: "Invalid profile unlock price" });
      }
      $set.profileUnlockPrice = Math.round(p * 100) / 100;
    }

    const updated = await User.findByIdAndUpdate(
      req.user.id,
      { $set },
      { new: true }
    ).lean();

    if (!updated) return res.status(404).json({ error: "User not found" });
    const wallet = await Wallet.findOne({ userId: req.user.id }).lean();
    const [postCount, { followersCount, followingCount }] = await Promise.all([
      hubOwnerPostCount(updated._id),
      followCounts(updated._id),
    ]);
    res.json({
      profile: toHubProfile(updated, wallet),
      postCount,
      followersCount,
      followingCount,
    });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: "Update failed" });
  }
});

router.put("/privacy", requireAuth(true), async (req, res) => {
  try {
    const { isPublic, paidContact, profileUnlockPrice } = req.body || {};
    const $set = {
      isPublic: Boolean(isPublic),
      paidContact: Boolean(paidContact),
    };
    if (profileUnlockPrice !== undefined) {
      const p = Number(profileUnlockPrice);
      if (Number.isFinite(p) && p >= 0 && p <= 500_000) {
        $set.profileUnlockPrice = Math.round(p * 100) / 100;
      }
    }
    await User.findByIdAndUpdate(req.user.id, { $set });
    res.json({ ok: true });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: "Update failed" });
  }
});

router.patch("/payout", requireAuth(true), async (req, res) => {
  try {
    const { name, upiId, bankAccount, bankIfsc } = req.body || {};
    const updates = {};
    if (name != null) updates.name = String(name).trim();
    if (upiId != null) updates.upiId = String(upiId).trim();
    if (bankAccount != null) updates.bankAccount = String(bankAccount).trim();
    if (bankIfsc != null) updates.bankIfsc = String(bankIfsc).trim().toUpperCase();
    const user = await User.findByIdAndUpdate(req.user.id, updates, {
      new: true,
    }).lean();
    if (!user) return res.status(404).json({ error: "Not found" });
    res.json({
      id: user._id,
      name: user.name,
      email: user.email,
      role: user.role,
      upiId: user.upiId || "",
      bankAccount: user.bankAccount || "",
      bankIfsc: user.bankIfsc || "",
    });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: "Update failed" });
  }
});

async function changePasswordHandler(req, res) {
  try {
    const body = req.body || {};
    const currentPassword = String(body.currentPassword ?? "");
    const newPassword = String(body.newPassword ?? "");
    const confirmPassword = String(body.confirmPassword ?? "");

    if (confirmPassword) {
      if (!currentPassword || !newPassword || !confirmPassword) {
        return res.status(400).json({ error: "All password fields are required" });
      }
      if (newPassword.length < 8) {
        return res.status(400).json({ error: "New password must be at least 8 characters" });
      }
      if (newPassword !== confirmPassword) {
        return res.status(400).json({ error: "New password and confirm password do not match" });
      }
    } else {
      if (!currentPassword || !newPassword || newPassword.length < 6) {
        return res.status(400).json({ error: "Invalid password payload" });
      }
    }

    const user = await User.findById(req.user.id).select("+password");
    if (!user) return res.status(404).json({ error: "Not found" });
    const ok = await bcrypt.compare(currentPassword, user.password);
    if (!ok) {
      return res.status(401).json({ error: "Current password is incorrect" });
    }
    user.password = await bcrypt.hash(newPassword, 10);
    await user.save();
    res.json({ ok: true });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: "Password change failed" });
  }
}

router.post("/password", requireAuth(true), changePasswordHandler);
router.put("/password", requireAuth(true), changePasswordHandler);

router.get("/posts", requireAuth(true), async (req, res) => {
  try {
    const user = await User.findById(req.user.id).lean();
    if (!user) return res.status(404).json({ error: "User not found" });
    const ideas = await Idea.find({ creatorId: req.user.id })
      .sort({ createdAt: -1 })
      .lean();
    const posts = ideas.map((idea) => ideaDocToCard(idea, user));
    res.json({ posts });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: "Failed to load posts" });
  }
});

router.get("/ideas", requireAuth(true), async (req, res) => {
  try {
    const ideas = await Idea.find({ creatorId: req.user.id })
      .sort({ createdAt: -1 })
      .lean();
    res.json({ ideas });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: "Failed to load ideas" });
  }
});

/** Settings withdraw — aligns payout fields then creates withdrawal request */
router.post("/withdraw", requireAuth(true), async (req, res) => {
  try {
    const body = req.body || {};
    const amount = Number(body.amount);
    const method = String(body.method ?? "").toLowerCase();

    if (method === "upi" && body.upiId) {
      await User.findByIdAndUpdate(req.user.id, {
        upiId: String(body.upiId).trim(),
      });
    }
    if (method === "bank" && body.accountNumber) {
      await User.findByIdAndUpdate(req.user.id, {
        bankAccount: String(body.accountNumber).replace(/\s/g, ""),
        bankIfsc: String(body.ifsc ?? "").trim().toUpperCase(),
      });
    }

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
          error: `Withdrawal allowed once every ${COOLDOWN_DAYS} days since last completed payout`,
        });
      }
    }

    const user = await User.findById(req.user.id).lean();
    const hasPayout =
      (user.upiId && user.upiId.trim()) ||
      (user.bankAccount && user.bankAccount.trim());
    if (!hasPayout) {
      return res.status(400).json({
        error: "Add UPI or bank details before withdrawing",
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

    const payload = await loadProfilePayload(req.user.id);
    res.status(201).json({
      ...payload,
      withdrawal: {
        referenceId: String(w._id),
        amount,
      },
    });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: "Withdrawal request failed" });
  }
});

router.delete("/delete", requireAuth(true), async (req, res) => {
  try {
    const { password } = req.body || {};
    if (!password) return res.status(400).json({ error: "Password required" });
    const user = await User.findById(req.user.id).select("+password");
    if (!user) return res.status(404).json({ error: "Not found" });
    const ok = await bcrypt.compare(String(password), user.password);
    if (!ok) return res.status(401).json({ error: "Password is incorrect" });

    const uid = new mongoose.Types.ObjectId(req.user.id);
    await Follow.deleteMany({ $or: [{ followerId: uid }, { followingId: uid }] });
    await ProfileUnlock.deleteMany({ $or: [{ viewerId: uid }, { profileUserId: uid }] });
    await Idea.deleteMany({ creatorId: uid });
    await IdeaOwnership.deleteMany({ userId: uid });
    await Withdrawal.deleteMany({ userId: uid });
    await Transaction.deleteMany({
      $or: [{ buyerId: uid }, { creatorId: uid }],
    });
    await Wallet.deleteOne({ userId: uid });
    await User.findByIdAndDelete(uid);
    res.json({ ok: true });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: "Delete failed" });
  }
});

export default router;
