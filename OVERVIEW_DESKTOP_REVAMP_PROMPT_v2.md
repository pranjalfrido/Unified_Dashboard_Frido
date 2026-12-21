# Navigator desktop revamp: Overview first (prompt for Claude Code, Step 1 = plan only)

Read `CLAUDE.md`, `MOBILE_DESIGN_SYSTEM.md`, `DESKTOP_DESIGN_SYSTEM.md`, `OVERVIEW_MOBILE_REDESIGN_PROMPT.md` and `OVERVIEW_ALIGNMENT_ADDENDUM.md`. Then open **`docs/responsive/mockups/overview_desktop_mockup_v6.html`** in a browser at 100% zoom: it is the target design, sidebar included.

**These four files are untracked in the main folder** (`…\Desktop\mis02\Unified_Dashboard_Frido`), so a new worktree won't have them. After creating the worktree, **copy** (don't move) them into the same paths there and commit them as the first commit on `revamp/desktop`:
- `DESKTOP_DESIGN_SYSTEM.md`
- `OVERVIEW_DESKTOP_REVAMP_PROMPT_v2.md`
- `docs/responsive/METRIC_TARGETS_PROPOSAL.md`
- `docs/responsive/mockups/overview_desktop_mockup_v6.html`

`MOBILE_DESIGN_SYSTEM.md` and the other root `.md` files are also untracked. If any of them is missing in the worktree, copy it the same way and say which ones you copied.

---

## 0. Ground rules for the whole revamp (every step, every page)

### 0.1 Nothing on `main` changes until the whole desktop revamp is finished
- **Your local `main` is about 360 commits behind `origin/main`.** Run `git fetch` and start from `origin/main`. Don't build on the local `main`.
- **One integration branch for the entire revamp: `revamp/desktop`**, in its own worktree (for example `C:\wt-revamp`).
  - Each page or step gets its own branch off `revamp/desktop` (`revamp/desktop-overview`, `revamp/desktop-sidebar`, …) and merges back **into `revamp/desktop` only**.
  - Never merge, rebase onto, push to or open a PR against `main`.
  - Never use `git push --force`.
- **Keep up with main without touching it.** The data bot commits to `main` every day (static cache updates). About once a week, merge `origin/main` **into** `revamp/desktop`, never the other way round. Report any conflicts; don't resolve them by deleting the cache files.
- **Local first.** Build and check on `npm run dev` (with `vercel dev` for the `api/` routes when needed). Pushing a `revamp/*` branch is optional and only for a Vercel preview. A preview is not production and doesn't change `main`. Ask Suraj before the first push.
- **Release at the end, in one go:** one PR from `revamp/desktop` to `main`, opened only when Suraj says the whole desktop revamp is done. Until then, production stays exactly as it is today.
- Even after release, admins get a **"Use new layout" switch** for a week. It is saved in localStorage with try/catch and defaults to the new layout. Old desktop components stay in the code until Suraj approves deleting them in a separate PR.

### 0.2 Mobile must not change
- **The new desktop code only renders at ≥ 1024 px.** Every new component lives under `src/overview/desktop/` (and later `src/<page>/desktop/`) and is chosen with `useBreakpoint().isDesktop`.
  - The mobile branch of each page must stay byte-for-byte the same code path.
  - Phone landscape counts as mobile, as it does today.
- **Shared components in `src/responsive/`:** add desktop behaviour only as an **opt-in prop** (for example `layout="stacked"` on `KpiTile`), with the default equal to today's mobile behaviour. Don't change the default of any existing prop.
- **Mobile screenshot guard, before and after every step:**
  - Use the existing `scripts/responsive/capture-baseline.mjs` / `capture-screens.mjs`.
  - Capture Overview, Sales, P&L, Inventory, Logistics and Customer at **360×780, 375×812, 390×844, 412×915, 768×1024 (iPad portrait) and phone landscape 844×390**.
  - Compare pixel by pixel. **Any mobile difference stops the step.**
