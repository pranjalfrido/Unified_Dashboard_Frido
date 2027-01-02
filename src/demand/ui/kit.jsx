/* eslint-disable react-refresh/only-export-components */
// Shared building blocks for Inventory > Demand planning (all tabs import from here).
//
// PROPS CONTRACT
//   Tab components: default export, props `{ d, phone }`; d = useDemandPlan() (see useDemandPlan.js).
//   <DpStyle />                         inject the page CSS once (DemandPlanPage already does it).
//   <Card title sub ctl info className>  white rounded card, equal height inside .dp-grid (stretch). `info` = plain-word text.
//   <Kpi label value sub tone info onClick sel hint />  tone: 'bad'|'good'|'warn'|'' ; value is a string/node.
//   <Info text label />                 round "i": hover (laptop) / tap (phone) shows the plain-word logic.
//   <Seg value options onChange label /> segmented control; options = [[value,label],...].
//   <StatusPill status /> / <Pill tone>  status colours: Critical, Overdue, Order now, Order soon, Watch, OK, Overstock, Not for sale.
//   <SourceChip source />               Import / Domestic / In-house chip. SOURCE_COL = { Import, Domestic, 'In-house' } colours.
//   <Skel w h /> <SkelCard rows />      skeleton blocks. useLazyCompute(fn, deps) -> value | null (null until computed after first paint).
//   <VirtualRows rows rowH height header renderRow minWidth cols />  windowing table body; only visible rows render.
//                                       windowRange(...) is the pure maths (tested). First column cells use className "dp-sticky".
//   <ProductLink d k>name</ProductLink> opens the deep-dive for product key k.
//   <Sheet open onClose title>          phone bottom sheet.
//   fmt helpers: n0, n1, dateShort, inrShort / inrUnit (re-exported).
import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { inrShort, inrUnit, pctText, fixText } from '../format.js'
import { COL_INFO, KPI_INFO } from './infoText.js'
import { shortAction } from '../product.js'
import { BEST_WINDOWS, BEST_INFO, planningLabel, isDefault, defaultChoice } from '../rateChoice.js'

export { inrShort, inrUnit, pctText }
export const n0 = v => (v == null || !Number.isFinite(Number(v)) ? '–' : Math.round(Number(v)).toLocaleString('en-IN'))
export const n1 = v => (v == null || !Number.isFinite(Number(v)) ? '–' : (Math.round(Number(v) * 10) / 10).toLocaleString('en-IN'))
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
export const dateShort = s => { if (!s) return '–'; const [, m, d] = String(s).slice(0, 10).split('-'); return `${Number(d)} ${MON[Number(m) - 1]}` }

export const STATUS_COL = {
  Critical: ['#b5483b', '#fbeceb'], Overdue: ['#9b2c20', '#f9dcd8'], 'Order now': ['#b4590f', '#fdf0e1'], 'Order soon': ['#8a6d0b', '#fbf5da'],
  Watch: ['#a8602f', '#fbeee4'], OK: ['#1f5a3d', '#e4f1e9'], Overstock: ['#52606a', '#e9edf0'], 'Not for sale': ['#76807b', '#f0f2f1'],
}
export const SOURCE_COL = { Import: ['#2b5fa6', '#e5eefb'], Domestic: ['#a8601a', '#fbeedd'], 'In-house': ['#1f5a3d', '#e4f1e9'] }

