# Actions panel

"⚡ N actions" in the top bar next to the bell (laptop) or the first item of the phone ⋯ (More) sheet, "⚡ Actions (N)" (red dot when any action is serious; the ⋯ button shows the dot too; hidden at N = 0) opens the list of actions for the page being viewed.
No page layout changes: pages only publish their action lists (`usePublishActions`), the panel reads them.

- **Where it lives:** `src/actions/ActionsPanel.jsx` (button, 420 px panel / BottomSheet, rows), `panelModel.js` (what shows, grouping, ₹ labels; tested in `panelModel.test.js`), `actionsUi.js` (open / closed state), `useActionsList.js`.
- **Overview:** every action the person can see = the Overview's own live cards (published as `overview-live`: named SKU drops and returns from the Sales rules, stock risk, delivery) + the hourly cache from `/api/actions-summary` for the pages nobody has opened. One card per id, the live one wins.
- **Any other page:** only what that page (and its current tab) has published. A page that is not on screen publishes nothing (`usePublishActions` clears on unmount).
- **Rows:** grouped by owner team (biggest ₹ a month first), sorted by ₹ a month inside a team. Problem (no ₹ in the title) with ONE ₹ and its label on the right: "lost a month", "at risk a month", "likely returns", "given as discount a month". "Do:" names the specific SKUs, couriers, campaigns or pincodes. Tap = Why. Data checks are their own group at the bottom.
- **Not shown:** cards that name no SKU / courier / campaign (the old generic "channel down: check the top SKUs", "returns above the limit", "delivery below target" cards), good (growth) cards, and the ad-spend step-down and LTV:CAC cards (a budget cut is not a loss; the margin used was an assumption).
- **Needs attention (laptop Overview):** unchanged. A card with a matching action (`actionForAttention`) opens the panel on it; the others keep their link.
- **Security:** the browser only reads `/api/actions-summary` (session check, per-key filtering, 401 without a session). The raw file `/actions-summary.json` is admin-only in `api/_permissionMap.js`. See `TOP_ACTIONS_CACHE.md`.

## Access (fail closed)
- Every card carries `perm` (one key or an any-of list from `src/permissionTree.js`). `visibleActions(list, can)` with `can = makeCan({ isAdmin, tabs })` hides a card with no key from everyone except admins, and shows nothing when permissions are not known yet. The same function filters live cards (panel, count, Needs attention match) and `/api/actions-summary`.
- Bell alerts use `src/alerts/alertAccess.js` (same rule). Tests: `src/actions/actionAccess.test.js`.
