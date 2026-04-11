/**
 * Browser origins allowed for CORS (explicit list only — never "*").
 * Primary env: FRONTEND_URL (comma-separated). Legacy: FRONTEND_ORIGIN, ADMIN_ORIGIN.
 */

const LOCAL_DEV_ORIGINS = [
  "http://localhost:3000",
  "http://127.0.0.1:3000",
  "http://localhost:3001",
  "http://127.0.0.1:3001",
];

/** Normalize origin: trim, strip trailing slash (Origin header has no path). */
export function normalizeOrigin(raw) {
  const s = String(raw ?? "").trim().replace(/\/+$/, "");
  return s || null;
}

/** Comma-separated list → unique normalized origins. */
export function parseOriginCsv(value) {
  if (value == null || !String(value).trim()) return [];
  const seen = new Set();
  const out = [];
  for (const part of String(value).split(",")) {
    const o = normalizeOrigin(part);
    if (o && !seen.has(o)) {
      seen.add(o);
      out.push(o);
    }
  }
  return out;
}

/**
 * All origins the API will reflect for CORS.
 * Production: only values from env (FRONTEND_URL, FRONTEND_ORIGIN, ADMIN_ORIGIN).
 * Non-production: env values plus local dev URLs.
 */
export function getAllowedBrowserOrigins() {
  const set = new Set();
  for (const o of parseOriginCsv(process.env.FRONTEND_URL)) set.add(o);
  for (const o of parseOriginCsv(process.env.FRONTEND_ORIGIN)) set.add(o);
  for (const o of parseOriginCsv(process.env.ADMIN_ORIGIN)) set.add(o);
  if (process.env.NODE_ENV !== "production") {
    for (const o of LOCAL_DEV_ORIGINS) set.add(o);
  }
  return [...set];
}

/** First configured public app URL (password-reset links, API landing page). */
export function getPrimaryFrontendBaseUrl() {
  const fromNew = parseOriginCsv(process.env.FRONTEND_URL);
  if (fromNew[0]) return fromNew[0];
  const fromLegacy = parseOriginCsv(process.env.FRONTEND_ORIGIN);
  if (fromLegacy[0]) return fromLegacy[0];
  return "http://localhost:3000";
}

export function warnIfProductionMissingFrontendUrl() {
  if (process.env.NODE_ENV !== "production") return;
  const has =
    parseOriginCsv(process.env.FRONTEND_URL).length > 0 ||
    parseOriginCsv(process.env.FRONTEND_ORIGIN).length > 0;
  if (!has) {
    console.warn(
      "[cors] NODE_ENV=production but FRONTEND_URL (and FRONTEND_ORIGIN) are empty — browser clients may be blocked by CORS."
    );
  }
}
