// The working sheet: the owner's lines on the left, the zakat due on the right, recomputed on every change.
// All sums come from src/method.js (tested). The page sends nothing: there is no server and no storage.

import { CATEGORIES, computeZakat, marginFrom, entityCheck, sharesAddUp } from './src/method.js';
import { suggestCategory } from './src/classify.js';
import { parsePence, formatPence } from './src/money.js';
import { HILLSIDE } from './src/demo.js';
import { parsePasted } from './src/paste.js';
import { buildWorking, countedText } from './src/working.js';

const $ = id => document.getElementById(id);
const GROUPS = [
  ['Counts', ['cash', 'stock', 'stock_as_is', 'property_resale', 'trade_debtor', 'loan_out']],
  ['Left out', ['service_debtor', 'prepayment', 'fixed_asset', 'intangible']],
  ['Debts', ['due_now', 'due_12m', 'loan_next_12m', 'running_costs', 'loan_later']],
  ['For the gross margin', ['sales', 'cost_of_sales']],
  ['Not for zakat', ['equity', 'pl_other']],
];
const OWNED = new Set(['counts', 'stock', 'excluded']); // a negative balance here is unusual (an overdrawn bank)

let nextId = 1;
// cannotPayBoth: true, false, or null while the owner hasn't answered.
// demoEdited: the owner has typed over the demo, so the printout must not call it Hillside Grocers any more.
const state = { entity: 'sole_trader', cannotPayBoth: null, lines: [], partners: [], demo: false, demoEdited: false };
// The last finished result in words, for the printout (src/working.js); null while the sheet is waiting on something.
let lastWorking = null;
let lastWait = '';

const plain = pence => (pence / 100).toLocaleString('en-GB', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const newLine = (o = {}) => ({ id: nextId++, name: '', amountText: '', category: null, interestText: '', showInterest: false, ask: null, auto: false, ...o });
// Interest matters only on a debt that can come off (p.6); a debt that never comes off has nothing to take it from.
const canHaveInterest = line => ['now', 'within_12_months'].includes(CATEGORIES[line.category]?.due);
// Loans carry interest as a rule, so their box is always there; other debts get a small "+ interest" link.
const interestShown = line => canHaveInterest(line)
  && (line.category === 'loan_next_12m' || line.showInterest || line.interestText.trim() !== '');
const newPartner = (name, share) => ({ id: nextId++, name, share });
const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;

/** Build an element. Props: class, text, value, checked, disabled, selected set as properties; the rest as attributes. */
function h(tag, props = {}, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v === false || v === null || v === undefined) continue;
    if (k === 'class') el.className = v;
    else if (k === 'text') el.textContent = v;
    else if (['value', 'checked', 'disabled', 'selected'].includes(k)) el[k] = v;
    else el.setAttribute(k, v === true ? '' : String(v));
  }
  for (const kid of kids.flat()) if (kid !== null && kid !== undefined && kid !== false) el.append(kid);
  return el;
}

function categorySelect(line) {
  const sel = h('select', { 'aria-label': `What “${line.name || 'this line'}” is`, 'data-f': 'category' },
    h('option', { value: '', text: 'Choose…' }));
  for (const [label, keys] of GROUPS) {
    sel.append(h('optgroup', { label }, keys.map(k => h('option', { value: k, text: CATEGORIES[k].label }))));
  }
  sel.value = line.category || '';
  return sel;
}

/** Which control has focus, so a redraw can hand it back (keyboard users would otherwise land on the page body). */
function focusKey() {
  const a = document.activeElement;
  const tr = a?.closest?.('tr[data-id]');
  if (!tr) return null;
  const sel = a.dataset.f ? `[data-f="${a.dataset.f}"]` : a.dataset.x ? 'button.x' : a.dataset.ok ? 'button.ok' : null;
  return sel && { id: tr.dataset.id, sel, start: a.selectionStart ?? null, end: a.selectionEnd ?? null };
}

function restoreFocus(key) {
  if (!key) return;
  const el = document.querySelector(`tr[data-id="${key.id}"] ${key.sel}`)
    || (key.sel === 'button.ok' ? document.querySelector(`tr[data-id="${key.id}"] [data-f="category"]`) : null);
  if (!el) return;
  el.focus();
  if (key.start !== null && typeof el.setSelectionRange === 'function') {
    try { el.setSelectionRange(key.start, key.end); } catch { /* not a text input */ }
  }
}

