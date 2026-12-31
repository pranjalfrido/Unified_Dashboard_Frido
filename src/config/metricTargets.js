import { C } from '../utils.js'

// Status targets for tile colour edges / value colours (green = on target, amber = watch, red = act).
//
// A metric with no target (null) is NEUTRAL: no colour edge, no status colour. Fill targets in here;
// nothing else needs to change. Shape: { lowerIsBetter, amber, red } - the value crosses into amber
// past `amber` and into red past `red` (in the bad direction).
//
// Only Return % is pre-filled: the thresholds the dashboard already used everywhere (red > 15%,
// amber > 8%), now kept in one place so every card applies the same rule.
export const METRIC_TARGETS = {
  returnPct: { lowerIsBetter: true, amber: 8, red: 15 },
  // Logistics & Ops
  delPct: null,
  rtoPct: null,
  zRtoPct: null,
  ndrPct: null,
  ndrResolvedPct: null,
  fasr: null,
  rasr: null,
  slaBreachPct: null,
  // Customers
  repeatRate: null,
  // Inventory
  stockoutRiskSkus: null,
  deadStockUnits: null,
}

// P&L margin watchlist bars per channel group (PNL_MASTER_PLAN.md Part B §1; D2C confirmed, the rest
// proposals — change them here, nothing else needs to change). Percent values; null = rule off for
// that group (EBO/Offline have no real CM2, so no "Below healthy ROAS").
//   cm1: CM1 % below → flag · cogs: COGS % above · gm: GM % below · ret: Returns % (of gross) above
//   cm2Target: the "healthy" CM2 % · aspDrop: ASP down more than this % vs the previous period
//   retUp: Returns % up more than this many points vs the previous period
// Suraj 27 Oct (DECISIONS P1/P2): no GM rule on D2C (GM = 100 − COGS there, so it repeated the COGS
// rule); ASP down > 10% everywhere; EBO/Offline COGS > 50% / GM < 40%; Flipkart COGS > 50% (override).
export const PNL_RULE_BARS = {
  d2c:         { label: 'D2C', cm1: 30, cogs: 50, gm: null, ret: 25, cm2Target: 15, aspDrop: 10, retUp: 3 },
  marketplace: { label: 'Amazon, Flipkart, Myntra', cm1: 20, cogs: 45, gm: 40, ret: 15, cm2Target: 10, aspDrop: 10, retUp: 3 },
  quick:       { label: 'Blinkit, Instamart, Zepto', cm1: 18, cogs: 45, gm: 35, ret: 5, cm2Target: 8, aspDrop: 10, retUp: 2 },
  smallMarket: { label: 'CRED, Firstcry', cm1: 20, cogs: 45, gm: 40, ret: 10, cm2Target: 10, aspDrop: 10, retUp: 3 },
  store:       { label: 'EBO, Offline', cm1: 30, cogs: 50, gm: 40, ret: 10, cm2Target: null, aspDrop: 10, retUp: 3 },
}
// One tab's bars that differ from its group's (merged over them; the label then names the tab).
// Suraj 27 Oct (P4 c): Offline COGS > 60%, Flipkart COGS > 55%, Amazon Returns > 20%, D2C Returns > 25%.
export const PNL_RULE_BAR_OVERRIDES = {
  flipkart: { label: 'Flipkart', cogs: 55 },
  amazon: { label: 'Amazon', ret: 20 },
  offline: { label: 'Offline', cogs: 60 },
}
export const PNL_CHANNEL_GROUP = {
  shopify: 'd2c', amazon: 'marketplace', flipkart: 'marketplace', myntra: 'marketplace',
  blinkit: 'quick', instamart: 'quick', zepto: 'quick', cred: 'smallMarket', firstcry: 'smallMarket', nykaa: 'smallMarket', scapia: 'smallMarket',
  ebo: 'store', offline: 'store',
}
// A product is only checked if it has at least this share of the tab's gross revenue OR this many
// units in the period, so tiny products (e.g. Firstcry, 2–11 units each) don't flag every row.
export const PNL_MATERIALITY = { minShareOfGross: 0.02, minUnits: 100 }
// Rows left out of the watchlist / matrix but kept in the table with an ⓘ (DECISIONS P3): "Others" is
// not a product — it holds sales with no sub-category and ad spend not mapped to a product.
export const PNL_WATCHLIST_EXCLUDE = new Set(['Others'])
export const PNL_OTHERS_INFO = 'Not a product: sales with no sub-category, plus ad spend not mapped to a product. Left out of the margin watchlist.'

// Ads watchlist (ADS_MASTER_PLAN.md Part B §1.5). Products with less than minSpend in the period aren't
// flagged. ROAS here is total-sales ROAS (channel sales ex GST ÷ spend), the Ads page's own ROAS.
export const ADS_RULES = {
  minSpend: 10000,            // ₹ — materiality
  noSalesSpend: 10000,        // 'Spend, no sales': spend above this …
  noSalesRoas: 0.5,           // … and ROAS below this
  unattributedShare: 0.20,    // 'Unattributed spend': share of spend not linked to a product
  roasDropPct: 20,            // 'ROAS down': ▼ at least this % vs the previous period
  roasDropMinSpend: 50000,    // … and at least this ₹ spend in BOTH periods (D7, Suraj 27 Oct; was minSpend ₹10 K)
  cpcUpPct: 15,               // 'CPC up': ▲ at least this % vs the previous period
}

// Customer health watchlist (CUSTOMER_MASTER_PLAN.md Part B §B2.1).
export const CUSTOMER_RULES = {
  cacUpPct: 10,               // 'Acquisition getting expensive': CAC ▲ at least this % while ROAS ▼
  ltvCacMin: 3,               // 'LTV:CAC below 3x'
  m1DropPts: 0.5,             // 'M1 retention slipping': latest complete cohort below its 12-cohort average by this many pts
  m1MinCohort: 1000,          // … only cohorts with at least this many customers
  repeatRevDropPts: 2,        // 'Repeat revenue share down': ▼ at least this many pts vs the previous period
  discountGapPts: 5,          // 'Discount dependence': repeat rate of discounted − non-discounted orders
  winBackSegments: ['Hibernating', 'Cannot Lose Them'],
}

