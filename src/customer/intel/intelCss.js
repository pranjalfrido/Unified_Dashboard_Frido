// Page-scoped CSS for the new Customer desktop layout (Intelligence and Support). Every class is prefixed xu-.
export const XU_CSS = `
.xu-root{--g:#1f5a3d;--g2:#2f7a55;--g3:#5e9a78;--g4:#8fb8a0;--g5:#c4dccd;--bad:#b5483b;--watch:#c9826f;--mu:#76807b;--ln:#e3e9e5;--tx:#18221d;font-variant-numeric:tabular-nums;color:var(--tx);font-size:13px}
.xu-root *{box-sizing:border-box}
.xu-pillbar{display:flex;align-items:center;gap:8px;box-sizing:content-box;height:40px;padding:8px var(--gut,24px) 0;background:#eef2f0;box-shadow:inset 0 -1px 0 var(--ln);position:sticky;top:0;z-index:5}
.xu-pills{display:flex;gap:8px;flex:1;min-width:0;overflow-x:auto;scrollbar-width:none}.xu-pills::-webkit-scrollbar{display:none}
.xu-pill{display:inline-flex;align-items:center;height:34px;padding:0 13px;border-radius:999px;background:#fff;border:1px solid #e1e8e4;font:600 12.5px/1 inherit;color:#3f4944;white-space:nowrap;cursor:pointer;font-family:inherit}
.xu-pill:hover{border-color:#b9d3c3}.xu-pill.on{background:var(--g);border-color:var(--g);color:#fff}
.xu-pill:focus-visible,.xu-btn:focus-visible,.xu-seg button:focus-visible,.xu-w:focus-visible,.xu-kpi:focus-visible{outline:2px solid var(--g);outline-offset:2px}
.xu-btn{display:inline-flex;align-items:center;gap:7px;height:34px;padding:0 12px;border:1px solid #dfe7e2;border-radius:10px;background:#fff;font:600 12.5px/1 inherit;font-family:inherit;color:#3f4944;cursor:pointer;white-space:nowrap}
.xu-btn:hover{background:#f3f8f5}.xu-btn[disabled]{opacity:.5;cursor:default}
.xu-menu{position:absolute;right:0;top:40px;z-index:30;background:#fff;border:1px solid #dfe7e2;border-radius:14px;box-shadow:0 14px 40px rgba(15,42,29,.16);padding:10px;min-width:260px;display:flex;flex-direction:column;gap:2px}
.xu-menu b{font-size:12.5px;padding:4px 8px 6px}.xu-menu button{border:0;background:transparent;text-align:left;padding:8px 10px;border-radius:9px;font:500 12.5px/1.2 inherit;font-family:inherit;color:var(--tx);cursor:pointer}
.xu-menu button:hover{background:#f2f6f3}.xu-menu button[disabled]{opacity:.45;cursor:default}
.xu-wrap{padding:12px var(--gut,24px) 40px;display:flex;flex-direction:column;gap:16px;width:100%}
.xu-card{background:#fff;border:1px solid #e3e9e5;border-radius:18px;padding:var(--card-pad,20px 22px);box-shadow:0 1px 2px rgba(15,42,29,.03),0 8px 24px rgba(15,42,29,.04);min-width:0;display:flex;flex-direction:column}
.xu-ct{display:flex;justify-content:space-between;align-items:center;gap:12px;margin-bottom:14px;flex-wrap:wrap}
.xu-ct h3{margin:0;font-size:15.5px;font-weight:700;letter-spacing:-.01em;display:inline}
.xu-ct .s{color:var(--mu);font-size:12px;font-weight:500;margin-left:8px}
.xu-ct .xu-ctl{display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin-left:auto}
.xu-note{font-size:11.5px;color:var(--mu);line-height:1.4}
.xu-delta{display:inline-flex;align-items:center;font-size:11.5px;font-weight:700;border-radius:6px;padding:3px 7px;white-space:nowrap}
.xu-delta.good{background:#e3f2e9;color:#1f8a4c}.xu-delta.bad{background:#fbe5e2;color:#c0392b}.xu-delta.nu{background:#eef0ef;color:#5d6762}
.xu-hero{display:grid;grid-template-columns:minmax(0,1fr) clamp(340px,27vw,380px);gap:24px;align-items:start}
.xu-hero.np{grid-template-columns:minmax(0,1fr)}
.xu-hl{font-size:11.5px;font-weight:700;letter-spacing:.5px;text-transform:uppercase;color:#4a5550;display:flex;align-items:center;gap:4px}
.xu-big{display:flex;align-items:center;gap:12px;font-size:clamp(34px,2.7vw,43px);font-weight:760;letter-spacing:-1px;margin:6px 0 2px;line-height:1.1}
.xu-big .xu-delta{font-size:13px;padding:4px 9px;letter-spacing:0}
.xu-ctx{font-size:12.5px;color:#3f4944;line-height:1.45}
.xu-spk{display:flex;align-items:flex-end;gap:12px;margin:10px 0 6px;min-height:50px}
.xu-spk svg{width:280px;max-width:60%;height:50px;display:block;flex:none}.xu-spk span{font-size:11.5px;color:var(--mu);padding-bottom:4px}
.xu-split{background:#f6f9f7;border-radius:14px;padding:16px 18px;display:flex;flex-direction:column;gap:8px;align-self:start}
.xu-split .t{display:flex;justify-content:space-between;align-items:baseline;gap:8px;font-size:11px;font-weight:700;letter-spacing:.4px;text-transform:uppercase;color:#4a5550}.xu-split .t b{font-size:20px;color:var(--tx);letter-spacing:-.3px;text-transform:none}
.xu-split .r{display:flex;justify-content:space-between;align-items:center;font-size:12.5px;gap:8px}.xu-split .r span{display:inline-flex;align-items:center;gap:7px}.xu-split .r i{width:9px;height:9px;border-radius:3px;display:inline-block}.xu-split .r b{font-weight:700}
.xu-sbar{display:flex;height:8px;border-radius:5px;overflow:hidden;margin-top:2px}.xu-sbar i{display:block;height:100%}
.xu-grp{font-size:11.5px;font-weight:700;color:#4a5550;margin:16px 0 8px}
.xu-krow{display:grid;grid-template-columns:repeat(var(--n,4),minmax(0,1fr));gap:0}
.xu-kpi{padding:2px 16px 4px;border-left:1px solid #e8eeea;display:flex;flex-direction:column;gap:4px;min-width:0;cursor:default;background:transparent;text-align:left;font-family:inherit;border-top:0;border-right:0;border-bottom:0;color:inherit}
.xu-kpi:first-child{border-left:0;padding-left:0}
.xu-kpi.clk{cursor:pointer;border-radius:10px}.xu-kpi.clk:hover{background:#f7faf8}
.xu-kpi.sel .xu-kl{color:var(--g)}.xu-kpi.sel .xu-kv{color:var(--g)}
.xu-kl{font-size:11px;font-weight:700;letter-spacing:.4px;text-transform:uppercase;color:#6a746f;display:flex;align-items:center;gap:3px;white-space:nowrap}
.xu-kv{font-size:clamp(20px,1.7vw,25px);font-weight:720;letter-spacing:-.5px;white-space:nowrap}
.xu-kf{display:flex;align-items:center;gap:7px;font-size:11.5px;color:var(--mu);flex-wrap:wrap}.xu-kf .xu-delta{font-size:11px;padding:2px 6px}
@media (min-width:1024px){.xu-kpi{flex-direction:row;flex-wrap:wrap;align-items:center;align-content:flex-start;gap:2px 8px}.xu-kpi>.xu-kl{flex:0 0 100%}.xu-kpi>.xu-kf{display:contents}.xu-kpi .xu-kf>span:not(.xu-delta){flex:0 0 100%}}
.xu-chartbar{display:flex;justify-content:space-between;align-items:center;gap:12px;margin:18px 0 6px;flex-wrap:wrap;font-size:12px;color:var(--mu)}
.xu-chartbar b{color:var(--tx)}
.xu-leg{display:flex;flex-wrap:wrap;gap:6px 16px;font-size:11.5px;color:#5d6762;margin:4px 0}
.xu-leg span{display:inline-flex;align-items:center;gap:6px}.xu-leg i.b{width:10px;height:10px;border-radius:3px;background:var(--c)}.xu-leg i.l{width:14px;height:0;border-top:2.5px solid var(--c)}.xu-leg i.d{width:14px;height:0;border-top:2px dashed var(--c)}
.xu-seg{display:inline-flex;background:#f1f4f2;border-radius:9px;padding:3px}
.xu-seg button{border:0;background:transparent;padding:4px 10px;border-radius:7px;font:600 11.5px/1.2 inherit;font-family:inherit;color:var(--mu);cursor:pointer}
.xu-seg button.on{background:#fff;color:var(--tx);box-shadow:0 1px 2px rgba(0,0,0,.08)}
.xu-stands h3{margin:0}
.xu-ins-g{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px}
.xu-ins{border:1px solid #e8eeea;border-left:4px solid var(--bad);border-radius:12px;padding:12px 16px;font-size:13px;line-height:1.5;display:flex;gap:10px;align-items:flex-start;background:#fff}
.xu-ins i{width:7px;height:7px;border-radius:50%;margin-top:8px;flex:none;background:var(--bad)}
.xu-ins.good{border-left-color:var(--g2)}.xu-ins.good i{background:var(--g2)}
.xu-ins.watch{border-left-color:var(--watch)}.xu-ins.watch i{background:var(--watch)}
.xu-ins:last-child:nth-child(odd){grid-column:1/-1}
.xu-stands .xu-ins-g{gap:8px 28px}
.xu-stands .xu-ins{border:0;border-radius:0;background:none;padding:0}
.xu-stands .xu-ins i{margin-top:7px}
.xu-ins b{font-weight:700}
.xu-wl{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:10px}
.xu-wl.x4{grid-template-columns:repeat(4,minmax(0,1fr))}
.xu-w{border:1px solid #e3e9e5;border-left:4px solid #c4dccd;border-radius:12px;padding:12px 14px;display:flex;flex-direction:column;gap:3px;min-height:104px;text-align:left;background:#fff;font-family:inherit;color:inherit;position:relative}
.xu-w.clk{cursor:pointer}.xu-w.clk:hover{border-color:var(--g);background:#f7faf8}
.xu-w.watch{border-left-color:var(--watch)}.xu-w.bad{border-left-color:var(--bad)}
.xu-wn{display:flex;align-items:center;gap:7px;font-size:12.5px;font-weight:600;color:#3f4944}
.xu-wn i.d{width:8px;height:8px;border-radius:50%;background:#c4dccd}.xu-w.watch .xu-wn i.d{background:var(--watch)}.xu-w.bad .xu-wn i.d{background:var(--bad)}
.xu-w b.v{font-size:21px;font-variant-numeric:tabular-nums;font-weight:720}.xu-w.ok b.v{color:#5d6762}.xu-w.bad b.v{color:var(--bad)}
.xu-w em{font-style:normal;font-size:11.5px;color:#5d6762;line-height:1.35}
.xu-wgo{margin-top:auto;padding-top:4px;font-size:11.5px;color:var(--g);font-weight:700}
.xu-g2{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:16px;align-items:stretch}
.xu-g3{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:16px;align-items:stretch}
.xu-g2>.xu-card,.xu-g3>.xu-card{margin:0}
@media (min-width:1024px) and (max-width:1439px){.xu-g2>.xu-card .xu-tbl th,.xu-g2>.xu-card .xu-tbl td{padding-left:7px;padding-right:7px;font-size:12px}.xu-g2>.xu-card .xu-tbl th:first-child,.xu-g2>.xu-card .xu-tbl td:first-child{padding-left:10px}.xu-g2>.xu-card .xu-tbl td .xu-note{display:block;margin-left:0}}
.xu-g2>.xu-card>.xu-sg,.xu-g3>.xu-card>div[style*="--lw"]{flex:1 1 auto;display:flex;flex-direction:column}
.xu-g2>.xu-card>.xu-sg>.xu-sgr:not(.xu-sgh){flex:1 1 auto;max-height:64px}.xu-g3>.xu-card>div[style*="--lw"]>.xu-hr{flex:1 1 auto;max-height:60px}

.xu-foot{margin-top:auto}
.xu-chart{margin-top:auto;width:100%}
.xu-co{display:flex;flex-wrap:wrap;gap:4px 18px;margin:-2px 0 10px;font-size:12px;color:#3f4944}.xu-cl em{font-style:normal;font-weight:700;margin-right:6px}.xu-cl.bad em{color:var(--bad)}.xu-cl.good em{color:#2f7a55}.xu-cl.watch em{color:#5d6762}
.xu-call{font-size:12px;color:#3f4944;margin:-4px 0 8px;line-height:1.4}.xu-call b{color:var(--g)}.xu-call.bad b{color:var(--bad)}
.xu-tbl{width:100%;border-collapse:separate;border-spacing:0;font-size:12.5px;border:1px solid #e3e9e5;border-radius:12px;overflow:hidden}
.xu-tbl th{background:#f1f5f2;color:#2f3a34;font-size:12px;font-weight:700;text-align:left;padding:0 12px;height:38px;border-bottom:1px solid #d9e2dc;white-space:nowrap}
.xu-tbl th.r,.xu-tbl td.r{text-align:right}
.xu-tbl td{padding:0 12px;height:40px;border-bottom:1px solid #f0f3f1;white-space:nowrap}
.xu-tbl tr:last-child td{border-bottom:0}
.xu-tbl tr.tot td{background:#eef4f0;font-weight:700;border-top:2px solid var(--g)}
.xu-tbl tr.bad td{background:#fbf3f1}
.xu-pos{color:#1f8a4c}.xu-neg{color:var(--bad)}.xu-mu{color:var(--mu)}
.xu-hr{display:grid;grid-template-columns:var(--lw,150px) 1fr 70px auto;gap:12px;align-items:center;padding:6px 0;border-bottom:1px solid #f0f3f1;font-size:12.5px}
.xu-hr:last-child{border-bottom:0}.xu-hr b{text-align:right;font-weight:650}.xu-hr em{font-style:normal;color:#8a948f;font-size:11.5px;min-width:44px;text-align:right}
.xu-hn{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.xu-hbar{height:9px;border-radius:5px;background:#eef2ef;overflow:hidden;display:block}.xu-hbar i{display:block;height:100%;border-radius:5px;background:var(--g)}
.xu-hr.hot .xu-hn,.xu-hr.hot b{color:var(--bad);font-weight:700}.xu-hr.hot .xu-hbar i{background:var(--watch)}
.xu-tl{display:grid;grid-template-columns:repeat(var(--n,3),minmax(0,1fr));gap:10px;margin-top:12px}
.xu-tl>div{background:#f4f8f5;border-radius:10px;padding:10px 12px;display:flex;flex-direction:column;gap:2px;min-width:0}
.xu-tl b{font-size:18px;font-weight:720}.xu-tl em{font-style:normal;font-size:11px;color:#8a948f;text-transform:uppercase;letter-spacing:.3px;font-weight:600}
.xu-hm{width:100%;border-collapse:separate;border-spacing:2px;font-size:12px}
.xu-hm th{font-size:11.5px;color:#5d6762;font-weight:700;padding:6px 4px;text-align:center;white-space:nowrap}
.xu-hm td{height:30px;padding:0 8px;text-align:center;border-radius:6px;white-space:nowrap}
.xu-hm td.lbl,.xu-hm th.lbl{text-align:left;font-weight:600;background:transparent;position:sticky;left:0;z-index:1}
.xu-hm td.dg{background:#eef0ef;color:#9aa39e}
.xu-hm td.fade{opacity:.45}
.xu-rot{height:84px;vertical-align:bottom;white-space:nowrap}.xu-rot span{display:inline-block;transform:rotate(-40deg);transform-origin:left bottom;margin-left:18px;font-size:11px}
.xu-xsw0{container-type:inline-size}.xu-xsw{display:grid;grid-template-columns:minmax(0,1fr) 270px;gap:18px;align-items:start}
.xu-t5{background:#f4f8f5;border-radius:12px;padding:12px 14px;display:flex;flex-direction:column;gap:10px}
.xu-t5h{font-size:11px;font-weight:700;color:var(--g)}.xu-t5 div{display:flex;flex-direction:column}.xu-t5 div b{font-size:12.5px}.xu-t5 div span{font-size:11.5px;color:#5d6762}
.xu-sg{display:flex;flex-direction:column}
.xu-sgr{display:grid;grid-template-columns:minmax(120px,1.2fr) 1.4fr 70px 96px 52px 112px;gap:10px;align-items:center;padding:9px 0;border-bottom:1px solid #f0f3f1;font-size:12.5px}
.xu-sgr .r{text-align:right}.xu-sgh{font-size:10.5px;color:#8a948f;font-weight:700;border-bottom:1px solid #e3e9e5;padding:0 0 6px}
.xu-sgn{font-weight:600;display:flex;align-items:center;gap:4px;min-width:0}
@media (min-width:1024px) and (max-width:1439px){.xu-sgr{grid-template-columns:minmax(100px,1fr) 62px 84px 44px 100px;gap:8px}.xu-sgr .xu-hbar,.xu-sgh>span:nth-child(2){display:none}}
.xu-ac{font-size:10.5px;font-weight:700;border-radius:6px;padding:3px 7px;background:#eef2ef;color:#3f4944;justify-self:start;white-space:nowrap}.xu-ac.bad{background:#f6e3df;color:var(--bad)}.xu-ac.good{background:#e3f0e7;color:var(--g)}
.xu-rg{display:grid;grid-template-columns:28px repeat(3,minmax(0,1fr));gap:8px;align-items:stretch}
.xu-rgh{font-size:10.5px;font-weight:700;color:#8a948f;text-align:center;background:#f4f8f5;border-radius:6px;padding:5px}
.xu-rgv{writing-mode:vertical-rl;transform:rotate(180deg);font-size:10.5px;font-weight:700;color:#8a948f;text-align:center;display:flex;align-items:center;justify-content:center}
.xu-gc{border:1px solid #e3e9e5;border-radius:10px;padding:10px 12px;display:flex;flex-direction:column;gap:6px;min-height:104px;min-width:0}
.xu-gc.empty{background:#fafbfa;color:#b1b9b4;align-items:center;justify-content:center}
.xu-gc.bad{background:#fbf3f1}.xu-gc.good{background:#f4f8f5}
.xu-gc b{font-size:13px}.xu-gc>div{display:flex;justify-content:space-between;font-size:12px;color:#3f4944;gap:6px}.xu-gc>div>div{display:flex;justify-content:space-between;font-size:12px;color:#3f4944;gap:6px}
.xu-dst{display:flex;flex-direction:row;padding:14px 22px;gap:22px;flex-wrap:wrap;align-items:center;font-size:12px;color:#3f4944;line-height:1.5}.xu-dst span b{margin-right:4px}.xu-dst .m{margin-left:auto;color:var(--mu)}
.xu-state{background:#fff;border:1px dashed #b9d3c3;border-radius:14px;padding:36px;text-align:center;color:#3f4944;font-size:13.5px;line-height:1.6}
.xu-state.err{border-color:#e3b3ab;color:var(--bad)}
.xu-state button{margin-top:10px}
.xu-fade{opacity:.4}
@media (max-width:1099px){.xu-hero{grid-template-columns:minmax(0,1fr)}.xu-split{max-width:520px}}
@container (max-width:1125px){.xu-xsw{grid-template-columns:minmax(0,1fr)}}
.xu-xsw .xu-hm td{padding:0 3px}.xu-xsw .xu-hm th.xu-rot{padding:6px 2px}
@media (max-width:1279px){.xu-g2,.xu-g3,.xu-xsw{grid-template-columns:minmax(0,1fr)}.xu-ins-g{grid-template-columns:minmax(0,1fr)}.xu-wl,.xu-wl.x4{grid-template-columns:repeat(2,minmax(0,1fr))}.xu-krow{grid-template-columns:repeat(2,minmax(0,1fr));gap:14px 0}.xu-kpi:nth-child(odd){border-left:0;padding-left:0}}
@media (max-width:1439px){.xu-g3{grid-template-columns:repeat(2,minmax(0,1fr))}}
/* laptop polish phase 3: headline tiles stay in one row from 1100 px, trend charts 220 px below 1440, side charts <= 200 */
.xu-gdiv{border-top:1px solid var(--ln);margin:14px 0 10px}
@media (min-width:1100px) and (max-width:1279px){.xu-hero ~ .xu-krow{grid-template-columns:repeat(var(--n,4),minmax(0,1fr));gap:0}.xu-hero ~ .xu-krow .xu-kpi{padding-left:16px;border-left:1px solid #e8eeea}.xu-hero ~ .xu-krow .xu-kpi:first-child{padding-left:0;border-left:0}}
@media (min-width:1024px) and (max-width:1439px){.xu-hero ~ .xu-chart{height:220px!important}}
@media (min-width:1024px){.xu-g2 .xu-chart,.xu-g3 .xu-chart{max-height:200px}}
@media (min-width:1024px){.xu-split{padding:12px 14px;gap:6px}}
@media (min-width:1280px) and (max-width:1439px){.xu-g3>.xu-card:last-child:nth-child(odd){grid-column:1/-1}}
/* laptop polish self-review: Customer headline cards <= 560 px at 1366 (sparkline beside the number, tighter groups and chart) */
@media (min-width:1280px){.xu-hero>div:first-child{position:relative}.xu-hero .xu-spk{position:absolute;right:0;top:22px;margin:0;min-height:0;flex-direction:column;align-items:flex-end;gap:2px}.xu-hero .xu-spk svg{width:220px;height:42px}.xu-hero .xu-spk span{padding-bottom:0}}
@media (min-width:1024px) and (max-width:1439px){.xu-hero ~ .xu-chart{height:180px!important}.xu-hero ~ .xu-grp ~ .xu-grp ~ .xu-chart{height:148px!important}.xu-hero ~ .xu-gdiv{margin:10px 0 6px}.xu-hero ~ .xu-krow{gap:0}.xu-hero ~ .xu-chartbar{margin:8px 0 2px}}
/* sweep: from 1340 px the chart legend shares the caption row (saves a row on the headline card) */
@media (min-width:1340px){.xu-hero ~ .xu-chartbar + .xu-leg{margin:-32px 197px 0 auto;height:32px;width:max-content;max-width:calc(100% - 760px);align-items:center;justify-content:flex-end;flex-wrap:nowrap;pointer-events:none;position:relative}}
/* fix l: a chart bar with two switches (Spend and discounts) keeps its legend on its own row, under the switches */
@media (min-width:1340px){.xu-hero ~ .xu-chartbar:has(.xu-seg ~ .xu-seg) + .xu-leg{margin:2px 0 0;height:auto;width:auto;max-width:none;position:static;justify-content:flex-start;flex-wrap:wrap;pointer-events:auto}}
@media (min-width:1024px){.xu-hero ~ .xu-grp{position:relative;height:0;margin:25px 0 2px;border-top:1px solid #eef1ef}.xu-hero ~ .xu-grp span{position:absolute;top:-8px;left:0;background:#fff;padding-right:10px;line-height:14px}
.xu-hero ~ .xu-krow .xu-kpi{gap:2px}.xu-hero ~ .xu-krow .xu-kv{line-height:1.15}.xu-hero ~ .xu-krow .xu-kl{height:18px;line-height:16px}.xu-hero ~ .xu-krow .xu-kl button{height:20px!important;margin:-1px -3px!important}.xu-hero ~ .xu-krow .xu-kf .xu-delta{padding:1px 6px}.xu-hero ~ .xu-leg{margin:2px 0 0}}
@media (min-width:1024px){.xu-hero .xu-split{flex-direction:row;flex-wrap:wrap;align-items:center;gap:6px 16px;padding:10px 14px}.xu-hero .xu-split .t,.xu-hero .xu-split .xu-sbar{flex:1 1 100%}.xu-hero .xu-split .r{flex:0 0 auto;gap:6px}}
/* fix b: the first group label follows the headline block, not a tile row, so it keeps the old 16 px; the chart caption sits tighter */
@media (min-width:1024px){.xu-hero + .xu-grp{margin-top:16px}.xu-hero ~ .xu-chartbar{margin:4px 0 0!important}}
.xu-cdt{border:0;border-radius:0}
.xu-cdt th{background:#fff;color:#7b857f;font-size:10.5px;text-transform:uppercase;letter-spacing:.03em;border-bottom:1px solid #dfe6e2;white-space:normal;vertical-align:bottom;height:auto;padding:8px 12px}
.xu-cdt td{height:38px;border-bottom:1px solid #eef2ef}
.xu-cdt tr:hover td{background:#f7faf8}
.xu-cdt td:nth-child(3){width:26%}
.xu-cdb{display:inline-block;vertical-align:middle;width:calc(100% - 56px);max-width:150px;height:6px;border-radius:3px;background:#e9efeb;overflow:hidden}
.xu-cdb i{display:block;height:100%;background:#2f7a55;border-radius:3px}
.xu-cdv{display:inline-block;vertical-align:middle;width:48px;text-align:right;font-variant-numeric:tabular-nums}
`
