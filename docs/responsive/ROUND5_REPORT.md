# ROUND 5 report (unattended run, started 21 Dec 2026)

> Resume phrase: "continue Round 5 from ROUND5_REPORT.md". Status below is the source of truth; parts are in docs/responsive/ROUND5_part_*.md and are merged into this file at the end.

## Status
| Item | Owner | Status | Commit |
|---|---|---|---|
| 1 View all modal | agent A | done: 20 places, see ROUND5_part_A.md (phone/tablet diff pending) | 188f9c6d, 28c2ef63, 8c273c63, 5d573bee |
| 2 Stock-out filter | agent A | page rule built; data job waiting for OK (196 MB > 100 MB) | 188f9c6d |
| 3 Cost sheet / COGS env | agent A | done (analysis): Preview needs SUPABASE_URL; see ROUND5_part_A.md | docs only |
| 4 Remove est. pills | agent A | done | ec287fe1 |
| 7 Focus ring keyboard-only | agent A | done (root rule + check script) | 785e9752 |
| 5 Skeletons everywhere + speed | agent B | done, see ROUND5_part_B.md (one pending file: HistoryCardV2, after agent A) | 3b866484 ... see part B |
| 6 Partial current day | agent C | done, see ROUND5_part_C.md (phone/tablet diff result in that file's final section) | see git log: partial-day |
| Final checks + push | lead | pending | |

## Waiting for OK
- Item 2 data job: new daily D2C 365-day table + `d2cUnits365` in the cache generator. Dry run 196 MB per run (> 100 MB limit). Draft SQL and patch plan in ROUND5_part_A.md.
- Item 3: add `SUPABASE_URL` to the Vercel Preview scope (settings change, not done by us).
