import { test } from 'node:test';
import assert from 'node:assert/strict';
import { computeZakat, marginFrom, stockValues, liabilityDeduction, entityCheck, splitByShare } from '../site/src/method.js';
import { HILLSIDE } from '../site/src/demo.js';

const margin = marginFrom({ salesPence: HILLSIDE.salesPence, cogsPence: HILLSIDE.cogsPence });

test('the demo shop has a gross margin of exactly 22%', () => {
  assert.deepEqual(margin, { num: 6_820_000, den: 31_000_000 });
  assert.equal(margin.num / margin.den, 0.22);
});

test("stock: NZF's figure adds the margin to cost; the retail figure divides by (1 − margin)", () => {
  assert.deepEqual(stockValues(4_200_000, margin), { nzf: 5_124_000, retail: 5_384_615 });
});

test('property bought to resell counts in full at the market value typed, with no margin added (p.4)', () => {
  const lines = [
    { name: 'Houses for sale', amountPence: 25_000_000, category: 'property_resale' },
    { name: 'Stock at cost', amountPence: 4_200_000, category: 'stock' },
  ];
  const r = computeZakat({ lines, margin });
  const house = r.rows.find(x => x.category === 'property_resale');
  assert.equal(house.counts, 25_000_000, 'the market value, not market value + 22%');
  assert.equal(house.countsRetail, 25_000_000, 'the safe-side figure is the same: no margin to divide by');
  assert.equal(house.page, '4');
  assert.equal(r.zakatable, 25_000_000 + 5_124_000, 'shop stock still gets its margin');
  assert.equal(r.zakatableRetail - r.zakatable, 5_384_615 - 5_124_000, 'only the shop stock has a safe-side extra');
});

test('liabilities: what comes off (the rule Bill writes)', () => {
  const need = { cannotPayBoth: true };
  const canPay = { cannotPayBoth: false };
  const dueNow = { amountPence: 1_180_000, interestPence: 0, due: 'now' };
  const vat = { amountPence: 310_000, interestPence: 0, due: 'within_12_months' };
  const loan = { amountPence: 480_000, interestPence: 60_000, due: 'within_12_months' };
  const rent = { amountPence: 150_000, interestPence: 0, due: 'never' };
  assert.equal(liabilityDeduction(dueNow, canPay), 1_180_000, 'debts due now always come off');
  assert.equal(liabilityDeduction(vat, canPay), 0, 'within 12 months: nothing comes off unless necessary');
  assert.equal(liabilityDeduction(vat, need), 310_000, 'within 12 months: comes off when zakat would stop payment');
  assert.equal(liabilityDeduction(loan, need), 420_000, 'only the non-interest part comes off');
  assert.equal(liabilityDeduction(rent, need), 0, "next month's rent never comes off");
});

test('Hillside Grocers, owner cannot pay both: £1,349.75', () => {
  const r = computeZakat({ lines: HILLSIDE.lines, margin, answers: { cannotPayBoth: true } });
  assert.equal(r.zakatable, 5_399_000);
  assert.equal(r.due, 134_975);
});

test('Hillside Grocers, owner could pay the debts anyway: £1,532.25', () => {
  const r = computeZakat({ lines: HILLSIDE.lines, margin, answers: { cannotPayBoth: false } });
  assert.equal(r.zakatable, 6_129_000);
  assert.equal(r.due, 153_225);
});

test('to be on the safe side, at full retail value: £1,414.90, £65.15 more', () => {
  const r = computeZakat({ lines: HILLSIDE.lines, margin, answers: { cannotPayBoth: true } });
  assert.equal(r.dueRetail, 141_490);
  assert.equal(r.extraForRetail, 6_515);
});

test('the margin is read from sales and cost-of-sales lines when not given', () => {
  const lines = [
    ...HILLSIDE.lines,
    { name: 'Sales', amountPence: HILLSIDE.salesPence, category: 'sales' },
    { name: 'Cost of sales', amountPence: HILLSIDE.cogsPence, category: 'cost_of_sales' },
  ];
  const r = computeZakat({ lines, answers: { cannotPayBoth: true } });
  assert.equal(r.due, 134_975);
});

test('every line carries its NZF page', () => {
  const r = computeZakat({ lines: HILLSIDE.lines, margin, answers: { cannotPayBoth: true } });
  for (const row of r.rows) assert.ok(row.page && row.page !== '-', row.name);
});

test('below the nisab the owner types, the 2.5% figure stays on show and is flagged', () => {
  // The nisab is checked against all the owner's zakatable wealth, so the business alone being under it is not a £0.
  const r = computeZakat({ lines: HILLSIDE.lines, margin, answers: { cannotPayBoth: true }, nisabPence: 6_000_000 });
  assert.equal(r.belowNisab, true);
  assert.equal(r.due, 134_975);
  assert.equal(r.dueRetail, 141_490);
});

test('damaged or dead stock counts in full at the value typed, with no margin added (p.4)', () => {
  const lines = [
    { name: 'Stock at cost', amountPence: 100_000, category: 'stock' },
    { name: 'Damaged stock', amountPence: 20_000, category: 'stock_as_is' },
  ];
  const r = computeZakat({ lines, margin, answers: {} });
  const row = r.rows.find(x => x.category === 'stock_as_is');
  assert.equal(row.counts, 20_000);
  assert.equal(row.countsRetail, 20_000);
  assert.equal(row.page, '4');
  assert.equal(r.zakatable, 122_000 + 20_000, 'only the ordinary stock gets the 22% margin');
});

test('the limited-company stop says the guide covers who pays for sole owners and partners only (p.8)', () => {
  assert.match(entityCheck('limited_company').reason, /says who pays only for sole owners and partners \(p\.8\)/);
});

test('a partnership splits the zakat by share (p.8)', () => {
  const r = computeZakat({
    lines: HILLSIDE.lines, margin, answers: { cannotPayBoth: true },
    partners: [{ name: 'A', sharePct: 60 }, { name: 'B', sharePct: 40 }],
  });
  assert.deepEqual(r.partners.map(p => p.due), [80_985, 53_990]);
});

test("partners' pennies always add up to the business total", () => {
  assert.deepEqual(splitByShare(134_975, [{ sharePct: 50 }, { sharePct: 50 }]).map(p => p.due), [67_488, 67_487]);
  const thirds = splitByShare(100, [{ sharePct: 33.33 }, { sharePct: 33.33 }, { sharePct: 33.34 }]).map(p => p.due);
  assert.equal(thirds.reduce((s, v) => s + v, 0), 100);
});

test('a limited company stops with a pointer, as the guide does not cover it', () => {
  assert.equal(entityCheck('sole_trader').ok, true);
  assert.equal(entityCheck('partnership').ok, true);
  assert.equal(entityCheck('limited_company').ok, false);
});

test('bad input is refused rather than guessed', () => {
  assert.throws(() => computeZakat({ lines: [{ name: 'X', amountPence: 100, category: 'nope' }] }), /Unknown category/);
  assert.throws(() => computeZakat({ lines: [{ name: 'X', amountPence: -5, category: 'cash' }] }), /positive amount/);
});
