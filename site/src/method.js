// The National Zakat Foundation's business zakat method, line by line.
// Source: NZF, "Zakat for Businesses: A Straightforward Guide for Business Owners" (2025), pages 3 to 8.
// Every amount is whole pence. Every category keeps the NZF page it rests on, so the result can show its working.
// The guide says who pays only for sole owners and partners (p.8); limited companies stop before this code runs (see entityCheck).

import { mulDivRound } from './money.js';

/** 2.5% of what's left (p.7), as a fraction so the sum stays exact. */
export const RATE = { num: 25, den: 1000 };

/**
 * What each kind of balance-sheet line is, and how NZF treats it. note (optional): how to enter the line's figure.
 * treatment: 'counts' (full amount), 'stock' (retail value), 'excluded' (left out), 'liability' (may come off),
 *            'margin' (a profit-and-loss line used only to work out the gross margin), 'ignored' (not zakat's concern).
 * due (liabilities only): 'now' | 'within_12_months' | 'never'.
 */
export const CATEGORIES = {
  cash:           { label: 'Cash (bank and till)', treatment: 'counts', page: '3' },
  stock:          { label: 'Stock bought to resell', treatment: 'stock', page: '4, 7' },
  // Dead, damaged and undelivered stock and work in progress are valued "at their current state" (p.4), so the
  // owner types what they're worth as they are now and it counts in full, with no margin added.
  stock_as_is:    { label: 'Damaged or dead stock', treatment: 'counts', page: '4', note: 'type what it’s worth as it is now' },
  trade_debtor:   { label: 'Owed to you for goods', treatment: 'counts', page: '3' },
  loan_out:       { label: 'Money you lent as cash', treatment: 'counts', page: '3' },
  // Property bought to resell counts at today's market value (p.4), not at cost plus a shop's gross margin, so the
  // owner types the market value and it counts in full. note: shown beside the page, as the line's instruction.
  property_resale: { label: 'Property to resell', treatment: 'counts', page: '4', note: 'type today’s market value' },
  service_debtor: { label: 'Owed to you for services', treatment: 'excluded', page: '3' },
  prepayment:     { label: 'Paid in advance', treatment: 'excluded', page: '3' },
  // Labels are kept short enough to show whole in the sheet's dropdown; the method notes give the long form.
  fixed_asset:    { label: 'Vans, equipment and property', treatment: 'excluded', page: '3' },
  intangible:     { label: 'Goodwill and trade marks', treatment: 'excluded', page: '3' },
  due_now:        { label: 'Debts due now', treatment: 'liability', due: 'now', page: '6' },
  due_12m:        { label: 'Debts due within 12 months', treatment: 'liability', due: 'within_12_months', page: '6' },
  // "Repaid": only the repayments falling due within 12 months, not the whole loan balance (p.6).
  loan_next_12m:  { label: 'Loan repaid within 12 months', treatment: 'liability', due: 'within_12_months', page: '6' },
  running_costs:  { label: "Next month's rent and bills", treatment: 'liability', due: 'never', page: '6' },
  loan_later:     { label: 'Loan repaid after 12 months', treatment: 'liability', due: 'never', page: '6' },
  sales:          { label: 'Sales', treatment: 'margin', page: '7' },
  cost_of_sales:  { label: 'Cost of goods sold', treatment: 'margin', page: '7' },
  equity:         { label: 'Capital, drawings, reserves', treatment: 'ignored', page: null },
  pl_other:       { label: 'Other income and expenses', treatment: 'ignored', page: null },
};

/**
 * The gross margin as an exact fraction, from sales and cost of goods sold (p.7), or from a percentage the owner
 * types. Returns { num, den } with margin = num / den, or null if neither is usable.
 */
export function marginFrom({ salesPence, cogsPence, marginPct } = {}) {
  // A margin of 100% (goods that cost nothing) has no selling price to work back to, so it is refused.
  if (Number.isInteger(salesPence) && Number.isInteger(cogsPence) && salesPence > 0 && cogsPence > 0
      && cogsPence <= salesPence) {
    return { num: salesPence - cogsPence, den: salesPence };
  }
  if (typeof marginPct === 'number' && Number.isFinite(marginPct) && marginPct >= 0) {
    // Hold percentages to 2 decimal places as a whole-number fraction: 22.5% = 2250 / 10000.
    const num = Math.round(marginPct * 100);
    if (num < 10000) return { num, den: 10000 };
  }
  return null;
}

