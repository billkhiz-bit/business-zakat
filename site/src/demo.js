// "Hillside Grocers": a made-up corner shop, a sole trader, invented for the demo and the tests.
// No real business's figures. Sales £310,000 and cost of goods £241,800 give a gross margin of exactly 22%.

export const HILLSIDE = {
  name: 'Hillside Grocers (made-up demo shop)',
  entity: 'sole_trader',
  salesPence: 31_000_000,
  cogsPence: 24_180_000,
  lines: [
    { name: 'Stock at cost', amountPence: 4_200_000, category: 'stock' },
    { name: 'Bank', amountPence: 1_840_000, category: 'cash' },
    { name: 'Till', amountPence: 115_000, category: 'cash' },
    { name: 'Owed by a café (goods)', amountPence: 230_000, category: 'trade_debtor' },
    { name: 'Insurance paid ahead', amountPence: 120_000, category: 'prepayment' },
    { name: 'Van and shop fittings', amountPence: 2_350_000, category: 'fixed_asset' },
    { name: 'Suppliers, due now', amountPence: 1_180_000, category: 'due_now' },
    { name: 'VAT due next month', amountPence: 310_000, category: 'due_12m' },
    { name: 'Bank loan, next 12 months', amountPence: 480_000, interestPence: 60_000, category: 'loan_next_12m' },
  ],
};