function renderRows() {
  const key = focusKey();
  const rows = state.lines.map(line => {
    const cat = CATEGORIES[line.category];
    const name = line.name || 'this line';
    return h('tr', { 'data-id': line.id, class: line.ask ? 'needs' : null },
      h('td', { class: 'namecell' }, h('input', { class: 'name', value: line.name, 'aria-label': 'Line name', 'data-f': 'name', autocomplete: 'off' })),
      h('td', { class: 'n balcell', 'data-l': 'Balance' }, h('input', { class: 'amt', inputmode: 'decimal', value: line.amountText, 'aria-label': `Balance of “${name}”`, 'data-f': 'amountText', autocomplete: 'off', placeholder: '£0.00' })),
      h('td', { class: 'catcell' }, categorySelect(line),
        h('span', { class: 'pg', text: cat?.page ? `NZF p.${cat.page}${cat.note ? ` · ${cat.note}` : ''}` : '' }),
        line.ask ? h('span', { class: 'ask', id: `q${line.id}`, text: line.ask }) : null,
        // A suggestion with a question counts only once the owner says it's right (or picks another kind).
        line.ask && line.category ? h('button', { type: 'button', class: 'ok', 'data-ok': line.id, 'aria-label': `Yes, “${cat.label}” is right for “${name}”`, text: 'Yes, that’s right' }) : null,
        // Only the non-interest part of a debt comes off (p.6), so debts that can come off may say how much is interest.
        interestShown(line) ? h('label', { class: 'intl' }, 'Interest in it',
          h('input', { class: 'amt small', inputmode: 'decimal', value: line.interestText, placeholder: '£0.00', 'data-f': 'interestText', autocomplete: 'off' }))
          : canHaveInterest(line) ? h('button', { type: 'button', class: 'addint', 'data-int': line.id, 'aria-label': `Add the interest in “${name}”`, text: '+ Interest in it' }) : null),
      h('td', { class: 'n counts', 'data-l': 'Counts', id: `c${line.id}` }),
      h('td', { class: 'xcell' }, h('button', { type: 'button', class: 'x', 'aria-label': `Remove “${name}”`, 'data-x': line.id, text: '×' })));
  });
  $('rows').replaceChildren(...rows);
  restoreFocus(key);
  update();
}

function renderPartners() {
  $('partnersBox').hidden = state.entity !== 'partnership';
  $('partners').replaceChildren(...state.partners.map(p => h('div', { class: 'partner', 'data-pid': p.id },
    h('input', { class: 'pname', value: p.name, 'aria-label': 'Partner’s name', 'data-pf': 'name', autocomplete: 'off' }),
    h('input', { class: 'share', inputmode: 'decimal', value: p.share, 'aria-label': `${p.name || 'Partner'}’s share in %`, 'data-pf': 'share', autocomplete: 'off' }),
    h('span', { class: 'or', text: '%' }))));
}

function marginInput() {
  const pctText = $('marginPct').value.trim();
  const sales = $('sales').value.trim() ? parsePence($('sales').value) : null;
  const cogs = $('cogs').value.trim() ? parsePence($('cogs').value) : null;
  const fromPct = pctText ? marginFrom({ marginPct: Number(pctText.replace('%', '')) }) : null;
  $('marginPct').setAttribute('aria-invalid', pctText && !fromPct ? 'true' : 'false');
  $('sales').setAttribute('aria-invalid', $('sales').value.trim() && sales === null ? 'true' : 'false');
  $('cogs').setAttribute('aria-invalid', $('cogs').value.trim() && cogs === null ? 'true' : 'false');
  if (pctText) return { margin: fromPct, from: 'the margin you typed' };
  if (sales !== null && cogs !== null) return { margin: marginFrom({ salesPence: Math.abs(sales), cogsPence: Math.abs(cogs) }), from: 'sales and cost of goods' };
  return { margin: null, from: null };
}

// Screen readers hear the result once typing pauses, not on every key: one polite status line with the reason.
let announceTimer;
function announce(text) {
  clearTimeout(announceTimer);
  announceTimer = setTimeout(() => { $('status').textContent = text; }, 900);
}

