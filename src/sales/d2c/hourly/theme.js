// Colours, tag styles and shared CSS for Sales > D2C > Hourly (kept apart from ui.jsx so it exports components only).
// Accent-role colours are theme tokens (var(--acc) …); status (good / bad), the payment categories and the
// gold "yesterday closed" tick are fixed on purpose (theme-token discipline).

export const GOOD = '#0D9E68', BAD = '#B91C1C', AMBER = '#D97706', GOLD = '#E0B341'
export const PAY_COLORS = { Prepaid: 'var(--acc,#1F6F5C)', COD: '#F59E0B', 'Partial COD': '#8B5CF6' }

// Shared look (scoped under .hrx). Layout-specific CSS lives in each layout.
export const SHARED_CSS = `
.hrx{color:var(--t1,#16211D);font-size:13px}
.hrx *{box-sizing:border-box}
.hrx .tn{font-variant-numeric:tabular-nums}
.hrx .dl{font-size:11.5px;font-weight:700;border-radius:999px;padding:2px 8px;white-space:nowrap;display:inline-flex;align-items:center;gap:2px;line-height:1.5}
.hrx .seg{display:inline-flex;background:var(--hov,#F2F6F4);border:1px solid var(--b1,#E2E9E6);border-radius:10px;padding:2px;gap:2px}
.hrx .seg button{font:inherit;font-size:12.5px;font-weight:600;border:0;background:none;color:var(--t2,#42544E);padding:5px 12px;border-radius:8px;cursor:pointer;white-space:nowrap}
.hrx .seg button[aria-pressed=true]{background:var(--card,#fff);color:var(--t1,#16211D);box-shadow:var(--sh1)}
.hrx .btn{font:inherit;font-size:12.5px;font-weight:600;border-radius:10px;padding:0 13px;height:34px;cursor:pointer;border:1px solid var(--b2,#CBD8D3);background:var(--card,#fff);color:var(--t1,#16211D);display:inline-flex;align-items:center;gap:6px;white-space:nowrap}
.hrx .btn:hover{border-color:var(--acc,#1F6F5C);color:var(--acc,#1F6F5C)}
.hrx .btn:disabled{opacity:.55;cursor:default}
.hrx .spin{display:inline-block;animation:hrxSpin 1s linear infinite}@keyframes hrxSpin{to{transform:rotate(360deg)}}
.hrx .pulse{width:8px;height:8px;border-radius:50%;background:#3DDC97;display:inline-block;animation:hrxPulse 2s infinite;flex:none}
@keyframes hrxPulse{0%{box-shadow:0 0 0 0 rgba(61,220,151,.55)}70%{box-shadow:0 0 0 8px rgba(61,220,151,0)}100%{box-shadow:0 0 0 0 rgba(61,220,151,0)}}
@media (prefers-reduced-motion:reduce){.hrx .pulse,.hrx .spin{animation:none}}
.hrx .card{background:var(--card,#fff);border:1px solid var(--b1,#e3e9e5);border-radius:18px;box-shadow:0 1px 2px rgba(15,42,29,.03),0 8px 24px rgba(15,42,29,.04);min-width:0}
.hrx .muted{color:var(--t3,#72847E)}
.hrx .pace .lbl{display:flex;justify-content:space-between;gap:10px;font-size:12.5px;margin-bottom:7px}
.hrx .pace .trk{position:relative;height:12px;border-radius:6px;background:rgba(255,255,255,.14)}
.hrx .pace .fill{position:absolute;left:0;top:0;bottom:0;border-radius:6px;background:#fff}
.hrx .pace .proj{position:absolute;left:0;top:-2px;bottom:-2px;border-radius:7px;border:1.5px dashed rgba(255,255,255,.75)}
.hrx .pace .tick{position:absolute;top:-5px;bottom:-5px;width:3px;border-radius:2px;background:${GOLD}}
.hrx .pace .sub{font-size:12px;opacity:.85;margin-top:7px}
.hrx .cmpb{display:grid;grid-template-columns:auto minmax(0,1fr) auto;align-items:center;gap:4px 8px;font-size:11.5px}
.hrx .cmpb .t{height:6px;border-radius:3px;background:var(--hov,#F2F6F4);position:relative;overflow:hidden}
.hrx .cmpb .t i{position:absolute;left:0;top:0;bottom:0;border-radius:3px}
.hrx .cmpb .cn{color:var(--t3,#72847E)}
.hrx .cmpb .cv{text-align:right;font-weight:600}
.hrx .mini{height:26px;display:flex;align-items:flex-end;gap:2px}
.hrx .mini i{flex:1;max-width:9px;min-width:2px;background:var(--acc,#1F6F5C);border-radius:2px 2px 0 0}
.hrx .tag{font-size:10px;font-weight:800;letter-spacing:.08em;border-radius:5px;padding:2px 6px;display:inline-block}
.hrx .vchip{font-size:10.5px;font-weight:700;border-radius:5px;padding:1px 6px;background:var(--acl,#E6F2EE);color:var(--acd,#0E3F34);margin-left:6px;white-space:nowrap;vertical-align:1px}
.hrx .mono{font-family:var(--mono,ui-monospace,SFMono-Regular,Menlo,monospace);font-size:11px;color:var(--t3,#72847E)}
.hrx .shb{display:inline-block;width:64px;height:6px;border-radius:3px;background:var(--hov,#F2F6F4);position:relative;vertical-align:middle;margin-right:8px}
.hrx .shb i{position:absolute;left:0;top:0;bottom:0;border-radius:3px;background:var(--acc,#1F6F5C)}
.hrx .stk{display:flex;height:12px;border-radius:6px;overflow:hidden;background:var(--hov,#F2F6F4);gap:2px}
.hrx .stk i{display:block;height:100%}
.hrx .ins{margin-top:auto;padding:10px 12px;border-radius:10px;background:var(--acl,#E6F2EE);color:var(--acd,#0E3F34);font-size:12.5px;line-height:1.45;display:flex;gap:8px}
.hrx .ins b{font-weight:700}
.hrx .err{padding:12px 14px;border-radius:12px;background:#FDECEA;color:${BAD};font-size:13px}
.hrx .skel{background:linear-gradient(90deg,var(--hov,#F2F6F4) 25%,var(--b1,#E2E9E6) 50%,var(--hov,#F2F6F4) 75%);background-size:200% 100%;animation:hrxSk 1.2s infinite;border-radius:16px}
@keyframes hrxSk{to{background-position:-200% 0}}
`

export const TAG_STYLE = {
  good: { background: 'rgba(61,220,151,.18)', color: '#9AF0C6' },
  bad: { background: 'rgba(255,138,128,.2)', color: '#FFB4AB' },
  info: { background: 'rgba(255,255,255,.14)', color: 'rgba(255,255,255,.9)' },
}
export const TAG_STYLE_LIGHT = {
  good: { background: '#E3F5EC', color: GOOD },
  bad: { background: '#FBE5E2', color: BAD },
  info: { background: 'var(--acl,#E6F2EE)', color: 'var(--acd,#0E3F34)' },
}