/**
 * Stock bought to resell counts at retail value on the zakat anniversary (p.4). From a balance sheet at cost:
 *   nzf    - NZF's own instruction: add the gross margin percentage to cost (p.7). cost × (1 + m)
 *   retail - the full retail value that margin implies: cost ÷ (1 − m). Higher: for an owner who wants to pay a bit
 *            more on stock to be on the safe side, as NZF advises (p.7).
 * With no margin known, both are the cost (the app asks for the margin before showing a result).
 */
export function stockValues(costPence, margin) {
  if (!margin) return { nzf: costPence, retail: costPence };
  const { num, den } = margin;
  return {
    nzf: mulDivRound(costPence, den + num, den),
    retail: mulDivRound(costPence, den, den - num),
  };
}

/**
 * How much of a liability comes off the zakatable total, in pence (0 or more).
 *
 *   line.amountPence     the balance owed, a positive number of pence
 *   line.interestPence   the interest included in that balance (0 or missing if none)
 *   line.due             'now' | 'within_12_months' | 'never'   (copied from the line's category)
 *   answers.cannotPayBoth  true when the owner says paying zakat now would stop them paying their debts
 *                          due within the next 12 months
 *
 * NZF p.6, in short: it advises taking nothing off unless necessary. Debts due now come off. Debts due within
 * 12 months come off only if paying zakat would stop you paying them. Only the non-interest part ever comes off.
 * Next month's rent and bills, loan instalments beyond 12 months, and interest never come off.
 */
export function liabilityDeduction(line, answers) {
  // Bill's rule (8 Dec): one answer covers every debt due within 12 months; interest never comes off, debts due
  // now included; a balance smaller than its interest deducts nothing rather than a negative.
  if (!isDeductible(line, answers)) return 0;
  return Math.max(0, line.amountPence - (line.interestPence || 0));
}

/** May this debt come off at all (before its interest is taken out)? Due now: yes. Within 12 months: only if the
 *  owner says paying zakat would stop them paying it. Never: no. */
export function isDeductible(line, answers) {
  return line.due === 'now' || (line.due === 'within_12_months' && answers?.cannotPayBoth === true);
}

/**
 * Work out the zakat due.
 *   lines    [{ name, amountPence (positive), category, interestPence? }]
 *   margin   from marginFrom(), or null to read it from 'sales' and 'cost_of_sales' lines
 *   answers  { cannotPayBoth: boolean }
 *   nisabPence  NZF's nisab figure on the day, typed by the owner (optional; no stored figure goes stale)
 *   partners [{ name, sharePct }] for a partnership (each partner pays on their share, p.8), optional
 * Returns every line with its treatment, page and what it counts for, plus the totals at NZF's figure and at the
 * full retail value of stock.
 */