// Customer Support watchlist (CUSTOMER_MASTER_PLAN.md Part B §B2.4).
export const SUPPORT_RULES = {
  pendingDays: 8,             // 'Pending > 8 days': tickets in the 9-10, 11-15 and 15+ day buckets
  frtTargetSec: { Chat: 15 * 60, Email: 4 * 60 * 60, 'Social media': 30 * 60 }, // Suraj 27 Oct (C8): starting targets, to confirm with the CS head
  frtMinReplies: 20,          // a channel needs this many agent replies to be checked
  escalationUpPts: 0.3,       // 'Escalation rate up': ▲ at least this many pts
  per100UpPct: 10,            // 'Contacts per 100 orders up': ▲ at least this %
}

// Alerts Phase 1 bell rules — approved 2026-10-31 (docs/ALERTS_PHASE1_PROMPT.md + the 90-day
// backtest in docs/ALERTS_BACKTEST.md). One block, one source of truth for every bell threshold;
// computeCombinedAlerts (src/utils.js) reads these, nothing else needs to change to retune a bar.
// #8 (D2C CM1%/COGS%) and #12 (D2C SnD%) are explicitly OUT of Phase 1 — left as comments only in
// computeCombinedAlerts, not built, per the task brief.
export const ALERT_RULES = {
  // #1 Top-20 SKU stockout risk (inventory) — backtest: not backtestable (no historical inventory
  // snapshot series in BQ); keep the existing in-app rule as-is. approved 2026-10-31.
  top20StockoutMinAtRisk: 1,
  // #2 Fleet-wide stockout risk (inventory) — backtest: not backtestable from history either; keep
  // the existing "> 250 SKUs" threshold as-is (this is NOT the >50 number, which is Alert #5's
  // candidate). approved 2026-10-31.
  fleetStockoutSkus: 250,
  // #3 Forward delivery % below threshold (logistics) — backtest recommended <88%; Suraj approved
  // <89% (docs/ALERTS_BACKTEST.md's own tightened-but-not-quite-floor candidate). Evaluated over a
  // FIXED latest-mature-7-order-days window (public/alerts-data.json), not the viewer's selected
  // range. approved 2026-10-31.
  deliveryPctMin: 89,
  // #4 Forward RTO % above threshold (logistics, Clickpost) — backtest: >8% over-fires (41.3% of
  // days); tighten to >9.5% (between real p90 9.05% and max 10.36%, 3/75 fired). approved 2026-10-31.
  rtoPctMax: 9.5,
  // #5 Stuck shipments above N (logistics) — backtest: proxy methodology not directly comparable to
  // the live snapshot tile; keep N=50 (the brief's number, inside the backtest's own >50 candidate
  // band of 10/85 fired = 11.8%). approved 2026-10-31.
  stuckShipmentsMax: 50,
  // #6 D2C return-rate red lines, bell-only (sales:shopify) — backtest: the live page's own
  // RED_THRESH (cancel 3/rto 9/cir 9/exchange 6/total 20) is badly miscalibrated loose-to-tight
  // drift; tighten each to ~p90 of the real 90-day distribution for the BELL condition only — the
  // live Return Analysis page's own RED_THRESH/colors (src/sales/returnAnalysisData.js) are
  // untouched. approved 2026-10-31.
  d2cRedLines: { cancelPct: 6.5, rtoPct: 10, cirPct: 9, exchangePct: 8, totalReturnPct: 28 },
  // #7 Channel with 0 orders (sales per channel) — backtest: CRED (5/90 true-zero days, 5.6%) and
  // Firstcry (11/90, 12.2%) are naturally thin/intermittent channels, excluded per the backtest's
  // recommendation; all other Sales channels checked for a true 0-orders day. approved 2026-10-31.
  zeroOrderExcludeChannels: ['CRED', 'Firstcry', 'Nykaa', 'Scapia'],
  // #9 Ads: spend with no sales (ads:<channel>) — backtest: already well-calibrated (1/~90
  // channel-days fired); keep ADS_RULES.noSalesSpend/noSalesRoas as-is, reused directly, no new
  // constant needed here. approved 2026-10-31.
  // #10 Inventory data stale > 2h (admin) — backtest: not backtestable (file-timestamp check, not
  // historical data); keep the existing 2h fallback convention from api/inventory.js. approved 2026-10-31.
  inventoryStaleHours: 2,
  // #11 TAT/EDD breach % (SLA-breach share of delivered-with-EDD), forward (logistics) — backtest:
  // flat >15% bar sits at the real p90/p95 boundary (7/75 fired, 9.3%); >10% over-fires at 70.7%.
  // approved 2026-10-31.
  slaBreachPctMax: 15,
  // #13 Customers: CAC up WoW (customer) — backtest: existing CUSTOMER_RULES.cacUpPct=10 backtests
  // acceptably (3/11 weeks, 27.3%, under the 1-in-3 ceiling) but brief asks for >=15%; using a
  // bell-specific constant here (NOT overwriting CUSTOMER_RULES.cacUpPct, which also drives the
  // Customer Intelligence page's own in-page tile coloring at 10% — changing that shared constant
  // would silently recolor an unrelated in-page tile). approved 2026-10-31.
  cacUpPctBell: 15,
  // Logistics alerts (#3/#4/#11) and the D2C return-rate alert (#6) now evaluate a FIXED window —
  // orders 15-21 days ago (logistics) / 14-20 days ago (returns) — computed hourly by
  // scripts/generate-alerts-cache.mjs directly from BigQuery into public/alerts-data.json, never
  // from whatever date range the viewer currently has selected. This constant is kept for
  // documentation of the window length; the actual offsets are in generate-alerts-cache.mjs.
  logisticsLookbackDays: 7,

  // ───────────────────────────────────────────────────────────────────────────────────────────
  // Alerts Phase 2 (31 alerts) — bars approved by Suraj 2026-11-03 against docs/ALERTS_PHASE2_BACKTEST.md.
  // scripts/generate-alerts-phase2.mjs writes only RAW numbers (public/alerts-phase2.json); every bar
  // below is applied in the browser by src/alerts/phase2Rules.js, so retuning is a one-line change here.
  // Two kinds: SPIKE alerts ring in the bell; TARGET alerts (fixed business targets that are missed on
  // > 1 day in 3) go to the bell's separate "Targets missed" section, refreshed weekly, no unread badge.
  // ───────────────────────────────────────────────────────────────────────────────────────────
  // How far a target miss must go beyond its bar (relative) before it is shown red instead of amber.
  targetRedMargin: 0.25,

  // #1 Revenue down vs the previous equal 7-day period (Overview / Sales numbers). Bar per channel;
  // channels not listed are skipped (Zepto, Instamart, CRED, Firstcry, Offline: too small / lumpy).
  // The window ends revenueLagDays before yesterday so Flipkart / Myntra reports have landed.
  revenueDropPct: { Overall: 10, Shopify: 10, Amazon: 10, Blinkit: 10, EBO: 10, Flipkart: 20, Myntra: 20 },
  revenueLagDays: 3,
  // #2 Return % (resolved, the Sales-tab Return % tile) over the latest mature 7 days. Spike bar per
  // channel; Flipkart / Myntra spike only above their own normal (their 20% is a Targets-missed target).
  // Blinkit / Zepto / Instamart have no returns data and are skipped. Firstcry needs a volume floor.
  returnPctMax: { Shopify: 20, Amazon: 20, CRED: 20, Firstcry: 20, Flipkart: 38, Myntra: 40 },
  returnPctTarget: { Flipkart: 20, Myntra: 20 },
  returnMinGross: { Firstcry: 100000 },        // ₹ gross in the window below which Firstcry isn't checked
  // #5 EBO return %   #6 Offline credit-note rate
  eboReturnPctMax: 10,
  offlineCreditNotePctMax: 10,
  // #3 Warehouse fill rate and #15 allocation: weekly TARGETS (warning / critical) plus a SPIKE when a
  // warehouse is more than this many points below its own previous-4-week average.
  fillRateMin: 80,
  allocationWarnMin: 80,
  allocationCritMin: 60,
  fillRateDropPts: 10,
  // #7 D2C sub-category return % jump (tightened per backtest: 2x, ₹1.5 L, top 3)
  subCatReturnMultiple: 2,
  subCatMinReturnRs: 150000,
  subCatTopN: 3,
  // #8-#11 P&L (the P&L page's own kpiSummary on the latest mature 7 days). Bars come from PNL_RULE_BARS
  // (+ overrides) except where set here. D2C CM1 38.5 / COGS 43 per the backtest. SnD bars per channel
  // from the backtest (≈ p90 + 1 pt). Offline (CM1 / GM / COGS) and CRED COGS are far off their bars every
  // week, so they are TARGETS (Targets missed), not spikes.
  // ON since 2026-11-03: Suraj read the live D2C P&L for 1-31 Oct (CM1 39.2 / COGS 41.9 / SnD 18.9) and it matches
  // the headless render exactly (docs/ALERTS_PHASE2_BACKTEST.md, "P&L reconciliation"); the Phase 1 notes were wrong.
  pnlAlertsEnabled: true,
  pnlBarOverrides: { shopify: { cm1: 38.5, cogs: 43 } },
  pnlSndMax: { shopify: 20, amazon: 31, flipkart: 28, ebo: 13, offline: 12, blinkit: 45, zepto: 33, instamart: 32 },
  pnlTargetOnly: { offline: ['cm1', 'gm', 'cogs'], cred: ['cogs'] },
  // #12 ROAS down (Ads-page ROAS) — bar and the spend floor come from ADS_RULES (20%, ₹50 k both periods)
  // #13 Unattributed spend share of spend (admin only; a TARGET: Meta and Zepto sit above it most weeks)
  unattributedShareMax: 0.20,
  // #14 OOS loss (₹ lost so far on out-of-stock SKUs): overall and any single category
  oosOverallWarn: 3500000, oosOverallCrit: 4000000,
  oosCategoryWarn: 1200000, oosCategoryCrit: 1500000,
  // #16 Courier spike: a courier's RTO or delivery % more than kSd standard deviations from its own
  // normal (previous 4-8 weekly windows), only above a shipment floor and a minimum gap in points.
  courierSpikeSd: 2.5, courierSpikeMinShipments: 1000, courierSpikeMinPts: 2,
  // #17-#21 Logistics TARGETS (latest mature 7 days, forward)
  rtoTargetMax: 8, codRtoTargetMax: 17, prepaidRtoTargetMax: 2,
  deliveredWithin3dOfPickupMin: 80, deliveredWithin5dOfOrderMin: 80,
  // #22 Cost per shipment TARGET (₹)   #23 cost per kg vs trailing 3 months   #25 freight % of GMV vs trailing 3 months
  costPerShipmentMax: 90, costPerKgUpPct: 20, freightPctUpPts: 1.5,
  // #24 Courier invoice not loaded: month M-1 is expected from the invoiceExpectedDay of month M; fires if
  // a courier that shipped that month has no invoice rows, or invoiced AWBs / shipments is below the coverage.
  invoiceExpectedDay: 25, invoiceCoverageMin: 0.95,
  // #26 LTV:CAC floor (CUSTOMER_RULES.ltvCacMin), held this many consecutive 28-day periods
  customerHeldPeriods: 2,
  // #30 / #31 support floors (the page has none): minimum interactions / orders in both periods
  supportEscMinInteractions: 200, supportPer100MinOrders: 200,
}

