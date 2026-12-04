# P&L access: Channel-wise P&L + Product Cost Analysis (4 Dec 2026)

Profile → Team members → member → "Click chips to grant or remove access", P&L section. Branch
`feat/product-cost-analysis`, local only, not pushed. Nothing was written to production: no permission changed, no test
user, no Supabase or BigQuery write. Production was only read once (user profiles + permission rows, in a `READ ONLY`
transaction). Browser checks used the local stand-in login with invented members.

## Result first: no existing user gains (or loses) anything
- **45 users** (3 admins, 42 members) were checked. For each one, **66 API requests** and the app's P&L rules were
  compared before (commit `4be44528`) and after (this branch).
  - **0 differences, 0 gains, 0 losses.**
- **Nobody holds the old single key `pnl:product-cost`**, and nobody holds a bare `pnl` group key.
  - Nobody holds any Product Cost key, so after the change no non-admin has any `pnl:product-cost:*` access.
- **8 members hold channel P&L keys.** Their channel keys and channel access are identical before and after.
- **The check can see a change:** run on invented users holding the new keys or the old key, it reports their
  differences. So the 0 above is real, not a blind spot.

The full user list and the per-user before / after table are in the main-folder copy of this report
(`docs/product-cost/PNL_ACCESS_REPORT.md`). They hold colleagues' names and emails, so this committed copy leaves them out.

## What changed
1. **Access page layout (laptop and phone).**
   - **P&L Analytics** is now its own card, right after Sales & Ads, built like Logistics: its own Select all, then
     two sub-sections.
     - **Channel-wise P&L** (Select all): Overall, D2C, EBO, Amazon, Flipkart, Blinkit, CRED, Firstcry, Instamart,
       Zepto, Myntra, International, Offline Sales.
     - **Product Cost Analysis** (Select all): Overall, Domestic, Import, In-house.
   - The single "Product Cost Analysis" chip is gone. Same chip style, spacing and colours as the rest of the page.
   - On the phone, P&L Analytics stays one section: "x of **17**", with the two groups and their own Select all, as
     Logistics.
   - Members show "x of **54** tabs" (51 before: −1 old chip, +4 sources).
   - The laptop list's "N tabs" counts the stored keys, as before. The old single key would count as its 4 sources.
2. **Keys.**
   - Channel keys are unchanged (`pnl:all`, `pnl:shopify`, … `pnl:offline`).
   - New: `pnl:product-cost:overall | domestic | import | inhouse`.
   - The old `pnl:product-cost` is read in code as all four (`normalizeTabs` in `src/permissionTree.js`); no one has it.
   - Group keys (`pnl`, `pnl#channel`, `pnl#product-cost`) are never stored. Select all writes leaves only.
