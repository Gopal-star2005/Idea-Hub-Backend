import "dotenv/config";
import express from "express";
import cors from "cors";
import cron from "node-cron";
import { connectDB } from "./config/db.js";
import authRoutes from "./routes/auth.routes.js";
import ideasRoutes from "./routes/ideas.routes.js";
import walletRoutes, { withdrawRequestHandler } from "./routes/wallet.routes.js";
import { requireAuth } from "./middleware/auth.js";
import userRoutes from "./routes/user.routes.js";
import adminRoutes from "./routes/admin.routes.js";
import publicRoutes from "./routes/public.routes.js";
import searchRoutes from "./routes/search.routes.js";
import uploadRoutes from "./routes/upload.routes.js";
import {
  releasePendingEarnings,
  scheduleDailyWalletJob,
} from "./jobs/releasePendingEarnings.js";
import {
  getAllowedBrowserOrigins,
  getPrimaryFrontendBaseUrl,
  warnIfProductionMissingFrontendUrl,
} from "./config/corsConfig.js";
import {
  applyBootstrapAdminFromEnv,
  ensureDevDefaultAdmin,
  upgradeLegacyDevAdminPassword,
  warnIfNoAdminInProduction,
} from "./utils/bootstrapAdmin.js";

const app = express();
const port = Number(process.env.PORT) || 4000;

const allowedOrigins = new Set(getAllowedBrowserOrigins());

warnIfProductionMissingFrontendUrl();
if (allowedOrigins.size > 0) {
  console.log("[cors] Allowed origins:", [...allowedOrigins].join(", "));
}

app.use(
  cors({
    origin(origin, callback) {
      // Same-origin or non-browser clients (curl, server-to-server) often omit Origin
      if (!origin) return callback(null, true);
      if (allowedOrigins.has(origin)) return callback(null, true);
      return callback(null, false);
    },
    credentials: true,
    methods: ["GET", "HEAD", "PUT", "PATCH", "POST", "DELETE", "OPTIONS"],
    allowedHeaders: ["Content-Type", "Authorization"],
    maxAge: 86400,
  })
);
app.use(express.json({ limit: "2mb" }));

/** API only — open the SPA at FRONTEND_URL (see .env.example). */
app.get("/", (req, res) => {
  const ui = getPrimaryFrontendBaseUrl();
  res.type("html").send(`<!DOCTYPE html>
<html><head><meta charset="utf-8"/><title>Idea Hub API</title></head>
<body style="font-family:system-ui,sans-serif;max-width:36rem;margin:3rem auto;padding:0 1rem;line-height:1.5">
  <h1>API server</h1>
  <p>This port serves the <strong>backend API</strong> only, not the website.</p>
  <p>Open the app in your browser: <a href="${ui}">${ui}</a></p>
</body></html>`);
});

app.get("/api/health", (req, res) => {
  res.json({ ok: true });
});

app.use("/api/public", publicRoutes);
app.use("/api/search", searchRoutes);
app.use("/api/auth", authRoutes);
app.use("/api/ideas", ideasRoutes);
app.use("/api/wallet", walletRoutes);
app.post("/api/withdraw-request", requireAuth(true), withdrawRequestHandler);
app.use("/api/user", userRoutes);
app.use("/api/admin", adminRoutes);
app.use("/api/uploads", uploadRoutes);

app.use((err, req, res, next) => {
  console.error(err);
  res.status(500).json({ error: "Server error" });
});

async function main() {
  await connectDB();
  if (
    process.env.NODE_ENV !== "production" &&
    String(process.env.ADMIN_OPEN_MODE || "").trim() === "1"
  ) {
    console.warn(
      "[admin] ADMIN_OPEN_MODE=1 — /api/admin/* accepts requests without JWT (development only)."
    );
  }
  await applyBootstrapAdminFromEnv();
  await ensureDevDefaultAdmin();
  await upgradeLegacyDevAdminPassword();
  await warnIfNoAdminInProduction();
  await releasePendingEarnings();
  scheduleDailyWalletJob(cron);

  const server = app.listen(port, () => {
    console.log(`Resources & Idea Hub API http://localhost:${port}`);
  });

  server.on("error", (err) => {
    if (err.code === "EADDRINUSE") {
      console.error(
        `\nPort ${port} is already in use (another server is running).\n` +
          `  • Stop it: close that terminal or run (PowerShell):\n` +
          `      Get-NetTCPConnection -LocalPort ${port} -State Listen | Select -Expand OwningProcess | % { Stop-Process -Id $_ -Force }\n` +
          `  • Or use a different port in backend/.env: PORT=4001\n` +
          `    (then set VITE_API_URL in frontend/admin to match.)\n`
      );
      process.exit(1);
    }
    throw err;
  });
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
