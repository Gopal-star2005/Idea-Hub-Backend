import bcrypt from "bcryptjs";
import { User } from "../models/User.js";
import { Wallet } from "../models/Wallet.js";
import { validatePasswordStrength } from "./passwordPolicy.js";

const DEV_DEFAULT_EMAIL = "admin@hub.test";
const DEV_DEFAULT_PASSWORD = "Password123!";
/** Previous seed script used this; we upgrade the hash on startup in non-production. */
const LEGACY_DEV_PASSWORD = "password123";

async function ensureWalletForUser(userId) {
  await Wallet.updateOne(
    { userId },
    { $setOnInsert: { userId, availableBalance: 0, pendingBalance: 0 } },
    { upsert: true }
  );
}

/**
 * Optional production / one-time setup: set in .env
 *   BOOTSTRAP_ADMIN_EMAIL=you@company.com
 *   BOOTSTRAP_ADMIN_PASSWORD=YourStrongP@ss1
 *   BOOTSTRAP_ADMIN_RESET=1   (optional: reset password for existing user with that email)
 */
export async function applyBootstrapAdminFromEnv() {
  const email = String(process.env.BOOTSTRAP_ADMIN_EMAIL || "")
    .toLowerCase()
    .trim();
  const password = process.env.BOOTSTRAP_ADMIN_PASSWORD || "";
  const forceReset = String(process.env.BOOTSTRAP_ADMIN_RESET || "").trim() === "1";

  if (!email || !password) return;

  const pwCheck = validatePasswordStrength(password);
  if (!pwCheck.ok) {
    console.warn("[admin] BOOTSTRAP_ADMIN_PASSWORD rejected:", pwCheck.message);
    return;
  }

  const hash = await bcrypt.hash(password, 10);
  const existing = await User.findOne({ email });

  if (!existing) {
    const user = await User.create({
      name: "Administrator",
      email,
      password: hash,
      role: "admin",
    });
    await ensureWalletForUser(user._id);
    console.log("[admin] Created bootstrap admin account:", email);
    return;
  }

  const updates = {};
  if (existing.role !== "admin") {
    updates.role = "admin";
  }
  if (forceReset) {
    updates.password = hash;
  }
  if (Object.keys(updates).length > 0) {
    await User.updateOne({ _id: existing._id }, { $set: updates });
    if (updates.role) {
      console.log("[admin] Promoted to admin:", email);
    }
    if (forceReset) {
      console.log(
        "[admin] Password reset for:",
        email,
        "(remove BOOTSTRAP_ADMIN_RESET from env after use)"
      );
    }
  }
}

/**
 * Local / staging: if there is no admin yet, ensure admin@hub.test exists with a known password
 * so the admin UI can sign in without running the full seed script.
 * If that email exists as a non-admin user, promote and set the dev password.
 */
export async function ensureDevDefaultAdmin() {
  if (process.env.NODE_ENV === "production") return;
  if (String(process.env.DISABLE_DEV_DEFAULT_ADMIN || "").trim() === "1") return;

  const adminCount = await User.countDocuments({ role: "admin" });
  if (adminCount > 0) return;

  const hash = await bcrypt.hash(DEV_DEFAULT_PASSWORD, 10);
  const existing = await User.findOne({ email: DEV_DEFAULT_EMAIL });

  if (!existing) {
    const user = await User.create({
      name: "Admin User",
      username: "admin_user",
      email: DEV_DEFAULT_EMAIL,
      password: hash,
      role: "admin",
    });
    await ensureWalletForUser(user._id);
    console.log(
      `[admin] No admin in DB — created dev admin: ${DEV_DEFAULT_EMAIL} / ${DEV_DEFAULT_PASSWORD}`
    );
    return;
  }

  await User.updateOne(
    { _id: existing._id },
    { $set: { password: hash, role: "admin" } }
  );
  await ensureWalletForUser(existing._id);
  console.log(
    `[admin] No admin in DB — updated ${DEV_DEFAULT_EMAIL} for dev login (password: ${DEV_DEFAULT_PASSWORD})`
  );
}

/**
 * If the DB still has the old seed password for admin@hub.test, re-hash to the current dev default.
 */
export async function upgradeLegacyDevAdminPassword() {
  if (process.env.NODE_ENV === "production") return;
  if (String(process.env.DISABLE_DEV_DEFAULT_ADMIN || "").trim() === "1") return;

  const u = await User.findOne({ email: DEV_DEFAULT_EMAIL }).select("+password");
  if (!u?.password) return;
  const legacyOk = await bcrypt.compare(LEGACY_DEV_PASSWORD, u.password);
  if (!legacyOk) return;
  const hash = await bcrypt.hash(DEV_DEFAULT_PASSWORD, 10);
  await User.updateOne({ _id: u._id }, { $set: { password: hash } });
  console.log(
    `[admin] Updated ${DEV_DEFAULT_EMAIL} from legacy seed password to ${DEV_DEFAULT_PASSWORD}`
  );
}

export async function warnIfNoAdminInProduction() {
  if (process.env.NODE_ENV !== "production") return;
  const n = await User.countDocuments({ role: "admin" });
  if (n === 0) {
    console.warn(
      "[admin] No admin account in the database. Set BOOTSTRAP_ADMIN_EMAIL + BOOTSTRAP_ADMIN_PASSWORD in env (see backend/.env.example), deploy once, then remove the password from env."
    );
  }
}