- **Number parity:** every number shown at ≥ 1024 px equals today's Overview for the same range (`baseline-numbers.json`). New metrics are additions.

### 0.3 Read-only data
No writes to BigQuery or Supabase. The comments table SQL (later step) is written to `docs/sql/` and not run. Never open `sa_key.json`, `.env` or credential files.

---

## 1. Shell: sidebar and header (shared by every page, built first)
Match the mockup and `DESKTOP_DESIGN_SYSTEM.md` §1b.

**Sidebar**
- **Look:** white, brand "Navigator / Frido · Business OS".
- **Groups:**
  - **Analyse:** Overview, Sales, P&L, Ads
  - **Operate:** Inventory, Logistics, Customer
  - **Workspace:** Documents, NavAI, Inbox
- **Badges:** Inventory shows its stockout count from existing data; Inbox shows its unread count.
- **Bottom:** "Give feedback", then the user card (avatar, name, role, ⋯).
- **Width:**
  - Drag to resize between **200 and 300 px** (default 240). Double-click resets it; arrow keys move it.
  - **Collapse to a 72 px rail** with the brand-row button or Ctrl/⌘ B, with hover tooltips and badges on the icon corner.
  - It starts as the rail automatically at **≤ 1280 px** unless the user chose otherwise.
  - Width and state are saved in `localStorage` (`nav.sidebar`, with try/catch).
- **Items are real links** (router `Link`), so Ctrl/⌘+click and keyboard focus work. Existing access rules (`allowedTabs`) decide which items show; this file grants nothing.
- Sub-pages (Sales channels, P&L Product Cost, Logistics Cost, and so on) keep today's routes. The old hover flyouts must not cover page content.
- **The mobile bottom nav and its "More" sheet don't change.**

**Header**
- Title on the left.
- Right side: freshness pill ("Updated 10 Dec, 7:49 am"), live users, date range, a **"vs" chip showing the comparison period** (the same previous-equal-period logic as today), Refresh, and the bell with its count.

## 2. Overview page (top to bottom, as in the mockup)
Build it as **`OverviewDesktopV2`** in `src/overview/desktop/`, one file per section. `App.jsx` only switches between V2 (≥ 1024 px) and the existing mobile Overview.

**1. Needs attention**
- Up to 5 cards in one row, rule-based (not AI), using only the page's numbers plus `metricTargets.js`.
- **Rules:**
  - the channel with ≥ 10% revenue drop and the largest ₹ drop
  - the stockout-risk count, plus how many are top-50 sellers
  - channels whose Return % is above **their own channel limit** (see §3 fix 2)
  - any SLA below its target
  - the 1–2 fastest-growing channels (shown as a positive card)
- Order by severity, then ₹ impact. Each card links to its page. Hide the row if no rule fires.

**2. Sales trend (left, wide)**
- **7 KPI tiles:** Gross, Net, Orders, Units, AOV, ASP, Return %.
  - Same size, in one even row.
  - Each tile has the label, the value, then a bottom row with ▲/▼ (left) and a 54×18 sparkline (right).
  - Clicking a tile charts that metric. The selected tile gets the glow plus a 3 px green top accent, and its sparkline turns green.
  - On desktop the ▲/▼ is always on its own row under the value, on every KPI tile on the page.
  - It must fit at 1280 / 1366 / 1440 / 1920 without wrapping or clipping. Use short labels ("Gross rev"), value font `clamp(15.5px,1.25vw,19px)`, and a right column of `clamp(300px,24vw,350px)`.
- **Chart:**
  - current line + area, previous period dashed
  - hover tooltip (date, value, ▲/▼, previous value and date)
  - light weekend shading
  - Daily / Weekly / Monthly toggle (existing `groupHeroTrend`)
- **Today is partial.** If the range includes today:
  - draw today's segment dotted, with a "today · partial" label
  - compute ▲/▼ on **complete days only**, against the same number of days
  - add an "include today" toggle
  - **Apply the same fix to mobile** (see §4). It's a logic fix, not a layout change, and Suraj approves it separately.
- Remove "Prev Period" as a KPI on desktop.