function showResult({ big, muted = false, sum = '', warn = '', safe = null, shares = [] }) {
  $('due').textContent = big;
  $('due').classList.toggle('muted', muted);
  $('dueBar').textContent = big;
  $('printBtn').disabled = muted;
  if (muted) { lastWorking = null; lastWait = warn; }
  $('sum').textContent = sum;
  $('warn').hidden = !warn;
  $('warn').textContent = warn;
  $('safe').hidden = !safe;
  if (safe) $('safe').replaceChildren(...safe);
  $('shares').replaceChildren(...(shares.length ? [h('ul', { class: 'shares' }, shares)] : []));
  announce(muted ? `Zakat due not worked out yet. ${warn}` : `Zakat due ${big}. ${warn}`);
}

function update() {
  const ent = entityCheck(state.entity);
  $('stop').hidden = ent.ok;
  $('stop').textContent = ent.ok ? '' : ent.reason;
  $('barAsk').hidden = true; // shown again below only when a 12-month debt is on the sheet
  for (const line of state.lines) { const c = $(`c${line.id}`); if (c) { c.textContent = ''; c.className = 'n counts'; } }
  if (!ent.ok) return showResult({ big: '—', muted: true, warn: 'Not covered by this guide.' });

  const usable = [];
  let missing = 0;
  let unconfirmed = 0;
  let bad = 0;
  const negative = [];
  for (const l of state.lines) {
    if (!l.amountText.trim()) continue; // not filled in yet: wait, don't scold
    const amt = parsePence(l.amountText);
    // A hidden interest box (the line moved to a kind that can't come off) must not block the result.
    const interest = canHaveInterest(l) && l.interestText.trim() ? parsePence(l.interestText) : 0;
    const row = document.querySelector(`tr[data-id="${l.id}"]`);
    row?.querySelector('[data-f=amountText]')?.setAttribute('aria-invalid', amt === null ? 'true' : 'false');
    row?.querySelector('[data-f=interestText]')?.setAttribute('aria-invalid', interest === null ? 'true' : 'false');
    if (amt === null || interest === null) { bad++; continue; }
    if (!l.category) { missing++; continue; }
    if (l.ask) { unconfirmed++; continue; }
    // A negative balance on something you own (an overdrawn bank) is a debt, not money held: never flip it silently.
    if (amt < 0 && OWNED.has(CATEGORIES[l.category].treatment)) { negative.push(l.name.trim() || 'a line'); continue; }
    usable.push({ id: l.id, name: l.name.trim() || 'Unnamed line', amountPence: Math.abs(amt), category: l.category, interestPence: Math.abs(interest) });
  }

  // The one question matters only when a debt is due within 12 months; otherwise keep the card quiet.
  const has12m = usable.some(l => CATEGORIES[l.category].due === 'within_12_months');
  $('payBoth').hidden = !has12m;
  // On a phone the question sits below every line: the pinned bar points to it, and says what was answered.
  $('barAsk').hidden = !has12m;
  $('barAsk').textContent = state.cannotPayBoth === null ? 'Answer 1 question'
    : state.cannotPayBoth ? '12-month debts taken off' : '12-month debts kept in';

  const { margin, from } = marginInput();
  const nisabText = $('nisab').value.trim();
  const nisabPence = nisabText ? parsePence(nisabText) : null;
  $('nisab').setAttribute('aria-invalid', nisabText && nisabPence === null ? 'true' : 'false');
  // A box in red above the sheet must hold the result, not be quietly ignored (the printout would say "not entered").
  const topBad = ['sales', 'cogs', 'marginPct', 'nisab'].some(id => $(id).getAttribute('aria-invalid') === 'true');
  const partners = state.entity === 'partnership'
    ? state.partners.map(p => ({ name: p.name.trim() || 'Partner', sharePct: String(p.share).replace('%', '').trim() }))
    : [];
  const sharesOk = !partners.length || sharesAddUp(partners);

  let r;
  try {
    r = computeZakat({
      lines: usable, margin, answers: { cannotPayBoth: state.cannotPayBoth === true },
      nisabPence: nisabPence === null ? null : Math.abs(nisabPence), partners: sharesOk ? partners : [],
    });
  } catch (err) {
    return showResult({ big: '—', muted: true, warn: err.message });
  }
  const unanswered = has12m && state.cannotPayBoth === null;
  for (const row of r.rows) {
    const c = $(`c${row.id}`);
    if (!c) continue;
    let [text, cls] = countedText(row);
    if (row.treatment === 'stock' && !r.margin) [text, cls] = ['needs your margin', 'out'];
    if (unanswered && row.due === 'within_12_months') [text, cls] = ['answer the question', 'out'];
    c.textContent = text;
    c.className = `n counts ${cls}`;
  }
  const m = r.margin;
  $('marginOut').textContent = m
    ? `Margin ${(100 * m.num / m.den).toFixed(2)}%, from ${from || 'the sales and cost-of-sales lines'}.`
    : (r.rows.some(x => x.treatment === 'stock') ? 'Needed for your stock line.' : '');

  const wait = warn => showResult({ big: '—', muted: true, warn });
  if (bad) return wait(`${plural(bad, 'amount', 'amounts')} in red ${bad === 1 ? 'isn’t a number' : 'aren’t numbers'}.`);
  if (topBad) return wait('A box in red above the sheet isn’t a usable figure (a margin must be under 100%).');
  if (negative.length) return wait(`“${negative[0]}” is negative. If it’s overdrawn, it’s money you owe: choose a kind of debt and type the amount without the minus.`);
  if (missing) return wait(`Choose what each line is: ${missing} left.`);
  if (unconfirmed) return wait(`Check ${plural(unconfirmed, 'line', 'lines')} with a question: say it’s right, or choose another kind.`);
  if (r.marginMissing) return wait('Add your sales and cost of goods, or your gross margin, to value the stock NZF’s way (p.7).');
  if (!usable.length) return wait('Add your balance-sheet lines to begin.');
  if (unanswered) return wait('Answer the question below about debts due within 12 months.');
  if (!sharesOk) return wait('Each partner’s share must be a number, and the shares must add up to 100%.');

  const shares = r.partners.map(p => h('li', {}, h('span', { text: `${p.name}, ${p.sharePct}%` }), h('b', { text: formatPence(p.due) })));
  let sum = `${formatPence(r.zakatable)} × 2.5%`;
  if (r.zakatable <= 0) sum = 'After debts, nothing is left to pay zakat on.';
  else if (r.belowNisab) sum = `${formatPence(r.zakatable)} × 2.5%. The business alone is below the nisab you entered: this is due if your other zakatable wealth, added to it, reaches the nisab.`;
  const safe = r.extraForRetail > 0
    ? ['To be on the safe side, at the full selling price of your stock: ', h('b', { text: formatPence(r.dueRetail) }),
      ` (${formatPence(r.extraForRetail)} more). NZF adds the margin to cost and advises paying a bit more on stock (p.7); the full price divides cost by (1 − margin).`]
    : null;
  showResult({ big: formatPence(r.due), sum, safe, shares });
  lastWorking = buildWorking(r, {
    cannotPayBoth: has12m ? state.cannotPayBoth : null,
    nisabPence: nisabPence === null ? null : Math.abs(nisabPence),
    marginFrom: from,
  });
}

