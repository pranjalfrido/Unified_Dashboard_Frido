// Logistics › Performance, new desktop layout. Page-scoped classes: xg- (shared card/headline classes come from PC_V2_CSS / xc-).
// `.xg-body` also restyles today's sections (cards, titles, tables) to the dashboard theme without touching their numbers.
export const PERF_CSS = `
.xg-insight{display:grid;gap:6px;background:#f4f7f5;border-radius:12px;padding:12px 14px;margin:0 0 14px}
.xg-insight .xg-it{font-size:10.5px;font-weight:700;letter-spacing:.5px;text-transform:uppercase;color:#76807b}
.xg-insight .xg-il{display:flex;gap:9px;align-items:flex-start;font-size:12.5px;line-height:1.5;color:#2b3631}
.xg-insight .xg-dot{flex:none;width:8px;height:8px;border-radius:50%;margin-top:6px}
.xg-dot.good{background:#2f7a55}.xg-dot.bad{background:#b5483b}.xg-dot.watch{background:#b8862b}
.xg-stand{margin-top:16px}
.xg-kgrp{margin-top:14px;border-top:1px solid #f0f3f1;padding-top:12px}
.xg-kgrp .xc-kpis{margin-top:10px;border-top:0;padding-top:0}
.xg-kh{font-size:10.5px;font-weight:700;letter-spacing:.5px;text-transform:uppercase;color:#76807b}
.xg-kh span{font-weight:500;text-transform:none;letter-spacing:0;margin-left:6px}
.xg-chead{display:flex;justify-content:space-between;align-items:center;gap:12px;margin:20px 0 6px}
.xg-chead .xc-chcap{margin:0}
.xg-sel{height:30px;border:1px solid #e1e8e4;border-radius:999px;background:#fff;font:600 12.5px var(--font);color:#18221d;padding:0 12px;cursor:pointer}
.xg-chart{width:100%;height:260px}
.xg-sdot{display:inline-block;width:9px;height:9px;border-radius:3px;margin-right:6px}
.xg-fgrid{display:grid;gap:10px;max-height:60vh;overflow:auto}
.xg-fgrid .xg-fw{width:100%}
.xg-fgrid>div{width:100%!important;min-width:0!important}
.xg-pop{width:320px}

.xg-sech{display:flex;align-items:baseline;gap:12px;margin:10px 2px 0}.xg-sech h2{margin:0;font-size:20px;letter-spacing:-.02em}.xg-sech span{font-size:12.5px;color:#76807b}
.xg-card,.xg-tcard{background:#fff;border:1px solid #e3e9e5;border-radius:18px;padding:var(--card-pad,20px 22px);box-shadow:0 1px 2px rgba(15,42,29,.03),0 8px 24px rgba(15,42,29,.04);min-width:0;display:flex;flex-direction:column}
.xg-grid2{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:16px;align-items:stretch}
.xg-ch{display:flex;justify-content:space-between;align-items:center;gap:12px;min-height:40px}
.xg-ch h3{margin:0;font-size:15.5px;font-weight:700;letter-spacing:-.01em;display:inline}.xg-ch span{font-size:12px;color:#76807b;margin-left:8px}
.xg-ch .xg-seg+*,.xg-hint{margin:0}.xg-hint{font-size:11.5px;color:#76807b;white-space:nowrap}
.xg-call{display:flex;flex-wrap:wrap;gap:2px 18px;font-size:12.5px;color:#2b3631;line-height:1.5;min-height:40px;margin:6px 0 10px;align-content:flex-start}
.xg-call i{font-style:normal;font-weight:700;margin-right:7px}.xg-call i.bad{color:#b5483b}.xg-call i.good{color:#1f5a3d}.xg-call i.watch{color:#5d6762}
.xg-foot{font-size:11.5px;color:#76807b;margin-top:10px}
.xg-tcard .xg-foot{margin-top:auto;padding-top:10px}
.xg-tr{display:grid;grid-template-columns:minmax(104px,1.25fr) minmax(70px,1.3fr) repeat(4,52px);gap:8px;align-items:center;min-height:32px;border-bottom:1px solid #f0f3f1;font-size:12.5px}
.xg-ttab .xg-tr{grid-template-columns:minmax(104px,1.2fr) repeat(4,minmax(0,1fr)) 60px}
.xg-tr.xg-th{min-height:26px;font-size:11px;color:#76807b;font-weight:600;border-bottom:0}
.xg-tr .xg-nm{font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.xg-tr .xg-n{text-align:right;white-space:nowrap}.xg-tr .xg-w{font-weight:500}
.xg-tr .xg-n b.g1{font-weight:700;color:#18221d}.xg-tr .xg-n b.g2{font-weight:500;color:#76807b}.xg-tr .xg-n small{color:#9aa39e;font-weight:500;font-size:10.5px}
.xg-stk .xg-tr{grid-template-columns:minmax(104px,.9fr) minmax(120px,2.4fr) 60px 60px}
.xg-lg{display:flex;flex-wrap:wrap;gap:4px 14px;font-size:11px;color:#76807b;margin:2px 0 6px}.xg-lg span{display:inline-flex;align-items:center;gap:5px;white-space:nowrap}.xg-lg i{width:9px;height:9px;border-radius:2px;display:inline-block}
.xg-stkbar{display:flex;height:14px;border-radius:5px;overflow:hidden;background:#e8edea}.xg-stkbar span{display:block;height:100%;min-width:0}
.xg-bar{height:8px;border-radius:5px;background:#e8edea;overflow:hidden;display:block}.xg-bar i{display:block;height:100%;border-radius:5px}
.xg-tot{border-top:1.5px solid #cfd8d3;border-bottom:0;font-weight:700}
.xg-tbl{width:100%;border-collapse:collapse;font-size:12.5px;font-variant-numeric:tabular-nums}
.xg-tbl th{font-size:11px;font-weight:600;color:#5d6762;text-align:right;padding:8px 8px;white-space:nowrap;background:#f6f9f7;border-bottom:1px solid #e3e9e5}
.xg-tbl th.l,.xg-tbl td.l{text-align:left}
.xg-tbl tr.xg-gh th{text-align:center;background:#f1f5f2;font-weight:700;color:#18221d;border-bottom:1px solid #e3e9e5;padding:6px 8px}
.xg-tbl td{padding:9px 8px;text-align:right;border-bottom:1px solid #f0f3f1;white-space:nowrap}
.xg-tbl td.l{font-weight:600}.xg-tbl td.r{color:#b5483b;font-weight:700}
.xg-tbl tfoot td{font-weight:700;background:#f1f5f2;border-top:1.5px solid #cfd8d3;border-bottom:0}
.xg-sh{display:inline-flex;align-items:center;gap:8px;justify-content:flex-end;width:100%}.xg-sh i{display:inline-block;height:6px;border-radius:4px;background:#1f5a3d;max-width:56px;min-width:2px}
.xg-why{display:grid;grid-template-columns:minmax(0,.9fr) minmax(0,1.4fr);gap:24px;margin-top:10px;align-items:stretch}
.xg-wl{display:flex;flex-direction:column;min-width:0}
.xg-wr{position:relative;min-width:0}.xg-wrin{display:flex;flex-direction:column}.xg-wfoot{display:flex;justify-content:space-between;align-items:center;padding:8px 4px 0;font-size:11.5px;color:#76807b}.xg-wfoot button{border:0;background:none;color:#1f5a3d;font:700 12px var(--font,inherit);cursor:pointer;padding:2px 0}
.xg-sidebar{display:flex;height:22px;border-radius:7px;overflow:hidden;gap:2px}.xg-sidebar i{display:block;height:100%;min-width:3px}
.xg-sides{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:10px;margin:10px 0 0}
.xg-side{display:flex;flex-direction:column;gap:1px;min-width:0}
.xg-side .xg-sl{display:flex;align-items:center;gap:6px;font-size:11.5px;color:#5d6762;font-weight:600;white-space:nowrap}.xg-side .xg-sl i{width:9px;height:9px;border-radius:3px;flex:none}
.xg-side .xg-sv{font-size:22px;font-weight:700;letter-spacing:-.02em;line-height:1.15}.xg-side small{color:#76807b;font-size:12px}
.xg-tr8{display:flex;flex-direction:column;flex:1 1 auto;min-height:150px;margin-top:14px;border-top:1px solid #f0f3f1;padding-top:10px}
.xg-tr8h{font-size:11.5px;font-weight:700;color:#18221d}.xg-tr8h span{font-weight:500;color:#76807b;margin-left:8px}
.xg-tr8c{position:relative;flex:1 1 auto;min-height:120px}.xg-tr8c>.recharts-responsive-container{position:absolute!important;inset:0}
.xg-rl-h{display:grid;grid-template-columns:minmax(0,1.5fr) minmax(0,1fr) 54px 54px;gap:10px;font-size:11px;color:#76807b;font-weight:600;padding:0 4px 6px;border-bottom:1px solid #e3e9e5}.xg-rl-h span:nth-child(n+2){text-align:right}.xg-rl-h span:nth-child(2){text-align:left}
.xg-rl{flex:none}
.xg-rr{display:grid;grid-template-columns:minmax(0,1.5fr) minmax(0,1fr) 54px 54px;gap:10px;align-items:center;min-height:35px;border-bottom:1px solid #f0f3f1;padding:0 4px;font-size:12.5px}
.xg-rr .xg-rn{display:flex;flex-direction:column;font-weight:500;min-width:0}.xg-rr .xg-rn small{font-size:10.5px;color:#76807b;display:flex;align-items:center;gap:5px}.xg-rr .xg-rn small i{width:7px;height:7px;border-radius:2px;flex:none}
.xg-rr b{text-align:right}.xg-rr .xg-mu{text-align:right;color:#76807b}
.xg-flow{display:grid;grid-template-columns:repeat(5,minmax(0,1fr));gap:14px;margin:12px 0 6px}
.xg-fl{position:relative;border:1px solid #e3e9e5;border-radius:12px;padding:8px 14px;display:grid;grid-template-columns:auto minmax(0,1fr);align-items:baseline;column-gap:8px;row-gap:0}.xg-fl small{grid-column:1/-1}
.xg-fl small{font-size:11.5px;color:#76807b}.xg-fl b{font-size:22px;letter-spacing:-.02em}.xg-fl em{font-style:normal;font-size:11.5px;color:#76807b}
.xg-fl u{position:absolute;right:-13px;top:50%;transform:translateY(-50%);text-decoration:none;color:#9aa39e;font-size:12px}
/* round 3 G3: NDR funnel + courier table */
.xg-fun{display:grid;gap:0;margin:12px 0 8px;max-width:980px}
.xg-frow{display:grid;grid-template-columns:104px minmax(0,1fr) 128px;gap:14px;align-items:center;height:30px}
.xg-fl2{font-size:12px;color:#5d6762;font-weight:600;white-space:nowrap}
.xg-fz{position:relative;height:100%;display:block}
.xg-fb{position:absolute;left:50%;top:3px;height:20px;transform:translateX(-50%);border-radius:4px;display:block;min-width:3px}
.xg-fc{position:absolute;left:50%;top:23px;height:7px;transform:translateX(-50%);opacity:.45;display:block}
.xg-fn{display:flex;align-items:baseline;gap:8px;white-space:nowrap}.xg-fn b{font-size:15px;font-weight:700;letter-spacing:-.01em;font-variant-numeric:tabular-nums}.xg-fn em{font-style:normal;font-size:11.5px;color:#76807b;font-variant-numeric:tabular-nums}
.xg-ndrt th.g1,.xg-ndrt td.g1{background:#fafcfb}
.xg-ndrt tr:not(.xg-gh) th.g1{background:#f1f6f3}.xg-ndrt tr:not(.xg-gh) th:not(.g1){background:#f6f9f7}
.xg-ndrt tr.xg-gh th.g1{background:#e9f1ec}.xg-ndrt tr.xg-gh th.g2{background:#f1f5f2}
.xg-ndrt tfoot td.g1,.xg-ndrt tfoot td.g2{background:#f1f5f2}
.xg-ndrt td.g2:first-of-type{border-left:0}
.xg-ndrt th.g2:not(.g1)+th.g1,.xg-ndrt td.g1+td.g2,.xg-ndrt td.g2+td.g1{border-left:1px solid #edf1ee}
.xg-ndrt th.g1+th.g2,.xg-ndrt th.g2+th.g1{border-left:1px solid #e3e9e5}
.xg-pill{display:inline-block;padding:1px 9px;border-radius:999px;background:#fbe9e6;color:#b5483b;font-weight:700}
.xg-ndrt td.xg-rec{width:76px;padding-left:2px;padding-right:10px}
.xg-rb{display:block;height:6px;width:60px;margin-left:auto;border-radius:4px;background:#e8edea;overflow:hidden}.xg-rb i{display:block;height:100%;border-radius:4px;background:#2f7a55}
.xg-insight.xg-stands{background:#f4f7f5}
/* phase 6: What stands out sits directly in the card as a plain 2-column list (no grey box, no "Highlights" label) */
.xg-stcard .xg-insight{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px 28px;background:none;border-radius:0;padding:0;margin:0}
.xg-stcard .xg-insight .xg-it{display:none}
.xg-stcard .xg-insight .xg-il:last-child:nth-child(even){grid-column:1/-1}
@media (max-width:1199px){.xg-stcard .xg-insight{grid-template-columns:minmax(0,1fr)}}
.xg-stcard{background:#fff;border:1px solid #e3e9e5;border-radius:18px;padding:var(--card-pad,20px 24px);box-shadow:0 1px 2px rgba(15,42,29,.03),0 8px 24px rgba(15,42,29,.04)}
.xg-stcard h3{margin:0 0 12px;font-size:15.5px;font-weight:700;letter-spacing:-.01em}.xg-stcard h3 span{font-size:12px;color:#76807b;font-weight:500;margin-left:8px}
.xg-body .xg-insight b,.xg-stcard b{font-weight:700}
/* courier watch strip: one compact line */
.xg-call.xg-one{flex-wrap:nowrap;min-height:0;margin:2px 0 8px;gap:0 18px;overflow:hidden;white-space:nowrap}
.xg-call.xg-one>span{min-width:0;overflow:hidden;text-overflow:ellipsis;flex:0 1 auto}.xg-call.xg-one>span:last-child{flex:0 0 auto}
/* weight slabs: compact table beside a bars + RTO line chart */
.xg-wsplit{display:grid;grid-template-columns:minmax(0,1.15fr) minmax(0,1fr);gap:20px;align-items:stretch}
.xg-wtbl .xg-tbl td{padding:7px 8px}.xg-wchart{position:relative;min-height:260px;display:flex;flex-direction:column}
.xg-wfill{position:relative;flex:1 1 auto;min-height:220px}.xg-wfill>.recharts-responsive-container{position:absolute!important;inset:0}
.xg-wcap{display:flex;gap:16px;font-size:11px;color:#76807b;margin:2px 0 4px}.xg-wcap span{display:inline-flex;align-items:center;gap:5px}.xg-wcap i{width:9px;height:9px;border-radius:2px;display:inline-block}
@media (max-width:1100px){.xg-wsplit{grid-template-columns:minmax(0,1fr)}}
/* today's sections, restyled */
.xg-body .lsec{margin:14px 2px 0!important;gap:8px!important}.xg-body .lsec>div{display:none}
.xg-body .lsec-t{font-size:20px!important;font-weight:700!important;letter-spacing:-.02em!important;text-transform:none!important}
.xg-body table img{display:none!important}
.xg-body table th{white-space:nowrap!important;text-transform:none!important;letter-spacing:0!important;font-size:11.5px!important;font-weight:600!important}
.xg-body tr.xg-gh2 th{text-align:center!important;background:#f1f5f2!important;font-weight:700!important;color:#18221d!important;border-bottom:1px solid #e3e9e5;padding:5px 6px!important}
.xg-body .xg-call{margin:4px 0 10px}
.xg-body .xg-sec{display:flex;flex-direction:column;gap:14px}
.xg-body .card-hoverable{border-radius:18px!important;border:1px solid #e3e9e5!important;box-shadow:0 1px 2px rgba(15,42,29,.03),0 8px 24px rgba(15,42,29,.04)!important;padding:var(--card-pad,22px 24px)!important}
.xg-body .kpi-card{border-radius:14px!important}
.xg-body thead th{background:#f6f9f7!important}
@media (max-width:1439px){.xg-body .card-hoverable{padding:16px 14px!important}.xg-body table th,.xg-body table td{padding-left:5px!important;padding-right:5px!important;font-size:11.5px!important}}
.xg-body [style*="display: grid"][style*="gap: 14px"],.xgc-body [style*="display: grid"][style*="gap: 14px"]{gap:16px!important;align-items:stretch!important}
.xg-body [style*="display: grid"][style*="gap: 14px"]>.card-hoverable,.xgc-body [style*="display: grid"][style*="gap: 14px"]>.card-hoverable{display:flex!important;flex-direction:column}
.xg-body [style*="gap: 14px"]>.card-hoverable>div[style*="height: 275px"],.xgc-body [style*="gap: 14px"]>.card-hoverable>div[style*="height: 275px"]{flex:1 1 auto;height:auto!important;min-height:275px}
@media (max-width:1100px){.xg-grid2,.xg-why{grid-template-columns:minmax(0,1fr)}.xg-flow{grid-template-columns:repeat(2,minmax(0,1fr))}.xg-fl u{display:none}}
@media (max-width:1279px){.xg-chart{height:230px}}
@media (min-width:1024px) and (max-width:1439px){.xg-chart{height:200px}}
/* laptop polish self-review: Performance headline <= 560 px at 1366 (compact tiles, status box, chart caption) */
@media (min-width:1024px){
.xg-body .xc-card>.xc-hero .xc-box{padding:10px 16px}.xg-body .xc-card>.xc-hero .xc-sbar{margin:8px 0 8px}
.xg-body .xc-card>.xc-hero .xc-ctx{margin-top:4px}.xg-body .xc-card>.xc-hero .xc-big{margin-top:4px}
.xg-kgrp{margin-top:10px;padding-top:8px}.xg-kgrp .xc-kpis{margin-top:6px}
.xg-kgrp .xc-kv{margin-top:2px;line-height:1.15}.xg-kgrp .xc-kf{margin-top:3px}.xg-kgrp .xc-kpi.sel{padding-top:4px}
.xg-chead{margin:6px 0 2px}.xg-sel{height:28px}.xg-kgrp .xc-eye{height:18px;line-height:16px}.xg-body .xc-card>.xc-hero .xc-tot{font-size:20px}
.xg-kgrp{position:relative;margin-top:14px;padding-top:6px}.xg-kgrp ~ .xg-kgrp{margin-top:23px}.xg-kgrp .xg-kh{position:absolute;top:-7px;left:0;background:#fff;padding-right:10px;line-height:14px}
.xg-kgrp .xc-kpis{margin-top:2px}.xg-chead{margin:2px 0 0}
.xg-kgrp .xc-eye button{height:20px!important;margin:-1px -3px!important}
.xg-kgrp .xc-chip{padding:1px 7px}.xg-kgrp .xc-kv{font-size:24px}
.xg-kgrp .xc-kpi{display:flex;flex-wrap:wrap;align-items:center;align-content:flex-start;column-gap:8px}
.xg-kgrp .xc-kpi>.xc-eye{flex:0 0 100%}.xg-kgrp .xc-kpi>.xc-kv{margin-top:2px}
.xg-kgrp .xc-kpi>.xc-kf{display:contents}
.xg-kgrp .xc-kpi .xc-kf>span:not([class]){flex:0 0 100%;margin-top:3px;font-size:11.5px;color:#76807b;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;min-width:0}
.xg-kgrp .xc-kpi .xc-kf>[class]{margin-top:2px}
}
@media (min-width:1024px) and (max-width:1439px){.xg-chart{height:180px}}

/* ── Ops Funnel card ───────────────────────────────────────────────────────── */
.xg-ofc{display:flex;flex-direction:column;gap:18px}
.xg-of-title{margin:0;font-size:17px;font-weight:700;letter-spacing:-.01em}
.xg-of-titlesub{font-size:12px;color:#76807b;font-weight:500;margin-left:8px}
.xg-of-sech{font-size:10.5px;font-weight:700;letter-spacing:.5px;text-transform:uppercase;color:#76807b;border-bottom:1px solid #f0f3f1;padding-bottom:5px;margin-bottom:12px}
.xg-of-sech span{font-weight:500;text-transform:none;letter-spacing:0;margin-left:6px}
/* order boxes row */
.xg-of-row1{display:grid;grid-template-columns:repeat(6,minmax(0,1fr));gap:10px}
.xg-of-obox{border:1px solid #e3e9e5;border-radius:14px;padding:12px 14px;min-width:0;background:#f4f7f5}
.xg-of-obox--btn{border:1px solid #5f8f75;border-radius:14px;padding:12px 14px;min-width:0;background:#fff;font-family:inherit;color:inherit;cursor:pointer;text-align:left}
.xg-of-eye{font-size:10px;font-weight:700;letter-spacing:.5px;text-transform:uppercase;color:#76807b;display:flex;align-items:center;gap:5px;white-space:nowrap}
.xg-of-dot{width:8px;height:8px;border-radius:50%;flex:none}
.xg-of-chev{font-size:9px;color:#76807b;margin-left:auto}
.xg-of-big{font-size:25px;font-weight:700;letter-spacing:-.02em;margin-top:4px;line-height:1.1}
.xg-of-sub{font-size:11px;color:#76807b;margin-top:2px}
.xg-of-track{height:4px;border-radius:4px;background:#e8edea;margin-top:8px;overflow:hidden}
.xg-of-fill{height:4px;border-radius:4px;min-width:2px;max-width:100%;transition:width .3s}
/* in-transit breakdown */
.xg-of-itbox{background:#f4f7f5;border-radius:12px;padding:11px 14px;margin-top:8px}
.xg-of-itlbl{font-size:10px;font-weight:700;letter-spacing:.5px;text-transform:uppercase;color:#76807b;margin-bottom:8px}
.xg-of-itgrid{display:grid;grid-template-columns:repeat(5,minmax(0,1fr));gap:7px}
.xg-of-mini{background:#fff;border:1px solid #e3e9e5;border-radius:9px;padding:7px 10px;min-width:0}
.xg-of-minilbl{font-size:10.5px;color:#5d6762;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.xg-of-minival{font-size:15px;font-weight:700;color:#18221d;margin-top:1px}
/* WIP note */
.xg-of-wipnote{font-size:11px;color:#9aa39e;margin-top:6px;line-height:1.5}
/* 3-panel row */
.xg-of-row2{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:12px}
.xg-of-panel{border:1px solid #e3e9e5;border-radius:16px;padding:16px 18px;min-width:0;display:flex;flex-direction:column}
.xg-of-ph{margin:0 0 12px;font-size:14px;font-weight:700;letter-spacing:-.01em}
/* funnel step pills */
.xg-of-steps{display:flex;align-items:center;gap:0;margin:0 0 12px}
.xg-of-step{flex:1 1 0;min-width:0;background:#f4f7f5;border-radius:11px;padding:9px 10px}
.xg-of-steplbl{font-size:10.5px;color:#5d6762;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.xg-of-stepval{font-size:19px;font-weight:700;color:#18221d;letter-spacing:-.02em}
.xg-of-steppct{font-size:10.5px;color:#5d6762;margin-top:1px}
.xg-of-arr{color:#b0bab5;font-size:14px;padding:0 4px;flex:none}
/* metric rows */
.xg-of-metrics{display:flex;flex-direction:column;gap:0;margin-bottom:10px;border:1px solid #f0f3f1;border-radius:10px;overflow:hidden}
.xg-of-mrow{display:grid;grid-template-columns:minmax(0,1fr) auto auto;gap:6px;align-items:center;padding:7px 10px;border-bottom:1px solid #f0f3f1;font-size:12px}
.xg-of-mrow:last-child{border-bottom:0}
.xg-of-mlabel{color:#5d6762;font-weight:500}
.xg-of-mval{font-weight:700;color:#18221d;text-align:right;white-space:nowrap}
.xg-of-msub{font-size:10.5px;color:#9aa39e;text-align:right;white-space:nowrap}
/* divider label */
.xg-of-divlbl{font-size:10px;font-weight:700;letter-spacing:.5px;text-transform:uppercase;color:#76807b;margin:10px 0 7px}
/* reason bars */
.xg-of-rb{margin-bottom:8px}
.xg-of-rbrow{display:flex;justify-content:space-between;gap:8px;align-items:baseline}
.xg-of-rbname{font-size:12px;color:#2b3631;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;min-width:0}
.xg-of-rbpct{font-size:12px;font-weight:700;color:#18221d;white-space:nowrap}
.xg-of-rbtrack{height:5px;border-radius:3px;background:#eef2f0;margin-top:3px;overflow:hidden}
.xg-of-rbfill{display:block;height:100%;border-radius:3px;transition:width .3s}
/* view all */
.xg-of-viewall{border:0;background:none;color:#1f5a3d;font:600 11.5px var(--font,inherit);cursor:pointer;padding:3px 0;margin-top:2px;display:block}
.xg-of-na{font-size:11.5px;color:#76807b;font-style:italic}
/* modal */
.xg-of-backdrop{position:fixed;inset:0;background:rgba(0,0,0,.35);z-index:9999;display:flex;align-items:center;justify-content:center}
.xg-of-modal{background:#fff;border-radius:16px;min-width:300px;max-width:460px;width:90%;max-height:72vh;display:flex;flex-direction:column;box-shadow:0 8px 40px rgba(0,0,0,.18)}
.xg-of-modh{display:flex;justify-content:space-between;align-items:center;padding:14px 18px;border-bottom:1px solid #f0f3f1;font-size:13.5px;font-weight:700;color:#18221d}
.xg-of-modclose{border:0;background:none;font-size:17px;color:#76807b;cursor:pointer;padding:0;line-height:1}
.xg-of-modlist{overflow-y:auto;padding:8px 18px 18px}
.xg-of-modrow{display:grid;grid-template-columns:minmax(0,1fr) 44px 44px;gap:8px;padding:6px 0;border-bottom:1px solid #f7f9f8;font-size:12px;align-items:center}
.xg-of-modname{white-space:nowrap;overflow:hidden;text-overflow:ellipsis;color:#2b3631}
.xg-of-modn{text-align:right;color:#76807b}
/* CS KPI boxes */
.xg-of-cskpis{display:flex;gap:6px;margin-bottom:10px}
.xg-of-cskv{flex:1;min-width:0;background:#f4f7f5;border-radius:11px;padding:9px 11px;display:flex;flex-direction:column}
.xg-of-csval{font-size:18px;font-weight:700;color:#18221d;letter-spacing:-.02em}
.xg-of-cslbl{font-size:10.5px;color:#5d6762;margin-top:1px}
.xg-of-cssub{font-size:10.5px;color:#76807b}
/* footnote */
.xg-of-foot{font-size:10.5px;color:#b0bab5;line-height:1.5;border-top:1px solid #f0f3f1;padding-top:10px}
/* skeleton shimmer */
.xg-of-skrow{border-radius:8px;background:linear-gradient(90deg,#f0f3f1 25%,#e3e9e5 50%,#f0f3f1 75%);background-size:200% 100%;animation:xg-shimmer 1.4s infinite}
@keyframes xg-shimmer{0%{background-position:200% 0}100%{background-position:-200% 0}}
/* retry */
.xg-oferr{display:flex;flex-direction:column;align-items:center;gap:10px;padding:24px;font-size:13px;color:#76807b}
.xg-oferr button{padding:7px 18px;border-radius:999px;border:1px solid #e3e9e5;background:#fff;font:600 12.5px var(--font);cursor:pointer;color:#18221d}
/* responsive */
@media (max-width:1200px){.xg-of-row1{grid-template-columns:repeat(3,minmax(0,1fr))}.xg-of-row2{grid-template-columns:1fr}}
@media (max-width:860px){.xg-of-row1{grid-template-columns:repeat(2,minmax(0,1fr))}.xg-of-cskpis{flex-wrap:wrap}.xg-of-itgrid{grid-template-columns:repeat(3,minmax(0,1fr))}}
`