export const DP_CSS = `
.dp{--g:#1f5a3d;--g2:#2f7a55;--g5:#c4dccd;--bad:#b5483b;--mu:#76807b;--ln:#e3e9e5;--tx:#18221d;--bg:#f3f6f4;color:var(--tx);font-size:13px;font-variant-numeric:tabular-nums;min-width:0}
.dp *{box-sizing:border-box}
.dp-wrap{padding:18px 24px 40px;display:flex;flex-direction:column;gap:16px;width:100%}
.dp.phone .dp-wrap{padding:10px 12px 90px;gap:12px}
.dp-head{display:flex;align-items:center;justify-content:flex-end;gap:10px;flex-wrap:wrap}
.dp-asof{font-size:12px;color:var(--mu);white-space:nowrap}
.dp-tabstrip{position:sticky;top:0;z-index:4;background:#eef2f0;margin:0 -24px;padding:0 24px}
.dp-tabstrip.under-frame{top:49px;margin-top:-18px}
.dp.phone .dp-tabstrip{margin:0 -12px;padding:8px 12px}
.dp-tabstrip{align-items:center}.dp-sp{flex:1;min-width:8px}
.dp-srcseg{display:inline-flex;align-items:center;gap:2px;background:#fff;border:1px solid var(--ln);border-radius:10px;padding:3px;margin:5px 0;flex-shrink:0}
.dp-srcseg .dp-srclbl{font-size:11px;color:var(--mu);padding:0 8px 0 6px;text-transform:uppercase;letter-spacing:.03em}
.dp-srcseg button{border:0;background:none;font:inherit;font-size:12.5px;padding:5px 11px;border-radius:7px;color:#4a5750;cursor:pointer}
.dp-srcseg button.on{background:var(--g);color:#fff;font-weight:600}
.dp-srcseg button:focus-visible{outline:2px solid var(--g);outline-offset:1px}
.dp-srcpill{display:inline-flex;align-items:center;gap:6px;border:1px solid var(--g);border-radius:999px;padding:4px 10px;background:#fff;font-size:13px;flex-shrink:0;color:var(--g)}
.dp-pills .dp-srcpill{order:-1}.dp-pills .dp-sp{display:none}
.dp-srcpill select{border:0;background:none;font:inherit;font-weight:700;color:var(--g);padding:0}
.dp-panel{flex-direction:column;gap:16px}.dp.phone .dp-panel{gap:12px}
.dp-head h2{margin:0;font-size:22px;font-weight:700}
.dp-head .sub{font-size:12px;color:var(--mu)}
.dp-btn{border:1px solid var(--ln);background:#fff;border-radius:10px;padding:7px 12px;font:inherit;font-size:12.5px;cursor:pointer;color:var(--tx)}
.dp-btn:hover{background:#f6f9f7}.dp-btn.pri{background:var(--g);color:#fff;border-color:var(--g)}
.dp-btn:focus-visible,.dp-tab:focus-visible,.dp-sel:focus-visible{outline:2px solid var(--g);outline-offset:2px}
.dp-tabs{display:flex;gap:4px;border-bottom:1px solid var(--ln);overflow-x:auto}
.dp-tab{border:0;background:none;padding:10px 14px;font:inherit;font-size:13.5px;color:#4a5750;cursor:pointer;border-bottom:2px solid transparent;white-space:nowrap}
.dp-tab.on{color:var(--g);font-weight:700;border-bottom-color:var(--g)}
.dp-pills{display:flex;gap:8px;overflow-x:auto;padding-bottom:2px}
.dp-pills .dp-tab{border:1px solid var(--ln);border-radius:999px;padding:6px 14px;background:#fff;font-size:13px}
.dp-pills .dp-tab.on{background:var(--g);color:#fff;border-color:var(--g)}
.dp-card{background:#fff;border:1px solid var(--ln);border-radius:18px;padding:16px;box-shadow:0 1px 2px rgba(15,42,29,.03),0 8px 24px rgba(15,42,29,.04);min-width:0;display:flex;flex-direction:column}
.dp.phone .dp-card{padding:14px;border-radius:16px}
.dp-card>.dp-ct{display:flex;justify-content:space-between;align-items:center;gap:10px;margin-bottom:12px;min-height:30px}
.dp-card h3,.dp-h3{margin:0;font-size:15px;font-weight:700;line-height:1.3;display:inline}.dp-card .s{font-size:11.5px;color:var(--mu);margin-left:8px}
.dp-grid{display:grid;gap:16px;align-items:stretch}
.dp-g3{grid-template-columns:1fr 1.1fr 1fr}.dp-g2{grid-template-columns:1fr 1fr}
.dp.phone .dp-grid{grid-template-columns:1fr;gap:12px}
.dp-kpis{display:grid;grid-auto-flow:column;grid-auto-columns:minmax(0,1fr);gap:0;background:#fff;border:1px solid var(--ln);border-radius:18px;padding:16px 0;box-shadow:0 8px 24px rgba(15,42,29,.04)}
.dp.phone .dp-kpis{grid-auto-flow:row;grid-auto-columns:auto;grid-template-columns:1fr 1fr;gap:10px;background:none;border:0;padding:0;box-shadow:none}
.dp-kpi{padding:0 16px;border-left:1px solid var(--ln);min-width:0;background:none;text-align:left;font:inherit;color:inherit;display:flex;flex-direction:column;gap:2px;border-top:0;border-right:0;border-bottom:0}
.dp-kpi:first-child{border-left:0}
.dp:not(.phone) .dp-kpi{height:80px;justify-content:flex-start;overflow:hidden}
.dp.phone .dp-kpi{background:#fff;border:1px solid var(--ln);border-radius:14px;padding:12px}
.dp-kpi .l{font-size:12px;line-height:16px;color:var(--mu);display:flex;align-items:center;gap:4px;min-width:0}
.dp-kpi .l .lt{min-width:0}
.dp:not(.phone) .dp-kpi .l .lt{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.dp-kpi .l .dp-info{flex-shrink:0}
.dp-kpi .v{font-size:24px;font-weight:700;line-height:30px;white-space:nowrap}.dp.phone .dp-kpi .v{font-size:20px;line-height:1.15;white-space:normal}
.dp-kpi .sb{font-size:11.5px;line-height:15px;color:var(--mu)}
.dp:not(.phone) .dp-kpi .sb{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
@media (max-width:1100px){.dp:not(.phone) .dp-kpis{grid-auto-flow:row;grid-template-columns:repeat(3,minmax(0,1fr));row-gap:12px}.dp:not(.phone) .dp-kpi:nth-child(3n+1){border-left:0}}
.dp-kpi.bad .v{color:var(--bad)}.dp-kpi.good .v{color:var(--g)}.dp-kpi.warn .v{color:#b4590f}
.dp-kpi[role=button]{cursor:pointer}
.dp-info{display:inline-flex;width:15px;height:15px;border-radius:50%;border:1px solid var(--mu);color:var(--mu);font-size:10px;font-weight:700;font-style:italic;align-items:center;justify-content:center;cursor:help;background:none;padding:0;flex-shrink:0;vertical-align:middle;margin-left:3px;font-family:inherit}
.dp-tip{position:fixed;z-index:1000;max-width:280px;background:#18221d;color:#fff;border-radius:10px;padding:9px 11px;font-size:12.5px;line-height:1.45;box-shadow:0 8px 24px rgba(0,0,0,.25);pointer-events:none}
.dp-seg{display:inline-flex;background:#eef2ef;border-radius:10px;padding:2px;gap:2px}
.dp-seg button{border:0;background:none;padding:5px 11px;border-radius:8px;font:inherit;font-size:12.5px;cursor:pointer;color:#4a5750}
.dp-seg button.on{background:#fff;color:var(--g);font-weight:700;box-shadow:0 1px 3px rgba(0,0,0,.12)}
.dp-seg.dark button.on{background:var(--g);color:#fff}
.dp-pill{display:inline-block;padding:2px 9px;border-radius:999px;font-size:11.5px;font-weight:700;white-space:nowrap}
.dp-chip{display:inline-block;padding:1px 7px;border-radius:6px;font-size:11px;font-weight:700}
.dp-sk{background:linear-gradient(90deg,#eef2ef,#f7faf8,#eef2ef);background-size:200% 100%;animation:dpsk 1.2s infinite;border-radius:8px}
@keyframes dpsk{0%{background-position:200% 0}100%{background-position:-200% 0}}
.dp-vs{overflow:auto;border:1px solid var(--ln);border-radius:14px;position:relative;background:#fff}
.dp-vh{position:sticky;top:0;z-index:3;background:#f8faf9;border-bottom:1px solid var(--ln);display:grid;align-items:center;font-size:11px;letter-spacing:.02em;text-transform:uppercase;color:var(--mu);height:36px}
.dp-vr{display:grid;align-items:center;border-bottom:1px solid #eef2ef;position:absolute;left:0;right:0;background:#fff;font-size:13px}
.dp-vr:hover{background:#fafcfb}
.dp-vh>div,.dp-vr>div{padding:0 10px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;min-width:0}
.dp-sticky{position:sticky;left:0;background:inherit;z-index:2;border-right:1px solid #eef2ef}
.dp-vh .dp-sticky{background:#f8faf9}
.dp-tw{overflow:auto;max-height:65vh;border:1px solid var(--ln);border-radius:12px;background:#fff}
.dp-tt{width:100%;border-collapse:separate;border-spacing:0;font-size:13px}
.dp-tt td,.dp-tt th{font-variant-numeric:tabular-nums}
.dp-tt th{position:sticky;top:0;z-index:2;background:#f8faf9;font-size:11px;text-transform:uppercase;letter-spacing:.02em;color:var(--mu);font-weight:600;text-align:right;height:36px;padding:0 10px;border-bottom:1px solid var(--ln);vertical-align:middle;white-space:nowrap;line-height:1.25}
.dp-tt td{height:40px;padding:0 10px;border-bottom:1px solid #eef2ef;text-align:right;vertical-align:middle;white-space:nowrap}
.dp-tt th:first-child,.dp-tt td:first-child,.dp-tt th.l,.dp-tt td.l{text-align:left}
.dp-tt th:first-child,.dp-tt td:first-child{position:sticky;left:0;z-index:1;background:#fff;border-right:1px solid #eef2ef}.dp-tt th:first-child{z-index:3;background:#f8faf9}
.dp-tt tr:hover td:first-child{background:#fafcfb}
.dp-r{text-align:right;font-variant-numeric:tabular-nums}
.dp-nmc{display:flex;flex-direction:column;gap:1px;min-width:0;line-height:1.25}.dp-nmc>.dp-nm1{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;min-width:0}.dp-nmc>.dp-nm2{display:flex;flex-wrap:wrap;gap:2px 6px;align-items:center;font-size:11px}.dp-nmc>.dp-nm2:empty{display:none}
.dp-nm3{white-space:normal;line-height:1.25}
.dp-src{display:inline-block;font-size:11px;font-weight:700;border-radius:4px;padding:1px 6px;white-space:nowrap}
.dp-tfoot{display:flex;align-items:center;justify-content:space-between;gap:10px;margin-top:8px;font-size:12px;color:var(--mu)}
.dp-tfoot .dp-btn{padding:4px 10px}
.dp-noclip .dp-vh>div:not(.dp-sticky),.dp-noclip .dp-vr>div:not(.dp-sticky){overflow:visible;text-overflow:clip}
.dp-est{display:inline-block;font-size:10px;font-weight:700;color:#8a6d0b;background:#fbf5da;border-radius:5px;padding:0 4px;margin-left:4px;vertical-align:middle;font-style:italic}
.dp-chk{display:inline-flex;align-items:center;font-size:10.5px;font-weight:700;color:#b4590f;background:#fdf0e1;border-radius:6px;padding:1px 6px;white-space:nowrap}
.dp-list{display:flex;flex-direction:column}
.dp-li{display:flex;justify-content:space-between;align-items:center;gap:10px;padding:8px 0;border-bottom:1px solid #eef2ef}.dp-li:last-child{border-bottom:0}
.dp-li>b{white-space:nowrap;flex-shrink:0}.dp.phone .dp-kpis>:last-child:nth-child(odd){grid-column:1/-1}
.dp-tight .dp-li{padding:6px 0}
.dp-li .n{font-weight:600;font-size:13px}.dp-li .m{font-size:11.5px;color:var(--mu)}
.dp-link{background:none;border:0;padding:0;font:inherit;font-weight:600;color:inherit;cursor:pointer;text-align:left}.dp-clamp .dp-link{display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;white-space:normal;line-height:1.25}.dp-link:hover{color:var(--g);text-decoration:underline}
.dp-sheet-bg{position:fixed;inset:0;background:rgba(0,0,0,.35);z-index:1100}
.dp-sheet{position:fixed;left:0;right:0;bottom:0;background:#fff;border-radius:18px 18px 0 0;padding:16px 16px 28px;z-index:1101;max-height:85vh;overflow:auto}
.dp-sheet.dp-pop{left:50%;right:auto;bottom:auto;top:50%;transform:translate(-50%,-50%);width:min(460px,92vw);border-radius:14px;padding:16px 18px 18px}
.dp-sheet h4{margin:0 0 10px;font-size:15px}
.dp-in{border:1px solid var(--ln);border-radius:8px;padding:4px 6px;font:inherit;font-size:12.5px;width:70px;text-align:right;background:#fff;color:inherit}
.dp-in.ed,.dp-sel.ed{border-color:var(--g);background:#f1f8f4}
/* r7 Order planner controls */
.dp-cbar{display:flex;flex-direction:column;gap:10px}.dp-crow{display:flex;gap:10px 18px;flex-wrap:wrap;align-items:center}
.dp-cgrp{display:inline-flex;align-items:center;gap:8px}.dp-cgrp.dp-cend{margin-left:auto}.dp-clabel{font-size:12px;white-space:nowrap}
.dp-chips{display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin-top:12px;padding-top:10px;border-top:1px solid var(--ln);font-size:12.5px}
.dp-chip{border:1px solid var(--g);background:#e4f1e9;color:#1f5a3d;border-radius:999px;padding:3px 10px;font:inherit;font-size:12px;font-weight:600;cursor:pointer}
.dp-chip:hover{background:#d3eadc}.dp.phone .dp-cgrp{flex-wrap:wrap}.dp.phone .dp-cgrp.dp-cend{margin-left:0}
.dp-sel,.dp select.dp-sel{border:1px solid var(--ln);border-radius:8px;padding:4px 24px 4px 8px;font:inherit;font-size:12.5px;color:inherit;appearance:none;-webkit-appearance:none;-moz-appearance:none;background:#fff url("data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='10' height='6' viewBox='0 0 10 6'><path d='M1 1l4 4 4-4' fill='none' stroke='%2376807b' stroke-width='1.6' stroke-linecap='round' stroke-linejoin='round'/></svg>") no-repeat right 8px center;cursor:pointer}
.dp-tsearch{display:inline-flex;align-items:center;gap:6px;border:1px solid var(--ln);border-radius:9px;background:#fff;padding:0 8px;height:30px;min-width:230px;max-width:300px}
.dp-tsearch.sm{min-width:150px}
.dp-tsearch:focus-within{border-color:var(--g);box-shadow:0 0 0 2px rgba(31,90,61,.12)}
.dp-tsearch input{border:0;outline:0;background:none;font:inherit;font-size:12.5px;min-width:0;flex:1;padding:0}
.dp-tsearch svg{flex-shrink:0;color:var(--mu)}
.dp-tsearch .dp-tcount{font-size:11px;color:var(--mu);white-space:nowrap}
.dp-tsearch .dp-tx{border:0;background:none;cursor:pointer;color:var(--mu);padding:0 2px;font-size:14px;line-height:1}
.dp.phone .dp-tsearch{display:flex;max-width:none;width:100%;height:36px}
.dp-tsearch-row{display:flex;margin-bottom:10px}
.dp-dot{display:inline-block;width:6px;height:6px;border-radius:50%;background:var(--g);margin-right:4px;vertical-align:middle}
.dp-bar{height:9px;border-radius:5px;background:#eef2ef;overflow:hidden}.dp-bar>i{display:block;height:100%;border-radius:5px}
.dp-note{background:#eef6f1;border-radius:12px;padding:10px 12px;font-size:12.5px;line-height:1.45}
.dp-vr.dp-sub{background:#fafcfb}
.dp-mut{color:var(--mu)}.dp-bad{color:var(--bad)}.dp-good{color:var(--g)}
/* r8 B: phone KPI tiles (label + ⓘ, value, one-line hint), product cards, option sheets, settings fields */
.dp-kpi-i,.dp-kpi .hint{display:none}
.dp-kpi-i::before{content:'\\24D8'}
.dp.phone .dp-kpi .l{justify-content:space-between;align-items:flex-start;font-size:12px}
.dp.phone .dp-kpi .l .dp-info{display:none}
.dp.phone .dp-kpi-i{display:inline-flex;align-items:center;justify-content:center;min-width:28px;height:28px;margin:-6px -8px 0 0;border:0;background:none;color:var(--mu);font:inherit;font-size:15px;cursor:pointer;padding:0}
.dp.phone .dp-kpi .hint{display:block;font-size:11px;line-height:1.3;color:var(--mu)}
.dp.phone .dp-kpi.has-hint .sb{display:none}
.dp.phone .dp-kpi{gap:2px}
.dp-explain{margin:0 0 6px;font-size:14px;line-height:1.5}
.dp-pcs{display:flex;flex-direction:column;gap:10px}
.dp-pc{background:#fff;border:1px solid var(--ln);border-radius:14px;padding:12px;cursor:pointer;display:flex;flex-direction:column;gap:8px;min-height:44px}
.dp-pc:active{background:#f6f9f7}
.dp-pc-h{display:flex;justify-content:space-between;align-items:flex-start;gap:8px}
.dp-pc-n{font-weight:700;font-size:14px;line-height:1.25;word-break:break-word}
.dp-pc-m{font-size:11.5px;color:var(--mu);margin-top:2px}
.dp-pc-c{display:inline-flex;align-items:center;gap:6px;flex-shrink:0}
.dp-pc-go{color:var(--mu);font-size:18px;line-height:1}
.dp-kb{display:grid;grid-template-columns:repeat(3,1fr);gap:6px}
.dp-kbx{background:#f3f6f4;border-radius:9px;padding:6px 8px;display:flex;flex-direction:column;gap:1px;min-width:0}
.dp-kbx .l{font-size:10.5px;color:var(--mu)}.dp-kbx b{font-size:14px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.dp-more{min-height:44px;width:100%}
.dp-opts{display:flex;flex-direction:column}
.dp-opt{display:flex;justify-content:space-between;align-items:center;min-height:48px;padding:0 4px;border:0;border-bottom:1px solid var(--ln);background:none;font:inherit;font-size:15px;color:inherit;cursor:pointer;text-align:left}
.dp-opt i{width:18px;height:18px;border-radius:50%;border:2px solid #c5cec9;display:inline-block}
.dp-opt.on i{border-color:var(--g);background:radial-gradient(var(--g) 45%,transparent 50%)}.dp-opt.on{font-weight:700}
.dp-set{display:grid;grid-template-columns:1fr 1fr 44px;gap:8px;align-items:stretch}
.dp-fld{position:relative;border:1px solid var(--ln);background:#fff;border-radius:12px;padding:6px 26px 6px 10px;text-align:left;font:inherit;color:inherit;display:flex;flex-direction:column;min-height:48px;cursor:pointer;min-width:0}
.dp-fld .l{font-size:10.5px;color:var(--mu)}.dp-fld .dp-fi{margin-left:3px}.dp-fld b{font-size:14px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.dp-fld i{position:absolute;right:10px;top:50%;transform:translateY(-50%);font-style:normal;font-size:11px;color:var(--mu)}
.dp-fbtn{position:relative;border:1px solid var(--ln);background:#fff;border-radius:12px;min-height:48px;font-size:18px;cursor:pointer;color:var(--g)}
.dp-fbtn .dp-badge{position:absolute;top:-6px;right:-6px;min-width:18px;height:18px;border-radius:9px;background:var(--g);color:#fff;font-size:11px;font-weight:700;display:flex;align-items:center;justify-content:center;padding:0 4px}
.dp-lh{display:flex;justify-content:space-between;align-items:center;gap:8px;font-size:12.5px;color:var(--mu);min-height:36px}
.dp-lh b{color:var(--tx)}
.dp-sortbtn{border:0;background:none;font:inherit;font-size:12.5px;font-weight:700;color:var(--g);cursor:pointer;min-height:36px;padding:0 4px}
.dp-fsel{display:flex;flex-direction:column;gap:4px;margin-bottom:12px;font-size:12px;color:var(--mu)}
.dp-fsel select{min-height:44px;font-size:15px;padding:0 28px 0 10px;width:100%}
.dp-sheet-act{display:flex;gap:8px;margin-top:6px}.dp-sheet-act .dp-btn{flex:1;min-height:44px}
.dp-wk{display:flex;gap:6px;overflow-x:auto;padding-bottom:4px;margin-bottom:8px}
.dp-wk button{flex:0 0 auto;border:1px solid var(--ln);background:#fff;border-radius:12px;padding:6px 10px;font:inherit;font-size:12px;min-height:44px;cursor:pointer;display:flex;flex-direction:column;align-items:center;gap:1px;color:inherit}
.dp-wk button b{font-size:15px}.dp-wk button.on{background:var(--g);color:#fff;border-color:var(--g)}.dp-wk button.over:not(.on){color:var(--bad);border-color:#e9c3be}
.dp-hmb{display:grid;grid-template-columns:repeat(3,1fr);grid-auto-rows:minmax(90px,112px);align-content:start;gap:8px}
.dp-hmb button{border:0;border-radius:12px;padding:10px 12px;text-align:left;cursor:pointer;color:#18221d;font:inherit;display:flex;flex-direction:column;justify-content:flex-start;gap:2px;min-height:90px;overflow:hidden}
.dp-hmb .t{font-size:12.5px;font-weight:700;line-height:16px}.dp-hmb .c{font-size:26px;font-weight:700;line-height:30px}.dp-hmb .h{font-size:11px;line-height:14px;color:var(--mu)}
.dp-hm{display:grid;grid-template-columns:1fr 1fr 1fr;gap:8px}
.dp-hm button{border:0;border-radius:12px;padding:10px 12px;text-align:left;cursor:pointer;color:#18221d;font:inherit;display:flex;flex-direction:column;gap:2px;min-height:60px}
.dp-hm button .l{font-size:12px;font-weight:700}.dp-hm button .c{font-size:24px;font-weight:700;line-height:1.1}
.dp-tc{display:flex;justify-content:space-between;gap:10px;align-items:flex-start;padding:10px 0;border-bottom:1px solid #eef2ef;cursor:pointer;min-height:44px}.dp-tc:last-child{border-bottom:0}
.dp-tc .n{font-weight:700;font-size:13.5px}.dp-tc .m{font-size:11.5px;color:var(--mu);margin-top:1px}
.dp-tc .r{text-align:right;flex-shrink:0}.dp-tc .r b{display:block;color:var(--bad)}.dp-tc .r span{font-size:11px;color:var(--mu)}
/* ── r18 laptop v3 (laptop only: every rule is scoped to .dp:not(.phone); the phone layout is unchanged) ── */
.dp:not(.phone){--ln:#e4e9e6;--mu:#79847e}
.dp:not(.phone) .dp-wrap{gap:16px}
.dp:not(.phone) .dp-tabstrip{display:flex;align-items:center;height:46px;border-bottom:1px solid var(--ln);background:#f3f5f4;margin:0 -24px;padding:0 24px;overflow:visible}
.dp:not(.phone) .dp-tabstrip.under-frame{margin-top:-14px;top:49px}
.dp:not(.phone) .dp-tabs{border-bottom:0;overflow:visible}
.dp:not(.phone) .dp-tab{padding:0 10px;height:46px;display:flex;align-items:center;margin-bottom:-1px}
.dp:not(.phone) .dp-asof{display:inline-flex;align-items:center;gap:4px;font-size:12px;color:var(--mu);white-space:nowrap}
.dp:not(.phone) .dp-srcseg{margin:0;height:30px;border:0;border-radius:8px;background:var(--g);padding:2px;gap:2px}
.dp:not(.phone) .dp-srcseg .dp-srclbl{color:#cfe3d7;font-size:11.5px;text-transform:none;letter-spacing:0;padding:0 6px 0 8px}
.dp:not(.phone) .dp-srcseg button{height:26px;padding:0 10px;color:#e7f1ec;font-size:12.5px}
.dp:not(.phone) .dp-srcseg button.on{background:#fff;color:var(--tx);font-weight:600;box-shadow:0 1px 2px rgba(0,0,0,.08)}
.dp:not(.phone) .dp-planchip{height:30px;display:inline-flex;align-items:center;gap:6px;padding:0 10px;border-radius:8px;background:#fdf2df;color:#a5660f;font-size:12px;font-weight:600;border:1px solid #f1dcb2;white-space:nowrap}
.dp:not(.phone) .dp-planchip button{border:0;background:none;color:var(--g);font:inherit;font-weight:700;cursor:pointer;padding:0 0 0 4px}
.dp:not(.phone) .dp-btn{height:32px;padding:0 12px;border-radius:8px;font-weight:600;display:inline-flex;align-items:center;gap:6px;white-space:nowrap}
.dp:not(.phone) .dp-btn.ghost{border-color:transparent;background:none;color:var(--g)}
.dp:not(.phone) .dp-tsearch{height:32px;border-radius:8px;min-width:200px;max-width:260px}
/* cards: padding 0, header row (title + sub-line | search, buttons, export), optional filter row, full-bleed table, footer */
.dp:not(.phone) .dp-card{padding:0;border-radius:12px;box-shadow:none;border-color:var(--ln)}
.dp:not(.phone) .dp-card>.dp-ct{padding:12px 16px;margin:0;min-height:56px}
.dp:not(.phone) .dp-card>.dp-ct>div:first-child{min-width:0}
.dp:not(.phone) .dp-card>.dp-ct>div:last-child:not(:first-child){display:flex;align-items:center;gap:8px;flex-wrap:nowrap}
.dp:not(.phone) .dp-card .s{display:block;margin:1px 0 0;font-size:12px}
.dp:not(.phone) .dp-card>*:not(.dp-ct){margin-left:16px;margin-right:16px}
.dp:not(.phone) .dp-card>*:last-child{margin-bottom:16px}
.dp:not(.phone) .dp-card>.dp-vs,.dp:not(.phone) .dp-card>.dp-flush{margin-left:0;margin-right:0;border:0;border-top:1px solid var(--ln);border-radius:0}
.dp:not(.phone) .dp-card>.dp-vs:last-child,.dp:not(.phone) .dp-card>.dp-flush:last-child{margin-bottom:0}
.dp:not(.phone) .dp-card>.dp-tfoot{margin:0;padding:10px 16px}
.dp:not(.phone) .dp-card>.dp-frow{margin:0;padding:0 16px 12px;display:flex;align-items:center;justify-content:space-between;gap:8px}
.dp:not(.phone) .dp-frow .dp-fl,.dp:not(.phone) .dp-frow .dp-fr{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
.dp:not(.phone) .dp-frow .dp-fr{flex-wrap:nowrap;white-space:nowrap}
.dp:not(.phone) .dp-sel{height:30px;border-radius:8px;padding:0 24px 0 10px}
/* KPI strip: equal tiles, equal height, label one line, hint two lines max, nothing overflows */
.dp:not(.phone) .dp-kpis{border-radius:12px;padding:0;box-shadow:none;grid-auto-flow:column;grid-auto-columns:minmax(0,1fr)}
.dp:not(.phone) .dp-kpis.r2{grid-auto-flow:row;grid-template-columns:repeat(4,minmax(0,1fr));grid-auto-columns:auto}
.dp:not(.phone) .dp-kpis.r2 .dp-kpi:nth-child(4n+1){border-left:0}
.dp:not(.phone) .dp-kpis.r2 .dp-kpi:nth-child(n+5){border-top:1px solid #eef1ef}
.dp:not(.phone) .dp-kpi{height:auto;min-height:100px;padding:14px 16px;gap:0;overflow:hidden;border-left:1px solid #eef1ef;justify-content:flex-start}
.dp:not(.phone) .dp-kpi:first-child{border-left:0}
.dp:not(.phone) .dp-kpi .v{font-size:24px;line-height:1.15;margin:4px 0 2px;letter-spacing:-.01em;overflow:hidden;text-overflow:ellipsis}
.dp:not(.phone) .dp-kpi .sb{white-space:normal;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;font-size:12px;line-height:1.35;text-overflow:clip}
@media (max-width:1100px){.dp:not(.phone) .dp-kpis{grid-auto-flow:column}.dp:not(.phone) .dp-kpi:nth-child(3n+1){border-left:1px solid #eef1ef}.dp:not(.phone) .dp-kpi:first-child{border-left:0}}
.dp:not(.phone) .dp-card.dp-strip>*{margin:0}
.dp:not(.phone) .dp-card.dp-strip{margin-bottom:0}
.dp:not(.phone) .dp-g3{grid-template-columns:minmax(0,1fr) minmax(0,1.25fr) minmax(0,1fr)}
.dp:not(.phone) .dp-g2{grid-template-columns:minmax(0,1fr) minmax(0,1fr)}
.dp:not(.phone) .dp-tsfull{margin-bottom:6px}.dp:not(.phone) .dp-tsfull .dp-tsearch{max-width:none;width:100%}
.dp:not(.phone) .dp-hmb{grid-auto-rows:minmax(96px,auto);gap:8px;padding:0}
.dp:not(.phone) .dp-hmb button{min-height:96px;overflow:visible;border-radius:10px;padding:10px 12px}
.dp:not(.phone) .dp-hmb .c{font-size:24px;line-height:1.1;margin:4px 0 2px}.dp:not(.phone) .dp-hmb .t{font-size:12.5px}.dp:not(.phone) .dp-hmb .h{font-size:11px;line-height:1.3}
.dp:not(.phone) .dp-pin{margin-top:auto!important}
.dp:not(.phone) .dp-toplist .dp-li{padding:10px 0;border-bottom:0;border-top:1px solid #eef1ef}
.dp:not(.phone) .dp-toplist .dp-li:first-child{border-top:0}
.dp:not(.phone) .dp-tv{text-align:right;white-space:nowrap}.dp:not(.phone) .dp-tv b{display:block;font-weight:700}.dp:not(.phone) .dp-tv span{font-size:11.5px;color:var(--mu)}
.dp:not(.phone) .dp-dnotes{font-size:11.5px;margin-top:-4px}
.dp:not(.phone) .dp-list .dp-li .m .dp-src{font-size:11.5px}
.dp:not(.phone) .dp-act{display:flex;flex-direction:column;align-items:flex-start;gap:2px}.dp:not(.phone) .dp-act .dp-bad{font-size:11.5px;line-height:1.3;white-space:normal}
.dp:not(.phone) .dp-seg-dis .dp-seg{background:#eef1ef}.dp:not(.phone) .dp-seg-dis .dp-seg button{color:#a3aca7;pointer-events:none}.dp:not(.phone) .dp-seg-dis .dp-seg button.on{background:#f7f9f8;box-shadow:none;font-weight:600}
.dp:not(.phone) .dp-avail{display:inline-flex;align-items:center;font-weight:600}
.dp:not(.phone) .dp-ct-inl .s{display:inline;margin-left:8px}
.dp:not(.phone) .dp-card>.dp-settings{margin:0;display:flex;align-items:center;gap:12px;padding:12px 16px;border-bottom:1px solid var(--ln);background:#fbfcfb;border-radius:12px 12px 0 0;flex-wrap:nowrap;white-space:nowrap}
.dp:not(.phone) .dp-settings .grp{display:flex;align-items:center;gap:8px}
.dp:not(.phone) .dp-settings .gl{font-size:11.5px;color:var(--mu);font-weight:600;white-space:nowrap}
.dp:not(.phone) .dp-settings .sep{width:1px;height:24px;background:var(--ln)}
.dp:not(.phone) .dp-settings label.ex{display:inline-flex;align-items:center;gap:4px;font-size:12px;color:#46514b;cursor:pointer}
.dp:not(.phone) .dp-settings .push{margin-left:auto}
.dp:not(.phone) .dp-colmenu{position:relative;display:inline-block}
.dp:not(.phone) .dp-colpop{position:absolute;right:0;top:36px;z-index:12;background:#fff;border:1px solid var(--ln);border-radius:10px;box-shadow:0 8px 24px rgba(15,42,29,.14);padding:10px 12px;min-width:190px;display:flex;flex-direction:column;gap:6px;font-size:12.5px;text-align:left}
.dp:not(.phone) .dp-colpop label{display:flex;align-items:center;gap:6px;cursor:pointer}
.dp:not(.phone) .cls{font-size:12px;color:#46514b}.dp:not(.phone) .cls b{font-weight:700;color:var(--tx);margin-right:5px}
/* tables: header 36, rows 48 (sub-rows 40), sticky header, own scroll, numbers right + tabular */
.dp:not(.phone) .dp-vh{text-transform:none;letter-spacing:0;font-size:11.5px;font-weight:600;color:var(--mu)}
.dp:not(.phone) .dp-vh>div,.dp:not(.phone) .dp-vr>div{padding:0 12px}
.dp:not(.phone) .dp-vr{font-size:13px}
.dp:not(.phone) .dp-vr.dp-sub{background:#fbfcfb}
.dp:not(.phone) .dp-tt th{text-transform:none;letter-spacing:0;font-size:11.5px}
.dp:not(.phone) .dp-nmc{gap:0;line-height:1.3}
.dp:not(.phone) .dp-nmc>.dp-nm1{font-weight:600;font-size:13px}
.dp:not(.phone) .dp-nmc>.dp-nm1 .dp-link{font-weight:600}
.dp:not(.phone) .dp-nmc>.dp-nmeta{font-size:11.5px;color:var(--mu);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;min-width:0;display:flex;align-items:center;gap:5px}
.dp:not(.phone) .dp-nmc>.dp-nm2{gap:4px;margin-top:3px;flex-wrap:wrap}
.dp:not(.phone) .dp-nmc>.dp-nm2>*{white-space:nowrap;flex-shrink:0}
.dp:not(.phone) .dp-src{background:none!important;color:#46514b!important;padding:0;font-weight:500;font-size:12px;display:inline-flex;align-items:center;gap:5px}
.dp:not(.phone) .dp-src::before{content:"";width:7px;height:7px;border-radius:50%;background:#2d5b9a;flex-shrink:0}
.dp:not(.phone) .dp-src[data-src=Domestic]::before{background:#b8862b}
.dp:not(.phone) .dp-src[data-src=In-house]::before{background:#5d977a}
.dp:not(.phone) .dp-pill{height:22px;display:inline-flex;align-items:center;padding:0 8px;border-radius:11px;font-size:11.5px;font-weight:600}
.dp:not(.phone) .dp-mbar{display:inline-block;width:72px;height:6px;border-radius:3px;background:#edf1ef;overflow:hidden;vertical-align:middle;margin-right:8px}
.dp:not(.phone) .dp-mbar>i{display:block;height:100%;border-radius:3px}
.dp:not(.phone) .dp-tag{display:inline-flex;align-items:center;height:18px;padding:0 6px;border-radius:4px;font-size:10.5px;font-weight:700;white-space:nowrap}
.dp:not(.phone) .dp-tag.exp{background:#fcebe8;color:#b8372b}
.dp:not(.phone) .dp-tag.est{background:#f2efe6;color:#8b7b55}
.dp:not(.phone) .dp-tag.run{background:#e9f0fa;color:#2d5b9a}
.dp:not(.phone) .dp-btn.sm{height:26px;padding:0 10px;font-size:12px}
.dp:not(.phone) .dp-seg{height:30px;border-radius:8px;background:#e9eeeb;align-items:center}
.dp:not(.phone) .dp-seg button{height:26px;padding:0 10px;border-radius:6px;font-size:12.5px;white-space:nowrap}
.dp:not(.phone) .dp-seg.dis button{color:#a3aca7;pointer-events:none}
.dp:not(.phone) .dp-note{border:1px solid #dcebe2;background:#f6faf8;border-radius:10px;padding:10px 12px;font-size:12px}
/* ── r25 declutter (laptop only; the phone layout is untouched) ── */
/* A. the tab row sticks right under the Inventory pill row (its real height, measured in DemandPlanPage), opaque, one line */
.dp:not(.phone) .dp-tabstrip.under-frame{top:var(--dp-tabtop,60px);z-index:4;box-shadow:0 1px 0 var(--ln)}
.dp:not(.phone) .dp-tabstrip .dp-asof{margin-left:auto;flex:none;white-space:nowrap}
.dp:not(.phone) .dp-tabstrip .dp-tabs{flex:0 1 auto;min-width:0;flex-wrap:nowrap}
.dp:not(.phone) .dp-tab{white-space:nowrap}
/* H. colour discipline: ink / one green / amber for watch / red only for critical and alerts */
.dp:not(.phone) .dp-pill[data-st]{background:#eef1ef!important;color:#46514b!important}
.dp:not(.phone) .dp-pill[data-st="Critical"],.dp:not(.phone) .dp-pill[data-st="Overdue"]{background:#fbeceb!important;color:#a8382c!important}
.dp:not(.phone) .dp-pill[data-st="Order now"],.dp:not(.phone) .dp-pill[data-st="Order soon"],.dp:not(.phone) .dp-pill[data-st="Watch"]{background:#fbf3df!important;color:#8a5a00!important}
.dp:not(.phone) .dp-pill[data-st="OK"]{background:#e4f1e9!important;color:#1f5a3d!important}
.dp:not(.phone) .dp-pill[data-st="Overstock"],.dp:not(.phone) .dp-pill[data-st="Not for sale"]{background:#eef1ef!important;color:#66716b!important}
.dp:not(.phone) .dp-neutral{color:var(--tx);font-weight:600}
.dp:not(.phone) .cls span{color:#66716b!important}
/* E/F. the meta line under a product name: one muted line, no decorative dots */
.dp:not(.phone) .dp-nmc>.dp-nmeta{font-size:11.5px;color:#7b8781;font-weight:400}
.dp:not(.phone) .dp-nmc>.dp-nmeta .dp-src{color:#7b8781!important;font-weight:400}
.dp:not(.phone) .dp-dot{background:#9bb8a8;width:5px;height:5px}
/* G. quiet chips: small, soft grey; only "PO line left out" and Expedite lines stay red */
.dp:not(.phone) .dp-check,.dp:not(.phone) .dp-investigate,.dp:not(.phone) .dp-mktag,.dp:not(.phone) .dp-chk{margin-left:0!important;height:17px;display:inline-flex!important;align-items:center;padding:0 6px!important;border-radius:4px!important;font-size:10.5px!important;font-weight:600!important;color:#5f6b65!important;background:#f1f4f2!important;border:1px solid #e3e9e5;line-height:1}
.dp:not(.phone) .dp-chk.left{color:#a8382c!important;background:#fdf0ee!important;border-color:#f0cdc8}
.dp:not(.phone) .dp-nm2 .dp-mut{margin-left:0!important}
.dp:not(.phone) .dp-act .dp-bad,.dp:not(.phone) .dp-nm3 .dp-bad{font-weight:600}
/* r28: Notes column (short grey words + a small dot; only an expedite is red) and the quiet "Add" / "Expedite" text link */
.dp:not(.phone) .dp-notes{display:flex;flex-wrap:wrap;gap:1px 10px;align-items:center;font-size:12px;color:#4a544f;line-height:1.35;white-space:normal;min-width:0}
.dp:not(.phone) .dp-note{display:inline-flex;align-items:center;gap:5px;background:none;border:0;padding:0;margin:0;font:inherit;color:inherit;white-space:nowrap}
.dp:not(.phone) .dp-note i{width:6px;height:6px;border-radius:50%;background:#aab2ae;flex-shrink:0}
.dp:not(.phone) .dp-note.amber i{background:#d39a2e}
.dp:not(.phone) .dp-note.red{color:var(--bad)}.dp:not(.phone) .dp-note.red i{background:var(--bad)}
.dp:not(.phone) .dp-note u{text-decoration:none;border-bottom:1px dotted #aab2ae}
.dp:not(.phone) button.dp-note{cursor:pointer}
.dp:not(.phone) .dp-notemore{color:#858f8a;font-size:11.5px;cursor:help}
.dp:not(.phone) .dp-addlink{background:none;border:0;padding:0;font:inherit;font-size:12.5px;font-weight:600;color:var(--g);cursor:pointer}
.dp:not(.phone) .dp-addlink:hover{text-decoration:underline}
/* H. KPI values: red only for alerts; amber / green values become ink */
.dp:not(.phone) .dp-kpi.warn .v,.dp:not(.phone) .dp-kpi.good .v{color:var(--tx)}
/* H. Summary: the health matrix keeps red / amber / green for critical / watch / healthy only; the other tiles are neutral, the "why" bars are one green + greys */
.dp:not(.phone) button[data-bucket=fallenStar]{background:#eef1ef!important}
.dp:not(.phone) button[data-bucket=fallenStar] .t,.dp:not(.phone) button[data-bucket=fallenStar] .c{color:#46514b!important}
/* A. Trends heat table: the Seasonality header cells were position:relative (so row 2's top:28px pushed the month labels down over the first data row); make them sticky like the others */
.dp:not(.phone) .dp-hmt th.hm{position:sticky;left:auto;z-index:2;background:#f8faf9}
/* I. cover / numbers on one line, never wrapped */
.dp:not(.phone) .dp-vr>div.dp-r,.dp:not(.phone) .dp-tt td.dp-r,.dp:not(.phone) .dp-vt td,.dp:not(.phone) .dp-vt th{white-space:nowrap}
/* C. one Order qty look everywhere: right-aligned bold tabular number; the planner's input looks the same until hovered or edited */
.dp:not(.phone) .dp-qty{display:inline-flex;align-items:center;justify-content:flex-end;gap:6px;font-weight:700;font-variant-numeric:tabular-nums;min-width:96px}
.dp:not(.phone) .dp-qtyin{width:76px;height:28px;text-align:right;font-weight:700;font-size:13px;font-variant-numeric:tabular-nums;border:1px solid transparent;background:transparent;border-radius:6px;padding:0 8px}
.dp:not(.phone) .dp-qtyin:hover{border-color:var(--ln);background:#fff}.dp:not(.phone) .dp-qtyin:focus{border-color:var(--g);background:#fff;outline:0}.dp:not(.phone) .dp-qtyin.ed{border-color:#9fcab2;background:#f4f9f6}
.dp:not(.phone) .dp-qty .dp-info{flex:none;margin:0}
.dp-pnl .dp-ml-po{align-items:center}
.dp:not(.phone) .dp-qtyin-ro{display:inline-block;width:76px;text-align:right;padding:0 9px;font-weight:700;font-variant-numeric:tabular-nums}.dp:not(.phone) .dp-qty .how-sp{display:inline-block;width:24px}
.dp:not(.phone) .dp-quiet{color:var(--mu);font-size:11px;font-weight:500;margin-left:6px}
/* J. short button labels never wrap */
.dp:not(.phone) .dp-btn,.dp:not(.phone) .dp-link{white-space:nowrap}
/* B. drawer: nothing clipped at the right, no sticky overlay in the Variants table */
.dp-pnl{overflow-x:hidden}
.dp-pnl>*{min-width:0;max-width:100%}
.dp-pnl .dp-vwrap{overflow-x:auto;max-width:100%}
.dp-pnl .dp-vt3 th:first-child,.dp-pnl .dp-vt3 td:first-child{position:static;border-right:0;background:transparent;padding-left:14px}
.dp-pnl .dp-vt3 th:first-child{text-align:left}
.dp-pnl .dp-vt3 td:first-child .dp-nm2,.dp-pnl .dp-vt3 td:first-child small{white-space:nowrap}
.dp-pnl .dp-vt3 tr>*:last-child{padding-right:14px}
.dp-pnl .dp-vt3 th:nth-child(n+2):nth-child(-n+7),.dp-pnl .dp-vt3 td:nth-child(n+2):nth-child(-n+7){text-align:right}
.dp-pnl .dp-vt3 .dp-qtyin-ro{width:auto;padding:0}
.dp-pnl .dp-pnote{border:1px solid #e3e9e5;background:#f7f9f8;border-radius:10px;padding:8px 12px;font-size:12px;color:#46514b;line-height:1.4}
.dp-pnl .dp-pnote.left{border-color:#f0cdc8;background:#fdf6f5;color:#8f2f25}
.dp-pnl .dp-pnote b{font-weight:700}
`