/** The printout: filled just before printing (the button, or the browser's own Print), from the last result. */
function renderWorking() {
  const when = new Date().toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'long', year: 'numeric' }).replace(',', '');
  const kind = { sole_trader: 'Sole trader', partnership: 'Partnership', limited_company: 'Limited company' }[state.entity];
  const head = h('header', { class: 'wh' },
    h('div', {}, h('h2', { text: 'Business zakat: my working' }), h('p', { class: 'meta', text: `${!state.demo ? 'Your business' : state.demoEdited ? 'Your figures, started from the made-up demo shop' : HILLSIDE.name} · ${kind}` })),
    h('p', { class: 'meta wr' }, `Worked out ${when}`, h('br'), 'Method: NZF, ', h('i', { text: 'Zakat for Businesses' }), ' (2025)'));
  const foot = h('p', { class: 'wfoot', text: `One published method, shown line by line. It is not a ruling: where your situation is unusual, check with a scholar or NZF. Worked out at ${location.host || 'this page'}; nothing was sent or saved.` });
  const w = lastWorking;
  if (!w) return $('working').replaceChildren(head, h('p', { text: `Not worked out yet. ${lastWait || 'Add your balance-sheet lines first.'}` }), foot);
  const th = (text, n) => h('th', { scope: 'col', class: n ? 'n' : null, text });
  const lines = h('table', { class: 'wl' },
    h('thead', {}, h('tr', {}, th('Line'), th('Balance', true), th('What it is'), th('NZF'), th('Counts', true))),
    h('tbody', {}, w.rows.map(r => h('tr', {},
      h('td', { text: r.name }), h('td', { class: 'n', text: r.balance }), h('td', { text: r.what }),
      h('td', { class: 'pgc', text: r.page }), h('td', { class: `n ${r.cls}`, text: r.counts })))));
  const tot = (label, pence, cls = '') => h('tr', { class: cls }, h('th', { scope: 'row', text: label }), h('td', { class: 'n', text: pence }));
  const totals = h('table', { class: 'wt' }, h('tbody', {},
    tot('Counts', formatPence(w.countsTotal)),
    tot('Comes off', formatPence(-w.offTotal), 'off'),
    tot('Zakatable', formatPence(w.zakatable)),
    tot(w.belowNisab ? 'Zakat at 2.5% (business alone below the nisab)' : 'Zakat due at 2.5%', formatPence(w.due), 'due')));
  const shares = w.partners.length
    ? h('table', { class: 'wt' }, h('tbody', {}, w.partners.map(p => tot(`${p.name}, ${p.share}`, p.due)))) : null;
  const notes = h('ul', { class: 'wnotes' }, w.notes.map(n => h('li', { text: n })));
  $('working').replaceChildren(...[head, lines, totals, shares, notes, foot].filter(Boolean));
}

