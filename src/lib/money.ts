/**
 * Fixed-point money helpers.
 *
 * All money aggregation in XVL runs through integer cents so float drift
 * (0.1 + 0.2 !== 0.3) can never corrupt P&L, win rate, drawdown or balance
 * figures. Values are stored/transferred as dollars (Postgres `numeric`),
 * converted to integer cents at the aggregation boundary, summed exactly,
 * and converted back only for display.
 */

/** Dollars (possibly float-noisy) -> exact integer cents. */
export function toCents(dollars: number): number {
  if (!Number.isFinite(dollars)) return 0;
  return Math.round(dollars * 100);
}

/** Integer cents -> dollars (safe: cents/100 is exact for display math). */
export function fromCents(cents: number): number {
  return cents / 100;
}

/** Sum a list of dollar amounts exactly (via cents). */
export function sumMoney(values: number[]): number {
  let c = 0;
  for (const v of values) c += toCents(v);
  return fromCents(c);
}

/** Exact a + b for dollar amounts. */
export function addMoney(a: number, b: number): number {
  return fromCents(toCents(a) + toCents(b));
}

/** Round a dollar amount to exact cents (for storage/display). */
export function roundMoney(v: number): number {
  return fromCents(toCents(v));
}

/**
 * Net P&L from prices: (exit - entry) * qty * dir - commission, computed in
 * per-share cents so e.g. 231.10 - 228.40 never picks up float residue.
 * Quantity may be fractional; the final result is rounded to exact cents.
 */
export function netPnlFromPrices(entry: number, exit: number, qty: number, direction: 'long' | 'short', commission: number): number {
  const perShareCents = toCents(exit) - toCents(entry);
  const sign = direction === 'long' ? 1 : -1;
  const grossCents = Math.round(perShareCents * qty) * sign;
  return fromCents(grossCents - toCents(commission));
}