export function DpStyle() { return <style>{DP_CSS}</style> }

// ── ⓘ ──
export function Info({ text, label = 'Definition' }) {
  const [pos, setPos] = useState(null)
  const ref = useRef(null)
  const show = useCallback(() => {
    const r = ref.current?.getBoundingClientRect(); if (!r) return
    const w = Math.min(280, window.innerWidth - 24)
    const left = Math.min(Math.max(12, r.left + r.width / 2 - w / 2), window.innerWidth - w - 12)
    const flip = r.bottom + 130 > window.innerHeight
    setPos({ left, w, top: flip ? null : r.bottom + 6, bottom: flip ? window.innerHeight - r.top + 6 : null })
  }, [])
  const hide = useCallback(() => setPos(null), [])
  useEffect(() => {
    if (!pos) return undefined
    const close = e => { if (!ref.current?.contains(e.target)) setPos(null) }
    const key = e => { if (e.key === 'Escape') setPos(null) }
    document.addEventListener('pointerdown', close); document.addEventListener('keydown', key); window.addEventListener('scroll', hide, true)
    return () => { document.removeEventListener('pointerdown', close); document.removeEventListener('keydown', key); window.removeEventListener('scroll', hide, true) }
  }, [pos, hide])
  if (!text) return null
  return (
    <>
      <button ref={ref} type="button" className="dp-info" aria-label={label} onMouseEnter={show} onMouseLeave={hide} onFocus={show} onBlur={hide}
        onClick={e => { e.stopPropagation(); pos ? hide() : show() }}>i</button>
      {pos && createPortal(<div role="tooltip" className="dp-tip" style={{ left: pos.left, width: pos.w, top: pos.top ?? undefined, bottom: pos.bottom ?? undefined }}>{text}</div>, document.body)}
    </>
  )
}

