// Word rules: suggest a category for a balance-sheet or trial-balance line from its name.
// A suggestion only. A line whose rule carries a question counts only once the owner confirms it, and lines no rule
// knows wait for the owner. Rules run in order, so the more specific ones (a "bank loan" is not cash, "bank
// charges" are an expense) come first.

const RULES = [
  // Not balance-sheet items for zakat
  [/\b(share capital|capital account|capital introduced|drawings|retained (earnings|profits?)|reserves?|profit and loss|p ?& ?l)\b/, 'equity'],
  // Profit-and-loss stock lines: counting them beside the balance-sheet stock would count stock twice
  [/\b(opening|closing) (stock|inventory)\b/, 'pl_other', 'A profit-and-loss stock line, left out so stock isn’t counted twice. If it is your only stock line, choose “Stock bought to resell”.'],
  // Profit-and-loss lines, used only for the gross margin
  [/\b(cost of (sales|goods( sold)?)|cogs)\b/, 'cost_of_sales'],
  [/\bpurchases\b/, 'cost_of_sales', 'Purchases are not quite cost of goods sold when stock has changed. Check the margin shown above.'],
  [/\b(sales|turnover|revenue|takings)\b/, 'sales'],
  // Expenses and other profit-and-loss lines, before "bank", "paypal" or "stripe" can claim them as cash
  [/\b(charges?|fees?|commission|expenses?|wages|salar(y|ies)|depreciation|amortisation|advertising|marketing|repairs|postage|telephone|subscriptions?|sundry|sundries|bank interest|interest (paid|charged|received|expense|income)|light and heat|heat and light|cleaning|travel|entertainment)\b/, 'pl_other'],
  // Money the business lent, before the loan rules read it as a debt
  [/\b(loans? to|lent to|money lent|loans? receivable|loans? owed to (us|you|the business)|director'?s? loan account \(asset\))\b/, 'loan_out'],
  // Money HMRC owes back: no NZF category fits it exactly, so the owner decides
  [/\bvat\b.*\b(recoverable|receivable|refund|repayment|owed to (us|you))\b/, null, 'HMRC owes you this. Which kind of line is it? If unsure, ask NZF.'],
  // Loans owed by the business, before "bank" can claim them as cash
  [/\b(loans?|mortgage|hire purchase|hp|finance lease)\b.*\b(after|over|more than|beyond|long[- ]term|non[- ]current)\b|\b(long[- ]term|non[- ]current)\b.*\b(loans?|mortgage)\b/, 'loan_later'],
  [/\b(bank loan|loans?|mortgage|hire purchase|finance lease|overdraft)\b/, 'loan_next_12m', 'Is this the part due in the next 12 months? Owed by you, not to you?'],
  // Debts owed by the business
  [/\b(due now|overdue|arrears|in arrears)\b/, 'due_now'],
  [/\b(vat|paye|corporation tax|income tax|hmrc|national insurance|nic)\b/, 'due_12m'],
  [/\b(rent|utilities|electricity|gas|water|business rates|council tax)\b/, 'running_costs', "Next month's bills never come off. If this is already overdue, choose 'Debts due now'."],
  [/\b(trade creditors|creditors|accounts payable|payables|suppliers?)\b/, 'due_12m', 'Due now, or later in the year?'],
  [/\b(accruals?)\b/, 'due_12m', 'What is it for? Running costs never come off.'],
  // What the business owns
  [/\b(goodwill|trade ?marks?|patents?|intangibles?|brand)\b/, 'intangible'],
  // Property or land bought to resell is stock at its market value (p.4), so these come before "stock" and
  // "property" can claim them. The owner types the market value, so the line still asks.
  [/\b(propert(y|ies)|land|plots?|houses?|flats?)\b.*\b(for (re)?sale|to (re)?sell|stock|inventory)\b|\b(stock|inventory)\b.*\bpropert(y|ies)\b|\b(development|trading) (propert(y|ies)|land|sites?)\b/, 'property_resale', 'Is this today’s market value? It counts at that, not at cost (p.4).'],
  // Property or land on its own could be premises the business uses (left out) or bought to resell (counts, p.4):
  // only what you mean to resell counts (p.5), so the owner says which. "Property, plant and equipment" is plainly
  // fixed assets.
  [/^(?!.*\b(plant|equipment|machinery|premises)\b).*\b(propert(y|ies)|land)\b/, 'fixed_asset', 'Do you use it, or did you buy it to resell? Property bought to resell counts (p.4).'],
  [/\b(motor vehicles?|vans?|vehicles?|cars?|fixtures|fittings|equipment|plant|machinery|computers?|property|premises|buildings?|furniture|tools|leasehold|freehold|fixed assets?)\b/, 'fixed_asset'],
  [/\b(prepayments?|prepaid|paid (ahead|in advance)|deposits? paid)\b/, 'prepayment'],
  // Dead, damaged and undelivered stock and work in progress are valued as they are now (p.4), not at cost plus the
  // margin, so the owner types that value. Before the plain "stock" rule, which would add the margin.
  [/\b(dead|damaged|obsolete|undelivered)\b.*\b(stock|inventory|goods)\b|\b(stock|inventory)\b.*\b(dead|damaged|obsolete|undelivered)\b|\b(work in progress|wip)\b/, 'stock_as_is', 'Dead, damaged or undelivered stock and work in progress count at what they’re worth as they are now (p.4). Is this that value?'],
  [/\b(stock|inventory|goods for resale|finished goods)\b/, 'stock'],
  [/\b(trade debtors|debtors|accounts receivable|receivables?|owed by|owed to us|owed to you)\b/, 'trade_debtor', 'For goods, or for services? Money owed for services is left out (p.3).'],
  [/\b(bank|current account|savings|deposit account|cash|till|petty cash|paypal|stripe|sumup|zettle)\b/, 'cash'],
];

/**
 * Suggest a category for a line name.
 * Returns { category, sure, ask } where category is a key of CATEGORIES or null, sure is true when no question
 * needs the owner's answer, and ask is the question to put to them (or null).
 */
export function suggestCategory(name) {
  const text = String(name || '').toLowerCase().replace(/[’]/g, "'").replace(/\s+/g, ' ').trim();
  if (!text) return { category: null, sure: false, ask: 'What is this line?' };
  for (const [re, category, ask = null] of RULES) {
    if (re.test(text)) return { category, sure: ask === null && category !== null, ask };
  }
  return { category: null, sure: false, ask: 'We don’t recognise this one. Which kind of line is it?' };
}

/**
 * Which way a category's balance normally sits in a trial balance: +1 debit (what you own), −1 credit (what you
 * owe, sales), 0 either. A pasted balance on the other side (an overdrawn bank, a VAT refund) is sent to the owner.
 */
export function normalSide(treatment) {
  if (treatment === 'counts' || treatment === 'stock' || treatment === 'excluded') return 1;
  if (treatment === 'liability') return -1;
  return 0;
}
