# Weekly review (Overview > Weekly review)

PR 1 of 3. Admin-only for now: route `/overview/weekly-review`, shown only when `profile.is_admin`
(`isWeekly` in `src/App.jsx`). Non-admins who open the URL get the normal Overview.

**To make it visible to everyone with Overview access:** in `src/App.jsx` change
`const isWeekly = page === 'overview' && urlSub === 'weekly-review' && !!profile?.is_admin`
to drop `&& !!profile?.is_admin`, and drop the `isAdmin` condition on the Overview / Weekly review
switcher in `Topnav` and on the two phone-header menu items. The page only reads files already
permission-mapped for Overview users (`/sales-data.json`, `/sales-data-lastmonth.json`, `/ads-data.json`).

Targets: `src/overview/weeklyReviewTargets.json`. Remove its `_note` once Suraj confirms the values
(the "Targets are examples" note disappears with it).

Week maths, pace, status and weighted CM2 live in `src/overview/weeklyReviewLib.js` (tests alongside).
