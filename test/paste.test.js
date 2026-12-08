import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parsePasted, splitCsv } from '../site/src/paste.js';

test('rows copied from a spreadsheet: name and amount, tab-separated', () => {
  const r = parsePasted('Bank\t18400\nStock\t42,000.00');
  assert.deepEqual(r.map(x => [x.name, x.amountPence, x.category]), [['Bank', 1_840_000, 'cash'], ['Stock', 4_200_000, 'stock']]);
});

test('a trial balance with account codes and debit/credit columns', () => {
  const tb = [
    'Code\tAccount\tDebit\tCredit',
    '1200\tBank current account\t18400.00\t',
    '2200\tVAT\t\t3100.00',
    '\tTotal\t150000.00\t150000.00',
  ].join('\r\n');
  const r = parsePasted(tb);
  assert.deepEqual(r.map(x => [x.name, x.amountPence, x.category]), [
    ['Bank current account', 1_840_000, 'cash'],
    ['VAT', 310_000, 'due_12m'],
  ]);
});

test('a CSV export, with quoted thousands', () => {
  const r = parsePasted('Account,Debit,Credit\n"Trade Creditors",,"11,800.00"\nMotor Vehicles,23500.00,0.00');
  assert.deepEqual(r.map(x => [x.name, x.amountPence]), [['Trade Creditors', 1_180_000], ['Motor Vehicles', 2_350_000]]);
});

test('typed by hand', () => {
  const r = parsePasted('Stock at cost £42,000.00\nTill: 1150');
  assert.deepEqual(r.map(x => [x.name, x.amountPence]), [['Stock at cost', 4_200_000], ['Till', 115_000]]);
});

test('a CSV row with spaces after the commas is still CSV', () => {
  const [r] = parsePasted('Bank, 18400.00, 0.00');
  assert.deepEqual([r.name, r.amountPence], ['Bank', 1_840_000]);
});

test('unknown lines come through with no category, for the owner to choose', () => {
  const [r] = parsePasted('Suspense\t250');
  assert.equal(r.category, null);
  assert.ok(r.ask);
});

test('quotes inside CSV cells', () => {
  assert.deepEqual(splitCsv('"Bank, main",18400,"say ""hi"""'), ['Bank, main', '18400', 'say "hi"']);
});