**3. Right column**
- **Month pace** shows only when the range starts on the 1st and sits inside the current month:
  - projected total = full-day MTD ÷ full days × days in month
  - a bar with a "last month at this point" marker
  - last month's total, pace vs last month, and the daily run-rate
  - "Set target →" is a placeholder link
- **Where gross revenue goes:** one stacked bar plus a 3-column legend (name · ₹ · %).
  - The parts are Net revenue · GST & other · Cancelled · RTO · Customer returns (CIR), using the existing `salesMetrics()` values.
  - "GST & other" = gross − net − the three return parts. **The parts add up exactly to gross; add a test.**
- The right column is exactly as tall as the Sales trend card.

**4. Channels table** (replaces the 11 equal cards)
- Columns: logo, revenue, share bar, ▲/▼, orders, AOV, net revenue, Return % (status from the channel limits) and a daily sparkline from `dailyArr`.
- Channels under 1% share fold into one expandable row. Gross / Net toggle.

**5. Products (left) + States (right)**
- **Products:**
  - Tabs: Top sellers / Growing / Declining / High returns.
  - Columns: rank, sub-category (with category under it), revenue + share, ▲/▼, units, ASP, Return %, net revenue.
  - Top 8, with search and "See all".
- **States:**
  - A region split bar. The state→region map goes in config; name the file.
  - The top 11 states with bar, ₹, share and ▲/▼.
  - Tabs States / Cities / Map. **The current India map moves into the Map tab.**

**6. Marketing & customers**
- **Marketing:**
  - Ad spend, ROAS (`overallRoas`), and CAC (D2C, existing `customer.js` formula).
  - Spend + ROAS by platform: Meta+Google, Amazon, Flipkart, Blinkit, Zepto, Instamart, Myntra, each separately. Hide a row only if it has zero spend.
- **Customers (D2C):**
  - A New vs Repeat revenue split bar.
  - 6 tiles: Customers, New customers (% of total), Repeat rate, Orders per customer, LTV, LTV : CAC (target ≥ 3x).
  - Below the tiles, an AOV new vs repeat row.
  - Say which `/api/customer` fields already exist. Anything new needs its cost stated, and no invented formulas.

**7. Logistics & ops**
- Keep the matured-window logic. Show it as a badge: "MATURED · 28 Oct – 27 Nov · latest complete 30 days".
- **Delivery health:**
  - 8 tiles (Delivered %, RTO %, Zero-attempt RTO, SLA breach, First attempt, Reattempt, NDR %, NDR resolved), each with ▲/▼ vs the previous matured window of the same length, plus its target.
  - A "where shipments ended up" bar.
- **Speed & SLA** (Forward / RTO / Reverse):
  - end-to-end days
  - stage bars, with the "don't add up" note
  - SLA-met bars with a target marker and "x of y · target"
- All existing logistics metrics must still be on the page.

**8. Inventory (all facilities combined)**
- **5 tiles:** stockout-risk SKUs, top sellers at risk (of the top 50 by revenue), dead stock, stock value, DOI (with the top-20 DOI as secondary text).
- **Stock-health bar by value** (Critical / Low / Healthy / Excess > 45 d / Dead), using the existing status logic and COGS valuation.
- **"Top sellers by stock position" table:**
  - Tabs: Running low / Overstocked / Not selling, with counts.
  - Columns: product + SKU, category, total stock, average sales per day over 7 days, days of cover, "warehouses short" (facilities under 7 days of cover), revenue at risk per week or excess ₹, status.
  - 6 rows + "See all".
  - Reuse the Inventory Health and `scripts/weekly-review/` logic.

**9. Data status:** freshness per source, "Targets are examples until set", and a link to metric definitions.

Sections 4–9 sit under collapsible headers (`CollapsibleSection`), expanded on desktop. Sections below the fold render lazily.

