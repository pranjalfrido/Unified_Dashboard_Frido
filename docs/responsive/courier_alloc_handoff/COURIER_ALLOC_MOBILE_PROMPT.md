# Courier allocation — phone view (build prompt)

New branch fix/mobile-courier-allocation from main (after fix/mobile-skeletons and fix/mobile-parity are merged).
Phone/tablet (< 1024 px) only. Desktop Courier allocation must not change (1366 pixel diff = identical).
Hard rules: no writes to BigQuery/Supabase; never open .env / sa_key.json / credentials; nothing on main; no PR, no merge, no force-push.

## Follow these exactly
1. Mockup: navigator_handoff/laptop_polish/courier_allocation_mobile_mockup.html (+ .png). Match it screen by screen.
2. Design system: docs/responsive/MOBILE_DESIGN_SYSTEM.md (tokens, type, shared components, translation rules, checklist §5).
3. Style reference: docs/responsive/mockups/logistics_mobile_mockup.html (same header, cards, rows, sheets). Use the real shared components, not copies.

## Structure (same four views and data as desktop CourierAllocDesktop.jsx)
- New src/allocation/CourierAllocMobile.jsx, routed from CourierAllocationPage below 1024 px (keep the existing phone loading/error skeletons).
- Header: MobilePageHeader — title "Courier allocation", context "B2C · ClickPost · 12 months", window pill, filter icon with count (FilterSheet: warehouse, account, zone, payment, weight, sure/likely), ⋯ (Export, Window, Send feedback).
  - Chips row: Forward / Return pickups (desktop Forward/Reverse toggle).
  - Underline sub-tabs: Overview · Rules · Pincodes · Standards.
- Overview (Forward):
  - MasterTrendCard: "Forward parcels a month" hero, fixed 2-line sub (window average · warehouses · active accounts), 12-month bars (window months dark), Account mix split bar + legend (top 4 + Others (n)), 4 tiles: COD returns, Prepaid returns, Same-day pickup, Local share (desktop's 5th, Proposals, moves into the next card's count).
  - What stands out: desktop lines, even count, red dot for bad.
  - What to change this week: total row (per month if all go live: parcels a day that move, returns, cost) + top 3 rows (group · payment · weight, from → to, main effect, Sure/Likely pill) + "See all N in Rules →".
  - Alerts: severity chips (All/High/Medium/Low with counts), top 3 rows with the next step as sub-line, "Show all N →".
  - Account health: ranked rows (share, key metric, Good/Watch/Replace pill, thin bar), top 3 + "Show all" → tap opens Account view.
- Rules: Proposed rules (chips: All, Sure, Likely, COD, Prepaid; rows with effect + cost; top 4 + Show all full-screen list with search/sort), Needs a courier OK first, Recommended courier changes.
  - Row tap → BottomSheet: title, from → to · warehouse · Sure/Likely; Today vs Suggested tiles (returns %, days, ₹/parcel; suggested tile highlighted); 2×2 effects (parcels a month, returns a month, cost a month, days faster); "Why" sentence; ClickPost rule text block; buttons Copy pincodes / Copy rule; note "Read-only on phone. Rules are set in ClickPost."
- Pincodes: Check a pincode (numeric input ≥16px, COD/Prepaid toggle, weight toggle; place line; Goes with today vs We suggest tiles; Against the standard row with pill; link to the rule), Better with another courier (top 2–3 + Show all), Why parcels come back (SegmentToggle More returns / Slower delivery, CompactRankRow bars), Shipped from the wrong warehouse (rows + "What to do" note).
- Standards: How each courier measures up (SegmentToggle COD returns / Delivery time / Pickup; rows with Good/Watch/Replace pill + good/acceptable/replace stacked bar + legend), Rate card vs courier invoices (red when invoice above card), Volume discounts (progress to next step with marker), Contracts (rows → sheet).
- Account view: full-screen with ‹ back; MasterTrendCard (parcels a month + change, 12-month bars, 4 tiles), Could get more parcels, Rules that move parcels away.
- Return pickups: the same structure with the desktop's reverse content (OverviewRev, PincodesRev, StandardsRev, Return pickup accounts/standards, Return pickups that fail most).

## Rules
- Read-only on phone. No rule edits, no approvals, no writes.
- Same numbers as desktop for the same filters (check 15: headline + 4 tiles, 3 proposals, 2 pincodes, 3 couriers, 1 contract, 1 account).
- Palette and type per MOBILE_DESIGN_SYSTEM §1: greens only; red only for bad; amber only for Watch/Likely status.
- No horizontal page scroll at 360/390; no inner scroll; fixed heights (nothing resizes on tap); skeleton per card; per-card error + Try again.
- Permissions: same keys as desktop (logistics:cost* for cost/rate/contract data); hide what the user can't see.

## Quality gate
- Screenshot every screen, sheet and full-screen list at 390, 360, 768 (loading + loaded) and compare side by side with the mockup PNG. Fix anything that differs or looks messy; if something can't be matched, list it with the reason.
- Tick the §5 checklist of MOBILE_DESIGN_SYSTEM.md.
- Tests, build, lint (no new errors). Desktop 1366 identical.
Push once (approved). Report in docs/responsive/COURIER_ALLOC_MOBILE.md: compare link, preview link, 6-line summary, mockup-vs-build screenshots, number check table, "waiting for OK".