export function computeZakat({ lines, margin = null, answers = {}, nisabPence = null, partners = [] }) {
  if (!Array.isArray(lines)) throw new TypeError('lines must be a list');
  let m = margin;
  if (!m) {
    const total = cat => lines.filter(l => l.category === cat).reduce((s, l) => s + l.amountPence, 0);
    m = marginFrom({ salesPence: total('sales'), cogsPence: total('cost_of_sales') });
  }

  const rows = lines.map(line => {
    const cat = CATEGORIES[line.category];
    if (!cat) throw new RangeError(`Unknown category "${line.category}" on line "${line.name}"`);
    if (!Number.isInteger(line.amountPence) || line.amountPence < 0) {
      throw new RangeError(`Line "${line.name}" needs a positive amount in whole pence`);
    }
    let counts = 0;
    let countsRetail = 0;
    let deductible = false;
    if (cat.treatment === 'counts') {
      counts = countsRetail = line.amountPence;
    } else if (cat.treatment === 'stock') {
      const v = stockValues(line.amountPence, m);
      counts = v.nzf;
      countsRetail = v.retail;
    } else if (cat.treatment === 'liability') {
      deductible = isDeductible({ due: cat.due }, answers);
      const off = liabilityDeduction({ ...line, interestPence: line.interestPence || 0, due: cat.due }, answers);
      if (!Number.isInteger(off) || off < 0 || off > line.amountPence) {
        throw new RangeError(`Deduction for "${line.name}" must be between £0 and the amount owed`);
      }
      counts = countsRetail = -off;
    }
    // deductible: the debt may come off; its counts can still be 0 when the whole balance is interest.
    return { ...line, label: cat.label, treatment: cat.treatment, due: cat.due || null, page: cat.page, counts, countsRetail, deductible };
  });

  const zakatable = rows.reduce((s, r) => s + r.counts, 0);
  const zakatableRetail = rows.reduce((s, r) => s + r.countsRetail, 0);
  const dueOn = base => (base > 0 ? mulDivRound(base, RATE.num, RATE.den) : 0);
  // The nisab is checked against all of the owner's zakatable wealth, not the business alone, so a business below
  // it still shows its 2.5% figure: it is due if the owner's other wealth takes them over. belowNisab flags it.
  const belowNisab = Number.isInteger(nisabPence) && zakatable < nisabPence;
  const due = dueOn(zakatable);
  const dueRetail = dueOn(zakatableRetail);

  const shares = splitByShare(due, partners);

  return {
    rows,
    margin: m,
    marginMissing: !m && rows.some(r => r.treatment === 'stock'),
    zakatable,
    zakatableRetail,
    belowNisab,
    due,
    dueRetail,
    extraForRetail: dueRetail - due,
    partners: shares,
  };
}

/**
 * Each partner pays on their share (p.8). Pennies are shared out by largest remainder, so the partners' figures
 * always add up to the business total (50/50 of £1,349.75 is £674.88 + £674.87, not £674.88 twice).
 * When the shares don't add to 100%, each is worked out on its own and the page warns about the shares.
 */
export function sharesBasis(partners) {
  // Shares in hundredths of a per cent, rounded exactly as splitByShare rounds them: 33.333% counts as 33.33%.
  return partners.map(p => Math.round((Number(p.sharePct) || 0) * 100));
}

/** True when every share is a number and, rounded to 2 decimal places, they add up to exactly 100%. */
export function sharesAddUp(partners) {
  return partners.length > 0 && partners.every(p => Number.isFinite(Number(p.sharePct)) && String(p.sharePct).trim() !== '')
    && sharesBasis(partners).reduce((s, b) => s + b, 0) === 10000;
}

export function splitByShare(duePence, partners) {
  const basis = sharesBasis(partners);
  const exact = basis.map(b => (duePence * b) / 10000);
  const shares = exact.map(Math.floor);
  if (basis.reduce((s, b) => s + b, 0) === 10000) {
    let left = duePence - shares.reduce((s, v) => s + v, 0);
    const order = exact.map((x, i) => [x - Math.floor(x), i]).sort((a, b) => b[0] - a[0] || a[1] - b[1]);
    for (const [, i] of order) { if (left <= 0) break; shares[i]++; left--; }
  } else {
    for (let i = 0; i < shares.length; i++) shares[i] = Math.round(exact[i]);
  }
  return partners.map((p, i) => ({ name: p.name, sharePct: p.sharePct, due: shares[i] }));
}

/**
 * The guide says who pays only for sole owners and partners (p.8). For anything else the app stops and says where
 * to ask. Returns { ok: true } or { ok: false, reason }.
 */
export function entityCheck(kind) {
  if (kind === 'sole_trader' || kind === 'partnership') return { ok: true };
  if (kind === 'limited_company') {
    return { ok: false, reason: "NZF's business guide says who pays only for sole owners and partners (p.8), not for a limited company. Ask a scholar or NZF (ask@nzf.org.uk)." };
  }
  return { ok: false, reason: 'Tell us how the business is set up first.' };
}
