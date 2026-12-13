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

test('dead, damaged and undelivered stock and work in progress ask for their value as they are now (p.4)', () => {
  for (const name of ['Damaged stock', 'Stock - dead', 'Obsolete inventory', 'Undelivered stock', 'Work in progress', 'WIP']) {
    const s = suggestCategory(name);
    assert.equal(s.category, 'stock_as_is', name);
    assert.equal(s.sure, false, `${name} waits for the owner`);
    assert.match(s.ask, /as they are now \(p\.4\)/, name);
  }
  assert.equal(suggestCategory('Stock at cost').category, 'stock', 'ordinary stock is unchanged');
  assert.equal(suggestCategory('Damaged van').category, 'fixed_asset', 'a damaged van is still a van');
});

test('property bought to resell is its own line, and asks for the market value (p.4)', () => {
  for (const name of ['Properties held for resale', 'Property for sale', 'Development land', 'Stock - properties',
    'Houses for sale', 'Flat for sale', 'Land to resell']) {
    const s = suggestCategory(name);
    assert.equal(s.category, 'property_resale', name);
    assert.equal(s.sure, false, `${name} waits for the owner`);
    assert.match(s.ask, /market value/, name);
  }
});

test('property or land alone asks: used, or bought to resell? Plant and premises do not', () => {
  for (const name of ['Freehold property', 'Land and buildings', 'Leasehold property']) {
    const s = suggestCategory(name);
    assert.equal(s.category, 'fixed_asset', name);
    assert.equal(s.sure, false, `${name} waits for the owner`);
    assert.match(s.ask, /resell/, name);
  }
  for (const name of ['Property, plant and equipment', 'Premises', 'Freehold premises', 'Buildings']) {
    const s = suggestCategory(name);
    assert.equal(s.category, 'fixed_asset', name);
    assert.equal(s.sure, true, `${name} needs no question`);
  }
  assert.notEqual(suggestCategory('Warehouse stock').category, 'property_resale', '"house" inside "warehouse" is not a house');
  assert.equal(suggestCategory('Closing stock').category, 'pl_other', 'a P&L stock line is still not property');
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