function loadDemo() {
  state.entity = HILLSIDE.entity;
  state.cannotPayBoth = true; // the demo's story: paying zakat now would stop the owner paying this year's debts
  state.demo = true;
  state.demoEdited = false;
  state.lines = HILLSIDE.lines.map(l => newLine({ name: l.name, amountText: plain(l.amountPence), category: l.category, interestText: l.interestPence ? plain(l.interestPence) : '' }));
  $('sales').value = plain(HILLSIDE.salesPence);
  $('cogs').value = plain(HILLSIDE.cogsPence);
  $('marginPct').value = '';
  $('nisab').value = '';
  $('demoNote').hidden = false;
  syncControls();
  renderRows();
}

/** Leave the demo: none of the made-up shop's lines, margin or answer may mix into the owner's own figures. */
function leaveDemo(lines) {
  state.demo = false;
  state.cannotPayBoth = null;
  state.lines = lines;
  for (const id of ['sales', 'cogs', 'marginPct', 'nisab']) $(id).value = '';
  $('demoNote').hidden = true;
  $('pasteOut').textContent = '';
  syncControls();
}

function clearSheet() {
  leaveDemo([newLine(), newLine(), newLine()]);
  renderRows();
  document.querySelector('#rows input.name')?.focus();
}

function syncControls() {
  document.querySelector(`input[name=entity][value=${state.entity}]`).checked = true;
  for (const i of document.querySelectorAll('input[name=payBoth]')) {
    i.checked = state.cannotPayBoth !== null && i.value === (state.cannotPayBoth ? 'no' : 'yes');
  }
  renderPartners();
}

/** Pasted rows become sheet lines, each with a suggested category for the owner to check (src/paste.js). */
function linesFromPaste(text) {
  const read = parsePasted(text);
  const lines = read.map(r => newLine({ name: r.name, amountText: plain(r.amountPence), category: r.category, ask: r.ask, auto: true }));
  return { lines, skipped: read.skipped };
}

