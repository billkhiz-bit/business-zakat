// Cases found in the code review of 8 Dec 2026: each one gave a wrong figure or a wrong suggestion before the fix.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { suggestCategory } from '../site/src/classify.js';
import { parsePasted } from '../site/src/paste.js';
import { marginFrom, sharesAddUp, splitByShare } from '../site/src/method.js';

test('money the business lent is an asset, not a debt', () => {
  assert.equal(suggestCategory('Loan to Ahmed').category, 'loan_out');
  assert.equal(suggestCategory('Loans receivable').category, 'loan_out');
});

test('fees and charges are expenses, never cash', () => {
  for (const name of ['Bank charges', 'PayPal fees', 'Stripe fees', 'Wages', 'Depreciation']) {
    assert.equal(suggestCategory(name).category, 'pl_other', name);
  }
});

test('opening and closing stock are left out unless the owner says otherwise, so stock is not counted twice', () => {
  for (const name of ['Opening stock', 'Closing stock']) {
    const s = suggestCategory(name);
    assert.equal(s.category, 'pl_other', name);
    assert.equal(s.sure, false, name);
  }
});

test('a VAT refund owed to the business goes to the owner, not to debts', () => {
  const s = suggestCategory('VAT recoverable');
  assert.equal(s.category, null);
  assert.ok(s.ask);
});

test('an overdrawn bank in a trial balance is not counted as money held', () => {
  const [r] = parsePasted('1200\tBank current account\t\t2500.00');
  assert.equal(r.category, null);
  assert.equal(r.unusual, true);
  assert.equal(r.amountPence, 250_000);
});

test('a debt with a debit balance goes to the owner', () => {
  const [r] = parsePasted('2201\tVAT\t500.00\t');
  assert.equal(r.category, null);
  assert.equal(r.unusual, true);
});

test('a negative single amount on an asset goes to the owner; a positive debt typed by hand is fine', () => {
  assert.equal(parsePasted('Bank\t-2,500')[0].category, null);
  assert.equal(parsePasted('VAT\t3100')[0].category, 'due_12m');
  assert.equal(parsePasted('VAT\t-3100')[0].category, 'due_12m');
});

test('rows typed with debit and credit columns', () => {
  assert.deepEqual(parsePasted('VAT 0.00 3100.00').map(r => [r.name, r.amountPence, r.category]), [['VAT', 310_000, 'due_12m']]);
  assert.deepEqual(parsePasted('Bank 18400.00 0.00').map(r => [r.name, r.amountPence]), [['Bank', 1_840_000]]);
  assert.deepEqual(parsePasted('Bank 2 18400').map(r => [r.name, r.amountPence]), [['Bank 2', 1_840_000]]);
});

test('skipped rows are counted, so the page can say so', () => {
  const r = parsePasted('Code\tAccount\tDebit\tCredit\n1200\tBank\t100.00\t\n\tTotal\t100.00\t100.00');
  assert.equal(r.length, 1);
  assert.equal(r.skipped, 2);
});

test('a margin of 100% (or one that rounds to it) is refused, not divided by', () => {
  assert.equal(marginFrom({ marginPct: 99.996 }), null);
  assert.equal(marginFrom({ marginPct: 100 }), null);
  assert.equal(marginFrom({ salesPence: 100_000, cogsPence: 0 }), null);
  assert.deepEqual(marginFrom({ marginPct: 99.99 }), { num: 9999, den: 10000 });
});

test("partners' shares are checked with the same rounding the split uses", () => {
  const thirds = [{ sharePct: 33.333 }, { sharePct: 33.333 }, { sharePct: 33.334 }];
  assert.equal(sharesAddUp(thirds), false, '33.33 + 33.33 + 33.33 is 99.99%');
  const fixed = [{ sharePct: 33.33 }, { sharePct: 33.33 }, { sharePct: 33.34 }];
  assert.equal(sharesAddUp(fixed), true);
  assert.equal(splitByShare(134_975, fixed).reduce((s, p) => s + p.due, 0), 134_975);
  assert.equal(sharesAddUp([{ sharePct: 'abc' }, { sharePct: 100 }]), false);
  assert.equal(sharesAddUp([{ sharePct: '' }, { sharePct: 100 }]), false);
});
