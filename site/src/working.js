// The owner's working, in words: what each line counted for and why, then the totals, the owner's answer and the
// notes an accountant or a scholar would ask about. The screen and the printout both read from here, so they can't
// disagree. Built from computeZakat()'s result (src/method.js); nothing here does any zakat arithmetic of its own
// beyond adding up the rows it is given.

import { formatPence } from './money.js';

/** What a line counted for, as the screen and the printout show it: [text, css class]. */
export function countedText(row) {
  if (row.treatment === 'excluded') return ['left out', 'out'];
  if (row.treatment === 'margin') return ['for the margin', 'out'];
  if (row.treatment === 'ignored') return ['not for zakat', 'out'];
  if (row.treatment === 'liability') {
    if (row.counts < 0) return [formatPence(row.counts), 'off'];
    // A debt that may come off but is all interest takes nothing off: say why, not "you can pay it".
    if (row.deductible) return [row.interestPence > 0 ? '£0.00 (all interest)' : formatPence(0), 'out'];
    if (row.due === 'never') return ['never comes off', 'out'];
    if (row.due === 'within_12_months') return ['not taken off (you can pay it)', 'out'];
    return [formatPence(0), 'out'];
  }
  return [formatPence(row.counts), ''];
}

const pct = margin => (100 * margin.num / margin.den).toFixed(2);

function whatText(row, margin) {
  if (row.treatment === 'stock' && margin) return `${row.label}, at selling price: cost + ${pct(margin)}% margin`;
  if (row.category === 'property_resale') return `${row.label}, at the market value you typed`;
  if (row.treatment === 'liability' && row.deductible && row.interestPence > 0) {
    return `${row.label}, less ${formatPence(row.interestPence)} interest`;
  }
  return row.label;
}

/**
 * The printable record.
 *   r              computeZakat()'s result
 *   cannotPayBoth  the owner's answer to the 12-month question: true, false, or null if not asked
 *   nisabPence     the nisab the owner typed, or null
 *   marginFrom     where the margin came from, in words ('sales and cost of goods'), or null
 */
export function buildWorking(r, { cannotPayBoth = null, nisabPence = null, marginFrom = null } = {}) {
  const rows = r.rows.map(row => {
    const [counts, cls] = countedText(row);
    return { name: row.name, balance: formatPence(row.amountPence), what: whatText(row, r.margin), page: row.page ? `p.${row.page}` : '', counts, cls };
  });
  const countsTotal = r.rows.reduce((s, row) => s + Math.max(0, row.counts), 0);
  const offTotal = r.rows.reduce((s, row) => s + Math.max(0, -row.counts), 0);

  const notes = [];
  if (r.margin && r.rows.some(row => row.treatment === 'stock')) {
    notes.push(`Gross margin ${pct(r.margin)}%, from ${marginFrom || 'the sales and cost-of-sales lines'} (p.7).`);
  }
  if (r.rows.some(row => row.due === 'within_12_months')) {
    notes.push(`Could you pay your debts due in the next 12 months and your zakat? ${cannotPayBoth
      ? 'No, zakat would stop me. So they came off (p.6).'
      : 'Yes. So they did not come off (p.6).'}`);
  }
  if (r.zakatable <= 0) notes.push('After debts, nothing is left to pay zakat on.');
  if (r.extraForRetail > 0 && !r.belowNisab) {
    notes.push(`To be on the safe side, at the full selling price of the stock: ${formatPence(r.dueRetail)} (${formatPence(r.extraForRetail)} more).`);
  }
  if (nisabPence === null) notes.push('Nisab: not entered. Check NZF’s figure for the day you pay.');
  else if (r.belowNisab) notes.push(`Nisab you entered: ${formatPence(nisabPence)}. The zakatable amount is below it, so no zakat is due on the business alone; add it to your other wealth to check.`);
  else notes.push(`Nisab you entered: ${formatPence(nisabPence)}. The zakatable amount is at or above it.`);

  return {
    rows,
    countsTotal,
    offTotal,
    zakatable: r.zakatable,
    due: r.due,
    belowNisab: r.belowNisab,
    partners: r.partners.map(p => ({ name: p.name, share: `${p.sharePct}%`, due: formatPence(p.due) })),
    notes,
  };
}
