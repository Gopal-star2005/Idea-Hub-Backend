/** @param {string} password */
export function validatePasswordStrength(password) {
  if (typeof password !== "string") {
    return { ok: false, message: "Password is required" };
  }
  if (password.length < 8) {
    return { ok: false, message: "Password must be at least 8 characters" };
  }
  if (!/[A-Z]/.test(password)) {
    return { ok: false, message: "Password must include at least one uppercase letter" };
  }
  if (!/[a-z]/.test(password)) {
    return { ok: false, message: "Password must include at least one lowercase letter" };
  }
  if (!/[0-9]/.test(password)) {
    return { ok: false, message: "Password must include at least one number" };
  }
  if (!/[!@#$%^&*()_+\-=[\]{};':"\\|,.<>/?]/.test(password)) {
    return {
      ok: false,
      message: "Password must include at least one special character (!@#$%^&* …)",
    };
  }
  return { ok: true };
}
