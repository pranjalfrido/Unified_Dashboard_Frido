# Logo report: gold Frido Navigator logo everywhere

Crops: `docs/responsive/logo_crops/` (`before_*` / `after_*`, DPR 1.5, fake clock 12 Dec 2026).

## What changed
- `src/shell/FridoNavigatorLogo.jsx` (new): the full logo moved out of LoginPage. Props `height`, `variant` ('light' = white backgrounds, 'dark' = the login panel colours: off-white N/wordmark, grey NAVIGATOR). Gradient id unique per instance (`useId`).
- `src/LoginPage.jsx`: the hidden `.mobile-logo` (light) and the brand-panel logo (dark) both use the shared component. Pixel check: login desktop, login phone and the force-shown mobile logo are identical before/after (0 differing pixels); the `.mobile-logo` markup is byte-identical (ids stripped).
- `src/LoadingOverlay.jsx`: `NavigatorMark` (loader + boot `LoadingScreen`) and `BrandMark` are always gold on every theme (ring #F0B400 to #C97F00, N #2B2A22, gold arrow). `BrandMark` has an `onDark` option (white N). Travelling ring animation unchanged.
- `src/shell/DesktopSidebar.jsx`: expanded = full logo (40 px high, left edge aligned with the nav icons, click goes to Overview only when the Overview item exists in the access-filtered nav model, same rule as before); rail = gold N mark only, centred (also click-to-Overview). The old "Navigator / Frido - Business OS" text is gone.
- `public/favicon.svg`: gold N mark (white disc inside the ring so it reads on dark tab bars). `icon-192.png`, `icon-512.png` (transparent outside the ring), `icon-maskable-512.png` (white background, mark at 66 percent, inside the safe zone), `apple-touch-icon.png` (white background, 88 percent) regenerated from it by `.laptop/_icons.mjs` at the same sizes. Manifest untouched.
- Not changed: `frido-navigator-icon-themed.png`, `-indigo.png`, `-light-theme (2).png` (not referenced anywhere in src/api/index.html; the light-theme one is already the gold artwork).

## Where the logo appears now
Desktop new-layout sidebar (full logo expanded, gold N on the rail); old-layout sidebar (`App.jsx` `<BrandMark size=42>`, gold N); loading overlay and boot screen (gold N); login page brand panel (dark full logo, as before) and the hidden mobile logo; browser tab favicon; PWA/home-screen icons and push-notification icon (`/icon-192.png`, used by `api/push*.js` and the AppBanner install prompt).

## Other places that render the N (search of src/, api/, index.html)
- `src/responsive/AppBanner.jsx`: `<img src="/icon-192.png">` (phone install banner), picks up the new gold PNG automatically; layout untouched.
- `src/ResetPasswordPage.jsx`: `/frido-logo.png` (the old Frido wordmark image, not the green N), left alone.
- NavAI, Inbox, emails, PDF exports: no green N mark found in src/ (no other use of the N path or `BrandMark`).

## Phone / tablet pixel check
Base = clean worktree of 4e863e02. 8 pages (overview, sales, inventory health, logistics, P&L, ads, customer, support) at phone 390 and 360 and tablet 768, flag off and on: 48 screenshots compared. 4 showed ~400-1900 px of scattered text/header-band noise; re-captured alone, 3 became identical and the 4th (P&L tablet, flag on) matched a second base capture exactly while base-vs-base also differed by the same ~790 px, i.e. per-run noise. Result: no phone/tablet file differs. The only phone/tablet pixels that change are the icon PNGs themselves (the install banner image and home-screen/notification icons) and the loader/favicon art, none of which is visible in the static page shots. Files whose pixels differ: `public/icon-192.png`, `icon-512.png`, `icon-maskable-512.png`, `apple-touch-icon.png`, `favicon.svg`.

## Checks
`npm test` 662 passed; `npm run build` ok; ESLint clean on the new/edited shell and loader files. LoginPage.jsx has 3 pre-existing lint errors (line 52 empty catch `_`, unused `s`), untouched.
