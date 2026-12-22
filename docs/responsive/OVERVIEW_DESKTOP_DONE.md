# Overview, desktop (>= 1024 px) — done

Branch `revamp/desktop` (worktree `C:\wt-revamp`). Local commits only; nothing pushed; nothing on main. Visible only to admins who switch on "Use new layout" (Profile page, desktop); old layout is the default for everyone. Phone and tablet never see the new shell (mobile pixel guard, see below).

## What is on the page (top to bottom)
1. **Desktop shell**: sidebar (rail or expanded) and Overview header (date picker, refresh, alerts bell with an explanatory tooltip).
2. **Needs attention**: one row of up to 5 cards (channel Return % above limit, gross revenue drops/growth, stock-out risk SKUs, delivery measures below target). Delivery card only fires on matured data.
3. **Sales trend** (7 tiles, chart, partial-day handling) next to the right column (**Month pace**, **Where gross revenue goes**).
4. **Channels table** (share bars, vs previous, Return %, adjustment row "Not in the page total" for the Myntra estimate).
5. **Products** (sub-category table, return pill) and **States** (map + ranked list, "State not recorded" line).
6. **Marketing** (ad spend, ROAS with ⓘ, CAC, per-platform rows; only for users with Ads access) and **Customers** (new vs repeat, 6 tiles, LTV:CAC).
7. **Logistics & ops**: forward delivery tiles, outcome bar, speed and SLA, RTO and reverse columns, for the matured window; grey "not matured yet" if the live call is unavailable. NDR uses the Logistics page definition.
8. **State of the business** (inventory tiles) and **Data status** strip (real snapshot times, amber past 7 h).
9. The old Overview blocks that are not yet replaced render below (nothing was removed from the old page).

## Numbers (1–11 Dec 2026 cached payload)
Gross ₹23,01,19,265 (= `totalRev`), Net ₹16,93,14,486 (= sum of channel Net). Channel table sums to ₹23,07,97,674; the ₹6,78,409 difference is Myntra's late-report estimate (in BACKLOG). Ads spend ₹3.48 Cr, ROAS 5.12x equals the Ads page. Matured logistics (28 Oct – 27 Nov, live read-only): 2,03,114 shipments, Delivered 87.0%, RTO 10.8%, equal to the Logistics page. P&L page Gross covers 7 platforms (₹19.64 Cr) so differs from the Overview's ₹23.01 Cr; reconciled to the rupee.

## Targets
`DESKTOP_METRIC_TARGETS` (desktop only; mobile keys untouched). NDR on the Logistics-page definition, baseline Sep–Oct 2026: NDR % amber 18 / red 20.5; NDR resolved % amber 49 / red 42 (see `METRIC_TARGETS_PROPOSAL.md`).

## Commits (oldest first, `e343f91e..HEAD`)
- `1c9677df` docs: desktop revamp prompt, design systems and v6 mockup
- `40290265` docs: Overview desktop revamp plan (Step 1)
- `b615a9d7` feat(revamp): desktop-only target keys, matured logistics cache mode (not run), backlog note, SLA-met proposal
- `de8de2bb` feat(revamp): desktop shell (sidebar + Overview header) and Needs attention
- `62249a98` fix(revamp): Needs attention layout, soft drop rule, green bell; backlog note
- `9cfcac49` feat(revamp): Overview desktop Sales trend (7 tiles, chart, partial-day)
- `7900bbe6` feat(revamp): Overview desktop right column (Month pace, Where gross revenue goes) + tile/attention polish
- `212069fe` feat(revamp): Overview desktop Channels table; pace uses Gross tile; breakdown labels, share-change column
- `450b5a03` feat(overview-desktop): channel totals reconcile to tiles, legend/pace/attention fixes, Products + States row
- `df912942` feat(overview-desktop): Marketing & customers and Logistics & ops sections
- `e55692b7` fix(overview-desktop): review round 5 fixes + Inventory, Data status, admin layout switch
- `11f3f8b6` docs: round 5 log
- `05d43aa6` fix(overview-desktop): review round 6 - logistics label matches data, no alarms from immature data, reverse metrics, inventory snapshot date, card heights
- `bc10e03c` fix(overview-desktop): delivery alert ignores SLA breach when there is no SLA data; reverse loading state; backlog note
- `421165c8` docs: backlog table row
- `13ae931c` feat(overview-desktop): NDR on the Logistics page definition; recalibrated NDR targets on Sep-Nov 2026; info on NDR tiles
- `98f7478c` fix(overview-desktop): NDR targets on Sep-Oct 2026 baseline (18 / 20.5 and 49 / 42)

## Open items for the release PR
- **Myntra estimate**: `api/bq.js` adds only the Flipkart estimate to `adjTotalRev`; Myntra's goes to `chMap` only (BACKLOG, HIGH). API change, not done here.
- **`month-totals.json`**: generator work for the ▲/▼ on the pace card.
- **Matured logistics cache**: run the cache generator with `--matured` so the Logistics section does not need a live call; ▲/▼ vs the previous matured window also needs it.
- **P&L page ⓘ**: say its Gross covers 7 platforms (BACKLOG).
- **SLA breach tile** shows "—" until `avg_sla` is populated in the logistics data (same as the Logistics page).
- **Layout switch** is per browser (localStorage); a server-side flag needs a Supabase column.
- **Known failing test**: `pnlAccess.test.js` (55 vs 60), pre-existing.
- **Scratch files to delete before the PR**: `.revamp-mock.mjs`, `.revamp-desk.mjs` and the other untracked `.revamp-*.mjs` helpers and `.vite-revamp.config.js` in the worktree.
- **NavAI sync**: nothing in Part A changed an endpoint or metric the connector uses; no canary redeploy needed for it.
- Mobile guard noise: whole-run serial captures show 2–5 differing images in random places on this machine (text-edge rendering); per-route re-runs settle them (see the plan log).

## Final mobile guard (Part A)
One full serial run, new vs control: 34/36 identical; `inventory` 412x915 and 844x390 differed. Re-ran inventory three times for new and three times for control: all six re-runs are byte-identical to each other and to the new-code image of the full run; the odd image was the control of the full run. So the difference was one-off capture noise, not code. Effective result 36/36.
