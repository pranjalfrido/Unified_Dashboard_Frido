# Frido Navigator — Desktop & Laptop Design System (1024px and up)

> Laptop and desktop counterpart of `MOBILE_DESIGN_SYSTEM.md`. Applies to **every page at ≥1024px**.
> Page prompts say **what** goes on a page. **How it looks** comes from this file.
> Reference mockup: `docs/responsive/mockups/overview_desktop_mockup.html` (v5)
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

## 3. Page anatomy: every page, same order
1. **Page header** on the light page: a greeting line, a 28px title, and white controls on the right (live, compare toggle, date, comments, alerts, ⋯). The sidebar is white; the active item is a dark forest pill.
2. **Command panel**: the page's one dark, bold element, full width, radius 28. It has a forest gradient with a soft glow.
   - **Left:** the hero number (44–58px, white) with a ▲/▼ chip, a plain-language sub-line, a glowing mint trend line with the previous period dashed and comments marked on the line, and 8 glass KPI tiles in a 4×2 grid.
   - **Right:** the **Needs your attention** list (3–5 insights with counts by severity) and an Ask NavAI box.
3. **Light sections below**, each with a 19px section heading and a one-line summary. Cards are white with radius 24 and a soft shadow.
4. **Breakdown row(s)**: 2–3 cards side by side (12 = 6+6 or 4+4+4). Ranked bars, never donuts.
5. **Detail section(s)**: tables, behind a section heading. Collapsible.
6. **Data notes**: `InfoStrip` for data windows, snapshots and partial periods. Never a grey line hidden in a card subtitle.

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
- [ ] Page anatomy §3 in this order
- [ ] One font, tabular numbers, no monospace; tokens per §2
- [ ] Fluid at 1024 / 1366 / 1440 / 1536 / 1920 (screenshots of each); content capped at 1680
- [ ] KPI ▲/▼ all-or-none; status colours only from `metricTargets.js`
- [ ] Insight strip present, every chip clickable to its source
- [ ] Comments: markers on the trend chart, icon on cards and rows
- [ ] Tables ≤ 8 visible columns, sticky header, top 10 + Show all
- [ ] No donuts, no inner scroll outside tables, no flyout covering content
- [ ] Numbers identical to baseline; mobile screenshots unchanged

## 9. Order of pages
Overview → Sales → P&L → Ads → Inventory → Logistics → Customer → Profile → internal tools (COGS, Packaging BOM, ledgers, Courier Allocation, Documents). Same order as mobile.
