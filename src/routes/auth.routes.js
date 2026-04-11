import { Router } from "express";
import bcrypt from "bcryptjs";
import crypto from "crypto";
import jwt from "jsonwebtoken";
import { User } from "../models/User.js";
import { Wallet } from "../models/Wallet.js";
import { requireAuth } from "../middleware/auth.js";
import { validatePasswordStrength } from "../utils/passwordPolicy.js";
import { sendPasswordResetEmail } from "../utils/mail.js";
import {
  getSessionClearCookieOptions,
  getSessionCookieOptions,
} from "../utils/sessionCookie.js";
import { getPrimaryFrontendBaseUrl } from "../config/corsConfig.js";

const router = Router();

const USERNAME_RE = /^[a-z0-9_]{3,30}$/;

function signToken(userId) {
  const secret = process.env.JWT_SECRET;
  if (!secret) throw new Error("JWT_SECRET missing");
  const expiresIn = process.env.JWT_EXPIRES_IN || "7d";
  return jwt.sign({ sub: userId }, secret, { expiresIn });
}

router.post("/signup", async (req, res) => {
  try {
    const { name, username, email, password } = req.body || {};
    if (!name || !username || !email || !password) {
      return res.status(400).json({ error: "name, username, email, password required" });
    }
    const usernameNorm = String(username).trim().toLowerCase();
    if (!USERNAME_RE.test(usernameNorm)) {
      return res.status(400).json({
        error: "Username must be 3–30 characters (letters, numbers, underscores only)",
      });
    }
    const pwCheck = validatePasswordStrength(password);
    if (!pwCheck.ok) {
      return res.status(400).json({ error: pwCheck.message });
    }
    const [emailTaken, usernameTaken] = await Promise.all([
      User.findOne({ email: String(email).toLowerCase().trim() }),
      User.findOne({ username: usernameNorm }),
    ]);
    if (emailTaken) {
      return res.status(409).json({ error: "Email already registered" });
    }
    if (usernameTaken) {
      return res.status(409).json({ error: "Username already taken" });
    }
    const hash = await bcrypt.hash(password, 10);
    const user = await User.create({
      name: String(name).trim(),
      username: usernameNorm,
      email: String(email).toLowerCase().trim(),
      password: hash,
      role: "user",
    });
    await Wallet.create({ userId: user._id, availableBalance: 0, pendingBalance: 0 });
    const token = signToken(user._id.toString());
    // Set httpOnly cookie so the copied GitHub UI can authenticate via `credentials: "include"`.
    res.cookie("ideahub_session", token, getSessionCookieOptions());
    return res.status(201).json({
      token,
      user: {
        id: user._id,
        name: user.name,
        username: user.username,
        email: user.email,
        role: user.role,
      },
    });
  } catch (e) {
    if (e?.code === 11000) {
      const field = e.keyPattern ? Object.keys(e.keyPattern)[0] : "";
      if (field === "username") {
        return res.status(409).json({ error: "Username already taken" });
      }
      if (field === "email") {
        return res.status(409).json({ error: "Email already registered" });
      }
    }
    console.error(e);
    return res.status(500).json({ error: "Signup failed" });
  }
});

router.post("/login", async (req, res) => {
  try {
    const { email, password } = req.body || {};
    if (!email || !password) {
      return res.status(400).json({ error: "email and password required" });
    }
    const user = await User.findOne({
      email: String(email).toLowerCase().trim(),
    }).select("+password");
    if (!user) {
      return res.status(401).json({ error: "Invalid email or password" });
    }
    const ok = await bcrypt.compare(password, user.password);
    if (!ok) {
      return res.status(401).json({ error: "Invalid email or password" });
    }
    const token = signToken(user._id.toString());
    res.cookie("ideahub_session", token, {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      path: "/",
      maxAge: 7 * 24 * 60 * 60 * 1000,
    });
    return res.json({
      token,
      user: {
        id: user._id,
        name: user.name,
        username: user.username || "",
        email: user.email,
        role: user.role,
      },
    });
  } catch (e) {
    console.error(e);
    return res.status(500).json({ error: "Login failed" });
  }
});

const RESET_MSG =
  "If an account exists for that email, you will receive password reset instructions shortly.";

router.post("/forgot-password", async (req, res) => {
  try {
    const email = String(req.body?.email || "")
      .toLowerCase()
      .trim();
    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return res.status(400).json({ error: "Valid email is required" });
    }

    const user = await User.findOne({ email });
    if (user) {
      const token = crypto.randomBytes(32).toString("hex");
      const tokenHash = crypto.createHash("sha256").update(token).digest("hex");
      user.passwordResetTokenHash = tokenHash;
      user.passwordResetExpires = new Date(Date.now() + 60 * 60 * 1000);
      await user.save({ validateModifiedOnly: true });

      const base = getPrimaryFrontendBaseUrl();
      const resetUrl = `${base}/reset-password?token=${encodeURIComponent(token)}`;
      try {
        await sendPasswordResetEmail({ to: user.email, resetUrl });
      } catch (mailErr) {
        console.error(mailErr);
      }
    }

    return res.json({ ok: true, message: RESET_MSG });
  } catch (e) {
    console.error(e);
    return res.status(500).json({ error: "Could not process request" });
  }
});

router.post("/reset-password", async (req, res) => {
  try {
    const token = String(req.body?.token || "").trim();
    const password = req.body?.password;
    if (!token) {
      return res.status(400).json({ error: "Reset token is required" });
    }
    const pwCheck = validatePasswordStrength(password);
    if (!pwCheck.ok) {
      return res.status(400).json({ error: pwCheck.message });
    }

    const tokenHash = crypto.createHash("sha256").update(token).digest("hex");
    const user = await User.findOne({
      passwordResetTokenHash: tokenHash,
      passwordResetExpires: { $gt: new Date() },
    }).select("+password +passwordResetTokenHash");

    if (!user) {
      return res.status(400).json({ error: "Invalid or expired reset link. Request a new one." });
    }

    user.password = await bcrypt.hash(password, 10);
    user.passwordResetTokenHash = null;
    user.passwordResetExpires = null;
    await user.save();

    return res.json({ ok: true, message: "Password updated. You can sign in with your new password." });
  } catch (e) {
    console.error(e);
    return res.status(500).json({ error: "Could not reset password" });
  }
});

router.post("/logout", (_req, res) => {
  res.clearCookie("ideahub_session", getSessionClearCookieOptions());
  res.json({ ok: true });
});

router.get("/me", requireAuth(true), async (req, res) => {
  try {
    const user = await User.findById(req.user.id).lean();
    if (!user) return res.status(404).json({ error: "Not found" });
    res.json({
      id: user._id,
      name: user.name,
      username: user.username || "",
      email: user.email,
      role: user.role,
      upiId: user.upiId || "",
      bankAccount: user.bankAccount || "",
      bankIfsc: user.bankIfsc || "",
    });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: "Failed to load profile" });
  }
});

export default router;
