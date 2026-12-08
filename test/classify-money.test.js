import { test } from 'node:test';
import assert from 'node:assert/strict';
import { suggestCategory } from '../site/src/classify.js';
import { parsePence, formatPence } from '../site/src/money.js';

test("word rules sort the demo shop's own line names", () => {
  const want = {
    'Stock at cost': 'stock',
    'Bank': 'cash',
    'Till': 'cash',
    'Owed by a café (goods)': 'trade_debtor',
    'Insurance paid ahead': 'prepayment',
    'Van and shop fittings': 'fixed_asset',
    'Suppliers, due now': 'due_now',
    'VAT due next month': 'due_12m',
    'Bank loan, next 12 months': 'loan_next_12m',
  };
  for (const [name, cat] of Object.entries(want)) assert.equal(suggestCategory(name).category, cat, name);
});

test('common trial-balance names', () => {
  const want = {
    'Business Current Account': 'cash',
    'Petty cash': 'cash',
    'Trade Debtors': 'trade_debtor',
    'Trade Creditors': 'due_12m',
    'Motor Vehicles': 'fixed_asset',
    'Prepayments': 'prepayment',
    'Goodwill': 'intangible',
    'Bank loan due after more than one year': 'loan_later',
    'Sales': 'sales',
    'Cost of Sales': 'cost_of_sales',
    'Purchases': 'cost_of_sales',
    'Drawings': 'equity',
    'Capital Account': 'equity',
    'PAYE and NIC': 'due_12m',
  };
  for (const [name, cat] of Object.entries(want)) assert.equal(suggestCategory(name).category, cat, name);
});

test('a bank loan is never mistaken for cash', () => {
  assert.equal(suggestCategory('Bank loan').category, 'loan_next_12m');
  assert.equal(suggestCategory('Bank overdraft').category, 'loan_next_12m');
});

test('debtors always ask: goods or services?', () => {
  const s = suggestCategory('Trade debtors');
  assert.equal(s.sure, false);
  assert.match(s.ask, /services/);
});

test('unknown lines go to the owner', () => {
  const s = suggestCategory('Suspense account');
  assert.equal(s.category, null);
  assert.equal(s.sure, false);
});

test('amounts: pounds in, pence out', () => {
  assert.equal(parsePence('£1,234.56'), 123_456);
  assert.equal(parsePence('1234.5'), 123_450);
  assert.equal(parsePence('(1,200.00)'), -120_000);
  assert.equal(parsePence('-1,200'), -120_000);
  assert.equal(parsePence('12 345'), 1_234_500);
  assert.equal(parsePence('abc'), null);
  assert.equal(parsePence(''), null);
});

test('amounts: pence in, pounds out', () => {
  assert.equal(formatPence(134_975), '£1,349.75');
  assert.equal(formatPence(-1_180_000), '−£11,800.00');
  assert.equal(formatPence(5), '£0.05');
});
