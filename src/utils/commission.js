/**
 * Commission slabs on sale price (₹):
 * 10–100 → 30%, 100–250 → 25%, 250–500 → 22%, 500–1000 → 20%, 1000–5000 → 15%
 * Boundaries: use highest matching slab from price downward.
 */
export function commissionRateForPrice(price) {
  const p = Number(price);
  if (!Number.isFinite(p) || p <= 0) return 0;
  if (p >= 1000 && p <= 5000) return 0.15;
  if (p >= 500) return 0.2;
  if (p >= 250) return 0.22;
  if (p >= 100) return 0.25;
  if (p >= 10) return 0.3;
  return 0.3;
}

export function splitSaleAmount(price) {
  const rate = commissionRateForPrice(price);
  const platformCommission = Math.round(price * rate * 100) / 100;
  const creatorEarning = Math.round((price - platformCommission) * 100) / 100;
  return { platformCommission, creatorEarning, rate };
}