// ONE status rule for every page, phone and desktop (live feedback 1, item 2): statusFor(key, value, ctx) ->
// 'good' | 'warn' | 'bad' | null (null = no target, neutral).
//   ctx.channel   an Overview channel key (Shopify, Amazon, ...): Return % then uses that channel's own limit
//                 (returnPctByChannel, the P&L returns bars), as the desktop channel cards do.
// Otherwise the approved desktop targets (DESKTOP_METRIC_TARGETS, 12 Dec 2026) win, falling back to
// METRIC_TARGETS for keys the desktop table does not define. Direction-aware (lowerIsBetter).
export function statusFor(key, value, ctx = {}) {
  if (value == null || !isFinite(value)) return null
  if (key === 'returnPct' && ctx.channel != null && returnPctByChannel[ctx.channel]) {
    const c = returnPctByChannel[ctx.channel]
    return value > c.red ? 'bad' : value > c.amber ? 'warn' : 'good'
  }
  const t = key in DESKTOP_METRIC_TARGETS ? DESKTOP_METRIC_TARGETS[key] : METRIC_TARGETS[key]
  if (!t) return null
  // inclusive: the limit itself already counts as that colour (value <= red / value >= red), used by the
  // inventory DOI rules that have always been written as "<= 15".
  const inc = !!t.inclusive
  if (t.lowerIsBetter) return (inc ? value >= t.red : value > t.red) ? 'bad' : (inc ? value >= t.amber : value > t.amber) ? 'warn' : 'good'
  return (inc ? value <= t.red : value < t.red) ? 'bad' : (inc ? value <= t.amber : value < t.amber) ? 'warn' : 'good'
}
export const metricStatus = statusFor

