// Logistics › Performance, new desktop layout. Page-scoped classes: xg- (shared card/headline classes come from PC_V2_CSS / xc-).
// `.xg-body` also restyles today's sections (cards, titles, tables) to the dashboard theme without touching their numbers.
export const PERF_CSS = `
.xg-insight{display:grid;gap:6px;background:#f4f7f5;border-radius:12px;padding:12px 14px;margin:0 0 14px}
.xg-insight .xg-it{font-size:10.5px;font-weight:700;letter-spacing:.5px;text-transform:uppercase;color:#76807b}
.xg-insight .xg-il{display:flex;gap:9px;align-items:flex-start;font-size:12.5px;line-height:1.5;color:#2b3631}
.xg-insight .xg-dot{flex:none;width:8px;height:8px;border-radius:50%;margin-top:6px}
.xg-dot.good{background:#2f7a55}.xg-dot.bad{background:#b5483b}.xg-dot.watch{background:#b8862b}
.xg-stand{margin-top:16px}
.xg-kgrp{margin-top:20px;border-top:1px solid #f0f3f1;padding-top:16px}
.xg-kgrp .xc-kpis{margin-top:10px;border-top:0;padding-top:0}
.xg-kh{font-size:10.5px;font-weight:700;letter-spacing:.5px;text-transform:uppercase;color:#76807b}
.xg-kh span{font-weight:500;text-transform:none;letter-spacing:0;margin-left:6px}
.xg-chead{display:flex;justify-content:space-between;align-items:center;gap:12px;margin:20px 0 6px}
.xg-chead .xc-chcap{margin:0}
.xg-sel{height:30px;border:1px solid #e1e8e4;border-radius:999px;background:#fff;font:600 12.5px var(--font);color:#18221d;padding:0 12px;cursor:pointer}
.xg-chart{width:100%;height:260px}
.xg-sdot{display:inline-block;width:9px;height:9px;border-radius:3px;margin-right:6px}
.xg-seg{display:inline-flex;gap:2px;background:#f1f4f2;border-radius:999px;padding:3px}
.xg-seg button{border:0;background:transparent;border-radius:999px;height:28px;padding:0 14px;font:600 12.5px var(--font);color:#5d6762;cursor:pointer}
.xg-seg button.on{background:#1f5a3d;color:#fff}
.xg-fgrid{display:grid;gap:10px;max-height:60vh;overflow:auto}
.xg-fgrid .xg-fw{width:100%}
.xg-fgrid>div{width:100%!important;min-width:0!important}
.xg-pop{width:320px}
/* today's sections, restyled */
.xg-body .xg-sec{display:flex;flex-direction:column;gap:14px}
.xg-body .card-hoverable{border-radius:18px!important;border:1px solid #e3e9e5!important;box-shadow:0 1px 2px rgba(15,42,29,.03),0 8px 24px rgba(15,42,29,.04)!important;padding:22px 24px!important}
.xg-body .kpi-card{border-radius:14px!important}
.xg-body thead th{background:#f6f9f7!important}
@media (max-width:1279px){.xg-chart{height:230px}}
`
