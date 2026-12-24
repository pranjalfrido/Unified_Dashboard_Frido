// Customer Support, new desktop layout. Page-scoped classes: xu- (the headline card and tiles reuse xc- / xg- from PC_V2_CSS / PERF_CSS).
// Green only: #1f5a3d, #2f7a55, #5e9a78, #8fb8a0, #c4dccd; red #b5483b for bad; muted red #c9826f for "watch".
export const SUPPORT_V2_CSS = `
.cs-ac{margin:0 !important}
.xu-body{scroll-behavior:smooth}
.xu-body .xu-card,.xu-body [id^="cs-"]{scroll-margin-top:16px}
.xu-root .xc-kpi.sel{padding:6px 14px 4px}
.xu-card{background:#fff;border:1px solid #e3e9e5;border-radius:18px;padding:var(--card-pad,20px 22px);box-shadow:0 1px 2px rgba(15,42,29,.03),0 8px 24px rgba(15,42,29,.04);min-width:0;display:flex;flex-direction:column}
.xu-ct{display:flex;justify-content:space-between;align-items:center;gap:12px;min-height:36px;margin-bottom:10px}
.xu-ct h3{margin:0;font-size:15.5px;font-weight:700;letter-spacing:-.01em;display:inline}
.xu-ct .xu-s{color:#76807b;font-size:12px;font-weight:500;margin-left:8px}
.xu-ctl{display:flex;gap:8px;align-items:center;justify-content:flex-end;flex-wrap:wrap}
.xu-g2{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:16px;align-items:stretch}
.xu-g2.xu-61{grid-template-columns:minmax(0,1.5fr) minmax(0,1fr)}
.xu-g2.xu-46{grid-template-columns:minmax(0,1fr) minmax(0,1.4fr)}
.xu-g2.xu-32{grid-template-columns:minmax(0,1.5fr) minmax(0,1fr)}
.xu-dl{font-size:11px;font-weight:700;border-radius:6px;padding:2px 6px;white-space:nowrap}
.xu-dl.good{background:#e3f2e9;color:#1f8a4c}.xu-dl.bad{background:#fbe5e2;color:#c0392b}.xu-dl.nu{background:#eef0ef;color:#5d6762}
.xu-mu{font-size:11.5px;color:#76807b}
.xu-note{display:block;margin-top:10px;font-size:11.5px;color:#76807b;line-height:1.4}
.xu-co{display:flex;flex-wrap:wrap;align-content:flex-start;gap:4px 18px;margin:-2px 0 12px;min-height:22px;font-size:12px;color:#3f4944;line-height:1.5}
.xu-cl em{font-style:normal;font-weight:700;margin-right:6px}
.xu-cl.bad em{color:#b5483b}.xu-cl.good em{color:#2f7a55}.xu-cl.watch em{color:#5d6762}
.xu-cl b{color:#17211c}
.xu-leg{display:flex;flex-wrap:wrap;gap:6px 16px;font-size:11.5px;color:#5d6762;margin:6px 0 4px}
.xu-leg span{display:inline-flex;align-items:center;gap:6px}
.xu-leg i.b{width:10px;height:10px;border-radius:3px;background:var(--c)}
.xu-leg i.l{width:14px;height:0;border-top:2.5px solid var(--c)}
/* headline */
.xu-hsp{display:flex;align-items:center;gap:12px;margin-top:12px}
.xu-sp{width:min(280px,60%);height:42px;display:block}
.xu-hsp span{font-size:11px;color:#8a948f}
.xu-mr{display:flex;justify-content:space-between;font-size:12px;color:#3f4944;padding:3px 0}
.xu-mr span{display:inline-flex;align-items:center;gap:6px}
.xu-mr i{width:9px;height:9px;border-radius:3px;display:inline-block}
.xu-hcap{display:flex;align-items:center;gap:8px;margin:20px 0 6px}
.xu-hcap .xu-mu{flex:1}.xu-hcap b{color:#1f5a3d}
.xu-chart{width:100%;height:250px}
/* stands + watchlist */
.xu-ins{list-style:none;margin:0;padding:0;display:grid;grid-template-columns:minmax(0,1fr);gap:8px 28px}
.xu-ins li:last-child:nth-child(odd){grid-column:1/-1}
.xu-ins{grid-template-columns:repeat(2,minmax(0,1fr))}@media (max-width:1199px){.xu-ins{grid-template-columns:minmax(0,1fr)}}
.xu-ins li{display:flex;gap:9px;align-items:flex-start;background:none;border:0;border-radius:0;padding:0;font-size:13px;line-height:1.45;color:#3f4944}
.xu-ins li.good{--tc:#2f7a55}.xu-ins li.bad{--tc:#b5483b}.xu-ins li.watch{--tc:#c9826f}
.xu-ins li>i{flex:none;width:7px;height:7px;border-radius:50%;margin-top:6px;background:var(--tc)}
.xu-ins b{color:#17211c}
.xu-wl{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:10px}
.xu-w{border:1px solid #e3e9e5;border-left:3px solid #d7e4dc;border-radius:12px;padding:12px 14px;display:flex;flex-direction:column;gap:3px;color:inherit;text-align:left;background:#fff;font-family:inherit;cursor:pointer;min-width:0}
.xu-w:hover{border-color:#1f5a3d;background:#f7faf8}
.xu-w.bad{border-left-color:#b5483b}.xu-w.watch{border-left-color:#c9826f}
.xu-wn{display:flex;align-items:center;gap:7px;font-size:12.5px;font-weight:600;color:#3f4944}
.xu-wn i{width:8px;height:8px;border-radius:50%;background:#c4dccd;flex:none}
.xu-w.watch .xu-wn i{background:#c9826f}.xu-w.bad .xu-wn i{background:#b5483b}
.xu-w b{font-size:20px;font-variant-numeric:tabular-nums;color:#17211c}
.xu-w.ok b{color:#5d6762}
.xu-w em{font-style:normal;font-size:11.5px;color:#5d6762;line-height:1.35}
.xu-wgo{margin-top:auto;padding-top:4px;font-size:11px;color:#1f5a3d;font-weight:600}
.xu-rules{position:relative}
.xu-rp{position:absolute;right:0;top:34px;width:330px;background:#fff;border:1px solid #e3e9e5;border-radius:14px;box-shadow:0 10px 28px rgba(24,34,29,.14);padding:14px;z-index:70;display:flex;flex-direction:column;gap:6px;text-align:left}
.xu-rp b{font-size:13px}.xu-rp span{font-size:12px;color:#3f4944;line-height:1.4}
.xu-chip{height:30px;padding:0 12px;border:1px solid #e1e8e4;border-radius:10px;background:#fff;font:600 12.5px var(--font);color:#18221d;cursor:pointer}
/* horizontal bars, drivers, sla */
.xu-hb{display:flex;flex-direction:column;gap:2px;flex:1;justify-content:space-around}
.xu-hr{display:grid;grid-template-columns:150px minmax(0,1fr) 64px 48px;gap:12px;align-items:center;padding:7px 0;border-bottom:1px solid #f0f3f1;font-size:12.5px}
.xu-hr:last-child{border-bottom:0}
.xu-hr b{text-align:right;font-variant-numeric:tabular-nums}
.xu-hr em{font-style:normal;color:#8a948f;font-size:11.5px;text-align:right}
.xu-hr .xu-hn{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.xu-hr.xu-hot .xu-hn,.xu-hr.xu-hot b{color:#b5483b;font-weight:600}
.xu-hr.xu-hot .xu-hbar i{background:#c9826f!important}
.xu-hbar{height:9px;border-radius:5px;background:#eef2ef;overflow:hidden;display:block}
.xu-hbar i{display:block;height:100%;border-radius:5px;background:#2f7a55}
.xu-tl{display:grid;grid-template-columns:repeat(3,1fr);gap:10px;margin-top:12px}
.xu-tl>div{background:#f4f8f5;border-radius:10px;padding:10px 12px;display:flex;flex-direction:column;gap:2px}
.xu-tl b{font-size:18px;font-variant-numeric:tabular-nums}
.xu-dr{display:flex;flex-direction:column;flex:1;justify-content:space-around}
.xu-drr{display:grid;grid-template-columns:minmax(0,1.3fr) minmax(0,1fr) 60px 74px;gap:12px;align-items:center;padding:7px 0;border-bottom:1px solid #f0f3f1;font-size:12.5px}
.xu-drr b{text-align:right;font-variant-numeric:tabular-nums}
.xu-drr .xu-dl{justify-self:end}
.xu-drn{display:flex;flex-direction:column;line-height:1.3;min-width:0}
.xu-drn>span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.xu-drn em{font-style:normal;font-size:11px;color:#8a948f;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.xu-lk{border:0;background:none;padding:0;color:#1f5a3d;font:600 11px var(--font);cursor:pointer;text-decoration:none}.xu-lk:hover{text-decoration:underline}
.xu-sub{font-size:12.5px;font-weight:600;margin:16px 0 2px;color:#17211c}
.xu-sla{display:flex;flex-direction:column;gap:4px;flex:1;justify-content:space-around}
.xu-slr{display:grid;grid-template-columns:150px minmax(0,1fr) 54px 76px;gap:12px;align-items:center;padding:7px 0;border-bottom:1px solid #f0f3f1;font-size:12.5px}
.xu-slr b{text-align:right}.xu-slr .xu-dl{justify-self:end}
.xu-slb{position:relative;height:9px;border-radius:5px;background:#eef2ef;display:block}
.xu-slb i{display:block;height:100%;border-radius:5px;background:#2f7a55}
.xu-slb u{position:absolute;top:-4px;width:2px;height:17px;background:#17211c;text-decoration:none}
/* heatmap */
.xu-cal{display:grid;grid-template-columns:34px repeat(24,minmax(0,1fr));gap:3px;align-items:center;flex:1;align-content:space-around}
.xu-cal i{display:block;height:24px;border-radius:4px}
.xu-ch{font-size:10.5px;color:#8a948f;text-align:center}
.xu-cd{font-size:11.5px;color:#5d6762}
.xu-calf{display:flex;align-items:center;gap:6px;margin-top:12px;font-size:10.5px;color:#76807b}
.xu-calf i{width:16px;height:10px;border-radius:3px;display:inline-block}
/* tables */
.xu-tscr{border:1px solid #e3e9e5;border-radius:12px;overflow:hidden}
.xu-tbl{width:100%;border-collapse:separate;border-spacing:0;font-size:12.5px;table-layout:fixed;font-variant-numeric:tabular-nums}
.xu-tbl th{background:#f1f5f2;color:#2f3a34;font-size:12px;font-weight:700;height:40px;padding:0 8px;border-bottom:1px solid #d9e2dc;white-space:nowrap;text-align:right;overflow:hidden;text-overflow:ellipsis}
.xu-tbl th:first-child,.xu-tbl td:first-child{text-align:left;padding-left:14px}
.xu-tbl td{padding:0 8px;height:40px;border-bottom:1px solid #f0f3f1;text-align:right;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.xu-tbl tr:last-child td{border-bottom:0}
.xu-tbl td:first-child{font-weight:500}
.xu-pc{display:inline-block;min-width:38px;padding:3px 6px;border-radius:5px;background:rgba(31,90,61,var(--a))}
.xu-red{color:#b5483b;font-weight:700}
.xu-more{font-size:12px;color:#5d6762;padding:10px 2px 0}
.xu-more button{border:0;background:none;color:#1f5a3d;font:600 12px var(--font);cursor:pointer;text-decoration:none;padding:0}.xu-more button:hover{text-decoration:underline}
/* agents */
.xu-ag td,.xu-ag th{height:38px}
.xu-ag .xu-chtag{display:inline-flex;align-items:center;gap:5px;font-size:10.5px;font-weight:700;padding:2px 8px;border-radius:10px;color:#1f5a3d;background:#e9f2ec}
.xu-ag .xu-chtag i{width:7px;height:7px;border-radius:50%;display:inline-block}
.xu-agbar{display:flex;align-items:center;gap:6px;justify-content:flex-end}
.xu-agbar span{width:60px;height:5px;border-radius:3px;background:#eef2ef;display:block}
.xu-agbar span i{display:block;height:100%;background:#2f7a55;border-radius:3px}
/* detailed KPIs */
.xu-acc{display:flex;flex-direction:column}
.xu-ai{display:flex;justify-content:space-between;align-items:center;gap:12px;padding:12px 4px;border-bottom:1px solid #f0f3f1;font-size:13px;font-weight:600;color:#17211c;cursor:pointer;background:none;border-left:0;border-right:0;border-top:0;font-family:inherit;width:100%;text-align:left}
.xu-ai em{font-style:normal;font-size:11px;color:#8a948f;font-weight:500}
.xu-aib{padding:0 0 12px}
.xu-aib .xu-an{font-size:12px;font-style:italic;color:#5d6762;padding:4px 4px 10px;line-height:1.45}
.xu-det table th{text-transform:none!important;letter-spacing:0!important;font-size:12px!important;font-weight:650!important;white-space:nowrap!important}
.xu-det table td{white-space:nowrap}
.xu-det table tbody td{padding-top:5px!important;padding-bottom:5px!important;height:34px;box-sizing:border-box}
.xu-det table tbody tr{height:34px}
.xu-det [style*="overflow-x: auto"],.xu-det [style*="overflow-x:auto"]{max-width:100%}
.xu-status{font-size:11.5px;color:#76807b;line-height:1.6;padding:4px 2px;display:flex;gap:22px;flex-wrap:wrap}
.xu-err{display:flex;flex-direction:column;gap:10px;align-items:flex-start;background:#fbe5e2;color:#b5483b;border:1px solid #f0c9c3;border-radius:12px;padding:12px 16px;font-size:13px}
.xu-load{opacity:.6;transition:opacity .2s}
.xu-sk{height:150px;border-radius:14px;background:linear-gradient(90deg,#edf1ef,#f6f9f7,#edf1ef);background-size:200% 100%;animation:xusk 1.3s ease-in-out infinite}
@keyframes xusk{to{background-position:-200% 0}}
@media (max-width:1439px){.xu-card{padding:16px 16px}.xu-hr{grid-template-columns:120px minmax(0,1fr) 56px 44px}.xu-slr{grid-template-columns:120px minmax(0,1fr) 50px 70px}}
@media (max-width:1279px){.xu-wl{grid-template-columns:repeat(2,minmax(0,1fr))}.xu-g2.xu-61,.xu-g2.xu-46,.xu-g2.xu-32{grid-template-columns:minmax(0,1fr)}.xu-chart{height:230px}}
@media (max-width:1100px){.xu-g2{grid-template-columns:minmax(0,1fr)}}
@media (min-width:1024px) and (max-width:1439px){.xc-card .xu-chart{height:220px}}
/* laptop polish self-review: Support headline card compaction (sparkline beside the number, channel mix in two columns, chart 180) */
@media (min-width:1280px){.xc-card:has(.xu-hsp) .xc-hero{grid-template-columns:minmax(0,1fr) 400px}.xc-hero>div:first-child{position:relative}.xc-hero .xu-hsp{position:absolute;right:0;top:20px;margin:0;flex-direction:column;align-items:flex-end;gap:2px}.xc-hero .xu-hsp svg{width:200px;height:40px}.xc-hero .xc-box:has(.xu-mr){display:grid;grid-template-columns:1fr 1fr;gap:2px 20px;padding:10px 16px}.xc-hero .xc-box:has(.xu-mr) .xc-bt,.xc-hero .xc-box:has(.xu-mr) .xc-sbar{grid-column:1/-1}.xc-hero .xc-box:has(.xu-mr) .xu-mr{padding:2px 0}}
@media (min-width:1024px) and (max-width:1439px){.xc-card .xu-chart{height:180px}}
/* sweep: Support headline card to the 560 px limit at 1366 (tighter box, group and caption spacing; legend shares the caption row from 1340 px) */
@media (min-width:1280px) and (max-width:1439px){.xc-card:has(.xu-hcap) .xc-box:has(.xu-mr){padding:6px 14px;gap:0 20px}.xc-card:has(.xu-hcap) .xc-box:has(.xu-mr) .xu-mr{padding:0}.xc-card:has(.xu-hcap) .xg-kgrp{margin-top:10px;padding-top:4px}.xc-card:has(.xu-hcap) .xu-hcap{margin:10px 0 4px}.xc-card:has(.xu-hcap) .xc-kpi{padding-top:3px;padding-bottom:2px}.xc-card:has(.xu-hcap) .xc-kpi.sel{padding-top:3px}}
@media (min-width:1340px){.xc-card .xu-hcap + .xu-leg{position:relative;margin:-28px 206px 0 auto;height:28px;width:max-content;max-width:calc(100% - 700px);align-items:center;justify-content:flex-end;flex-wrap:nowrap;pointer-events:none}}
/* preview round T4: Support headline = Service health row + Load row + chart with the channel mix beside it (no big Interactions number) */
.xu-head>.xg-kgrp:first-child{margin-top:0;border-top:0;padding-top:0}
.xu-head>.xg-kgrp:first-child .xg-kh{position:static;display:flex;align-items:center;gap:4px;padding:0;background:none}
.xu-head>.xg-kgrp:first-child .xc-kpis{margin-top:8px}
.xu-head>.xg-kgrp+.xg-kgrp{margin-top:22px}
.xu-hbody{display:grid;grid-template-columns:minmax(0,1fr) 300px;gap:16px;align-items:stretch}
.xu-hbody .xu-chart{min-width:0}
.xu-hbody .xc-box.xu-cmix{align-self:stretch;margin:18px 0 30px;padding:12px 16px;display:flex;flex-direction:column;justify-content:space-between;min-height:0;box-sizing:border-box}
.xu-hbody .xc-box.xu-cmix .xu-mr{padding:2px 0}
@media (max-width:1439px){.xu-hbody .xc-box.xu-cmix{padding:8px 14px}.xu-hbody .xc-box.xu-cmix .xc-sbar{margin:5px 0}.xu-hbody .xc-box.xu-cmix .xu-mr{padding:0;font-size:11.5px}.xu-hbody .xc-box.xu-cmix .xc-tot{font-size:20px;line-height:1.1}.xu-hbody .xc-box.xu-cmix .xc-bt{gap:6px}}
.xu-hbody .xc-box.xu-cmix.sel{box-shadow:inset 0 0 0 1.5px #1f5a3d}
.xu-hbody .xc-box.xu-cmix .xc-sbar{margin:8px 0 8px}
@media (max-width:1279px){.xu-hbody{grid-template-columns:minmax(0,1fr)}}
@media (min-width:1280px){.xu-head .xc-kpis{grid-template-columns:repeat(6,minmax(0,1fr))}}
.xu-nodata{display:block;font-size:13px;font-weight:500;line-height:1.3;color:#76807b;letter-spacing:0;white-space:normal}
`
