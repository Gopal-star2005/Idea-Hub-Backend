/**
 * Session cookie options for ideahub_session.
 * For SPA on another domain (e.g. Vercel → Render), set SESSION_COOKIE_SAMESITE=none on the API
 * (requires secure cookies; use HTTPS / NODE_ENV=production on Render).
 */
export function getSessionCookieOptions() {
  const raw = String(process.env.SESSION_COOKIE_SAMESITE || "")
    .trim()
    .toLowerCase();
  const sameSite =
    raw === "none" || raw === "strict" || raw === "lax"
      ? raw
      : process.env.NODE_ENV === "production"
        ? "lax"
        : "lax";
  const secure = sameSite === "none" ? true : process.env.NODE_ENV === "production";
  return {
    httpOnly: true,
    secure,
    sameSite,
    path: "/",
    maxAge: 7 * 24 * 60 * 60 * 1000,
  };
}

export function getSessionClearCookieOptions() {
  const o = getSessionCookieOptions();
  return { path: o.path, sameSite: o.sameSite, secure: o.secure };
}