// Text colour for a status (null = default ink).
export function statusColor(status) {
  return status === 'bad' ? C.red.tx : status === 'warn' ? C.amber.tx : status === 'good' ? C.green.tx : null
}

// ── Desktop revamp targets (docs/responsive/METRIC_TARGETS_PROPOSAL.md, approved by Suraj 12 Dec 2026) ──
// NEW keys, read ONLY by src/overview/desktop/. Nothing above changed: METRIC_TARGETS (and its
// returnPct 8 / 15 that the mobile tiles read) stays exactly as it was until a separate approval.
// Same shape as METRIC_TARGETS. Rule behind the numbers: baseline of the last matured months,
// amber 10 % worse, red 25 % worse (on the failure share for rates near 100), rounded to 0.5 pt;
// where ALERT_RULES already had an approved bar, that bar is the red value.
export const DESKTOP_METRIC_TARGETS = {
  returnPct: { lowerIsBetter: true, amber: 19.5, red: 22 },
  delPct: { lowerIsBetter: false, amber: 90, red: 89 },
  rtoPct: { lowerIsBetter: true, amber: 8, red: 9.5 },
  slaBreachPct: { lowerIsBetter: true, amber: 11.5, red: 13 },
  zRtoPct: { lowerIsBetter: true, amber: 0.8, red: 0.9 },
  fasr: { lowerIsBetter: false, amber: 83.5, red: 81 },
  rasr: null, // no clear "good" direction
  // NDR uses the Logistics page's definition (NDR shipments / total shipments; resolved = NDR shipments later delivered).
  // Sep-Oct 2026 (matured months, like the other logistics targets) mean 16.36 % and 53.51 %; amber 10 % / red 25 % worse
  // (failure share for resolved), rounded to 0.5.
  ndrPct: { lowerIsBetter: true, amber: 18, red: 20.5 },
  ndrResolvedPct: { lowerIsBetter: false, amber: 49, red: 42 },
  repeatRate: { lowerIsBetter: false, amber: 28, red: 23.5 },
  stockoutRiskSkus: { lowerIsBetter: true, amber: 200, red: 250 }, // red = ALERT_RULES.fleetStockoutSkus
  deadStockUnits: null, // no history and no approved rule yet
  // Moved here from inline code (live feedback 3), thresholds exactly as they were - no behaviour change.
  // doiTile: Inventory Health "Days of inventory" tile (phone + desktop): red at <= 15 days, otherwise neutral-good.
  doiTile: { lowerIsBetter: false, inclusive: true, amber: 15, red: 15 },
  // doiBand: Sales/Overview inventory DOI bands (api/_inventory_shared.js DOI_BANDS): <= 2 red, <= 15 amber, else green.
  doiBand: { lowerIsBetter: false, inclusive: true, amber: 15, red: 2 },
  // rtoPctAllShipments: the old Logistics page RTO % (RTO / ALL shipments): red above 15 %, never amber.
  rtoPctAllShipments: { lowerIsBetter: true, amber: 15, red: 15 },
}

// Channel Return % limits (red) from the P&L returns bars (PNL_RULE_BARS / PNL_RULE_BAR_OVERRIDES, 27 Oct);
// amber is 2 points below. Keys are the Overview channel keys (chMap). Channels with no return data in the
// payload (Blinkit, Zepto, Instamart, International) are in the table so a limit exists if data arrives, but the
// Overview shows "—" for them today.
export const returnPctByChannel = {
  Shopify: { amber: 23, red: 25 }, Amazon: { amber: 18, red: 20 }, Flipkart: { amber: 13, red: 15 }, Myntra: { amber: 13, red: 15 },
  Blinkit: { amber: 3, red: 5 }, Instamart: { amber: 3, red: 5 }, Zepto: { amber: 3, red: 5 },
  CRED: { amber: 8, red: 10 }, Firstcry: { amber: 8, red: 10 }, Nykaa: { amber: 8, red: 10 }, Scapia: { amber: 8, red: 10 }, EBO: { amber: 8, red: 10 }, offline_sales: { amber: 8, red: 10 },
}

// Status ('good' | 'warn' | 'bad' | null) for the desktop keys above; null target or value = neutral.
export const desktopStatus = statusFor
export const channelReturnStatus = (channelKey, value) => (returnPctByChannel[channelKey] ? statusFor('returnPct', value, { channel: channelKey }) : null)


// ── Action cards (docs: navigator_handoff/laptop_polish/ACTIONABLE_INSIGHTS_PLAN.md) ─────────────────────────────────────────
// Every threshold an action rule uses lives here. "// proposed" = no value in the plan: a conservative default, to be confirmed.
// Each page has its own block (ACTION_<PAGE>) so page work never touches another page's numbers.
export const ACTION_RULES = {
  topActions: 5,              // Overview "Top actions": how many, across pages
  topPerOwner: 2,             // review 24 Dec: at most this many cards per owner team in Top actions, so one team cannot fill all 5
  maxPerPage: 6,              // review 24 Dec: cards shown per page before "Show all N"
  minImpactInr: 10000,        // proposed: an action whose ₹ impact is known and below this is not shown
  daysPerWeek: 7,
  daysPerMonth: 30,           // converts a weekly / daily ₹ to "a month" for the ranking
  segmentChurnShare: 0.2,     // proposed: share of a customer segment's monthly revenue treated as at risk ("Cannot lose them" etc.), review 24 Dec
}

