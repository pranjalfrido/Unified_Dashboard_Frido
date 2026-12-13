# Frido Navigator — Desktop & Laptop Design System (1024px and up)

> Laptop and desktop counterpart of `MOBILE_DESIGN_SYSTEM.md`. Applies to **every page at ≥1024px**.
> Page prompts say **what** goes on a page. **How it looks** comes from this file.
> Reference mockups: `docs/responsive/mockups/overview_desktop_mockup_v6.html` (Overview) and `docs/responsive/mockups/sales_desktop_mockup.html` (Sales, approved)
> Display and layout only. Never change data, queries or metric logic, except the items listed as fixes in a page prompt.

---

## 0. Why this exists (findings, 11 Dec 2026)
- Mobile is built from one system: the `C` tokens and ~60 shared components in `src/responsive/`. Desktop has no system.
- Desktop uses three fonts (Inter, Plus Jakarta Sans, JetBrains Mono for numbers). Mobile uses one font with tabular figures.
- Desktop colours come from `index.css` CSS variables. Mobile colours come from `C`.
- `App.jsx` is 21.7k lines with about 2,700 inline `style={{…}}` blocks. Layout is decided card by card with `phone ? … : …` ternaries, so nothing aligns across pages.
- Most status targets in `metricTargets.js` are `null`. Return % uses amber > 8% / red > 15% while the company-wide figure runs 17–19%, so it is always red and red no longer means anything.

**Rule from now on:** desktop and mobile share the tokens and components. Only layout differs.

---

## 1. Breakpoints and grid (fluid 1024 → 2560)

| Bucket | Width | Typical screen | Columns | Gutter | Page padding |
|---|---|---|---|---|---|
| `lg` | 1024–1279 | small laptop, 1366 laptop at 125% zoom | 12 | 16px | 20px |
| `xl` | 1280–1535 | 1366/1440 laptop | 12 | 20px | 24px |
| `2xl` | ≥1536 | 1536 laptop at 125%, 1920 monitor | 12 | 24px | 32px |

- **Content max width 1680px**, centred. On wider screens the page background shows at the sides. Charts and tables never stretch to 2560px.
- Sidebar: 72px collapsed (icons and labels, as today). It never overlays content. Flyouts such as Sales → Performance / Cost Analysis open **beside** the sidebar with a shadow and close on outside click or Esc. They must never cover a table's first column.
- **Rows snap to the 12-column grid**: command panel full width, channel mix full width, products 7 | states 5, then three 4-column operations cards. Card headers are a fixed 68px, so titles line up across a row. Cards in a row stretch to equal height, with footers pinned to the bottom.
- Use CSS grid with `minmax(0,1fr)` columns and `clamp()` for sizes. **No pixel-width cards.** Values are written once and scale between `lg` and `2xl`:
  - hero value `clamp(28px, 2.1vw, 36px)`
  - tile value `clamp(18px, 1.35vw, 22px)`
  - chart height `clamp(240px, 26vh, 340px)`
- Below 1024px the mobile system takes over unchanged.

## 1b. Sidebar (every page)
- **White sidebar**, with a 1px right border.
  - **Top:** the brand ("Navigator", with "Frido · Business OS" under it).
  - **Groups:** Analyse (Overview, Sales, P&L, Ads), Operate (Inventory, Logistics, Customer), Workspace (Documents, NavAI, Inbox).
  - **Bottom:** "Give feedback", then the user card (avatar, name, role, ⋯ menu). The collapse button sits in the brand row and shows on hover.
- **Active item:** mint pill `#e4efe8`, green text and icon, weight 650.
- **Badges:** Inventory shows its stockout count as a soft red pill. Inbox shows its unread count as a solid red pill.
- **Width can be shortened or widened:**
  - Drag the right edge between **200 and 300 px** (default **240 px**). Double-click the edge to reset; arrow keys move it in 10 px steps.
  - The **collapse button** in the brand row (or **Ctrl/⌘ B**) switches to a **72 px icon rail**. Group labels become thin dividers, badges sit on the icon corner, and hovering an icon shows its name as a tooltip.
  - At **1280 px and below** the sidebar starts as the rail automatically, until the user picks a state themselves.
  - Width and collapsed state are remembered per user in `localStorage` (key `nav.sidebar`, with try/catch).
  - Labels never wrap. Long text ends in an ellipsis.