export function Card({ title, sub, ctl, info, className = '', children, style, top, inlineSub = false }) {
  return (
    <section className={`dp-card ${className}`} style={style}>
      {top}
      {(title || ctl) && <div className="dp-ct"><div className={inlineSub ? 'dp-ct-inl' : undefined}><h3>{title}</h3>{info && <Info text={info} label={`About ${typeof title === 'string' ? title : 'this table'}`} />}{sub && <span className="s">{sub}</span>}</div>{ctl && <div>{ctl}</div>}</div>}
      {children}
    </section>
  )
}

// Phone: ⓘ opens a bottom sheet with the full explanation (laptop keeps the hover tooltip), and `hint` (one plain line) replaces `sub` under the value.
export function Kpi({ label, value, sub, subTitle, tone = '', info, onClick, sel, hint }) {
  const [help, setHelp] = useState(false)
  const body = (
    <>
      <span className="l"><span className="lt" title={typeof label === 'string' ? label : undefined}>{label}</span>{info && <Info text={info} label={`About ${label}`} />}
        {info && <button type="button" className="dp-kpi-i" aria-label={`Explain ${label}`} onClick={e => { e.stopPropagation(); setHelp(true) }} onKeyDown={e => e.stopPropagation()} />}</span>
      <span className="v">{value}</span>
      {sub != null && <span className="sb" title={subTitle ?? (typeof sub === 'string' ? sub : undefined)}>{sub}</span>}
      {hint != null && <span className="hint">{hint}</span>}
    </>
  )
  const cls = `dp-kpi ${tone}${hint != null ? ' has-hint' : ''}`
  return (
    <>
      {onClick
        ? <div className={cls} role="button" tabIndex={0} aria-pressed={sel} onClick={onClick} onKeyDown={e => { if (e.key === 'Enter') onClick() }}>{body}</div>
        : <div className={cls}>{body}</div>}
      {info && <Sheet open={help} onClose={() => setHelp(false)} title={label}><p className="dp-explain">{info}</p></Sheet>}
    </>
  )
}

