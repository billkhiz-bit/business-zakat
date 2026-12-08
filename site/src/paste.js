// Read rows pasted from a spreadsheet (tab-separated) or a CSV export (commas), or typed by hand.
// Each row becomes { name, amountPence, category, ask } with a suggested category for the owner to confirm.
// The returned list also carries `skipped`: rows with no name or no balance (headers, totals, blank balances).

import { parsePence } from './money.js';
import { suggestCategory, normalSide } from './classify.js';
import { CATEGORIES } from './method.js';

/** Split one CSV row, honouring quotes ("Bank, main", "18,400.00"). */
export function splitCsv(row) {
  const cells = [];
  let cur = '';
  let quoted = false;
  for (let i = 0; i < row.length; i++) {
    const ch = row[i];
    if (quoted) {
      if (ch === '"' && row[i + 1] === '"') { cur += '"'; i++; }
      else if (ch === '"') quoted = false;
      else cur += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ',') { cells.push(cur); cur = ''; }
    else cur += ch;
  }
  cells.push(cur);
  return cells;
}

const AMOUNT = String.raw`\(?[-−]?£?\d[\d,]*(?:\.\d{1,2})?\)?`;
const MONEY_2DP = /^\(?[-−]?£?\d[\d,]*\.\d{2}\)?$/;
// "Bank 18400", "Stock at cost £42,000.00", or debit then credit: "VAT 0.00 3100.00" (both with pence, so a name
// ending in a number, "Bank 2 18400", is not mistaken for two columns).
const TYPED = new RegExp(String.raw`^(.*?)[\s;:]+(${AMOUNT})(?:[\s;:]+(${AMOUNT}))?\s*$`);

/**
 * Read one row into { name, signed, twoColumns } or null. signed is debit minus credit for two columns, or the
 * single amount as written (a minus sign or brackets kept).
 */
function readRow(row) {
  if (!row.includes('\t')) {
    const t = TYPED.exec(row);
    const two = t && t[3] !== undefined && MONEY_2DP.test(t[2]) && MONEY_2DP.test(t[3]);
    const name = t ? (two ? t[1] : t[1] + (t[3] !== undefined ? ` ${t[2]}` : '')) : null;
    const amount = t ? (t[3] !== undefined && !two ? t[3] : t[2]) : null;
    // Not typed when the "name" itself holds a comma and a number: "Bank, 18400.00, 0.00" is a CSV row.
    const looksTyped = t && !/,\s*[£(−-]?\d/.test(name) && !/,\s*$/.test(name);
    if (looksTyped) {
      const signed = two ? parsePence(t[2]) - parsePence(t[3]) : parsePence(amount);
      return { name: name.replace(/[;:\s]+$/, '').trim(), signed, twoColumns: two };
    }
    if (!row.includes(',')) return null;
  }
  const cells = (row.includes('\t') ? row.split('\t') : splitCsv(row)).map(c => c.trim());
  const at = cells.findIndex(c => c && parsePence(c) === null);
  if (at < 0) return null;
  const nums = cells.slice(at + 1).map(c => (c === '' ? 0 : parsePence(c))).filter(v => v !== null);
  if (!nums.length) return null;
  return { name: cells[at], signed: nums.length >= 2 ? nums[0] - nums[1] : nums[0], twoColumns: nums.length >= 2 };
}

/**
 * A name, then an amount, or debit and credit columns. Account codes before the name, header rows and zero
 * balances are skipped. Amounts come back positive; a balance on the unusual side for its suggested kind (an
 * overdrawn bank, a debt with a debit balance) loses its suggestion and goes to the owner instead of being flipped.
 */
export function parsePasted(text) {
  const out = [];
  out.skipped = 0;
  for (const raw of String(text ?? '').split(/\r?\n/)) {
    if (!raw.trim()) continue;
    // Trim spaces only: a trailing tab is an empty credit cell, and it tells debit-and-credit rows from single amounts.
    const row = raw.replace(/^ +| +$/g, '');
    const r = readRow(row);
    if (!r || !r.name || !r.signed) { out.skipped++; continue; }
    const s = suggestCategory(r.name);
    let { category, ask } = s;
    const side = category ? normalSide(CATEGORIES[category].treatment) : 0;
    // Single amounts: owners often type debts as positive numbers, so only a negative asset is unusual.
    // Debit and credit columns: either side can be unusual.
    const unusual = side !== 0 && Math.sign(r.signed) !== side && (r.twoColumns || r.signed < 0);
    if (unusual) {
      ask = side > 0
        ? 'This balance is the other way round (an overdrawn bank is money you owe, for example). Which kind of line is it?'
        : 'This balance is the other way round (money owed back to you, for example). Which kind of line is it?';
      category = null;
    }
    out.push({ name: r.name, amountPence: Math.abs(r.signed), category, ask, unusual });
  }
  return out;
}