3. **Enforced on the server, not just hidden.**
   - **Middleware (`api/_permissionMap.js`):**
     - `/api/product-cost` needs the key of `body.source` (no source = domestic, the route's default); detail, rows
       and shipment follow the same source.
     - `action: 'gaps'` (Data health lists) is admin only; an unknown source is admin only.
     - The channel P&L routes and files (`/api/bq`, `pnl-data*.json`, `cogs-monthly`, `cat-daily`, `snd-rates`, …) now
       use the spec `pnl-channel`: `pnl` or any `pnl:` key except `pnl:product-cost…`. Before it was `pnl*`, which a
       Product Cost key would also have matched and so opened the whole channel P&L.
   - **The route itself (`api/product-cost.js`)** checks the same rule, because the middleware may be in log mode.
     For non-admins it leaves Data health out of the summary (gap counts, gap cards, the no-BOM list, the import linking
     table) and marks it `gapsHidden`. `gaps` is refused before any data is read.
4. **Front end (laptop and phone).**
   - Product Cost shows in the sidebar flyout and the phone title switcher only with at least one
     `pnl:product-cost:*` key (admins always). Only the granted source tabs and chips show.
   - Channel-wise P&L needs a channel key. With only one P&L page there is no flyout and no ▾, as Logistics.
   - A Product-Cost-only user lands on Product Cost from any P&L link. A channel-only user opening a Product Cost URL
     gets the normal P&L.
   - **Non-admins with Product Cost:** no Data health section, and the "Not in COGS" tile shows "—" with "Admins only".
   - **Admins:** the page is pixel-identical to before.

## Every implicit-grant path checked
| Path | Result |
|---|---|
| Stored group key `pnl` | Nobody has it. It grants no Product Cost source (front end and API both 403; tests). It still opens the channel P&L data, as before. |
| Group / sub-section "Select all" saved as a group key | Laptop (`PermGroup`) and phone (`toggle(gk)`) write leaf keys only; `auth-admin set_permissions` stores the list as sent, no expansion. Tests: Product Cost Select all → its 4 keys, Channel → its 13, P&L Analytics → 17, Sales & Ads → no P&L key. |
| `null` allowedTabs | Non-admin: Channel-wise P&L as before (null = everything for every page), **no** Product Cost (`productCostSources` needs explicit keys). In production a member's tabs are never null (`tabs \|\| cached \|\| []`). |
| Empty allowedTabs | Nothing, as before. |
| Default role list in App.jsx (admins without NavAI) | Admins only. It holds `pnl` + the channel keys, no Product Cost key. Admins get Product Cost from `is_admin`, not from the list. |
| `hasPnlAccess` | Unchanged: the 13 channel keys only. The P&L nav item now shows for a channel key **or** Product Cost access. |
| `permissionTree` helpers | `hasPermission(null, k)` is true only for null tabs, i.e. admins or the local stand-in. No alert or nav rule asks for a `pnl:product-cost:*` key. |
| `api/_permissionMap.js` `pnl*` | Replaced by `pnl-channel`, so a Product Cost key never opens channel P&L data. Before/after for real users: identical (no one held `pnl:product-cost`). |
| `/api/product-cost` before | It had no middleware rule (→ admin only), and the handler allowed admins or `pnl:product-cost`. Now per source, as above. |
| `src/preload.js` | Uses `requirementFor` / `isAllowed`, so it follows the new map. |
| `api/alerts.js` | Exact channel keys (`pnl:shopify`), unaffected. |
| Old single key `pnl:product-cost` | Read as all four sources; no Data health. **Behaviour change:** it no longer opens the channel P&L data, which it did before via `pnl*`. No one holds it. |
| **NavAI connector** (`frido-data-connector/lib/pageAccess.js`, `pnl:*`) | **Not changed here** (connector work goes from `origin/main` in its own worktree). A holder of a Product Cost key would pass NavAI's P&L checks there. Nobody holds one today, so there is no exposure now. **It must be updated and canary-redeployed before anyone is granted a Product Cost key** (see NavAI below). |

## Decisions taken without Suraj
1. **P&L Analytics moved out of the Sales & Ads card** into its own card, to build it "exactly like Logistics". As a
   result, Sales & Ads → Select all no longer selects the P&L keys. That button only edits chips on screen; no stored
   permission changes.
2. **Group keys are `pnl#channel` / `pnl#product-cost`.** They are never stored; the `#` keeps them from looking like
   (or matching) a real key.
3. **Admins always get every source** through `is_admin`, whatever is stored.
4. **Data health for non-admins:** the section is hidden and the "Not in COGS" tile shows "—" (Admins only), rather
   than a ₹0 that would look like no gaps. The import linking / reconciliation table is also left out (it only feeds
   Data health).
5. **The URL is not rewritten** when the page opens a different P&L page or source than the link asked for (e.g.
   `/pnl/all` for a Product-Cost-only user shows Product Cost). Only what shows is decided.
6. **NavAI connector left unchanged** on this branch (repo rule); listed below as required before granting.
7. **The per-user tables are kept out of git** and only in the main-folder copy (they have names and emails).

## Checks
| Check | Result |
|---|---|
| Before / after, real users (in memory) | 45 users × 66 API requests + the app's P&L rules: **0 differences** |
| Unit tests | **234 / 234**, including 21 new in `src/pnl/pnlAccess.test.js`: admin; channel-only (no Product Cost, API 403); Domestic only (Overall / Import tabs hidden, API 403); group key `pnl`; null allowedTabs; old key; grant then revoke a chip; Select all scopes; counts 17 / 54; Data health left out for non-admins; API and app lists match |
| Middleware check `scripts/security/check-permissions.mjs` | **ALL PASS (48 routes / files)**, with new Product Cost cases (per source, gaps, channel-only, group key, old key, Product Cost key never opens channel P&L data) |
| Front end as invented members (local stand-in) | **Admin:** flyout and switcher show both pages, 4 source tabs. **Domestic only:** no flyout or switcher, only the Domestic tab and chip, on `/pnl/all`, `/pnl/product-cost/overall` and `/import`. **Channel only:** no Product Cost anywhere; Product Cost URLs open the normal P&L. |
| Product Cost page as admin vs `c1813a30` | **10 / 10 pixel-identical** (4 tabs × 1366 / 1920, 2 drawers) |
| Phone checklist (Product Cost) | **70 / 70** |
| Build / lint | pass; changed files clean. App.jsx 379 problems before and after; ProfilePage / ProfileMobile / profileShared 8 before and after (none new). |
| `docs/PERMISSION_MAP.md` | regenerated from the map |

**Screenshots** (main folder, `docs/product-cost/screens/`):
- `access-before-*` / `access-after-*` at 1920, 1366 and 390, with an invented member who has channel access only
  (Overall, D2C, Amazon);
- `access-role-*`: the P&L page as the invented Domestic-only and channel-only members.

## NavAI: what must be updated (before anyone is granted a Product Cost key)
- `frido-data-connector/lib/pageAccess.js`: every `'pnl:*'` check (`bq`, `pnl-data`, `cogs-monthly`, the
  channel-path rule) must exclude `pnl:product-cost…`, as `pnl-channel` does in `api/_permissionMap.js`.
- `frido-data-connector/knowledge/ENDPOINT_MAP.md` and `repo-scope.json`: note `/api/product-cost` (per-source keys,
  Data health admin only). NavAI has no Product Cost tool, so no metric wording changes in
  `PULSE_PLAYBOOK.md` / `PULSE_METRICS.md`.
- `docs/pulse_test_set.csv`: one question from a Product-Cost-only user asking for channel P&L, which must be refused.
- Then a **canary redeploy of NavAI** (merging to main does not redeploy the connector).