## 3. Four fixes found in the data and code (all required)
1. **Targets come from data, not examples.**
   - The mockup's grey targets (SLA breach ≤ 8%, first attempt ≥ 85%, NDR ≤ 12%, processed in 24 h 95%, delivered within 3 days of pickup 78%, …) are placeholders. With them, every logistics tile is red every month: Sep–Oct actuals were 68–78% processed in 24 h and 61–63% delivered within 3 days.
   - Use the values in `docs/responsive/METRIC_TARGETS_PROPOSAL.md` once Suraj approves them in chat. Until then, show **no** target status: neutral tiles, "target not set".
   - For SLA-met targets, which have no approved values, propose values from the last 3 matured months using the same rule as the proposal file (amber 10% worse, red 25% worse than baseline) and list them. Don't apply them.
2. **Return % uses per-channel limits.** Today's global rule (amber > 8, red > 15) turns D2C, Amazon and Flipkart red permanently. Use the returns bars already approved in `PNL_RULE_BARS` / `PNL_RULE_BAR_OVERRIDES` as red, with amber 2 points below:
   - D2C 25 · Amazon 20 · Flipkart/Myntra 15 · Blinkit/Instamart/Zepto 5 · CRED/Firstcry 10 · EBO/Offline 10
   - Add `returnPctByChannel` to `metricTargets.js`. The company tile uses the proposal file's value.
3. **Net revenue fallback.** `DailyChannelTable` uses `d[ch + '_net'] ?? d[ch]`, which falls back to **gross** when `_net` is missing. Before building the net column and sparklines on `dailyArr`:
   - report which channels and days fall back for 26 Nov – 7 Dec
   - check whether that explains the table vs KPI gap (₹24.01 Cr vs ₹22.57 Cr)
   - propose a fix, but don't change the formula without approval
4. **Scope labels.**
   - Overview AOV/ASP are `blendedAOV`/`blendedASP` (all channels); Sales Overall uses `scopedAOV`/`scopedASP` (6 channels).
   - Repeat rate comes from the Customer API (D2C) on Overview and from `repeatCusts / nCusts` on Sales.
   - Keep both, and label each tile's scope ("all channels", "6 channels", "D2C").

## 4. Mobile: optional improvements (separate, only if Suraj approves)
The mobile layout is not touched by this revamp. These are **proposals** for a later, separate step. Each is opt-in and listed so Suraj can pick:
- **M1 Partial-day fix (logic):** the same complete-days ▲/▼ as desktop. It fixes the misleading ▼ when the range includes today. *Recommended.*
- **M2 Needs attention:** the same rule-based items as a swipeable row of cards under the master trend card.
- **M3 Month pace:** one compact card under the master card (projected month, pace vs last month).
- **M4 Where gross revenue goes:** one stacked bar plus 5 rows, collapsed by default.
- **M5 Channels:** the top 4 as cards, the rest as a compact ranked list. This replaces the long scroll of 11 equal cards.
- **M6 Sparklines** in the master card's KPI tiles.

## 5. Step 1 deliverable: write `docs/responsive/OVERVIEW_DESKTOP_PLAN.md`, then STOP
1. **Git plan:**
   - confirm `revamp/desktop` was created from up-to-date `origin/main` in a new worktree
   - list the step branches
   - confirm nothing will touch `main`
2. **Data map:** for every item in the mockup, give its source (variable, endpoint or static file) and status: Ready / Small change / New data. Cover especially:
   - product and state ▲/▼, and the region map
   - per-channel sparklines
   - marketing by platform for the Overview range
   - customer ▲/▼
   - the previous matured logistics window
   - top sellers at risk
3. **Extra requests:** any new API or BigQuery calls, with their cost and load time, and how first paint stays fast (lazy, cached, after first render).
4. **Attention rules:** the exact rules, thresholds and targets used.
5. **Partial-day handling:** how it's detected and how ▲/▼ is computed.
6. **Fix reports:** the results for §3 items 3 and 4.
7. **Mobile guard:** the screenshot sizes and the diff method you'll run before and after each step.
8. **Build order:** shell → Overview sections, one commit per section on `revamp/desktop-overview`.

Don't change any app code in Step 1. Don't commit, push or merge.
