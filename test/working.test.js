// The printed working must agree with the screen to the penny, and say in words why each line counted.
// Figures for the demo shop worked out by hand (see method.test.js for the stock and debt rules).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { computeZakat, marginFrom } from '../site/src/method.js';
import { buildWorking, countedText } from '../site/src/working.js';
import { HILLSIDE } from '../site/src/demo.js';

const margin = marginFrom({ salesPence: HILLSIDE.salesPence, cogsPence: HILLSIDE.cogsPence });
const run = (cannotPayBoth, extra = {}) => {
  const r = computeZakat({ lines: HILLSIDE.lines, margin, answers: { cannotPayBoth }, ...extra });
  return buildWorking(r, { cannotPayBoth, nisabPence: extra.nisabPence ?? null, marginFrom: 'sales and cost of goods' });
};

test('demo, owner cannot pay both: totals add up to £1,349.75', () => {
  const w = run(true);
  assert.equal(w.countsTotal, 7_309_000, 'stock £51,240 + bank £18,400 + till £1,150 + café £2,300');
  assert.equal(w.offTotal, 1_910_000, 'suppliers £11,800 + VAT £3,100 + loan £4,200');
  assert.equal(w.zakatable, 5_399_000);
  assert.equal(w.countsTotal - w.offTotal, w.zakatable, 'counts less comes off is the zakatable amount');
  assert.equal(w.due, 134_975);
});

test('property to resell is printed as the market value typed, at page 4', () => {
  const r = computeZakat({ lines: [{ name: 'Development land', amountPence: 9_000_000, category: 'property_resale' }], margin: null });
  const w = buildWorking(r, { cannotPayBoth: null, nisabPence: null, marginFrom: null });
  assert.equal(w.rows[0].what, 'Property to resell, at the market value you typed');
  assert.equal(w.rows[0].page, 'p.4');
  assert.equal(w.rows[0].counts, '£90,000.00');
  assert.equal(w.due, 225_000);
  assert.doesNotMatch(w.notes.join(' '), /Gross margin/, 'property to resell needs no margin');
});

test('every line is printed, in order, with its page and what it counted for', () => {
  const w = run(true);
  assert.deepEqual(w.rows.map(r => r.name), HILLSIDE.lines.map(l => l.name));
  const by = name => w.rows.find(r => r.name === name);
  assert.match(by('Stock at cost').what, /NZF’s way: cost \+ 22\.00% gross margin/);
  assert.doesNotMatch(by('Stock at cost').what, /selling price/, 'cost + margin is NZF’s figure, not the selling price');
  assert.equal(by('Stock at cost').counts, '£51,240.00');
  assert.equal(by('Stock at cost').page, 'p.4, 7');
  assert.equal(by('Van and shop fittings').counts, 'left out');
  assert.match(by('Bank loan, next 12 months').what, /less £600\.00 interest/);
  assert.equal(by('Bank loan, next 12 months').counts, '−£4,200.00');
  assert.equal(by('Bank loan, next 12 months').cls, 'off');
});

test("the owner's answer, the safe side and the nisab are printed as notes", () => {
  const w = run(true);
  const notes = w.notes.join(' ');
  assert.match(notes, /No, zakat would stop me/);
  assert.match(notes, /£1,414\.90 \(£65\.15 more\)/, 'safe side: stock at cost ÷ (1 − margin)');
  assert.match(notes, /Nisab: not entered/);
  assert.match(notes, /Gross margin 22\.00%, from sales and cost of goods/);
});

test('owner can pay both: the 12-month debts stay, £1,532.25', () => {
  const w = run(false);
  assert.equal(w.due, 153_225);
  assert.equal(w.offTotal, 1_180_000, 'only the debt due now comes off');
  assert.equal(w.rows.find(r => r.name === 'VAT due next month').counts, 'not taken off (you can pay it)');
  assert.match(w.notes.join(' '), /Yes\. So they did not come off/);
});

test('below the nisab the printout keeps the 2.5% figure and says when it is due', () => {
  const w = run(true, { nisabPence: 6_000_000 });
  assert.equal(w.due, 134_975);
  assert.equal(w.belowNisab, true);
  assert.match(w.notes.join(' '), /Nisab you entered: £60,000\.00\. The business alone is below it/);
  assert.match(w.notes.join(' '), /other zakatable wealth/);
});

test('every printout carries the zakat-anniversary condition (p.7)', () => {
  assert.match(run(true).notes[0], /zakat anniversary.*obvious changes.*\(p\.7\)/);
});

