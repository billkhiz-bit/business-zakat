# Business zakat, line by line

A small web page that works out a business's zakat from its balance sheet, one line at a time, using the
National Zakat Foundation's published method, and shows the NZF page each line rests on.

Built for the BuildGood Ramadan Global Buildathon (7 to 13 December 2026). All code is new for the buildathon.

## What it does

- Takes your balance-sheet lines: typed in, or pasted from a spreadsheet or trial balance (tabs or CSV,
  with account codes and debit/credit columns).
- Suggests what each line is from its name (word rules, no AI). Where the name leaves room for doubt
  ("Trade debtors": goods or services?), the line counts only after you confirm it; lines no rule knows wait for
  you; a balance on the unusual side (an overdrawn bank) is never flipped, it comes to you. The result waits
  until every line is settled.
- Asks one question, only when you have debts due within 12 months: would paying zakat now stop you paying them?
  The result waits for your answer (the demo shop's owner has answered "yes, it would").
- Applies NZF's treatment to each line and shows what it counts for:
  - **Counts** (p.3): cash, money owed to you for goods, money you lent as cash.
  - **Stock** (p.4, 7): at its selling price on your zakat anniversary (p.4). From a balance sheet at cost, NZF
    says add your gross margin to cost (p.7). The page also shows the full selling price that margin implies,
    cost ÷ (1 − margin), for an owner who wants to pay a bit more on stock to be on the safe side, as NZF advises.
  - **Damaged or dead stock** (p.4): dead, damaged or undelivered stock and work in progress count at what
    they're worth as they are now, the value you type, with no margin added. Such lines ask first.
  - **Property to resell** (p.4): counts in full at the market value you type, with no margin added. A line
    called just "property" or "land" asks whether you use it or bought it to resell.
  - **Left out** (p.3): money owed for services, prepayments, fixed assets you use, goodwill.
  - NZF's best way is a stock count on the day; a balance sheet is its last resort (p.6), and then you use
    your figures as at your zakat anniversary, adjusting for any obvious changes (p.7). The page and the
    printout say so. Stock counted at selling price goes in with a margin of 0%.
  - **Comes off** (p.6): debts due now; debts due within 12 months only if paying zakat would stop you paying
    them; never interest, next month's rent and bills, or loan repayments beyond 12 months.
- 2.5% of what's left (p.7), with an optional check against the nisab you type from
  [NZF's live figure](https://nzf.org.uk/nisab/) (the guide itself gives none, and no stored figure goes stale).
  If the business alone is below it, the 2.5% figure stays on show with a note: the nisab is checked against
  all your zakatable wealth, not the business alone.
- Partnerships: each partner's share (p.8), with pennies shared out so the figures add up to the total.
- Limited companies: the guide says who pays only for sole owners and partners (p.8), so the page stops and
  says where to ask.
- **Print or save my working**: one page with every line, what it counted for and its NZF page, the totals, your
  answer to the 12-month question, the safe-side figure and the nisab, to hand to an accountant or a scholar.
  It uses the browser's own print (or "Save as PDF"), so nothing is sent; the browser's Print menu prints the
  same page.

Live: https://business-zakat.pages.dev

Method: National Zakat Foundation, *Zakat for Businesses: A Straightforward Guide for Business Owners* (2025).
The page shows one published method; it is not a ruling. It is not made by or affiliated with NZF.

## Your figures never leave the browser

There is no server code, no account and no storage, and the page's code sends nothing. As a backstop, its
Content Security Policy has the browser block the usual ways a page sends data: `connect-src 'none'` (fetch,
XHR, beacons, web sockets), `img-src 'self'` (tracking pixels) and `form-action 'none'` (form posts). It still
loads its fonts from Google Fonts, and its two links (NZF's nisab page, LaunchGood) are plain links that carry
none of your figures.

## The demo shop

"Hillside Grocers" is made up. With its figures the tests check the result is £1,349.75 when the owner says
paying zakat would stop them paying their debts, £1,532.25 when it wouldn't, and £1,414.90 at full selling price.

## Run it

```
npm test                       # the method, the printed working, word rules, paste reader and money helpers (Node 20+)
npx wrangler pages dev site    # or any static server pointed at site/
```

All amounts are whole pence and the margin is held as an exact fraction, so totals never drift by a penny.

## Layout

```
site/index.html, styles.css, app.js   the page
site/src/method.js                    NZF's method (tested)
site/src/working.js                   the working in words, for the screen and the printout (tested)
site/src/classify.js                  word rules for line names
site/src/paste.js                     spreadsheet and CSV reader
site/src/money.js                     pence in and out
site/src/demo.js                      the made-up demo shop
site/_headers                         security headers for Cloudflare Pages
site/og.png, favicon.svg              share card (made-up demo figures) and icon
test/                                 node --test
```

## Licence

MIT (see `LICENSE`). The method is the National Zakat Foundation's, credited above; this code only applies it.