export const ACTION_OVERVIEW = {
}

export const ACTION_SALES = {
  // Channel gross down: plan "at least 10%, or at least 5% and ₹50 L+" (same numbers as the Overview Needs attention rule)
  dropPct: 10, dropSoftPct: 5, dropSoftInr: 5000000,
  minChangeInr: 100000,        // proposed: a channel / SKU change under ₹1 L is noise (audit: SKU bar ₹1 L)
  minPrevInr: 500000,          // proposed: the previous period must be at least ₹5 L, so a tiny channel's % swing is not an action
  skuDropPct: 25,              // plan: SKU down at least 25%
  skuMinPrevInr: 200000,       // proposed: the SKU sold at least ₹2 L in the previous period
  stockDrivenShare: 40,        // proposed: when this % of the biggest SKU drops are Low / Critical / out of stock the driver is stock
  lowStock: ['Out of Stock', 'Critical', 'Low'],
  topSkus: 5,
  // Sale-period guard: a previous period that overlaps one of these windows is not a normal week, so "down vs previous" demand rules stay quiet.
  saleGuardMinDays: 3,         // proposed: overlap days that make the previous period a sale period
  saleWindows: [               // proposed: no sale calendar exists in the code (vc-event-calendar.json is empty); edit this list
    { name: 'Black Friday sale', start: '2026-11-20', end: '2026-11-30' },
    { name: 'Diwali sale', start: '2026-11-01', end: '2026-11-10' },
    { name: 'Christmas sale', start: '2026-12-20', end: '2026-12-26' },
    { name: 'Republic Day sale', start: '2026-01-19', end: '2026-01-26' },
    { name: 'Black Friday sale', start: '2025-11-20', end: '2025-11-30' },
  ],
  // Return % above the bar: the channel's own red limit (returnPctByChannel); impact = the part above the bar.
  // Product-level bar (Return analysis): a product this far over is named even when the channel as a whole is under its limit.
  productReturnPct: 15,        // proposed
  productMinLostInr: 500000,   // proposed: ₹5 L lost to returns / cancels in the range
  // D2C Return analysis page limits (the red numbers the page itself shows: ReturnAnalysisV2 LIMITS)
  returnLimits: { cancelPct: 4, rtoPct: 12, cirPct: 12, exchangePct: 8, totalReturnPct: 25 },
  codGapPts: 10,               // proposed: COD total return % above prepaid by this many points
  codMinSharePct: 10,          // proposed: COD must be at least this % of gross
  wrongItemMinInr: 100000,     // proposed: wrong / missing item returns of at least ₹1 L
  exchangeBarPct: 15,          // page rule (exchTone): Exch % >= 15 is red
  exchangeMinInr: 100000,      // proposed
  cancelUnknownPct: 20,        // proposed: more than this % of cancels with no cancel date is a Data check
  zeroMinAvgOrders: 5,         // proposed: a channel that averages at least this many orders a day but shows 0 on the latest day
  // Pace: only when a monthly target is loaded (none exists in the data today, so the rule stays silent)
  paceBehindPct: 5,            // proposed
}

export const ACTION_ADS = {
  // Existing bars are reused as they are: ADS_RULES.minSpend (product floor), noSalesSpend / noSalesRoas, unattributedShare,
  // roasDropPct / roasDropMinSpend. Every ₹ impact is per week: a range total divided by its days x ACTION_RULES.daysPerWeek.
  campaignMinSpend: 25000,       // proposed: a campaign / ad type needs this ₹ spend in the range to be called below breakeven or no-sales
  campaignNoSalesMinSpend: 10000, // proposed: spend with zero revenue above this = pause (same ₹ as ADS_RULES.noSalesSpend)
  spendUpPct: 25,                // proposed: 'spend up, ROAS down': spend ▲ at least this % vs the previous period
  channelBeTolerancePct: 2,      // proposed: a channel within this % below its breakeven is marginal, not flagged
  scaleRoasAboveBePct: 50,       // plan: 'ROAS well above breakeven' = +50% or more (the same 'well above' step the page caption uses)
  scaleMinSpend: 20000,          // proposed: a product / channel needs this ₹ spend to be a scale-up candidate (below it the ₹ is noise)
  scaleSpendMaxUpPct: 10,        // proposed: 'spend flat or down': spend ▲ at most this % vs the previous period
  scaleExtraSpendPct: 20,        // proposed: the upside is counted on this % more spend at today's ROAS
  saleWindows: [                 // proposed: a previous period that overlaps one of these is a sale, so 'down vs previous' is partly seasonal
    { name: 'Black Friday', start: '2026-11-20', end: '2026-11-30' },
  ],
  namesShown: 3,
  exportName: 'ads_actions',
}

export const ACTION_PNL = {
  perMonthDays: 30,           // P&L ₹ impacts are the selected period scaled to 30 days (so cards compare across period lengths)
  sndPctMax: 25,              // S&D above this % of net: check weight slab / courier (plan: audit extra, works without COGS)
  cogsOverNetPct: 100,        // COGS above this % of net = data problem, not a business action
  scaleCm2Mult: 2,            // proposed: a product "scales" when CM2 % is at least this multiple of the tab's CM2 target
  scaleMinRoas: 3,            // proposed: and ROAS is at least this
  maxNames: 3,                // products named in a sentence
  maxExportRows: 200,
}

