import jwt from "jsonwebtoken";
import { User } from "../models/User.js";

const SESSION_COOKIE_NAME = "ideahub_session";
const SESSION_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;

function getTokenFromCookie(cookieHeader) {
  if (!cookieHeader) return null;
  // Cookie header format: "a=1; ideahub_session=TOKEN; b=2"
  // Some browsers/proxies may omit the space after ';', so allow optional whitespace.
  const match = cookieHeader.match(
    new RegExp(`(?:^|;\\s*)${SESSION_COOKIE_NAME}=([^;]*)`)
  );
  if (!match?.[1]) return null;
  try {
    return decodeURIComponent(match[1]);
  } catch {
    return match[1];
  }
}

export function requireAuth(required = true) {
  return async (req, res, next) => {
    const header = req.headers.authorization || "";
    const bearerToken = header.startsWith("Bearer ") ? header.slice(7) : null;
    const cookieToken = getTokenFromCookie(req.headers.cookie);
    const token = bearerToken || cookieToken;

    if (!token) {
      if (required) {
        return res.status(401).json({ error: "Authentication required" });
      }
      req.user = null;
      return next();
    }
    try {
      const secret = process.env.JWT_SECRET;
      if (!secret) throw new Error("JWT_SECRET missing");
      const payload = jwt.verify(token, secret);
      const user = await User.findById(payload.sub).select("+password");
      if (!user) {
        return res.status(401).json({ error: "User not found" });
      }
      req.user = {
        id: user._id.toString(),
        email: user.email,
        role: user.role,
        name: user.name,
      };
      next();
    } catch {
      if (required) {
        return res.status(401).json({ error: "Invalid or expired token" });
      }
      req.user = null;
      next();
    }
  };
}

export function requireAdmin(req, res, next) {
  if (!req.user || req.user.role !== "admin") {
    return res.status(403).json({ error: "Admin only" });
  }
  next();
}