- **Items are real links** (`<a href>` / router `Link`), so Ctrl/⌘+click opens a new tab and keyboard focus works.


## 1b-2. Sidebar sub-pages (added 13 Dec 2026)
Pages with sub-pages show them inside the sidebar, not as hover flyouts over the content:
- **P&L:** Channel-wise P&L · Product cost analysis
- **Inventory:** Health & overview · Inventory detail · Cost detail (COGS) · Sales & allocation · Inward
- **Logistics:** Performance · Cost
- **Customer:** Customer intelligence · Customer support

**Expanded sidebar:** the parent row gets a small chevron. Clicking the parent opens its first sub-page and expands the group; the chevron alone expands or collapses without navigating. Sub-pages are indented under a thin guide line; the current one is green with a 2 px marker. The group of the current page is always open; other groups remember their state (localStorage `nav.groups`, wrapped in try/catch).
**Collapsed rail (72 px):** hovering a parent shows a small panel to the right with the group name and its sub-pages (the only place a flyout is used, because the rail has no room).
**Widths:** drag the right edge between 200 and 300 px (double-click resets to 240); Ctrl/⌘ B or the button next to the logo toggles the rail; below 1281 px the rail is the default. Text selection is switched off while dragging.

## 1c. Page frame and dates (standard for every revamped page, set 13 Dec 2026)

**Gutter (space between the sidebar and the content).** One value, used by the header, the channel/tab strip and the page body, so their left edges line up:
- `--gut: 32px` at 1440 px and wider, `24px` from 1024 to 1439 px.
- Content is fluid (no max width); cards stretch to the gutter on both sides. The sidebar keeps its own width (200–300 px, 72 px rail).
- Vertical rhythm: 16 px between cards, 16 px from the tab strip to the first card.

**Header (64 px, sticky).** Left: page title (22 px, 700) and a small muted "● Live · updated 12 Dec, 10:56 am". Right, in this order: the date control, Refresh (40 px square), Alerts (40 px square). Nothing else in the header: no Feedback button, no separate "Updated" pill.

**Tab strip (sticky under the header).** Rounded chips (34 px high) with logo and name only, **no numbers** (set 13 Dec); the selected chip is filled `--g` with white text. Filters and Export sit at the right end of the same strip. Sub-views (D2C sub-channels, Amazon Seller/Vendor Central, Offline sub-channels) are a slim underlined tab row directly under it, label in small caps on the left.

**Date control.** One split control, 40 px high, white, 1 px `#d6e3db` border, 12 px radius:
`[📅 1 – 11 Dec 2026 ▾] | [vs 20 – 30 Nov ▾]`. The left half (light green fill) opens the range picker with presets; the right half opens the comparison picker (previous period, same period last month, last year, custom).