export const ACTION_INVENTORY = {
  // Health: reorder top sellers (plan H1)
  topSellers: 50,                                   // the plan: top 50 SKUs by avg sale
  reorderStatuses: ['Out of Stock', 'Critical', 'Low'],
  targetDays: 30,                                   // days of sale a PO should cover: same 30 days the feed's `inventoryShort` uses
  reorderMinUnits: 100,                             // proposed: a reorder under this many units is not worth a card line
  // Transfer instead of buy (plan H2)
  transferLocMinSale: 5,                            // location avg sale per day (audit)
  transferMinExcess: 500,                           // donor warehouse holds at least this many units (plan)
  transferKeepDays: 45,                             // donor keeps this many days of its own sale: the page's Excess bar
  transferMinQty: 100,                              // proposed
  // Overstock / dead (plan H3)
  overstockMinUnits: 1000,                          // plan: Excess SKU with >= 1,000 units
  overstockSkusNamed: 3,
  // Allocation off band (plan H4)
  allocMinAvgSale: 500,                             // audit: warehouse avg sale per day, keeps CHN (64/day) out as noise
  // Raw stock not ready to ship (audit)
  rawMinUnits: 500,                                 // audit
  rawCoverDays: 7,                                  // audit: ready-to-ship under 7 days of sale
  // Lead time longer than cover (plan H8)
  leadMinSale: 5,                                   // proposed: SKU sells at least this many units a day
  leadStatuses: ['Out of Stock', 'Critical'],
  // Out of stock loss (plan O1, O2, O3)
  oosTopN: 10,                                      // plan: top 10 SKUs by daily loss
  oosLongMinSkus: 5,                                // proposed: fewer SKUs out for > OOS_RULES.longDays are not a pattern
  oosStockMinUnits: 20,                             // proposed: OOS yet stock on hand: ignore a handful of units
  oosStockMinDailyLoss: 1000,                       // proposed: ₹ a day, SKUs under this are not listed
  // Inward (plan I2, I3, I1)
  rejectMinPct: 3,                                  // plan (audit): vendor rejection at or above this %
  rejectBadPct: 10,                                 // proposed: at or above this the card is red
  rejectMinUnits: 500,                              // plan (audit): received + rejected units
  internalVendor: /(_INTERNAL|INTERNAL_|b2b_ret|VADGAON_RETURN|VADGAON_RET)/i, // pseudo vendors (internal transfers / returns), not suppliers
  overInwardMinUnits: 2000,                         // audit
  overInwardSalesShare: 0.25,                       // audit: sold under 25% of what came in
  unmappedMinUnits: 100,                            // same floor as the existing Inward line
  // Incoming (open POs, plan I5)
  lateMinPending: 200,                              // proposed: pending pieces overdue per vendor
  lateVendorsNamed: 3,
  // Sales & allocation (plan S1, S2, S4)
  routeMinUnits: 500,                               // proposed: avoidable far-shipped units needed for the card
  placeMinUnits: 500,                               // proposed
  surgeMinUnits: 100,                               // proposed: riser SKU sells at least this many units on the last day
  surgeMinGrowthPct: 100,                           // proposed: and at least doubled
  surgeCoverDays: 3,                                // proposed: ready-to-ship cover under this many days
  namedSkus: 3,
}

export const ACTION_LOGISTICS = {
  roundTripInr: 180,          // proposed (audit): freight lost on one extra RTO (forward + return leg), used for the ₹ on RTO cards
  rtoMix: { minExcess: 100, minShare: 0.03 },       // courier RTO above what its zone mix expects: at least 100 excess RTOs (audit floor) on a courier with 3%+ of volume; gap from PERF_RULES.rtoGapPts
  stuck: { minCount: 100, minShare: 0.2, maxNames: 3 },  // proposed: shipments in transit more than 5 days past EDD (critical_stuck) per courier; names couriers with 100+ or 20%+ of the stuck total
  edd: { minVolume: 300, maxNames: 2 },               // courier x zone with 300+ shipments and EDD miss 3+ pts above blended (PERF_RULES.eddGapPts)
  cod: { rtoMult: 3, minCodShareOfRto: 60, targetRtoPct: 12 },  // COD RTO % at least 3x prepaid and COD at least 60% of RTOs (plan); target 12% from the audit
  reverse: { cancelledPct: 5, slowShare5d: 40, minShare: 0.03 }, // reverse: cancelled pickups 5%+ (existing "Failed pickups" line); 5+ day in-transit share 40%+ is slow // proposed (40)
  ndr: { minOpen: 100, minShare: 0.02 },              // open NDRs (not delivered, not RTO) of 100+ on a courier x payment above blended NDR %
  dataCheck: { reasonCoveragePct: 80 },               // proposed: RTO reasons recorded for under 80% of RTOs is a data problem, not an action
  reasons: { rejected: 5, unreachable: 4, mismatch: 3, delayed: 3, outOfArea: 2, maxLines: 4 },  // proposed: min % of RTO for the new "What to act on" lines (the original 4 keep their mins in perfInsightRules.js); at most 4 lines shown (was 3)
  maxActions: 5,
}

export const ACTION_LOGISTICS_COST = {
  lfl: { minN: 50, gapPct: 10, maxNames: 2 },         // same lane (zone, slab, leg): both couriers 50+ parcels, 10%+ apart (COST_RULES.lfl.gapPct)
  overWeight: { watchPct: 30, gapPts: 5, minImpactInr: 100000 },   // billed in a heavier slab than declared: above 30% or 5+ pts over blended; minImpactInr proposed (1 L over the months shown)
  drift: { minPct: 15, minCpsPct: 5, minMonths: 2, minKgBase: 10000 },           // proposed: cost per kg up 15%+ (page watches 5%) since the first month with 100+ parcels, cost per parcel also up 5%+ (else it is lighter parcels in the mix, not a rise); 10,000+ kg in the latest full month
  lane: { minTrips: 8, minVarianceInr: 100000 },      // FTL/PTL lane billed above its rate card: 8+ priced trips (plan), at least 1 L over card // proposed (1 L)
  vendor: { shareWatch: 0.6, minTrips: 10 },          // one transporter above 60% of FTL/PTL spend (COST_RULES.freight.topShareWatch); benchmark vehicle needs 10+ trips // proposed (10)
  tpl: { gapMult: 1.25, minUnits: 5000, minImpactInr: 100000 },    // 3PL partner 1.25x blended per unit (COST_RULES.tplPartner.gapMult); 5000+ units // proposed
  data: { unpricedPct: 2, badZoneN: 1000 },           // proposed: unpriced invoice lines worth 2%+ of the spend, or 1,000+ rows with a bad zone, raise a Data check
  maxActions: 5,
}

