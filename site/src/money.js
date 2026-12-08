// Money helpers. Every amount in this app is a whole number of pence, so sums never drift.

/**
 * Read an amount typed by a person or found in a spreadsheet cell, and return pence.
 * Accepts "£1,234.56", "1234.5", "-1,200", "(1,200.00)" (accountants' brackets mean minus) and "1 234".
 * Returns null when the text is not an amount.
 */
export function parsePence(text) {
  if (typeof text === 'number') return Number.isFinite(text) ? Math.round(text * 100) : null;
  if (typeof text !== 'string') return null;
  let s = text.trim().replace(/[£,\s]/g, '').replace(/GBP/i, '');
  if (!s) return null;
  let sign = 1;
  if (/^\(.*\)$/.test(s)) { sign = -1; s = s.slice(1, -1); }
  if (s.startsWith('-') || s.startsWith('−')) { sign = -sign; s = s.slice(1); }
  if (!/^\d+(\.\d{1,2})?$/.test(s)) return null;
  const [whole, frac = ''] = s.split('.');
  return sign * (Number(whole) * 100 + Number((frac + '00').slice(0, 2)));
}

/** Format pence as "£1,234.56" (or "−£1,234.56" with a true minus sign). */
export function formatPence(pence) {
  const neg = pence < 0;
  const abs = Math.abs(pence);
  const pounds = Math.floor(abs / 100).toLocaleString('en-GB');
  const p = String(abs % 100).padStart(2, '0');
  return `${neg ? '−' : ''}£${pounds}.${p}`;
}

/** a × b ÷ c, rounded half up to the nearest penny. Inputs are whole numbers well under 2^53. */
export function mulDivRound(a, b, c) {
  if (c === 0) throw new RangeError('Division by zero');
  const exact = (a * b) / c;
  return Math.sign(exact) * Math.round(Math.abs(exact));
}
