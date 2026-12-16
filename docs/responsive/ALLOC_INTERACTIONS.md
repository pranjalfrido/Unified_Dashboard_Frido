# Courier allocation page: interactions (mockup v2, 16 Dec 2026)

**Mockup:** `courier_alloc_desktop_mockup.html`, desktop only (≥ 1024 px). It uses the same design system as the revamped tabs: green theme, the standard headline card, What stands out with an even number of points, plain framed tables and the v6 toggles.

**Route:** `/logistics/courier_allocation`. The sidebar entry is Logistics › Courier allocation, and Cost › Courier allocation keeps working. The phone keeps today's page until release.

**Data:** real numbers from `discovery\` pass 4b (16 Dec). Items marked *illustrative* below are placeholders until the app job (S4) produces them.

## Frame
- **Header:** "Courier allocation", plus one status line: ClickPost data time · proposals published date · next publish date.
- **Sub-tab pills:** Overview · Rule proposals · Pincodes · Standards & cost.
- **Account view:** not a pill. It opens from an account name and shows a "‹ Overview" back link (same pattern as Inventory › Out-of-stock loss).
- **Tab-bar controls:** Forward | Reverse, Window (12 months; "today" = last 3 full months), Filters (warehouse, payment, zone, weight, account, evidence), Export.
- **Reverse:** a real switch. It changes every card to the reverse datasets (pickup success, pickup ≤ 2 days, speed to warehouse). The mockup shows the reverse rules only as a card on Rule proposals.
- **Load:** the page reads only the nightly static JSON (`public/alloc/*.json`). There are no BigQuery or Supabase calls on load or on filter changes. Proposals change only on the Monday publish; scorecards and alerts refresh daily.

## Writing rule for the whole page (v2)
- **Plain sentences a logistics manager would say.** Use "returns", not "RTO", in sentences, and "days sooner", not "customer-days".
- **Every change is written in this order:** warehouse → destination area → weight → which courier first (and instead of whom) → the ClickPost account.
  - Example: "Delhi → rest of India, up to 2 kg: Shadowfax (forward) instead of Bluedart B2C".
- **Destination areas from the zones:** A = same city, B = same region, C = metro cities, D = rest of India, E = North-East & J&K.
- **"How sure":** High (held all year) / Medium (partly) / Low (few parcels, pilot first). Never "strong / mixed / indicative".
- **Info icons (i):** on every card title or column whose meaning isn't obvious. Hover text explains what it shows and how to act on it.
- **Account names:**
  - The ClickPost account column shows the `account_code` exactly as it appears in the ClickPost shipment data (e.g. `test` is Shadowfax's account code there).
  - Elsewhere, use the friendly name from the account map ("Shadowfax (forward)"), which is built from the same field.
  - Nothing is taken from the screenshots.

## Overview
1. **Headline, What stands out (6), Account health:** as in v1.
2. **What to change this week:** replaces "This week's actions".
   - One row per change. Columns:
     - **Change** (the sentence above);
     - **Parcels a day** that move;
     - **What gets better (a month):** e.g. "14 fewer returns · 1.2 days sooner · ₹5.4k cheaper";
     - **What to watch:** e.g. "lost/damaged up 0.4 pts · pause on sale days", or "nothing major";
     - **Status:** Do this week / Next week / Ask <courier>.
   - Total row; the (i) on the title explains how to read it.
   - Link to Rule proposals for the reasons and the rules to copy.
3. **Alerts:** 10, most urgent first (Critical 4 · Watch 4 · Info 2), each with its next step:
   - rule #5 shadowed by #4;
   - Delhivery NDD pickup at Pune;
   - Delhivery Surface T2 COD returns;
   - Kolkata backup order;
   - ElasticRun minimum;
   - discounts not on invoices;
   - billed over the card / zone D not priced;
   - contract expiry;
   - inactive accounts in live rules;
   - sale dates missing.

## Rule proposals (v2: one standard table, no side panel)
- **"Recommended courier changes"** card with 4 tiles. Each tile shows its count, parcels a day, fewer returns and saving, with an (i):
  - **Do this week:** passed every check, low risk;
  - **Ready after that:** passes, smaller or less certain;
  - **Needs a courier OK first:** pickup capacity;
  - **Later:** courier doesn't pick up at that warehouse yet.

  A one-line "How to use" sits under the tiles. The "Selected for this week" strip from v1 is removed.
- **Proposed rules table** (standard framed table, page scroll, full width).
  - **Columns:** Change · Warehouse · Weight · Pincodes · ClickPost account · Per day · Returns (a month) · Faster (days) · Cost (a month) · How sure · Status.
  - **Controls:** list switch Ready / Needs courier OK / Later; Group by None / Courier / Warehouse; search by pincode or courier.
  - **Sort:** this week first, then by parcels moved.
  - **Clicking a row expands it underneath** (one at a time is fine; the first row is open in the mockup):
    - **Our take:** two or three sentences built from the numbers — what improves, what to watch (trade-off, sale days, pickup), how sure, and where these parcels go today;
    - **In ClickPost:** the rule text with AND chips, **Copy rule**, **Copy n pincodes**, and the P1–P4 chips (friendly name + ClickPost account code);
    - the "keep today" rule to add above it, where a weight split needs one;
    - **Undo:** delete this rule.
- **"Needs a courier OK first":** a second table in the same format, with Export of the courier readiness notes.
- **Return pickups (reverse):** the same sentence style, plus weight, pincodes, account, "What improves" (and what gets worse, in red) and How sure.

## Pincodes
- **"Why parcels come back on problem pincodes":** cause in plain words with a one-line explanation, What to do, pincodes, extra returns a year.
  - Causes: the courier / a far warehouse / the pincode itself / only one courier delivers / not clear yet.
  - The (i) explains what a problem pincode and "extra returns" mean. Returns | Slow delivery switch.
- **What stands out (4).**
- **"Shipped from the wrong warehouse":**
  - each row reads "19 pincodes near Delhi, shipped from Pune · COD · problem: more returns";
  - far parcels a month, extra returns a year, extra days for customers a year;
  - What to do: "Keep stock at Delhi for these pincodes".
  - The (i) explains the comparison with the nearest warehouse.
- **"Pincodes that do better with another courier":** each row reads "31 pincodes from Pune · COD · slow delivery: move from Bluedart B2C to Delhivery NDD", with return rate and delivery time before → after, and How sure.
- **"Check a pincode":** goes with today / our suggestion / this pincode / from the nearest warehouse (example result).

## Standards & cost
- **"How each courier measures up"** (replaces the thresholds table):
  - courier accounts × the 6 biggest parcel groups;
  - COD groups show the return rate, prepaid groups show delivery time;
  - each cell is coloured good / acceptable / replace against the standard for that exact group, and — means fewer than 300 parcels;
  - the (i) explains how the standard is set;
  - the full thresholds table is in Export.
- **What stands out (4).**
- **"Rate card vs courier invoices":** per account: parcels invoiced, rate card per parcel, invoice per parcel, difference, what it likely means.
  - "Invoice" = the courier invoice ledger (all charges, last 3 invoiced months).
  - "Rate card" = the signed rate sheet for the same parcels.
  - Per-shipment checking is out of scope for now (it belongs to invoice audit).
- **"Volume discounts":** per tiered account:
  - "Earning x%" chip and Nov parcels;
  - how far it is to the next step;
  - a bar showing today (dark) and what the proposals would add (light), with the step markers;
  - one sentence on what it means in rupees.
  - Inactive tiered accounts get one line.
- **"Contracts":** valid till, days left (red at 60 or fewer), key terms, To do.

## Account view (Delhivery NDD in the mockup)
- **Headline:** parcels a month; side box of pickups by warehouse; KPIs against the standard (COD RTO vs expected, speed, same-day pickup, FASR, lost).
- **Parcels-a-month chart:** only months with data under this account name (from May 2026).
- **What stands out:** 4 points.
- **"Changes that would give it more parcels":** the same plain change sentence, parcels a day, returns a month, How sure and Status.
- **Export:** Courier review pack (PDF) for monthly courier reviews.

## Rules for the build
- **Numbers:** must equal the discovery scripts on the same cache date (S4 parity gate). Moved volume is counted on each rule's own parcels, as in pass 4b.
- **Insight lines and alerts:** in `src/allocation/allocInsightRules.js` (config, dedupe). A line hides when its data is missing.
- **Names:** use ClickPost account names on rule screens ("Shadowfax - test") and display names elsewhere ("Shadowfax (forward)"), from `alloc_config.json`.
- **Illustrative in this mockup:**
  - the pincode lookup result;
  - the Delhivery NDD "pickups by warehouse" split (computed from the Sep–Nov mix table);
  - the contract table wording;
  - the selection bar totals (week 1 = the two week-1 rules).