export const ACTION_CUSTOMER = {
  // Overview
  ltvCacMarginMin: 3,         // O1: LTV:CAC on margin below this (same bar as INTEL_RULES.overview.ltvCacTarget and CUSTOMER_RULES.ltvCacMin)
  stepPct: 25,                // O2: spend AND new customers both down by more than this % (last 7 vs first 7 complete days); same as INTEL_RULES.overview.stepPct
  stepWindow: 7,              // O2: days in each window
  stepMinDays: 14,            // O2: needs this many complete days (the existing 14-day guard; below it the card stays silent)
  // Acquisition
  cacUpPct: 10,               // A1: CAC up at least this % while ROAS down (same as CUSTOMER_RULES.cacUpPct)
  costlyDays: 2,              // A2: at least this many days with CAC above average + 1 std-dev (the Acquisition tab's "costly" band)  // proposed
  costlyMinCacUpPct: 15,      // A2: ... and a costly day averages at least this % above the average CAC  // proposed
  // Retention
  m1DropPts: 0.5,             // R1: latest complete cohort M1 below its 12-cohort average by this many pts (same as CUSTOMER_RULES.m1DropPts)
  m1MinCohort: 1000,          // R1: cohort size floor (same as CUSTOMER_RULES.m1MinCohort)
  // Purchase behaviour
  dueMinCustomers: 10000,     // B1: a category needs this many customers due to repurchase  // proposed (audit: minimum 10,000)
  dueTopCategories: 4,        // B1: categories named
  dueConversionPct: 1,        // B1: ₹ estimate = due customers x this % x average order value (audit: 1%)  // proposed
  // Segments
  cannotLoseMinCustomers: 1000, // S1: same floor as INTEL_RULES.segments.cannotLoseMinCustomers
  migrationMinCustomers: 10000, // S3: a segment step (e.g. Recent Users to About To Sleep) of at least this many customers  // proposed
  othersMinSharePct: 5,       // data check: 'Others' RFM bucket holds at least this % of the 12-month revenue  // proposed
  // Spend & discounts
  discountGapPts: 5,          // D1: first-order discount repeat gap (same as CUSTOMER_RULES.discountGapPts)
  discountedOrderPct: 75,     // D2: a category where at least this % of orders used a discount (audit)
  discountAvgDiscPct: 10,     // D2: ... at an average discount of at least this %  (audit)
  discountMinOrders: 1000,    // D2: category order floor  // proposed
}

export const ACTION_SUPPORT = {
  frtMaxCards: 2,             // K1: channels named (worst two against target, as the page's own line)
  missedHourMinSharePct: 10,  // K4: an hour's missed-call share must be at least this %  // proposed
  missedHourMinCalls: 50,     // K4: ... on at least this many calls in that hour  // proposed
  missedHoursNamed: 3,        // K4: hours named
  driverRisePct: 10,          // K2: a contact driver up at least this % (7 days vs the 7 before)  // proposed (plan: 3%, too noisy on 20+ drivers)
  driverMinRise: 50,          // K2: ... and by at least this many contacts  // proposed
  driverCards: 3,             // K2: most-rising drivers named
  pendingMinOver: 20,         // K3: a resolver group needs this many tickets over 8 days (= SUPPORT_INSIGHT_RULES.pending.minGroupTickets)
  pendingOverShare: 0.15,     // K3: ... and this share of its pending tickets (= SUPPORT_INSIGHT_RULES.pending.overShare)
  pendingGroupsNamed: 3,      // K3: groups named per card
  escalationMinCount: 50,     // K5: escalations in the latest period  // proposed (audit: floor of 50 on a tiny base)
  unassignedMinShare: 0.2,    // K6 data check: 'Unassigned' holds at least this share of all agent interactions  // proposed
}

export const ACTION_ALLOC = {
  minImpactInr: 1000,        // proposed: a ₹ figure under this is left off the card
  returnCostInr: 180,        // proposed: round-trip freight per extra return (audit estimate), used only for the far-warehouse card
  perm: ['logistics:cost', 'logistics:cost:all', 'logistics:cost:b2c', 'logistics:cost:b2b'], // same keys as hasCostAccess
}

export const ACTION_WEBSITE = {
  minAvgSale: 1,               // proposed: units / day; "out on the website" SKUs that do not sell are not an action
  minRtd: 50,                  // proposed: ready-to-dispatch units (audit: stops dead / excess items with 1-7 units a day from filling the list)
  minD2cUnits365: 3,           // existing page rule (stockOutRows): 3+ D2C units in 12 months; used when the field is loaded
  liveNoStockMinAvgSale: 5,    // proposed: live with no / critical stock only matters for items that sell at least this many a day
  topN: 5,
  missingFieldShare: 50,       // proposed: Data check when d2cUnits365 is missing on at least this % of SKUs
}

export const ACTION_PRODUCT_COST = {
  over50Pct: 50,              // SKU COGS above this % of its price (the page's own "over 50" attention line)
  costUpPct: 5,               // proposed: cost of a SKU up by at least this % vs last month is an action
  fxMinInr: 100000,           // proposed: exchange-rate impact below this is ignored
  maxNames: 3,
}

