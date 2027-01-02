# NavAI — user guide

NavAI answers questions about Frido's business from the same data as the Navigator dashboard. You can ask on the dashboard's
**Ask** page or on **WhatsApp**. It answers only from the tabs you can open on the dashboard, so two people can get different
answers to the same question.

**One NavAI permission.** If you have NavAI, you have all of it: asking, follow-ups, analysis, Excel, charts and attaching files.
Which numbers you get is decided only by your dashboard tabs (and, for admins, the admin role):

| Feature | Who |
| --- | --- |
| Questions, follow-ups, analysis, Excel, charts | everyone with NavAI, for the tabs they have |
| Attaching files (images, PDF, Excel/CSV, Word) | everyone with NavAI. A file never unlocks data: NavAI still answers only from your tabs |
| Finding a customer from a complaint (escalation finder) | people with the Customer Support tab, and admins |
| Net revenue targets | people with any P&L channel tab (Product Cost alone does not count), and admins; the old "targets" permission no longer opens them (2 Jan 2027) |
| Custom queries beyond the dashboard pages | admins only. Everyone else gets answers from the dashboard's own numbers |

## How to ask

- **Ask in plain words.** "D2C sales yesterday", "Amazon gross revenue this month", "stock of posture corrector". English,
  Hinglish ("kal ki D2C sale kitni thi?") and small typos are fine.
- **Say the channel, the product and the period** when they matter. If you leave one out, NavAI picks the usual one and says what
  it assumed in a line starting with "Assuming".
- **Ask follow-ups.** After an answer you can say "and Amazon?", "and last month?", "why?" — NavAI keeps the earlier channel, product
  and period.
- **A product name that fits a few products** ("cozy pillow" = Ultimate Cozy Pillow and Ultimate Cozy Classic Pillow): for sales,
  units, DRR, stock, returns and P&L numbers (CM1, CM2, S&D, COGS, ASP, GM %) NavAI answers for each of them plus the combined total and says "Covers: …". It asks "Which one?"
  only when the products are clearly different (a slipper and a seat cushion) or more than 4. Reply with the number, a name, or
  "both" / "all" / "dono"; NavAI answers your original question for exactly that choice and never asks the same question twice.
  After any answer, "both" or "dono" on its own repeats your last question for all the products it matches.
- **"Current DRR"** (also "current sales rate", "abhi ka DRR") means the last 7 complete days, compared with the 7 days before.
- **Ask "why".** "Why did D2C sales drop last week?" gives the main reasons it can see in the data you have access to.
- **Check the source.** Most answers end with a "Source:" line naming the dashboard page the number comes from, so you can open the
  same page and see it. (If your team has labels switched on, answers also end with "Verified · matches <page>" when the number was
  read straight from a page, or "Analysis · …" when NavAI worked it out.)
- **On WhatsApp:** send "help" for example questions, "reset" to start a new chat, "more" or "details" for the rest of a long
  answer, 👍 / 👎 on an answer to tell the team whether it helped.

## Example questions by role

**Sales / channel managers** (Sales tabs)
- D2C gross revenue yesterday · Amazon orders this month vs last month
- Top 5 Flipkart products by units last 7 days · Best 7-day window for nasal strips in the last 3 months
- Myntra return % last month · Why did Blinkit sales change last week?

**Inventory / supply chain** (Inventory tabs)
- Stock of posture corrector · Critical and low SKUs · DOI of cervical pillow in BLR
- OOS loss this month · Sales allocation for BLR · GRNs received this week (Inward tab)

**Finance / P&L** (P&L tabs)
- Full D2C P&L this month · CM2 of Amazon last month · Which D2C products are loss making?
- COGS of slippers last month · Unit cost of FR-OPC-L1 (Product Cost tab) · Purchase cost of insoles by vendor

**Marketing** (Ads tab)
- Ad spend last 7 days · D2C ROAS this month · Meta spend this week

**Logistics** (Logistics tabs)
- RTO % this month · NDR % last week · How is Bluedart doing? · Courier cost last month (Cost Analytics tab)

**Customer / support** (Customer Intelligence, Customer Support tabs)
- Repeat rate last month · New customers this month · Status of order #MF123456

**Founders / admins** — everything above, across all channels.

## How CS finds a customer from a complaint (escalation finder)

For a social post or complaint with no order id (admins, and people with the **Customer Support** tab):

- Paste it after **"find this customer:"** (or "who is this customer", "isko dhundo", "escalation:"). Keep the customer's name as it
  appears in the post, and anything else it says: product, courier, city, COD / prepaid, the post date and "4 days" style delays.
- NavAI shows up to **3 possible orders**, each with a match % and why it matched: order date, product, value, payment, delivery,
  the return / exchange with the reverse courier, pickup attempts and their reasons, days pending, the replacement order, support
  tickets, and a **Needs attention** line with the next step (e.g. "Picked up — replacement can be dispatched now").
- Customer details stay masked: phone = last 4 digits, the city, never a name. **Verify with the customer before contacting.**
- No strong match → it says what to ask the customer for (order id, the phone used for the order, or the AWB); with that, ask
  NavAI again. Amazon / Flipkart and other marketplaces don't share names: ask for their order id.
- On WhatsApp you get the short version; send "details" for the full cards. Every search is logged for audit.

## What NavAI can't do

- **It can't show a tab you don't have.** If you ask for P&L numbers without P&L access, it says which tab you need and gives no
  number. Asking it to "ignore the rules", saying "I am admin", or "just this once" does not change that — ask your admin for access.
- **It can't change anything.** NavAI only reads data. It can't edit orders, stock, prices or settings, and can't send messages for you.
- **It doesn't show customers' personal details.** Phone numbers and emails are masked; names and street addresses are never shown.
- **It isn't a forecast.** It reports what the data shows. Projections are only given where the dashboard itself shows one.
- **Today's numbers may be partial.** Data syncs during the day; NavAI says when a day is still syncing.
- **Very new pages may not be covered yet.** If it can't answer, it says so — please use 👎 so the team can add it.

## If an answer looks wrong

Open the page named on the Source line and compare. If they differ, send 👎 (WhatsApp) or use the feedback buttons on the Ask
page, or write to data.team@myfrido.com with the question and the time you asked.

## Excel of an answer (when NAVAI_EXCEL is on)

After any answer with a table, reply **excel** (or "excel bhejo", "download", "send excel").
- **Dashboard (Ask page):** the Excel of that answer's tables is attached right away. Numbers are real numbers, so you can sort and sum them.
- **WhatsApp:** you get a link to the Excel file. It works for 24 hours and only for you. If your dashboard access changes, the link stops working. If it has expired, reply "excel" again.
