import { SERIES as P } from '../../shell/seriesPalette.js'
// Logistics › Cost analytics, new desktop layout (docs/responsive/LOGI_INTERACTIONS.md). Every class is prefixed xgc- so nothing clashes
// with the Performance (xg-) or other pages. The sections below the headline are today's components; `.xgc-body` restyles them to the
// dashboard theme (cards, readable digits, colours, spacing) without touching their numbers. Green theme only.
export const COST_V2_CSS = `
.xgc-root{display:flex;flex-direction:column;height:100%;min-width:0;background:#eef2f0;color:#18221d;font-variant-numeric:tabular-nums}
.xgc-strip{display:flex;align-items:center;gap:12px;box-sizing:content-box;min-height:40px;padding:8px var(--gut,24px) 0;flex-wrap:wrap;min-width:0}
.xgc-pills{display:inline-flex;background:#e3eae6;border-radius:999px;padding:3px;gap:2px}
.xgc-pills button{border:0;background:transparent;font:600 13px var(--font);color:#5d6762;height:30px;padding:0 16px;border-radius:999px;cursor:pointer}
.xgc-pills button.on{background:#fff;color:#18221d;box-shadow:0 1px 3px rgba(15,42,29,.12)}
.xgc-sr{margin-left:auto;display:flex;align-items:center;gap:10px;flex-wrap:wrap;min-width:0}
.xgc-btn{display:inline-flex;align-items:center;gap:6px;height:32px;padding:0 14px;border:1px solid #d6e3db;background:#fff;border-radius:999px;font:600 12.5px var(--font);color:#1f5a3d;cursor:pointer;white-space:nowrap}
.xgc-btn:hover{background:#f2f8f4}
.xgc-fchip{font:600 11.5px var(--font);color:#1f5a3d;background:#e3f2e9;border-radius:999px;padding:5px 11px;white-space:nowrap}
.xgc-load{font-size:11.5px;color:#76807b;display:inline-flex;align-items:center;gap:6px}
.xgc-load i{width:6px;height:6px;border-radius:50%;background:#5e9a78;display:inline-block;animation:lcPulse 1s ease-in-out infinite}
.xgc-body{flex:1;min-height:0;overflow:auto;padding:12px var(--gut,24px) 40px;display:flex;flex-direction:column;gap:16px;box-sizing:border-box;background:#eef2f0}
.xgc-body>*{flex:none}
.xgc-card{background:#fff;border:1px solid #e3e9e5;border-radius:18px;padding:var(--pad-card,22px 24px);box-shadow:0 1px 2px rgba(15,42,29,.03),0 8px 24px rgba(15,42,29,.04);min-width:0}
.xgc-hero{display:grid;grid-template-columns:minmax(0,1fr) clamp(300px,26vw,420px);gap:20px;align-items:start}
.xgc-eye{font-size:10.5px;font-weight:700;color:#76807b;letter-spacing:.5px;text-transform:uppercase}
.xgc-big{font-size:clamp(34px,3.4vw,48px);font-weight:700;letter-spacing:-.03em;line-height:1.05;margin-top:8px;display:flex;align-items:center;gap:12px;flex-wrap:wrap}
.xgc-ctx{font-size:12.5px;color:#76807b;margin-top:8px;line-height:1.5}
.xgc-chip{letter-spacing:0;font-size:12px;font-weight:700;border-radius:7px;padding:3px 8px;white-space:nowrap}
.xgc-chip.bad{background:#fbe5e2;color:#b5483b}.xgc-chip.good{background:#e3f2e9;color:#2f7a55}.xgc-chip.nu{background:#eef0ef;color:#5d6762}
.xgc-box{background:#f4f7f5;border-radius:14px;padding:16px 18px;min-width:0}
.xgc-box .xgc-bt{display:flex;justify-content:space-between;align-items:baseline;gap:10px}
.xgc-box .xgc-tot{font-size:22px;font-weight:700;letter-spacing:-.02em;white-space:nowrap}
.xgc-sbar{display:flex;height:10px;border-radius:6px;overflow:hidden;margin:12px 0 10px;background:#e6ebe8}
.xgc-sleg{display:flex;flex-wrap:wrap;gap:6px 16px;font-size:12px;color:#5d6762}
.xgc-sleg b{color:#18221d;font-weight:600;margin-left:4px}.xgc-sw{display:inline-block;width:9px;height:9px;border-radius:3px;margin-right:6px}
.xgc-kpis{display:grid;grid-template-columns:repeat(5,minmax(0,1fr));margin-top:22px;border-top:1px solid #f0f3f1;padding-top:18px}
.xgc-kpi{padding:0 18px;border-left:1px solid #e6ebe8;min-width:0;cursor:default}
.xgc-kpi:first-child{padding-left:0;border-left:0}
.xgc-kpi[role=button]{cursor:pointer;border-radius:10px}.xgc-kpi[role=button]:hover{background:#f6f9f7}
.xgc-kpi.sel{background:linear-gradient(160deg,#dcebe2,#f2f8f4);box-shadow:inset 0 3px 0 #1f5a3d;border-radius:10px;padding-top:6px}
.xgc-kv{font-size:clamp(18px,1.7vw,24px);font-weight:700;letter-spacing:-.02em;margin-top:6px;white-space:nowrap}
.xgc-kf{font-size:11.5px;color:#76807b;margin-top:6px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;min-width:0}
.xgc-info{display:inline-flex;align-items:center;justify-content:center;width:14px;height:14px;border-radius:50%;border:1px solid #c4cfc9;color:#76807b;font:700 9px var(--font);margin-left:5px;cursor:help;text-transform:none}
.xgc-chcap{font-size:12px;color:#76807b;margin:20px 0 6px;display:flex;align-items:center;gap:10px;flex-wrap:wrap}.xgc-chcap b{color:#18221d}
.xgc-chcap .xgc-tg{margin-left:auto;display:inline-flex;gap:4px}
.xgc-tg button{border:1px solid #d6e3db;background:#fff;border-radius:999px;font:600 11.5px var(--font);color:#5d6762;height:26px;padding:0 11px;cursor:pointer}
.xgc-tg button.on{background:#1f5a3d;border-color:#1f5a3d;color:#fff}
.xgc-chart{display:block;max-width:100%}
.xgc-tip{position:absolute;z-index:5;pointer-events:none;background:#17211c;color:#fff;border-radius:10px;padding:7px 11px;font-size:11px;white-space:nowrap;box-shadow:0 8px 20px rgba(0,0,0,.2);display:flex;flex-direction:column;gap:1px}.xgc-tip span{color:#b9c2bd}.xgc-tip b{font-size:13px}
.xgc-pt .xgc-gh th{text-align:center;border-bottom:1px solid #eef1ef;padding:4px 10px;color:#9aa5a0;font-size:9.5px}
.xgc-pt{width:100%;border-collapse:collapse;font-size:13px}
.xgc-pt th{text-align:right;font:700 10.5px var(--font);color:#76807b;letter-spacing:.4px;text-transform:uppercase;padding:8px 10px;border-bottom:1px solid #e6ebe8;white-space:nowrap}
.xgc-pt th:first-child,.xgc-pt td:first-child{text-align:left}
.xgc-pt td{text-align:right;padding:9px 10px;border-bottom:1px solid #f0f3f1;white-space:nowrap}
.xgc-pt tbody tr[role=button]{cursor:pointer}.xgc-pt tbody tr[role=button]:hover{background:#f6f9f7}
.xgc-pt tfoot td{font-weight:700;border-top:1px solid #d6e3db;border-bottom:0;background:#f6f9f7}
.xgc-pt .xgc-nm{font-weight:600;display:flex;align-items:center;gap:8px;min-width:0}
.xgc-sh{display:inline-flex;align-items:center;gap:7px;justify-content:flex-end}.xgc-sh span{display:inline-block;height:6px;border-radius:3px;background:#5e9a78}
.xgc-pth{display:flex;align-items:baseline;gap:10px;margin-bottom:10px}.xgc-pth h3{margin:0;font-size:15.5px;font-weight:700;letter-spacing:-.01em}.xgc-pth span{font-size:12px;color:#76807b}
.xgc-tw{overflow-x:auto;border:1px solid #e3e9e5;border-radius:12px}
.xgc-note{font-size:12.5px;color:#76807b;background:#f4f7f5;border-radius:10px;padding:10px 14px}
.xgc-skel{border-radius:10px;background:linear-gradient(90deg,#edf1ef,#f6f9f7,#edf1ef);background-size:200% 100%;animation:xcsk 1.3s ease-in-out infinite}
@keyframes xcsk{to{background-position:-200% 0}}
.xgc-err{display:flex;flex-direction:column;gap:10px;align-items:flex-start}
.xgc-err button{border:1px solid #d6e3db;background:#fff;border-radius:999px;height:34px;padding:0 16px;font:600 13px var(--font);color:#1f5a3d;cursor:pointer}
.xgc-old{display:none!important}
.xgc-root .sb-toggle{margin-right:-16px;position:relative;z-index:3}
.xgc-allocwrap,.xgc-cnwrap{height:100%;overflow:auto;background:#eef2f0}
.xgc-back{border:0;background:none;color:#1f5a3d;font:600 13px var(--font);cursor:pointer;padding:8px var(--gut,24px) 0}
/* today's sections, restyled to the dashboard theme (numbers and wording unchanged) */
.xgc-body .kpi-card{border-radius:14px!important;border-color:#e3e9e5!important;box-shadow:0 1px 2px rgba(15,42,29,.03)!important}
.xgc-body .kpi-value,.xgc-body .kpi-card *{font-family:var(--font)!important}
.xgc-body [style*="monospace"],.xgc-body [style*="var(--mono)"]{font-family:var(--font)!important}
.xgc-body th{white-space:nowrap!important}
.xgc-flow .card-hoverable table{font-size:11.5px}
.xgc-flow .card-hoverable th{padding-left:3px!important;padding-right:3px!important;letter-spacing:0!important}
.xgc-flow .card-hoverable td{padding-left:3px!important;padding-right:3px!important}
.xgc-flow .card-hoverable>div:first-child>div:first-child>span:first-child{flex:none;overflow:visible!important;text-overflow:clip!important}
.xgc-body table{font-variant-numeric:tabular-nums}
.xgc-body>div>.kpi-card,.xgc-body .xgc-sec .kpi-card{border-radius:18px!important}
.xgc-flow{display:flex;flex-direction:column;gap:16px;min-width:0}.xgc-flow>*{flex:none}
.xgc-flow .card-hoverable .overflow-x-auto{border:1px solid #e3e9e5;border-radius:12px;box-sizing:border-box}
.xgc-flow .card-hoverable tbody td{padding-top:8px!important;padding-bottom:8px!important}
.xgc-flow .card-hoverable tbody td:first-child{font-weight:600}
.xgc-flow .card-hoverable table:has(th:nth-child(11)) td{white-space:normal!important}
.xgc-flow .xgc-sechdr{margin:10px 0 0!important}
.xgc-flow .card-hoverable{border:1px solid #e3e9e5!important;border-radius:18px!important;box-shadow:0 1px 2px rgba(15,42,29,.03),0 8px 24px rgba(15,42,29,.04)!important;height:auto!important}
.xgc-body{padding-left:var(--gut,24px)!important}
/* in-card "What this says" box (same look as Performance's insight box) */
.xgc-say h3{margin:0 0 12px;font-size:15.5px;font-weight:700;letter-spacing:-.01em}.xgc-say h3 span{font-size:12px;color:#76807b;font-weight:500;margin-left:8px}
.xgc-say .xgc-ins{margin:0;display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px 28px;background:none;border-radius:0;padding:0;min-height:0}
.xgc-say .xgc-ins .xgc-it{display:none}
.xgc-say .xgc-ins .xgc-il:last-child:nth-child(even){grid-column:1/-1}
@media (max-width:1199px){.xgc-say .xgc-ins{grid-template-columns:minmax(0,1fr)}}
.xgc-kpi .xgc-eye{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.xgc-pt thead th{background:#f4f7f5}
.xgc-ins{display:grid;gap:6px;background:#f4f7f5;border-radius:12px;padding:12px 14px;margin:0 0 14px;align-content:start}
.xgc-ins.pair{min-height:96px}
.xgc-ins .xgc-it{font-size:10.5px;font-weight:700;letter-spacing:.5px;text-transform:uppercase;color:#76807b}
.xgc-ins .xgc-il{display:flex;gap:9px;align-items:flex-start;font-size:12.5px;line-height:1.5;color:#2b3631}
.xgc-ins .xgc-dot{flex:none;width:8px;height:8px;border-radius:50%;margin-top:6px}
.xgc-ins .xgc-dot.good,.xgc-say i.good{background:#2f7a55}.xgc-ins .xgc-dot.bad{background:#b5483b}.xgc-ins .xgc-dot.watch{background:#9aa5a0}
/* headers: normal case, one line (full name in the hover title), group header rows, section titles like Performance */
.xgc-body table th,.xgc-pt th{white-space:nowrap!important;text-transform:none!important;letter-spacing:0!important;font-size:11.5px!important;font-weight:600!important}
.xgc-pt .xgc-gh th{background:#f1f5f2;font-weight:700!important;color:#18221d!important;text-align:center;font-size:11.5px!important}
.xgc-body tr.xgc-gh2 th{text-align:center!important;background:#f1f5f2!important;font-weight:700!important;color:#18221d!important;border-bottom:1px solid #e3e9e5;padding:5px 6px!important}
.xgc-body table img{display:none!important}
.xgc-flow span[aria-hidden=true]>span{background:#1f5a3d!important}
.xgc-flow .xgc-sechdr{margin:14px 2px 0!important;gap:8px!important}
.xgc-flow .xgc-sechdr .xgc-shl{display:none}
.xgc-flow .xgc-sht{font-size:20px!important;font-weight:700!important;letter-spacing:-.02em!important;text-transform:none!important;color:#18221d!important}
.xgc-flow .xgc-shn{font-size:12px!important}
.xgc-flow .card-hoverable>div:first-child>div:first-child>span:first-child{font-size:15.5px!important;font-weight:700!important;letter-spacing:-.01em}
@media (max-width:1439px){.xgc-root{--card-pad:18px 14px}.xgc-flow th[style*="min-width: 80px"]{width:66px!important;min-width:66px!important}.xgc-flow span[aria-hidden=true][style*="46px"]{width:14px!important}.xgc-flow span[aria-hidden=true][style*="46px"]{width:22px!important}.xgc-flow .card-hoverable table{font-size:11px}.xgc-body table th,.xgc-pt th{font-size:11px!important}.xgc-flow .card-hoverable th,.xgc-flow .card-hoverable td{padding-left:2px!important;padding-right:2px!important}}
@media (max-width:1319px){.xgc-flow .card-hoverable table:has(th:nth-child(8)) td{white-space:normal!important}.xgc-flow .card-hoverable table{font-size:10.5px}.xgc-flow .card-hoverable th,.xgc-flow .card-hoverable td{padding-left:1px!important;padding-right:1px!important}}
@media (max-width:1279px){.xgc-hero{grid-template-columns:minmax(0,1fr)}.xgc-kpis{grid-template-columns:repeat(3,minmax(0,1fr));row-gap:16px}.xgc-kpi:nth-child(4){padding-left:0;border-left:0}}
.xg-body [style*="display: grid"][style*="gap: 14px"],.xgc-body [style*="display: grid"][style*="gap: 14px"]{gap:16px!important;align-items:stretch!important}
.xg-body [style*="display: grid"][style*="gap: 14px"]>.card-hoverable,.xgc-body [style*="display: grid"][style*="gap: 14px"]>.card-hoverable{display:flex!important;flex-direction:column}
.xg-body [style*="gap: 14px"]>.card-hoverable>div[style*="height: 275px"],.xgc-body [style*="gap: 14px"]>.card-hoverable>div[style*="height: 275px"]{flex:1 1 auto;height:auto!important;min-height:275px}
/* laptop polish self-review: Cost headline <= 560 px at 1366 */
@media (min-width:1024px){.xgc-box{padding:10px 14px}.xgc-kpis{margin-top:12px;padding-top:10px}.xgc-chcap{margin:8px 0 2px}.xgc-box .xgc-sbar{margin:8px 0 6px}.xgc-box .xgc-sleg{gap:3px 12px;font-size:11.5px}.xgc-kv{margin-top:3px}.xgc-kf{margin-top:3px}.xgc-ctx{margin-top:6px}.xgc-big{margin-top:6px}}

.xgc-body [style*="display: grid"][style*="gap: 14px"]>.card-hoverable[style*="display: none"]{display:none!important}
.xgc-seg{display:inline-flex;gap:2px;background:#f1f4f2;border-radius:999px;padding:3px}
.xgc-seg button{border:0;background:transparent;border-radius:999px;height:28px;padding:0 14px;font:600 12.5px var(--font);color:#5d6762;cursor:pointer}
.xgc-seg button.on{background:#1f5a3d;color:#fff}
.xgc-zl{display:grid;grid-template-columns:minmax(0,.85fr) minmax(0,1.15fr);column-gap:24px;align-items:start;min-height:300px;align-content:start}
.xgc-zl>*{min-width:0}.xgc-zl>:first-child:not(.xgc-zl-l):not(.xgc-zl-r){grid-column:1/-1}
.xgc-zl>.xgc-zl-l{grid-column:1;grid-row:2}.xgc-zl>.xgc-zl-r{grid-column:2;grid-row:2}
.xgc-zl-l>div:first-child{height:210px!important;min-height:0!important;flex:none!important}
@media (min-width:1360px){.xgc-flow .card-hoverable table:has(th:nth-child(11)) td{white-space:nowrap!important}.xgc-flow .card-hoverable table:has(th:nth-child(11)) th:not(:first-child),.xgc-flow .card-hoverable table:has(th:nth-child(11)) td:not(:first-child){padding-left:4px!important;padding-right:4px!important}}
@media (max-width:1179px){.xgc-zl{grid-template-columns:minmax(0,1fr)}.xgc-zl>.xgc-zl-l,.xgc-zl>.xgc-zl-r{grid-column:1;grid-row:auto}}
/* tables: name column left, every number column right-aligned with even padding (new layout only) */
.xgc-flow .card-hoverable table th[style*="text-align: center"],.xgc-flow .card-hoverable table td[style*="text-align: center"]{text-align:right!important;padding-left:8px!important;padding-right:8px!important}
.xgc-flow .card-hoverable table th:first-child,.xgc-flow .card-hoverable table td:first-child{padding-left:10px!important;min-width:110px}
.xgc-flow .card-hoverable table td[style*="text-align: left"]:not(:first-child),.xgc-flow .card-hoverable table th[style*="text-align: left"]:not(:first-child){padding-left:8px!important;padding-right:8px!important}
.xgc-flow .card-hoverable table td[style*="text-align: center"]>div[style*="flex"]{justify-content:flex-end!important}
.xgc-flow .card-hoverable table:has(th:nth-child(7)) th:not(:first-child),.xgc-flow .card-hoverable table:has(th:nth-child(7)) td:not(:first-child){padding-left:5px!important;padding-right:5px!important}
@media (max-width:1179px){.xgc-zl{grid-template-columns:minmax(0,1fr)}.xgc-zl>.xgc-zl-l,.xgc-zl>.xgc-zl-r{grid-column:1;grid-row:auto}}
/* tables: name column left, every number column right-aligned with even padding (new layout only) */
.xgc-flow .card-hoverable table th:not(:first-child),.xgc-flow .card-hoverable table td:not(:first-child){text-align:right!important;padding-left:8px!important;padding-right:8px!important}
.xgc-flow .card-hoverable table th:first-child,.xgc-flow .card-hoverable table td:first-child{text-align:left!important;padding-left:10px!important;min-width:110px}
.xgc-flow .card-hoverable table td:not(:first-child)>span[style*="inline-flex"],.xgc-flow .card-hoverable table td:not(:first-child)>div[style*="flex"]{justify-content:flex-end!important}
.xgc-flow .card-hoverable table:has(th:nth-child(7)) th:not(:first-child),.xgc-flow .card-hoverable table:has(th:nth-child(7)) td:not(:first-child){padding-left:5px!important;padding-right:5px!important}
.xgc-chips{display:flex;flex-wrap:wrap;align-items:center;gap:8px;padding:8px var(--gut,24px) 0}
.xgc-chip{font:600 12px var(--font);color:#1f5a3d;background:#e3f2e9;border:1px solid #cfe5d8;border-radius:999px;padding:4px 11px;cursor:pointer}
.xgc-chip:hover{background:#d3ebdc}
.xgc-back{font:600 12px var(--font);color:#1f5a3d;background:none;border:0;padding:4px 6px;cursor:pointer}
.xgc-back:hover{text-decoration:underline}
.xgc-clr{font:500 12px var(--font);color:#6b7570;background:none;border:0;padding:4px 6px;cursor:pointer}
.xgc-clr:hover{color:#1f5a3d}
.xgc-body .overflow-x-auto>table,.xgc-pt{border-collapse:collapse}
.xgc-body .overflow-x-auto>table thead tr,.xgc-body .overflow-x-auto>table thead th,.xgc-pt thead th{background:#fff!important}
.xgc-body .overflow-x-auto>table thead th,.xgc-pt thead th{color:#7b857f!important;font:700 10.5px var(--font)!important;text-transform:uppercase!important;letter-spacing:.03em!important;padding:9px 10px!important;border-bottom:1px solid #dfe6e2!important;vertical-align:bottom}
.xgc-body .overflow-x-auto>table tbody tr{background:transparent!important;border-bottom:1px solid #eef2ef!important}
.xgc-body .overflow-x-auto>table tbody tr:hover{background:#f7faf8!important}
.xgc-body .overflow-x-auto>table tbody td{padding:9px 10px!important;border-bottom:1px solid #eef2ef}
.xgc-body .overflow-x-auto>table tbody td:first-child,.xgc-body .overflow-x-auto>table thead th:first-child{padding-left:12px!important;text-align:left!important}
.xgc-body .overflow-x-auto>table tr[data-total]{background:#fff!important;font-weight:700}
.xgc-body .overflow-x-auto>table tr[data-total] td{border-top:1.5px solid #cbd8d3!important;border-bottom:0!important;padding:10px!important;font-weight:700!important}
.xgc-pt tfoot td{background:#fff!important;border-top:1.5px solid #cbd8d3!important}
.xgc-pt td{padding:9px 10px}
.xgc-flow .card-hoverable table td[style*="text-align: left"],.xgc-flow .card-hoverable table th[style*="text-align: left"]{text-align:left!important}
`

// Spend-type colours (B2C courier / FTL-PTL freight / 3PL warehousing) and leg colours: the shared series palette, in order.
export const COST_COLORS = { b2c: P[0], b2b: P[1], tpl: P[2], Forward: P[0], Reverse: P[1], RTO: P[2] }

// Every Cost tab uses the shared series palette (src/shell/seriesPalette.js); totals are the neutral grey; red only for bad values.
export const GREENS = ['#1f5a3d', '#2f7a55', '#5e9a78', '#8fb8a0', '#c4dccd']
export const V2_SER = { blue: P[0], orange: P[1], aqua: P[2], yellow: P[3] }
export const V2_MODE = { Forward: P[0], Reverse: P[1], RTO: P[2] }
export const V2_OVS = { b2c: P[0], b2b: P[1], tpl: P[2] }   // Monthly trend lines: B2C, FTL/PTL, 3PL = greens in order, over light-green Total bars
export const V2_DRIFT = [...P, ...P]   // up to fourteen couriers: from the eighth on the line is dashed so it stays apart