test('partners print with their share, and the shares add up to the total', () => {
  const r = computeZakat({ lines: HILLSIDE.lines, margin, answers: { cannotPayBoth: true },
    partners: [{ name: 'Amina', sharePct: '50' }, { name: 'Yusuf', sharePct: '50' }] });
  const w = buildWorking(r, { cannotPayBoth: true, nisabPence: null, marginFrom: 'sales and cost of goods' });
  assert.deepEqual(w.partners.map(p => [p.name, p.share, p.due]), [['Amina', '50%', '£674.88'], ['Yusuf', '50%', '£674.87']]);
});

test('no 12-month debts: no question note; margin lines and ignored lines still print', () => {
  const lines = [
    { name: 'Bank', amountPence: 100_000, category: 'cash' },
    { name: 'Drawings', amountPence: 50_000, category: 'equity' },
    { name: 'Sales', amountPence: 400_000, category: 'sales' },
  ];
  const r = computeZakat({ lines, margin: null, answers: {} });
  const w = buildWorking(r, { cannotPayBoth: null, nisabPence: null, marginFrom: null });
  assert.equal(w.rows.length, 3);
  assert.equal(w.rows[1].counts, 'not for zakat');
  assert.equal(w.rows[1].page, '');
  assert.equal(w.rows[2].counts, 'for the margin');
  assert.doesNotMatch(w.notes.join(' '), /12 months/);
  assert.doesNotMatch(w.notes.join(' '), /Gross margin/, 'no stock, so no margin note');
});

test('a debt that is all interest takes nothing off, and says so (not "you can pay it")', () => {
  const lines = [
    { name: 'Bank', amountPence: 1_000_000, category: 'cash' },
    { name: 'Interest accrued', amountPence: 50_000, interestPence: 50_000, category: 'due_12m' },
    { name: 'Overdue card', amountPence: 50_000, interestPence: 60_000, category: 'due_now' },
  ];
  const r = computeZakat({ lines, margin: null, answers: { cannotPayBoth: true } });
  const w = buildWorking(r, { cannotPayBoth: true, nisabPence: null, marginFrom: null });
  const by = name => w.rows.find(x => x.name === name);
  assert.equal(by('Interest accrued').counts, '£0.00 (all interest)');
  assert.match(by('Interest accrued').what, /less £500\.00 interest/);
  assert.equal(by('Overdue card').counts, '£0.00 (all interest)');
  assert.match(by('Overdue card').what, /less £600\.00 interest/);
  assert.equal(w.due, 25_000, 'nothing comes off: 2.5% of £10,000');
  // When the owner CAN pay both, the 12-month debt isn't deductible, so the old wording is right.
  const r2 = computeZakat({ lines, margin: null, answers: { cannotPayBoth: false } });
  const w2 = buildWorking(r2, { cannotPayBoth: false, nisabPence: null, marginFrom: null });
  assert.equal(w2.rows[1].counts, 'not taken off (you can pay it)');
  assert.doesNotMatch(w2.rows[1].what, /interest/);
});

test('nothing left after debts, and a total exactly at the nisab, are worded right', () => {
  const lines = [
    { name: 'Bank', amountPence: 100_000, category: 'cash' },
    { name: 'Suppliers', amountPence: 300_000, category: 'due_now' },
  ];
  const r = computeZakat({ lines, margin: null, answers: {} });
  const w = buildWorking(r, { cannotPayBoth: null, nisabPence: null, marginFrom: null });
  assert.equal(w.due, 0);
  assert.match(w.notes.join(' '), /After debts, nothing is left to pay zakat on/);
  const at = computeZakat({ lines: [lines[0]], margin: null, answers: {}, nisabPence: 100_000 });
  const wAt = buildWorking(at, { cannotPayBoth: null, nisabPence: 100_000, marginFrom: null });
  assert.equal(wAt.due, 2_500, 'at the nisab, zakat is due');
  assert.match(wAt.notes.join(' '), /at or above it/);
});

test('countedText matches what the screen shows for each kind of line', () => {
  assert.deepEqual(countedText({ treatment: 'counts', counts: 115_000 }), ['£1,150.00', '']);
  assert.deepEqual(countedText({ treatment: 'excluded', counts: 0 }), ['left out', 'out']);
  assert.deepEqual(countedText({ treatment: 'liability', due: 'never', counts: 0 }), ['never comes off', 'out']);
  assert.deepEqual(countedText({ treatment: 'liability', due: 'now', counts: -50_000 }), ['−£500.00', 'off']);
  assert.deepEqual(countedText({ treatment: 'liability', due: 'now', counts: 0 }), ['£0.00', 'out']);
});