**How dates are written, everywhere (header, card subtitles, tooltips, legends, exports' sheet titles):**
- A range in one month: `1 – 11 Dec 2026` (header) or `1 – 11 Dec` (inside cards, where the year is obvious). En dash with spaces.
- A range across months: `28 Oct – 27 Nov 2026`.
- A single day: `7 Dec`; with time: `12 Dec, 10:56 am`.
- Chart axes: `1 Dec`, every second day, last day always shown.
- Never ISO (`2026-12-01`), never arrows (`1 Dec 2026 → 11 Dec 2026`), never "MTD" alone.
- The comparison period is always named with its dates (`vs 20 – 30 Nov`), never just "vs prev".

**First card of every page (the headline card).** Big number with its change, one muted context line (orders · units · previous value · MoM · YoY), an optional pace box on the right, then a single row of clickable KPIs (4–5, never the big number again) separated only by fine 1 px vertical lines, **no boxes**. The selected KPI gets a 3 px green underline and drives the chart; a small "Charting <metric> · click any number above to chart it" line names what is shown. One small "Daily ▾" control; no stacked toggles above the chart. At 1024–1439 px the KPI row stays one line and scrolls sideways if needed.

## 1d. Shared patterns (one way to do each thing, every page)
| Pattern | Rule |
|---|---|
| Colours | Page `#eef2f0`, card `#fff` with 1 px `#e3e9e5` border, radius 18, very soft shadow. Lines `#e6ebe8` / `#f0f3f1`. Ink `#18221d`, muted `#76807b`, green `#1f5a3d`, mint fill `#e6f0ea`. Up `#1f8a4c`, down `#c0392b`. (Replaces the beige values in §2.) |
| Toggles | Small grey segmented control (`Gross | Net`, `Products | Categories | SKUs`) top-right of the card. Switching changes the content in place; all panes of one card have the same height, so nothing below jumps. |
| Change badges | Soft pill `▼ 5.4%` red/green, direction-aware. Points for rates (`▲ 0.9 pt`). |
| Rate pills | Return % etc. coloured only against the metric's limit (green under, red over). |
| Share bars | Thin 6 px green bar + muted % to its right. |
| Trend in a row | Tiny sparkline, last point dotted. |
| Long tables | Max height ~425 px, sticky header, scroll inside the card; full list in a "View all" / "Full table" modal. |
| Modals | Centred, white, radius 18, title + subtitle, close ✕ and Esc, own search/sort. |
| Scrollbars | 4 px, pale thumb, no arrows (`::-webkit-scrollbar`); Firefox `thin` only inside `@supports (-moz-appearance:none)`. |
| Lists (best sellers, movers) | Rank number, name bold + category muted underneath, bar, value, change. 5 per side for movers, top 10 for lists. |
| Footnotes | One muted line at the bottom of a card explaining how it's ranked or calculated. |
| Numbers | Indian format, ₹ Cr / ₹ L, tabular figures, dates per §1c. |
| Empty / not available | One plain line in the card ("Vendor Central has no location data"), never an empty chart. |

## 2. Tokens (same source as mobile: the `C` object, mirrored as CSS variables)

**Colour.** Same palette as mobile §1.
| Role | Value |
|---|---|
| Brand / primary series | Frido green `#1f5a3d`, dark `#0f2a1d` |
| Secondary series | `#5f8f75`, `#9cc4ad`, `#d5dbd7` |
| Ink (values, titles) | `#1c2420` |
| Muted (labels) | `#7b847f` |
| Lines / page / card | `#eeebe4` / `#f4f2ed` / `#ffffff` |
| Good / bad change | `#1f8a4c` / `#c0392b`: **only** ▲/▼ and alerts, direction-aware |
| Status (target) | green / amber `#b7791f` / red, **only** from `metricTargets.js` |

- No per-channel brand colours on bars, text or chips. Logos stay as 18px marks that identify a channel.
- Direction-aware (lower is better): Return %, RTO %, Z-RTO %, NDR %, SLA breach %, Cancel %, CIR %, COGS %, ACoS, CAC, DOI.

**Type.** One family: the system UI stack the mobile mockups use (`-apple-system, Segoe UI, Roboto, Inter`) with `font-variant-numeric: tabular-nums`. **Remove JetBrains Mono and Plus Jakarta Sans from data UI.** The login page may keep its display font.
| Use | Size / weight |
|---|---|
| Page title | 20/700 |
| Section label | 12/700 uppercase, letter-spacing .06em, muted |
| Card title | 15/700 |
| Hero value | clamp 28–36/700 |
| Tile value | clamp 18–22/700 |
| Table value | 13/500 (13/700 for the sort column) |
| Body | 13/400 |
| Labels | 11.5/600 uppercase muted |
| Minimum | 11.5px |

**Shape.** Card radius 18 with no border and shadow `0 1px 3px rgba(0,0,0,.06)` (as on mobile). Tiles inside cards use the soft fill `#f4f2ed` with no border; tiles on the master card are white with a hairline green border. Tile radius 12, chip radius 999. Page background `#efebe4`. Selected = soft glow (same as mobile). Hover on interactive rows `#f7f5f0`.

**Spacing.** 4/8 scale. 24px between sections, 16px inside cards.

## 3. Page anatomy: every page, same order (rewritten 13 Dec 2026 from the approved Sales page; the old "dark command panel / greeting / insight strip" layout is retired)
1. **Header** (§1c): title + "● Live · updated …" | split date control | Refresh | Alerts.
2. **Tab strip** (§1c), sticky, solid background, Filters + Export at the right. Sub-view row under it when the page has one.
3. **Banner** (`InfoStrip`) only when data is partial or estimated.
4. **Headline card** (§1c): big number, context line, pace box, KPI row with separators, one calm chart (current = solid green, comparison = grey dashed, best/lowest day dots).
5. **Main table card** for the page's main split (channels, accounts, stores, categories…), Gross/Net style toggle top-right.
6. **Story sections**, each with a plain question as the heading (20/700, sentence case, e.g. "What sold?", "Where?", "What drives returns?"), then 2 cards side by side (6+6) or one full-width card.
7. **The detail**: day-by-day heat table and the matrix.
8. **Data status strip** at the bottom.
Overview keeps its "Needs attention" cards between 3 and 4; no other page has them.

## 4. Components (desktop = same component, `layout="desktop"`)
Reuse `src/responsive/`. Add a desktop layout to each component. **No page-specific copies.**

| Component | Desktop behaviour |
|---|---|
| `MasterTrendCard` | Chart with light axes (4 y-ticks, date ticks), prev period as a dashed line, hover crosshair with a tooltip (date, value, prev, Δ). Granularity is chosen automatically and can be overridden in ⋯. **Comment markers** on the x-axis (§6). |
| `KpiTile` | Label + `DeltaBadge` on line 1, value on line 2, a status dot when a target exists, ⓘ definition on hover/click. Fixed height. |
| `DeltaBadge` | ▲/▼ x% vs prev, direction-aware. Grey "—" if there is no previous value. All or none per card. |
| `InsightStrip` *(new)* | Row of `InsightChip`s: icon (▲ ▼ ⚠ ★), one sentence, the number in bold, click → scrolls to and highlights the related row or card. |
| `InsightChip` *(new)* | Severity edge (red / amber / green / neutral). Max 90 characters. Never wraps to more than 2 lines. |
| `CommentMarker` / `CommentThread` *(new)* | Dot on a chart date or a small speech icon on a card. Click → popover with the thread, author, time and an Add field (§6). |
| `MixBar` *(new)* | One stacked bar of channel share (top 4 named + "others"), with a legend under it. |
| `TargetRing` *(new)* | A ring gauge for a rate metric, coloured by status, with a small dot marking the target. |
| `ChannelTiles` *(new)* | Tier 1 = big tiles for channels with ≥10% revenue share. Tier 2 = `CompactRankRow` list for the rest. Never 12 equal cards. |
| `CompactRankRow` | name · value · share % · ▲/▼ · thin bar. Used for channels, categories, states and regions. |
| `DataTable` (desktop of `ResponsiveTable`) | Sticky header and first column. **Max 8 visible columns**, with the rest in a "Columns" picker. Top 10 rows + "Show all" (opens `FullScreenList`). Right-aligned numbers, inline share bars, status colour only where a target exists, sort on every numeric column. |
| `SegmentToggle`, `InfoStrip`, `CollapsibleSection`, `InfoPopover` | As on mobile. |

**Forbidden on desktop:** pies and many-slice donuts (a two-part ring for a split like new vs repeat is fine), monospace numbers, more than one chart per card, inner scroll areas except inside `DataTable`, hover-only information without a click fallback, raw ISO dates ("2026-10-27"), and colour used as decoration.

## 5. Insight layer (rule-based, deterministic)
- Built on rules that already exist: `src/alerts/phase2Rules.js`, `PNL_RULE_BARS`, `ADS_RULES`, `CUSTOMER_RULES`, `ALERT_RULES`, `METRIC_TARGETS`. Add one shared function `buildInsights(pageId, data, prevData)` → `[{ id, severity, text, metricKey, value, target?, link }]`.
- **Generators** (each page chooses which to use):
  1. *Biggest movers*: top 2 risers and top 2 fallers by absolute ₹ change vs the previous period (channel, sub-category, state). Materiality: at least 1% of revenue in either period.
  2. *Target breaches*: any tile whose status is red or amber, worst first.
  3. *Mix shift*: a channel or category whose revenue share moved by ≥2 points.
  4. *Outliers*: a product with a return % ≥ 1.25× its category's average, and at least 100 units.
  5. *Data notes*: a partial period, an immature logistics window, a stale cache (> 3 h).
- **Ranking:** red > amber > largest ₹ impact. Show 3 at `lg`, 4 at `xl`, 5 at `2xl`. "+n more" opens a side sheet.
- **Wording template:** `<Subject> <verb> <number> <comparison>`. Example: "Flipkart revenue down 62.5% vs last month (₹3.1 Cr → ₹1.17 Cr)". Indian number format, no jargon. The definition sits in the ⓘ.
- Insights are **computed in the browser from data already loaded**. No new BigQuery queries and no LLM. NavAI stays a separate "Ask NavAI about this" button on each card, which opens NavAI with the card's context prefilled.

## 6. Comments (shared, attributed)
- **Purpose:** the team annotates *why* a number moved, for example "Amazon stockout 14–16 Nov" or "Diwali sale started". Leadership sees the explanation next to the number.
- **Anchors:** a chart date (`page`, `metricKey`, `date`), a card (`page`, `cardId`), or a table row (`page`, `tableId`, `rowKey` such as a sub-category or channel).
- **UI:**
  - Markers on trend charts.
  - A speech icon with a count on card and row hover.
  - A "Comments" side panel listing all comments for the current page and range, newest first, with filters.
  - Mentions (@name) notify through the existing Inbox.
- **Permissions:** everyone with page access can read. Writing is a per-user flag in `permissionTree.js` (default on for admin, off for others). Authors can edit or delete their own comments. Admin can delete any.
- **Storage:** a Supabase table (schema in the Overview prompt). **Creating the table is a manual step for Suraj.** Claude Code writes the SQL file and does not run it.

## 7. Behaviour rules
- Same numbers as today: parity against `baseline-numbers.json` at 1366, 1440, 1536 and 1920.
- Nothing shifts on hover. Tooltips float and cards keep a fixed height.
- Every number has a plain label and an ⓘ definition (`metricLabels.js`). A number with a different scope carries a scope tag, for example "AOV · 6 channels".
- Loading: skeletons with fixed heights, and the chart never shows empty axes.
- Keyboard: Tab order follows the visual order, Esc closes popovers, visible focus ring.
- Print and export: the ⋯ menu's Export keeps working. Charts print in green shades.

## 8. Per-page checklist (Claude Code ticks this in every page's Verification)
- [ ] Header, tab strip, date control and date wording exactly per §1c (compare with the Sales page side by side)
- [ ] Page anatomy §3 in this order; section headings are plain questions
- [ ] Patterns per §1d (toggles, badges, pills, tables, modals, scrollbars); no page-specific variants
- [ ] KPI row: separators only, no boxes, no repeat of the big number
- [ ] Fluid at 1024 / 1280 / 1440 / 1920, no horizontal overflow; gutter per §1c
- [ ] Numbers identical to baseline; mobile screenshots unchanged

## 9. Order of pages
Overview → Sales → P&L → Ads → Inventory → Logistics → Customer → Profile → internal tools (COGS, Packaging BOM, ledgers, Courier Allocation, Documents). Same order as mobile.

## 10. Alignment pass on Overview (do after Sales, before P&L)
Overview was built before these standards were set. Bring it in line, layout and numbers otherwise unchanged:
- Header: drop the "Updated" pill, "1 live" pill and the text Refresh button → "● Live · updated …" under the title, icon Refresh, Alerts.
- Date control: split control, wording `1 – 10 Dec 2026` / `vs 21 – 30 Nov` (today shows "1 Dec – 10 Dec 2026" and "21 Nov – 30 Nov").
- KPI row in Sales trend: boxed tiles → separators-only row like Sales.
- Section label "WHERE REVENUE CAME FROM" (uppercase + rule) → plain question heading.
- Colours/borders/shadow per §1d; thin scrollbars; Gross/Net toggle style same as Sales.
- Sidebar background must run the full page height.