// ── Not for sale: never pushed, scaled, discounted or counted as sellable excess ──
// Business rule (Suraj, 26 Dec 2026): spare covers and raw materials are never pushed for sale. Names are matched exactly (case-insensitive)
// against the category / sub-category names in the stock snapshot (inv-data.json) and the sales rows (skuRows). Matched in the data:
//   category    "Sparepart (Chair & Mobility)"
//   sub-category (spare covers) "Deep Sleep Pillow Cover", "Latex Pillow Cover - Cooling Cover", "Latex Pillow Cover - Organic Cotton Cover",
//                "Wedge Cover", "Wedge Plus Cushion Cover"
// No category or sub-category named "Raw materials" exists in the finished-goods data (raw stock is a column, rawInvt); a name containing
// "raw material" is matched anyway so it is covered if one appears. Cast Covers, Mattress Protector and Joystick Cover are sold products and are NOT listed.
// Supply-side items (raw stock not ready, raw material shortage) keep using these SKUs.
export const NON_PUSHABLE_CATEGORIES = [
  'Sparepart (Chair & Mobility)', 'Spare covers', 'Raw materials',
  'Deep Sleep Pillow Cover', 'Latex Pillow Cover - Cooling Cover', 'Latex Pillow Cover - Organic Cotton Cover', 'Wedge Cover', 'Wedge Plus Cushion Cover',
]
const NP = new Set(NON_PUSHABLE_CATEGORIES.map(s => s.toLowerCase()))
// row: anything with category and / or subCategory (stock SKU, sales row).
// Name rules on top of the exact list (PROPOSED, 26 Dec 2026, Suraj to confirm): the stock file calls the category "Spare Parts" and has many cover
// sub-categories the exact list does not name ("Air Cushion Cover", "Cervical Butterfly Pillow Cover", "Latex Pillow Cover", ...). A product is
// never pushed when, case-insensitive:
//   - its category or sub-category contains "spare" (Spare Parts, Sparepart (Chair & Mobility), Spare covers) or "raw material" or "refill" / "replacement"
//   - it is in the category "Covers" and its sub-category ends in "Cover" (pillow / cushion / wedge covers; the sellable "Mattress Protector" is not matched)
//   - its sub-category is a "Joystick Cover" (wheelchair accessory part)
//   - its SKU code is "SPARE", contains "-COVER" / "COVER-" as a part, or is a wheelchair carry bag (…-BAG under Mobility)
// Products that are sold as products stay pushable even if the word "cover" is in the name: "Mattress Protector", "Cast Covers",
// "Ultimate Mattress Topper - Cooling Cover" (a topper), "Deep Sleep Pillow with Polycotton Cover" (a pillow).
export const NON_PUSHABLE_NAME_RULES = { proposed: true }
const NP_TEXT = /spare|raw materials?|\brefill|replacement/
export const isNonPushable = row => {
  const c = String(row?.category ?? '').trim().toLowerCase(), s = String(row?.subCategory ?? row?.sub_category ?? '').trim().toLowerCase()
  if (NP.has(c) || NP.has(s) || NP_TEXT.test(c) || NP_TEXT.test(s)) return true
  if (c === 'covers' && /cover\s*$/.test(s)) return true
  if (/^joystick cover/.test(s)) return true
  const k = String(row?.sku ?? row?.skuKey ?? '').trim().toUpperCase()
  if (k) {
    if (k === 'SPARE' || /^SP-/.test(k) || /(^|-)COVER(-|$)/.test(k) || /(^|-)REFILL(-|$)/.test(k)) return true
    if (c === 'mobility' && /-BAG$/.test(k)) return true
  }
  return false
}

// ── Target plan: "Push products with extra stock" lever (PROPOSED thresholds, Suraj to confirm) ──
// A product (sub-category) is suggested only when its SKUs hold meaningful extra stock: at least `minDoi` days of stock AND at least
// `minSpareUnits` units above the days of cover kept for the rest of the month (`keepCoverDays`). Each product appears once (SKUs grouped).
export const PUSH_LEVER_RULES = { proposed: true, minDoi: 30, minSpareUnits: 100, keepCoverDays: 30, uplift: 0.15 }

// ── Demand planning (Inventory > Demand planning). ALL PROPOSED: change here, nothing else needs to change. ──
export const DEMAND_RULES = {
  proposed: true,
  nowDays: 30, normalDays: 90, trimPct: 0.10, bestWindowDays: 15, bestPercentile: 0.8, bestLookbackDays: 365,
  seasonalDamp: 0.5, trendDamp: 0.5, trendCap: [0.6, 1.6],
  reviewDays: { Import: 30, Domestic: 14, 'In-house': 7 },
  floorDays: { Import: 30, Domestic: 10, 'In-house': 7 },
  defaultLeadTime: { Import: 75, Domestic: 25, 'In-house': 10 },        // used (and flagged) when Lead_Time is blank
  z: { A: 1.65, B: 1.28, C: 1.04 },
  abcCut: [0.80, 0.95], xyzCut: [0.5, 1.0],
  newProductDays: 90, fallenStarDrop: 0.40,
  orderSoonDays: 14, watchCoverLtMult: 1.5,
  overstockDays: { Import: 180, other: 120 },
  coverOkDays: 7,                         // a variant with cover <= 7 days counts as "out" for availability
  effectivelyOosAvailability: 0.5,
  // Variant balance / pricing guard rails
  cm1Floor: 0.25,                          // discounts on extra-stock / slow variants keep CM1 >= 25%
  cm2Min: 0,                               // CM2 (after ads) must stay >= 0: hard stop
  priceRiseCap: 0.15, switchShare: 0.25, defaultElasticity: -1.2, minPriceSteps: 3,
  maxExistingDiscount: 0.30,               // never applied to variants already discounted more than this
  fastCoverDays: 14, slowCoverDays: 90,
  payloadMaxBytesGzip: 2.5 * 1024 * 1024,
}
// Which variant attributes may substitute for each other (colour/pattern within the same size; sizes never swap).
// Unknown category => no swap. PROPOSED.
export const VARIANT_SUBSTITUTE_RULES = {
  default: { swap: [], never: ['size'] },
  Orthotics: { swap: ['colour'], never: ['size'] }, Insoles: { swap: ['colour'], never: ['size'] },
  Footwear: { swap: ['colour'], never: ['size'] }, Pillows: { swap: ['colour'], never: ['size'] },
  Cushions: { swap: ['colour'], never: ['size'] }, 'Mattress Topper': { swap: ['colour', 'cover'], never: ['size'] },
  'Ergo Furniture': { swap: ['colour'], never: ['size'] }, Mobility: { swap: ['colour'], never: ['size'] },
}

// Trends tab (30 Dec 2026, Suraj; r9 31 Dec): spare parts are not sold as products, so the category is left out of Trends & seasonality (rows and the
// demand totals). The category "Covers" is NOT excluded as a whole any more: covers sold as products (Mattress Protector, ...) stay in demand, and only the
// spare / replacement covers (isNonPushable -> notForSale, a per-SKU rule) are left out. The sales-based Units / Revenue YoY headline counts every category,
// as on the Sales page.
export const TRENDS_EXCLUDE_CATEGORIES = ['Spare Parts']
