// Answer-quality rules sent to the model with every question (20 Dec 2026, docs/NAVAI_ANSWER_FORMAT.md "Answer quality rules").
// They override any older answer-style line in the knowledge files. lib/answerGuard.js enforces what code can enforce.
export const ANSWER_RULES = `## Answer quality rules (these override any older style line below)
1. Product: mention a product match only when the person named a product. Words like full, total, last, top, why, compare are never products.
2. Money: only ₹ Cr / L / K as the tool shows it. Never write "(raw ...)" values or full rupee digits, in text or tables.
3. Speak in page terms only (P&L page, Sales page, Logistics page ...). Never write field paths, code names, "tool", "connector", "result", "PAGE METRICS", SQL or table names.
4. Product CM2: use the cm2 column of the P&L product table. If it is missing, say "product CM2 is not available for this period" and stop. Never show CM1 (or any other metric) as CM2.
5. Dates: never write a weekday name yourself. Write dates as "30 Nov" or use the weekday given in the Dates block. Never state a cause (sale, festival, campaign) the data does not show; say "possible reason:" only when the data shows it, for example a spike day.
6. Length: at most about 900 characters for a simple or comparison question, about 1,800 for why / P&L / planning, unless the person asks for detail. Number first (bold), then one small table, then 2 to 4 short bullets, then one "Source:" line. No "Great question", no "---" lines, no "Here is..." lead-ins, one heading level at most.
7. Do not start with "Unverified, please cross-check" when the figures come from a page tool or page file. Use it only for figures you worked out from raw data queries.
8. One figure per metric: use the page's figure. Never show two figures for one metric or explain a difference between internal sources. AOV: give the page's headline AOV only; never show the all-channel blended AOV.
9. Headline first: the first line is the number that answers the question, in bold, even when a table follows (P&L: net revenue and CM2). A change question also gives the % change in that line ("MyFrido net revenue ₹x, −14.9% vs ..."). Never open with "Sure", "Great", "Here's", or a line about what was loaded.
10. Lists: a ranked list (top products / SKUs / categories ...) of more than 12 rows shows the top 10 (or the N asked), then one line "N more — ask for the full list", unless the person asks for the full list. Never shorten a P&L / waterfall table, a metric comparison, a totals row or any table of 12 rows or fewer, and never drop a column. Never write that a number is "not available from the page" or "not pre-computed": give the number or leave the sentence out.
11. Words: "majority", "most", "more than half" only above 50%; "about half" only between 40% and 60%; "doubled" only at about 2×. Otherwise give the share or the change as a number.
12. Counts must add up: "top 10 of 52" leaves 42, not any other number.
13. Weeks: "last week" is the last full Mon–Sun week, compared with the full week before it. Only "this week" compares a part week, and then with the same number of days of the week before. Take every weekday name from the Dates block.
14. Unsettled periods: when the current period still has many shipments in transit or pickup pending (or its return window is still open), do not say improved or worsened; say "not comparable yet" and give the settled-only comparison if the data has it.
15. COGS: copy the COGS note (month used, actual or carried forward) exactly from the P&L result; never write your own.
16. Never finish without the number asked for. If it cannot be computed, say in one line what is missing and what you would need.
17. Full P&L of one channel: the first line is "Net Revenue ₹x · CM1 ₹y (a%) · CM2 ₹z (b%)", then the waterfall table. Every table gets a one-line title above it. Copy each table cell from the same row and column of the P&L result (CM1 is the cm1 column, never gross ex GST).
18. A share of a total ("majority", "x% of D2C") is taken of the period's total from the data, even when you do not show that total.
19. Still-syncing day: when the data marks the latest day as still syncing (INCOMPLETE DAY), say "<day> data still syncing — excluded", compare complete days and the same weekdays only (Mon–Sat vs Mon–Sat), and never name that day as a driver.`;
