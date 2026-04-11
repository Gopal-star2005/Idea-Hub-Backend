/**
 * Password-reset email delivery.
 *
 * Priority:
 * 1. Resend (HTTPS) — set RESEND_API_KEY on Render; easiest for production.
 * 2. SMTP (nodemailer) — set SMTP_HOST, etc.
 * 3. Dev fallback — log the link to the server console.
 */

const SUBJECT = "Reset your Innovative Hub password";

function buildBodies(resetUrl) {
  const text = `You asked to reset your password. Open this link within 1 hour:\n\n${resetUrl}\n\nIf you did not request this, you can ignore this email.`;
  const safeUrl = resetUrl.replace(/&/g, "&amp;").replace(/"/g, "&quot;");
  const html = `<!DOCTYPE html><html><body style="font-family:system-ui,sans-serif;line-height:1.5;color:#111">
<p>You asked to reset your Innovative Hub password.</p>
<p><a href="${safeUrl}">Choose a new password</a></p>
<p style="font-size:14px;color:#555">This link expires in 1 hour. If you did not request this, ignore this email.</p>
</body></html>`;
  return { text, html };
}

async function sendViaResend({ to, resetUrl }) {
  const key = process.env.RESEND_API_KEY?.trim();
  if (!key) return null;

  const from =
    process.env.RESEND_FROM?.trim() ||
    process.env.SMTP_FROM?.trim() ||
    "Innovative Hub <onboarding@resend.dev>";

  const { text, html } = buildBodies(resetUrl);
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${key}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      from,
      to: [to],
      subject: SUBJECT,
      text,
      html,
    }),
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const msg = data?.message || data?.error || res.statusText || "Resend request failed";
    throw new Error(`Resend: ${msg}`);
  }
  return { sent: true, provider: "resend", id: data?.id };
}

async function sendViaSmtp({ to, resetUrl }) {
  const host = process.env.SMTP_HOST?.trim();
  if (!host) return null;

  const from =
    process.env.SMTP_FROM?.trim() ||
    process.env.MAIL_FROM?.trim() ||
    "Innovative Hub <noreply@localhost>";

  const nodemailer = (await import("nodemailer")).default;
  const transporter = nodemailer.createTransport({
    host,
    port: Number(process.env.SMTP_PORT || 587),
    secure: process.env.SMTP_SECURE === "true",
    auth: process.env.SMTP_USER
      ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS || "" }
      : undefined,
  });

  const { text, html } = buildBodies(resetUrl);
  await transporter.sendMail({
    from,
    to,
    subject: SUBJECT,
    text,
    html,
  });
  return { sent: true, provider: "smtp" };
}

export async function sendPasswordResetEmail({ to, resetUrl }) {
  if (process.env.RESEND_API_KEY?.trim()) {
    try {
      const r = await sendViaResend({ to, resetUrl });
      if (r) {
        console.info(`[password-reset] sent via Resend to ${to}`);
        return r;
      }
    } catch (e) {
      console.error("[password-reset] Resend failed:", e.message || e);
    }
  }

  try {
    const s = await sendViaSmtp({ to, resetUrl });
    if (s) {
      console.info(`[password-reset] sent via SMTP to ${to}`);
      return s;
    }
  } catch (e) {
    console.error("[password-reset] SMTP failed:", e.message || e);
  }

  console.info(
    `\n[password-reset] No working mail provider — link for ${to}:\n  ${resetUrl}\n` +
      "Set RESEND_API_KEY (+ RESEND_FROM) or SMTP_HOST / SMTP_USER / SMTP_PASS / SMTP_FROM.\n"
  );
  return { sent: false, provider: "none" };
}