export function Seg({ value, options, onChange, label, dark }) {
  return (
    <span className={`dp-seg${dark ? ' dark' : ''}`} role="group" aria-label={label}>
      {options.map(([v, l]) => <button key={String(v)} type="button" className={value === v ? 'on' : ''} aria-pressed={value === v} onClick={() => onChange(v)}>{l}</button>)}
    </span>
  )
}

// r15: shared rate-choice controls. <BestWindowSwitch d /> = 7d / 15d / 30d + 'Exclude sale days' (applies to the whole page). <PlanningLine d /> = 'Planning at: ... · Reset to Forecast' (null at the default).
export function BestWindowSwitch({ d, compact = false }) {
  const c = d.rateChoice || defaultChoice()
  return (
    <span className="dp-bws" data-testid="best-window-switch" style={{ display: 'inline-flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
      <Seg label="Best window" value={c.window} onChange={w => d.setRateChoice(p => ({ ...p, window: w }))} options={BEST_WINDOWS.map(w => [w, `${w}d`])} />
      <label style={{ display: 'inline-flex', alignItems: 'center', gap: 5, fontSize: 12, cursor: 'pointer' }}>
        <input type="checkbox" aria-label="Exclude sale days" checked={!!c.excludeSale} onChange={e => { const v = e.target.checked; d.setRateChoice(p => ({ ...p, excludeSale: v })) }} />Exclude sale days
      </label>
      {!compact && <Info text={BEST_INFO} label="About Best" />}
    </span>
  )
}
export function PlanningLine({ d }) {
  if (!d?.rateChoice || isDefault(d.rateChoice)) return null
  const t = planningLabel(d.rateChoice)
  const [head] = t.split(' · Reset')
  return (
    <div className="dp-planning" data-testid="planning-line" role="status" style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', background: '#fff7e0', border: '1px solid #e8c766', color: '#5b4300', borderRadius: 10, padding: '6px 12px', margin: '0 0 10px', fontSize: 12.5, fontWeight: 600 }}>
      <span>{head}</span>
      <button type="button" className="dp-link" onClick={d.resetRateChoice}>Reset to Forecast</button>
    </div>
  )
}

// r15: one line per action of a Critical SKU: 'Order N now (arrives ~date)' and 'Expedite PO <code> (ETA <date>)'.
export const ActionLines = ({ lines, testid, size = 11.5, block = true }) => {
  const t = shortAction(lines)
  if (!t) return null
  const full = lines.join(' · ')
  return block ? <div className="dp-bad" data-testid={testid} title={full} style={{ fontSize: size, fontWeight: 700, whiteSpace: 'nowrap' }}>{t}</div> : <span><br /><span className="dp-bad" data-testid={testid} title={full} style={{ fontSize: size, fontWeight: 700 }}>{t}</span></span>
}

export function Pill({ children, color = '#18221d', bg = '#eef2ef', title, st }) { return <span className="dp-pill" data-st={st} title={title} style={{ color, background: bg }}>{children}</span> }
export function StatusPill({ status }) { const [c, b] = STATUS_COL[status] || STATUS_COL.OK; return <Pill color={c} bg={b} st={status}>{status}</Pill> }
// Small 'est.' tag: cost is an estimate (rate card / last PO price).
export function EstTag({ text = COL_INFO.estimate }) { return <span className="dp-est">est.<Info text={text} label="About estimate" /></span> }
// Data-check badge for a suspect open-PO quantity.
export function PoBadge({ qty }) {
  return <span className="dp-chk" title="PO quantity looks wrong">PO quantity looks wrong{qty ? ` (${Number(qty).toLocaleString('en-IN')})` : ''}<Info text={KPI_INFO.poSuspect} label="About suspect PO quantity" /></span>
}
// r22: shown ONLY when at least one live PO line of the SKU was left out (no plausible reading / over the ceiling / over the largest past PO). Accepted carton conversions get no chip, just a note on the product page.
export function PoAssumedBadge() {
  return <span className="dp-chk left" title="PO line left out - check" data-testid="po-assumed" style={{ color: '#b3261e', background: '#fde8e6', borderColor: '#f2b8b5' }}>PO line left out — check<Info text={KPI_INFO.poAssumed} label="About the assumed PO quantity" /></span>
}
// r28: the Notes column cell (laptop). notes = buildNotes(...) from ../notes.js. Only the expedite is red; PO check (amber dot) opens the product when clicked. Hover = full text.
export function NotesCell({ notes, onOpen }) {
  if (!notes || !notes.list.length) return <span className="dp-notes" />
  return (
    <span className="dp-notes" data-testid="dp-notes">
      {notes.shown.map(n => {
        const inner = <><i aria-hidden="true" /><u>{n.label}</u></>
        return n.action && onOpen
          ? <button key={n.id} type="button" className={`dp-note ${n.tone}`} data-testid={n.testid} data-note={n.id} title={n.title} aria-label={n.title} onClick={e => { e.stopPropagation(); onOpen() }}>{inner}</button>
          : <span key={n.id} className={`dp-note ${n.tone}`} data-testid={n.testid} data-note={n.id} title={n.title} aria-label={n.title}>{inner}</span>
      })}
      {notes.more > 0 && <span className="dp-notemore" title={notes.moreTitle} data-testid="dp-notemore">+{notes.more}</span>}
    </span>
  )
}
// Search box in a table's own header (top-right of the card; top of the list on phone). Shows "N of M" while filtering.
export function TableSearch({ value, onChange, shown, total, label = 'Search table', placeholder = 'Search SKU, product, category', small = false }) {
  const on = String(value || '').trim() !== ''
  return (
    <label className={`dp-tsearch${small ? ' sm' : ''}`} title={placeholder}>
      <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7" /><path d="M20 20l-3.5-3.5" /></svg>
      <input type="search" aria-label={label} placeholder={placeholder} value={value || ''} onChange={e => onChange(e.target.value)} />
      {on && <span className="dp-tcount">{shown} of {total}</span>}
      {on && <button type="button" className="dp-tx" aria-label="Clear search" onClick={() => onChange('')}>×</button>}
    </label>
  )
}
export function SourceChip({ source }) { if (!source) return <span className="dp-mut">–</span>; const [c, b] = SOURCE_COL[source] || SOURCE_COL.Domestic; return <span className="dp-src" data-src={source} style={{ color: c, background: b }}>{source}</span> }

export function Skel({ w = '100%', h = 14, style }) { return <div className="dp-sk" aria-hidden="true" style={{ width: w, height: h, ...style }} /> }
export function SkelCard({ rows = 4, title = true }) {
  return (
    <section className="dp-card" aria-busy="true" aria-label="Loading">
      {title && <Skel w="40%" h={16} style={{ marginBottom: 14 }} />}
      {Array.from({ length: rows }, (_, i) => <Skel key={i} h={14} w={`${95 - i * 8}%`} style={{ marginBottom: 10 }} />)}
    </section>
  )
}

// Runs fn after the first paint (so a skeleton shows), memoised on deps. Returns null until ready.
export function useLazyCompute(fn, deps) {
  const [v, setV] = useState(null)
  const fnRef = useRef(fn)
  useEffect(() => { fnRef.current = fn })
  useEffect(() => {
    const t = setTimeout(() => setV(fnRef.current()), 0)
    return () => clearTimeout(t)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps)
  return v
}

// ── windowing maths (pure) ──
export function windowRange({ scrollTop = 0, viewport = 400, rowH = 44, count = 0, overscan = 6 }) {
  const last = Math.min(count, Math.ceil((scrollTop + viewport) / rowH) + overscan)
  const first = Math.min(last, Math.max(0, Math.floor(scrollTop / rowH) - overscan))
  return { first, last, total: count * rowH }
}

// r16: variable row heights (compact 40 px rows; only a row that carries a second line / chips is taller).
export function offsetsOf(heights) { const o = new Array(heights.length + 1); o[0] = 0; for (let i = 0; i < heights.length; i++) o[i + 1] = o[i] + heights[i]; return o }
export function windowRangeVar({ scrollTop = 0, viewport = 400, offsets, overscan = 6 }) {
  const n = offsets.length - 1
  const find = y => { let lo = 0, hi = n; while (lo < hi) { const m = (lo + hi) >> 1; if (offsets[m + 1] <= y) lo = m + 1; else hi = m } return lo }
  const first = Math.max(0, find(scrollTop) - overscan)
  const last = Math.min(n, find(scrollTop + viewport) + 1 + overscan)
  return { first, last, total: offsets[n] }
}

// cols = CSS grid-template-columns string. header = array of nodes (one per column). renderRow(row, index) -> array of nodes (one per column).
// rowHOf(row, i) -> px (optional; default rowH). alignR = array of booleans (right-aligned numeric columns: header and cells).
export function VirtualRows({ rows, rowH = ROW_H, rowHOf, height = 560, cols, header, renderRow, minWidth = 900, rowKey, rowClass, noClip, alignR }) {
  const ref = useRef(null)
  const [st, setSt] = useState({ top: 0, vp: typeof height === 'number' ? height : 600 })
  useLayoutEffect(() => { if (ref.current) setSt(s => ({ ...s, vp: ref.current.clientHeight || height })) }, [height])
  const onScroll = useCallback(e => { const top = e.currentTarget.scrollTop; setSt(s => (Math.abs(s.top - top) < 1 ? s : { ...s, top })) }, [])
  const heights = rowHOf ? rows.map((r, i) => rowHOf(r, i)) : null
  const offsets = heights ? offsetsOf(heights) : null
  const { first, last, total } = offsets ? windowRangeVar({ scrollTop: st.top, viewport: st.vp, offsets }) : windowRange({ scrollTop: st.top, viewport: st.vp, rowH, count: rows.length })
  const out = []
  const rc = j => `${j === 0 ? 'dp-sticky' : ''}${alignR && alignR[j] ? ' dp-r' : ''}`
  for (let i = first; i < last; i++) {
    const r = rows[i]
    out.push(<div key={rowKey ? rowKey(r, i) : i} className={`dp-vr ${rowClass ? rowClass(r, i) : ''}`} style={{ top: offsets ? offsets[i] : i * rowH, height: heights ? heights[i] : rowH, gridTemplateColumns: cols }}>
      {renderRow(r, i).map((c, j) => <div key={j} className={rc(j)}>{c}</div>)}</div>)
  }
  return (
    <div className={`dp-vs${noClip ? ' dp-noclip' : ''}`} ref={ref} style={{ height }} onScroll={onScroll} role="table">
      <div style={{ minWidth }}>
        <div className="dp-vh" role="row" style={{ gridTemplateColumns: cols }}>{header.map((h, j) => <div key={j} className={rc(j)}>{h}</div>)}</div>
        <div style={{ position: 'relative', height: total }}>{out}</div>
      </div>
    </div>
  )
}

// Some item-master names carry a broken character (Men\uFFFDs); show it as an apostrophe / nothing.
export const cleanName = s => fixText(s)   // r29: also repairs double-encoded names (format.js fixText)
export function ProductLink({ d, k, children }) { return <button type="button" className="dp-link" onClick={() => d.openProduct(k)}>{cleanName(children)}</button> }

export function Sheet({ open, onClose, title, children, pop = false }) {
  // r29: Escape closes the sheet / pop-over too (it could only be closed by clicking the backdrop)
  useEffect(() => {
    if (!open || !onClose) return undefined
    const key = e => { if (e.key === 'Escape') onClose() }
    document.addEventListener('keydown', key)
    return () => document.removeEventListener('keydown', key)
  }, [open, onClose])
  if (!open) return null
  return createPortal(
    <>
      <div className="dp-sheet-bg" onClick={onClose} />
      <div className={`dp dp-sheet phone${pop ? ' dp-pop' : ''}`} role="dialog" aria-modal="true" aria-label={title}><DpStyle /><h4>{title}</h4>{children}</div>
    </>, document.body)
}


// r16: table area is at most ~65% of the screen height and scrolls on its own; header 36 px, rows 40 px (more only when a row carries a second line).
export const ROW_H = 48, SUB_H = 40, HEAD_H = 36, PAGE = 25
export function useMaxTableH() {
  const calc = () => (typeof window === 'undefined' ? 600 : Math.max(240, Math.round(window.innerHeight * 0.65)))
  const [h, setH] = useState(calc)
  useEffect(() => { const f = () => setH(calc()); window.addEventListener('resize', f); return () => window.removeEventListener('resize', f) }, [])
  return h
}
// 'Overdue since 12 Oct' (red) when the order-by date is in the past, else the plain date. Never a past 'order by' date.
export const isPast = (date, today) => !!date && !!today && String(date).slice(0, 10) < String(today).slice(0, 10)
export function OrderByText({ date, today, overdue, bold = false }) {
  if (!date) return <span className="dp-mut">–</span>
  if (overdue || isPast(date, today)) return <span className="dp-bad" style={{ fontWeight: 700 }}>Overdue since {dateShort(date)}</span>
  return bold ? <b>{dateShort(date)}</b> : <>{dateShort(date)}</>
}
export const orderByPlain = (date, today, overdue) => (!date ? '–' : (overdue || isPast(date, today)) ? `Overdue since ${dateShort(date)}` : dateShort(date))
// Name on the first line (truncates, full text on hover); chips / action lines on a second line so they are never cut off.
export function NameCell({ name, children, extra, meta }) {
  return <span className="dp-nmc"><span className="dp-nm1" title={typeof name === 'string' ? cleanName(name) : undefined}>{name}</span>{meta ? <span className="dp-nmeta">{meta}</span> : null}{children ? <span className="dp-nm2">{children}</span> : null}{extra ? <span className="dp-nm3">{extra}</span> : null}</span>
}
// Footer under every long table: 'Showing N of M' + 'Show 25 more'.
export function TableFoot({ shown, total, onMore, step = PAGE }) {
  if (total <= PAGE && shown >= total) return null
  return (
    <div className="dp-tfoot" data-testid="table-foot">
      <span>Showing {n0(shown)} of {n0(total)}</span>
      {shown < total && <button type="button" className="dp-btn" onClick={onMore}>Show {Math.min(step, total - shown)} more</button>}
    </div>
  )
}

// Simple read-only table. cols = [{ h, info, w:'minmax(80px,1fr)', align:'r', render(row,i) }]. Desktop = VirtualRows, phone = list of phoneRow(row) (first `limit`, then "Show more").
export function Table({ rows, cols, phone, phoneRow, rowH = ROW_H, rowHOf, height, limit = 25, minWidth, rowKey, empty = 'Nothing here.' }) {
  const [more, setMore] = useState(limit)
  const maxH = useMaxTableH()
  if (!rows.length) return <div className="dp-mut" style={{ padding: '14px 0' }}>{empty}</div>
  if (phone && phoneRow) {
    return (
      <div className="dp-list">
        {rows.slice(0, more).map((r, i) => <div key={rowKey ? rowKey(r, i) : i} className="dp-li">{phoneRow(r, i)}</div>)}
        {rows.length > more && <button type="button" className="dp-btn" style={{ marginTop: 10 }} onClick={() => setMore(m => m + limit)}>Show more ({rows.length - more})</button>}
      </div>
    )
  }
  const cnt = Math.min(more, rows.length)
  const shownRows = rows.slice(0, cnt)
  const bodyH = rowHOf ? shownRows.reduce((a, r, i) => a + rowHOf(r, i), 0) : cnt * rowH
  const h = Math.min(bodyH + HEAD_H + 2, height || maxH)
  return (
    <>
      <VirtualRows rows={shownRows} rowH={rowH} rowHOf={rowHOf} alignR={cols.map(c => c.align === 'r')} height={h} rowKey={rowKey} minWidth={minWidth || cols.length * 90}
        cols={cols.map(c => c.w || 'minmax(80px,1fr)').join(' ')}
        header={cols.map((c, j) => <span key={j} style={{ display: 'block' }}>{c.h}{c.info && <Info text={c.info} label={`About ${c.h}`} />}</span>)}
        renderRow={(r, i) => cols.map((c, j) => <span key={j} style={{ display: 'block' }}>{c.render(r, i)}</span>)} />
      <TableFoot shown={cnt} total={rows.length} onMore={() => setMore(m => m + PAGE)} />
    </>
  )
}

export const FILL_ROWS = 16   // kept for older imports; the table height is now ~65% of the screen (useMaxTableH)
export const DemandCtx = createContext(null)
export const useD = () => useContext(DemandCtx)