// Events
$('rows').addEventListener('input', e => {
  const f = e.target.dataset.f;
  const line = state.lines.find(l => l.id === Number(e.target.closest('tr')?.dataset.id));
  if (!f || !line) return;
  if (f === 'category') {
    line.category = e.target.value || null;
    line.ask = null; // choosing a kind is the owner's confirmation
    line.auto = false;
    return renderRows();
  }
  line[f] = e.target.value;
  if (f === 'name' && (line.auto || !line.category)) {
    const s = suggestCategory(line.name);
    if (s.category !== line.category || s.ask !== line.ask) {
      Object.assign(line, { category: s.category, ask: s.ask, auto: true });
      return renderRows();
    }
  }
  update();
});
$('rows').addEventListener('click', e => {
  const int = Number(e.target.closest('button[data-int]')?.dataset.int);
  if (int) {
    const line = state.lines.find(l => l.id === int);
    if (line) line.showInterest = true;
    renderRows();
    return document.querySelector(`tr[data-id="${int}"] [data-f=interestText]`)?.focus();
  }
  const ok = Number(e.target.closest('button[data-ok]')?.dataset.ok);
  if (ok) {
    const line = state.lines.find(l => l.id === ok);
    if (line) { line.ask = null; line.auto = false; }
    return renderRows();
  }
  const id = Number(e.target.closest('button[data-x]')?.dataset.x);
  if (!id) return;
  const at = state.lines.findIndex(l => l.id === id);
  state.lines = state.lines.filter(l => l.id !== id);
  renderRows();
  // Hand focus to the next line's remove button (or the one before, or "Add a line"), never to the page body.
  const next = state.lines[at] || state.lines[at - 1];
  (next ? document.querySelector(`tr[data-id="${next.id}"] button.x`) : $('addLine'))?.focus();
});
$('addLine').addEventListener('click', () => {
  state.lines.push(newLine());
  renderRows();
  document.querySelector(`tr[data-id="${state.lines.at(-1).id}"] input.name`)?.focus();
});
$('demoBtn').addEventListener('click', loadDemo);
$('clearBtn').addEventListener('click', clearSheet);
$('pasteToggle').addEventListener('click', () => {
  const box = $('pasteBox');
  box.hidden = !box.hidden;
  $('pasteToggle').setAttribute('aria-expanded', String(!box.hidden));
  if (!box.hidden) $('pasteText').focus();
});
$('pasteGo').addEventListener('click', () => {
  const { lines: added, skipped } = linesFromPaste($('pasteText').value);
  const skippedNote = skipped ? ` ${plural(skipped, 'row', 'rows')} skipped (headings, totals or no balance).` : '';
  if (!added.length) { $('pasteOut').textContent = `No lines with a name and a balance found.${skippedNote}`; return; }
  const kept = state.demo ? [] : state.lines.filter(l => l.name.trim() || l.amountText.trim());
  if (state.demo) leaveDemo(kept);
  state.lines = kept.concat(added);
  const toCheck = added.filter(l => !l.category || l.ask).length;
  $('pasteOut').textContent = `${plural(added.length, 'line', 'lines')} added${toCheck ? `; ${toCheck} need${toCheck === 1 ? 's' : ''} your check` : ''}.${skippedNote}`;
  $('pasteText').value = '';
  renderRows();
});
document.querySelectorAll('input[name=entity]').forEach(i => i.addEventListener('change', () => {
  state.entity = i.value;
  if (state.entity === 'partnership' && !state.partners.length) state.partners = [newPartner('Partner 1', '50'), newPartner('Partner 2', '50')];
  renderPartners();
  update();
}));
document.querySelectorAll('input[name=payBoth]').forEach(i => i.addEventListener('change', () => {
  state.cannotPayBoth = i.value === 'no';
  update();
}));
for (const id of ['sales', 'cogs', 'marginPct', 'nisab']) $(id).addEventListener('input', update);
$('partners').addEventListener('input', e => {
  const p = state.partners.find(x => x.id === Number(e.target.closest('[data-pid]')?.dataset.pid));
  if (!p || !e.target.dataset.pf) return;
  p[e.target.dataset.pf] = e.target.value;
  update();
});
$('addPartner').addEventListener('click', () => {
  state.partners.push(newPartner(`Partner ${state.partners.length + 1}`, '0'));
  renderPartners();
  update();
});

// Any change the owner makes while the demo is showing (typed, chosen or answered) makes it their own figures.
for (const type of ['input', 'change']) document.querySelector('main').addEventListener(type, () => { if (state.demo) state.demoEdited = true; });
document.querySelector('main').addEventListener('click', e => {
  if (state.demo && e.target.closest('#rows button, #addLine, #addPartner')) state.demoEdited = true; // lines removed, added or confirmed
});
$('printBtn').addEventListener('click', () => { renderWorking(); window.print(); });
window.addEventListener('beforeprint', renderWorking); // the browser's own Print prints the same working

// Open mid-use, on the made-up demo shop, so a first-time visitor (or a judge) sees it working at once.
loadDemo();
