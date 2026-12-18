// Page-scoped CSS for the new Inventory desktop layout. Every class is prefixed iv-. (Same base as the other revamped tabs.)
export const IV_CSS = `
.iv-root{--g:#1f5a3d;--g2:#2f7a55;--g3:#5e9a78;--g4:#8fb8a0;--g5:#c4dccd;--bad:#b5483b;--watch:#c9826f;--mu:#76807b;--ln:#e3e9e5;--tx:#18221d;font-variant-numeric:tabular-nums;color:var(--tx);font-size:13px}
.iv-root *{box-sizing:border-box}
.iv-pillbar{display:flex;align-items:center;gap:8px;box-sizing:content-box;height:40px;padding:8px var(--gut,24px) 0;background:#eef2f0;box-shadow:inset 0 -1px 0 var(--ln);position:sticky;top:0;z-index:5}
.iv-pills{display:flex;gap:8px;flex:1;min-width:0;overflow-x:auto;scrollbar-width:none}.iv-pills::-webkit-scrollbar{display:none}
.iv-pill{display:inline-flex;align-items:center;height:34px;padding:0 13px;border-radius:999px;background:#fff;border:1px solid #e1e8e4;font:600 12.5px/1 inherit;color:#3f4944;white-space:nowrap;cursor:pointer;font-family:inherit}
.iv-pill:hover{border-color:#b9d3c3}.iv-pill.on{background:var(--g);border-color:var(--g);color:#fff}
.iv-pill:focus-visible,.iv-btn:focus-visible,.iv-seg button:focus-visible,.iv-w:focus-visible,.iv-kpi:focus-visible{outline:2px solid var(--g);outline-offset:2px}
.iv-btn{display:inline-flex;align-items:center;gap:7px;height:34px;padding:0 12px;border:1px solid #dfe7e2;border-radius:10px;background:#fff;font:600 12.5px/1 inherit;font-family:inherit;color:#3f4944;cursor:pointer;white-space:nowrap}
.iv-btn:hover{background:#f3f8f5}.iv-btn[disabled]{opacity:.5;cursor:default}
.iv-menu{position:absolute;right:0;top:40px;z-index:30;background:#fff;border:1px solid #dfe7e2;border-radius:14px;box-shadow:0 14px 40px rgba(15,42,29,.16);padding:10px;min-width:260px;display:flex;flex-direction:column;gap:2px}
.iv-menu b{font-size:12.5px;padding:4px 8px 6px}.iv-menu button{border:0;background:transparent;text-align:left;padding:8px 10px;border-radius:9px;font:500 12.5px/1.2 inherit;font-family:inherit;color:var(--tx);cursor:pointer}
.iv-menu button:hover{background:#f2f6f3}.iv-menu button[disabled]{opacity:.45;cursor:default}
.iv-wrap{padding:12px var(--gut,24px) 40px;display:flex;flex-direction:column;gap:16px;width:100%}
.iv-card{background:#fff;border:1px solid #e3e9e5;border-radius:18px;padding:var(--card-pad,20px 22px);box-shadow:0 1px 2px rgba(15,42,29,.03),0 8px 24px rgba(15,42,29,.04);min-width:0;display:flex;flex-direction:column}
.iv-card.iv-h-card{padding:20px 22px}
.iv-ct{display:flex;justify-content:space-between;align-items:center;gap:12px;margin-bottom:14px;flex-wrap:wrap}
.iv-ct h3{margin:0;font-size:15.5px;font-weight:700;letter-spacing:-.01em;display:inline}
.iv-ct .s{color:var(--mu);font-size:12px;font-weight:500;margin-left:8px}
.iv-ct .iv-ctl{display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin-left:auto}
.iv-note{font-size:11.5px;color:var(--mu);line-height:1.4}
.iv-delta{display:inline-flex;align-items:center;font-size:11.5px;font-weight:700;border-radius:6px;padding:3px 7px;white-space:nowrap}
.iv-delta.good{background:#e3f2e9;color:#1f8a4c}.iv-delta.bad{background:#fbe5e2;color:#c0392b}.iv-delta.nu{background:#eef0ef;color:#5d6762}
.iv-hero{display:grid;grid-template-columns:minmax(0,1fr) clamp(340px,27vw,380px);gap:24px;align-items:start}
.iv-hero.np{grid-template-columns:minmax(0,1fr)}
.iv-hl{font-size:11.5px;font-weight:700;letter-spacing:.5px;text-transform:uppercase;color:#4a5550;display:flex;align-items:center;gap:4px}
.iv-big{display:flex;align-items:center;gap:12px;font-size:clamp(34px,2.7vw,43px);font-weight:760;letter-spacing:-1px;margin:6px 0 2px;line-height:1.1}
.iv-big .iv-delta{font-size:13px;padding:4px 9px;letter-spacing:0}
.iv-ctx{font-size:12.5px;color:#3f4944;line-height:1.45}
.iv-spk{display:flex;align-items:flex-end;gap:12px;margin:10px 0 6px;min-height:50px}
.iv-spk svg{width:280px;max-width:60%;height:50px;display:block;flex:none}.iv-spk span{font-size:11.5px;color:var(--mu);padding-bottom:4px}
.iv-split{background:#f6f9f7;border-radius:14px;padding:16px 18px;display:flex;flex-direction:column;gap:8px;align-self:start}
.iv-split .t{display:flex;justify-content:space-between;align-items:baseline;gap:8px;font-size:11px;font-weight:700;letter-spacing:.4px;text-transform:uppercase;color:#4a5550}.iv-split .t b{font-size:20px;color:var(--tx);letter-spacing:-.3px;text-transform:none}
.iv-split .r{display:flex;justify-content:space-between;align-items:center;font-size:12.5px;gap:8px}.iv-split .r span{display:inline-flex;align-items:center;gap:7px}.iv-split .r i{width:9px;height:9px;border-radius:3px;display:inline-block}.iv-split .r b{font-weight:700}
.iv-sbar{display:flex;height:8px;border-radius:5px;overflow:hidden;margin-top:2px}.iv-sbar i{display:block;height:100%}
.iv-grp{font-size:11.5px;font-weight:700;color:#4a5550;margin:16px 0 8px}
.iv-krow{display:grid;grid-template-columns:repeat(var(--n,4),minmax(0,1fr));gap:0}
.iv-kpi{padding:2px 16px 4px;border-left:1px solid #e8eeea;display:flex;flex-direction:column;gap:4px;min-width:0;cursor:default;background:transparent;text-align:left;font-family:inherit;border-top:0;border-right:0;border-bottom:0;color:inherit}
.iv-kpi:first-child{border-left:0;padding-left:0}
.iv-kpi.clk{cursor:pointer;border-radius:10px}.iv-kpi.clk:hover{background:#f7faf8}
.iv-kpi.sel .iv-kl{color:var(--g)}.iv-kpi.sel .iv-kv{color:var(--g)}
.iv-kl{font-size:11px;font-weight:700;letter-spacing:.4px;text-transform:uppercase;color:#6a746f;display:flex;align-items:center;gap:3px;white-space:nowrap}
.iv-kv{font-size:clamp(20px,1.7vw,25px);font-weight:720;letter-spacing:-.5px;white-space:nowrap}
.iv-kf{display:flex;align-items:center;gap:7px;font-size:11.5px;color:var(--mu);flex-wrap:wrap}.iv-kf .iv-delta{font-size:11px;padding:2px 6px}
.iv-chartbar{display:flex;justify-content:space-between;align-items:center;gap:12px;margin:18px 0 6px;flex-wrap:wrap;font-size:12px;color:var(--mu)}
.iv-chartbar b{color:var(--tx)}
.iv-leg{display:flex;flex-wrap:wrap;gap:6px 16px;font-size:11.5px;color:#5d6762;margin:4px 0}
.iv-leg span{display:inline-flex;align-items:center;gap:6px}.iv-leg i.b{width:10px;height:10px;border-radius:3px;background:var(--c)}.iv-leg i.l{width:14px;height:0;border-top:2.5px solid var(--c)}.iv-leg i.d{width:14px;height:0;border-top:2px dashed var(--c)}
.iv-seg{display:inline-flex;background:#f1f4f2;border-radius:9px;padding:3px}
.iv-seg button{border:0;background:transparent;padding:4px 10px;border-radius:7px;font:600 11.5px/1.2 inherit;font-family:inherit;color:var(--mu);cursor:pointer}
.iv-seg button.on{background:#fff;color:var(--tx);box-shadow:0 1px 2px rgba(0,0,0,.08)}
.iv-stands h3{margin:0}
.iv-ins-g{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px}
.iv-ins{border:1px solid #e8eeea;border-left:4px solid var(--bad);border-radius:12px;padding:12px 16px;font-size:13px;line-height:1.5;display:flex;gap:10px;align-items:flex-start;background:#fff}
.iv-ins i{width:7px;height:7px;border-radius:50%;margin-top:8px;flex:none;background:var(--bad)}
.iv-ins.good{border-left-color:var(--g2)}.iv-ins.good i{background:var(--g2)}
.iv-ins.watch{border-left-color:var(--watch)}.iv-ins.watch i{background:var(--watch)}
.iv-ins:last-child:nth-child(odd){grid-column:1/-1}
.iv-ins b{font-weight:700}
.iv-wl{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:10px}
.iv-wl.x4{grid-template-columns:repeat(4,minmax(0,1fr))}
.iv-w{border:1px solid #e3e9e5;border-left:4px solid #c4dccd;border-radius:12px;padding:12px 14px;display:flex;flex-direction:column;gap:3px;min-height:104px;text-align:left;background:#fff;font-family:inherit;color:inherit;position:relative}
.iv-w.clk{cursor:pointer}.iv-w.clk:hover{border-color:var(--g);background:#f7faf8}
.iv-w.watch{border-left-color:var(--watch)}.iv-w.bad{border-left-color:var(--bad)}
.iv-wn{display:flex;align-items:center;gap:7px;font-size:12.5px;font-weight:600;color:#3f4944}
.iv-wn i.d{width:8px;height:8px;border-radius:50%;background:#c4dccd}.iv-w.watch .iv-wn i.d{background:var(--watch)}.iv-w.bad .iv-wn i.d{background:var(--bad)}
.iv-w b.v{font-size:21px;font-variant-numeric:tabular-nums;font-weight:720}.iv-w.ok b.v{color:#5d6762}.iv-w.bad b.v{color:var(--bad)}
.iv-w em{font-style:normal;font-size:11.5px;color:#5d6762;line-height:1.35}
.iv-wgo{margin-top:auto;padding-top:4px;font-size:11.5px;color:var(--g);font-weight:700}
.iv-g2{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:16px;align-items:stretch}
.iv-g3{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:16px;align-items:stretch}
.iv-g2>.iv-card,.iv-g3>.iv-card{margin:0}
.iv-foot{margin-top:auto}.iv-g2.iv-eq{align-items:start}.iv-tpb{flex:1 1 auto}
.iv-chart{margin-top:auto;width:100%}
.iv-co{display:flex;flex-wrap:wrap;gap:4px 18px;margin:-2px 0 10px;font-size:12px;color:#3f4944}.iv-cl em{font-style:normal;font-weight:700;margin-right:6px}.iv-cl.bad em{color:var(--bad)}.iv-cl.good em{color:#2f7a55}.iv-cl.watch em{color:#5d6762}
.iv-call{font-size:12px;color:#3f4944;margin:-4px 0 8px;line-height:1.4}.iv-call b{color:var(--g)}.iv-call.bad b{color:var(--bad)}
.iv-tbl{width:100%;border-collapse:separate;border-spacing:0;font-size:12.5px;border:1px solid #e3e9e5;border-radius:12px;overflow:hidden}
.iv-tbl th{background:#f1f5f2;color:#2f3a34;font-size:12px;font-weight:700;text-align:left;padding:0 12px;height:38px;border-bottom:1px solid #d9e2dc;white-space:nowrap}
.iv-tbl th.r,.iv-tbl td.r{text-align:right}
.iv-tbl td{padding:0 12px;height:40px;border-bottom:1px solid #f0f3f1;white-space:nowrap}
.iv-tbl tr:last-child td{border-bottom:0}
.iv-tbl tr.tot td{background:#eef4f0;font-weight:700;border-top:2px solid var(--g)}
.iv-tbl tr.bad td{background:#fbf3f1}
.iv-pos{color:#1f8a4c}.iv-neg{color:var(--bad)}.iv-mu{color:var(--mu)}
.iv-hr{display:grid;grid-template-columns:var(--lw,150px) 1fr 70px auto;gap:12px;align-items:center;padding:6px 0;border-bottom:1px solid #f0f3f1;font-size:12.5px}
.iv-hr:last-child{border-bottom:0}.iv-hr b{text-align:right;font-weight:650}.iv-hr em{font-style:normal;color:#8a948f;font-size:11.5px;min-width:44px;text-align:right}
.iv-hn{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.iv-hbar{height:9px;border-radius:5px;background:#eef2ef;overflow:hidden;display:block}.iv-hbar i{display:block;height:100%;border-radius:5px;background:var(--g)}
.iv-hr.hot .iv-hn,.iv-hr.hot b{color:var(--bad);font-weight:700}.iv-hr.hot .iv-hbar i{background:var(--watch)}
.iv-tl{display:grid;grid-template-columns:repeat(var(--n,3),minmax(0,1fr));gap:10px;margin-top:12px}
.iv-tl>div{background:#f4f8f5;border-radius:10px;padding:10px 12px;display:flex;flex-direction:column;gap:2px;min-width:0}
.iv-tl b{font-size:18px;font-weight:720}.iv-tl em{font-style:normal;font-size:11px;color:#8a948f;text-transform:uppercase;letter-spacing:.3px;font-weight:600}
.iv-hm{width:100%;border-collapse:separate;border-spacing:2px;font-size:12px}
.iv-hm th{font-size:11.5px;color:#5d6762;font-weight:700;padding:6px 4px;text-align:center;white-space:nowrap}
.iv-hm td{height:30px;padding:0 8px;text-align:center;border-radius:6px;white-space:nowrap}
.iv-hm td.lbl,.iv-hm th.lbl{text-align:left;font-weight:600;background:transparent;position:sticky;left:0;z-index:1}
.iv-hm td.dg{background:#eef0ef;color:#9aa39e}
.iv-hm td.fade{opacity:.45}
.iv-rot{height:84px;vertical-align:bottom;white-space:nowrap}.iv-rot span{display:inline-block;transform:rotate(-40deg);transform-origin:left bottom;margin-left:18px;font-size:11px}
.iv-xsw0{container-type:inline-size}.iv-xsw{display:grid;grid-template-columns:minmax(0,1fr) 270px;gap:18px;align-items:start}
.iv-t5{background:#f4f8f5;border-radius:12px;padding:12px 14px;display:flex;flex-direction:column;gap:10px}
.iv-t5h{font-size:11px;font-weight:700;color:var(--g)}.iv-t5 div{display:flex;flex-direction:column}.iv-t5 div b{font-size:12.5px}.iv-t5 div span{font-size:11.5px;color:#5d6762}
.iv-sg{display:flex;flex-direction:column}
.iv-sgr{display:grid;grid-template-columns:minmax(120px,1.2fr) 1.4fr 70px 96px 52px 112px;gap:10px;align-items:center;padding:9px 0;border-bottom:1px solid #f0f3f1;font-size:12.5px}
.iv-sgr .r{text-align:right}.iv-sgh{font-size:10.5px;color:#8a948f;font-weight:700;border-bottom:1px solid #e3e9e5;padding:0 0 6px}
.iv-sgn{font-weight:600;display:flex;align-items:center;gap:4px;min-width:0}
.iv-ac{font-size:10.5px;font-weight:700;border-radius:6px;padding:3px 7px;background:#eef2ef;color:#3f4944;justify-self:start;white-space:nowrap}.iv-ac.bad{background:#f6e3df;color:var(--bad)}.iv-ac.good{background:#e3f0e7;color:var(--g)}
.iv-rg{display:grid;grid-template-columns:28px repeat(3,minmax(0,1fr));gap:8px;align-items:stretch}
.iv-rgh{font-size:10.5px;font-weight:700;color:#8a948f;text-align:center;background:#f4f8f5;border-radius:6px;padding:5px}
.iv-rgv{writing-mode:vertical-rl;transform:rotate(180deg);font-size:10.5px;font-weight:700;color:#8a948f;text-align:center;display:flex;align-items:center;justify-content:center}
.iv-gc{border:1px solid #e3e9e5;border-radius:10px;padding:10px 12px;display:flex;flex-direction:column;gap:6px;min-height:104px;min-width:0}
.iv-gc.empty{background:#fafbfa;color:#b1b9b4;align-items:center;justify-content:center}
.iv-gc.bad{background:#fbf3f1}.iv-gc.good{background:#f4f8f5}
.iv-gc b{font-size:13px}.iv-gc>div{display:flex;justify-content:space-between;font-size:12px;color:#3f4944;gap:6px}.iv-gc>div>div{display:flex;justify-content:space-between;font-size:12px;color:#3f4944;gap:6px}
.iv-dst{display:flex;flex-direction:row;padding:14px 22px;gap:22px;flex-wrap:wrap;align-items:center;font-size:12px;color:#3f4944;line-height:1.5}.iv-dst span b{margin-right:4px}.iv-dst .m{margin-left:auto;color:var(--mu)}
.iv-state{background:#fff;border:1px dashed #b9d3c3;border-radius:14px;padding:36px;text-align:center;color:#3f4944;font-size:13.5px;line-height:1.6}
.iv-state.err{border-color:#e3b3ab;color:var(--bad)}
.iv-state button{margin-top:10px}
.iv-fade{opacity:.4}
@media (max-width:1099px){.iv-hero{grid-template-columns:minmax(0,1fr)}.iv-split{max-width:520px}}.iv-whc .h{min-width:0}.iv-whc .h>span:first-child{flex:none}.iv-whc .iv-st{min-width:0;overflow:hidden}.iv-whc .iv-st .t{overflow:hidden;text-overflow:ellipsis}@media (max-width:1439px){.iv-whc .iv-st .t{display:none}.iv-whc .iv-st{overflow:visible}}
@container (max-width:1125px){.iv-xsw{grid-template-columns:minmax(0,1fr)}}
.iv-xsw .iv-hm td{padding:0 3px}.iv-xsw .iv-hm th.iv-rot{padding:6px 2px}
@media (max-width:1279px){.iv-g2,.iv-g3,.iv-xsw{grid-template-columns:minmax(0,1fr)}.iv-ins-g{grid-template-columns:minmax(0,1fr)}.iv-wl,.iv-wl.x4{grid-template-columns:repeat(2,minmax(0,1fr))}.iv-krow{grid-template-columns:repeat(2,minmax(0,1fr));gap:14px 0}.iv-kpi:nth-child(odd){border-left:0;padding-left:0}}
@media (max-width:1439px){.iv-g3{grid-template-columns:repeat(2,minmax(0,1fr))}}

/* ---- Inventory-only additions (v6) ---- */
.iv-capbody{max-height:620px;overflow:auto;border:1px solid #e3e9e5;border-radius:12px}.iv-capbody .iv-dtl th{position:sticky;top:0;z-index:2;background:#f6f9f7}.iv-capbody .iv-dtl tfoot td{position:sticky;bottom:0;z-index:2;background:#f6f9f7}
.iv-dtl{border:0;border-radius:0;overflow:visible;table-layout:fixed;width:100%}
.iv-dtl th{overflow:hidden;text-overflow:ellipsis}
.iv-dscroll{max-height:484px;overflow:auto;border:1px solid #e3e9e5;border-radius:12px;position:relative;scrollbar-width:thin}.iv-dscroll .iv-dtl{border:0;border-radius:0}
.iv-dtl thead th{position:sticky;top:0;z-index:6;background:#f1f5f2;cursor:pointer;user-select:none;box-shadow:0 1px 0 #d9e2dc}
.iv-dscroll .iv-dtl tbody td{position:relative;z-index:0}
.iv-dtl tbody td{height:34px;max-width:260px;overflow:hidden;text-overflow:ellipsis}
.iv-oosdt th{white-space:nowrap}.iv-oosdt tbody td{max-width:none;height:auto;padding:7px 10px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.iv-oosdt th{padding:0 8px;font-size:11.5px}.iv-oosdt tbody td{padding-left:8px;padding-right:8px}.iv-oosdt td .iv-note{display:block;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.iv-rsz{position:absolute;top:0;right:0;width:7px;height:100%;cursor:col-resize}.iv-rsz:hover{background:rgba(31,90,61,.25)}
.iv-dtl tr.row{cursor:pointer}.iv-dtl tr.row:hover td{background:#f7faf8}
.iv-dtl tr.loc td{background:#fafcfb;height:30px;font-size:12px;color:#3f4944}
.iv-dtl tfoot td{position:sticky;bottom:0;z-index:6;background:#eef4f0;font-weight:700;border-top:2px solid var(--g);height:38px}
.iv-chev{display:inline-block;width:14px;color:#8a948f;transition:transform .15s}.iv-chev.open{transform:rotate(90deg)}
.iv-wlist{min-width:0;display:flex;flex-direction:column}
.iv-wl-h{display:flex;justify-content:space-between;align-items:center;gap:10px;margin-bottom:8px;font-size:13px}
.iv-wl-f{display:flex;justify-content:space-between;margin-top:8px}
.iv-link[disabled]{opacity:.4;cursor:default}
.iv-pvt{max-width:100%}
.iv-pills{display:flex;gap:8px;flex:0 0 auto;min-width:auto;overflow:visible}
.iv-pill{display:inline-flex;align-items:center;height:34px;padding:0 14px;border-radius:999px;background:#fff;border:1px solid #e1e8e4;font:600 12.5px/1 inherit;color:#3f4944;white-space:nowrap;cursor:pointer;font-family:inherit}.iv-pill:hover{border-color:#b9d3c3}.iv-pill.on{background:var(--g);border-color:var(--g);color:#fff}
.iv-tabbar{display:flex;align-items:center;gap:8px;box-sizing:content-box;min-height:40px;padding:8px var(--gut,24px) 0;background:#eef2f0;box-shadow:inset 0 -1px 0 var(--ln);position:sticky;top:0;z-index:5;flex-wrap:wrap}
.iv-tabbar .sp{flex:1;min-width:8px}
.iv-back{display:inline-flex;align-items:center;gap:6px;height:34px;padding:0 12px 0 8px;border:0;background:transparent;font:700 13px/1 inherit;font-family:inherit;color:var(--g);cursor:pointer}
.iv-back:hover{text-decoration:underline}
.iv-ttl{font-size:15px;font-weight:700;margin-left:4px}
.iv-seg{display:inline-flex;align-items:center;height:34px;background:#f1f5f2;border:1px solid #dfe7e2;border-radius:10px;padding:3px;gap:2px}
.iv-seg button{height:26px;border:0;background:transparent;padding:0 10px;border-radius:7px;font:600 12.5px/1 inherit;font-family:inherit;color:#5d6762;cursor:pointer;display:inline-flex;align-items:center;gap:6px;white-space:nowrap}
.iv-seg button:hover{background:#e8efeb}
.iv-seg button.on{background:#fff;color:var(--g);box-shadow:0 0 0 1px var(--g)}
.iv-seg button i.d{width:8px;height:8px;border-radius:50%;display:inline-block;flex:none}
.iv-seg button em{font-style:normal;font-weight:600;color:#8a948f;font-size:11.5px}
.iv-seg button.on em{color:#5d6762}
.iv-dot{width:8px;height:8px;border-radius:50%;display:inline-block;flex:none}
.iv-st{display:inline-flex;align-items:center;gap:6px;font-weight:600;white-space:nowrap}
.iv-wh{display:grid;grid-template-columns:repeat(var(--n,7),minmax(0,1fr));gap:12px}
.iv-whc{border:1px solid #e3e9e5;border-radius:14px;padding:12px 13px;display:flex;flex-direction:column;gap:7px;min-width:0;background:#fff}
.iv-whc .h{display:flex;justify-content:space-between;align-items:center;gap:6px;font-size:13px;font-weight:700}
.iv-whc .u{font-size:21px;font-weight:720;letter-spacing:-.4px}
.iv-whc .r{display:flex;justify-content:space-between;flex-wrap:wrap;font-size:11.5px;color:#5d6762;gap:2px 6px}.iv-whc .r span,.iv-whc .r b,.iv-whc .u{white-space:nowrap}.iv-whc .r b{color:var(--tx);font-weight:650}
.iv-whc .r b.red{color:var(--bad)}
.iv-bar2{display:flex;height:7px;border-radius:4px;overflow:hidden;background:#eef2ef}.iv-bar2 i{display:block;height:100%}
.iv-band{position:relative;height:7px;border-radius:4px;background:#eef2ef}.iv-band .z{position:absolute;top:0;bottom:0;background:#cfe3d6;border-radius:3px}.iv-band .m{position:absolute;top:-2px;width:3px;height:11px;border-radius:2px;background:var(--g)}
.iv-ar{font-weight:700}.iv-ar.lo{color:var(--bad)}.iv-ar.hi{color:var(--watch)}.iv-ar.ok{color:var(--g)}
.iv-scroll{overflow:auto}
.iv-tbl td.l,.iv-tbl th.l{text-align:left}
.iv-link{border:0;background:transparent;color:var(--g);font:700 12px/1 inherit;font-family:inherit;cursor:pointer;padding:0}.iv-link:hover{text-decoration:underline}
.iv-mu2{color:#8a948f}
.iv-input{height:34px;border:1px solid #dfe7e2;border-radius:10px;padding:0 12px;font:500 12.5px/1 inherit;font-family:inherit;background:#fff;min-width:200px}
.iv-input:focus{outline:2px solid var(--g);outline-offset:1px}
.iv-fl{position:absolute;right:0;top:40px;z-index:40}
@media (max-width:1279px){.iv-wh{grid-template-columns:repeat(4,minmax(0,1fr))}}
@media (min-width:1024px) and (max-width:1100px){.iv-wh{grid-template-columns:repeat(4,minmax(0,1fr))}}
/* laptop polish phase 3 */
.iv-gdiv{border-top:1px solid var(--ln);margin:14px 0 10px}
@media (min-width:1100px) and (max-width:1279px){.iv-hero ~ .iv-krow{grid-template-columns:repeat(var(--n,4),minmax(0,1fr));gap:0}.iv-hero ~ .iv-krow .iv-kpi{padding-left:16px;border-left:1px solid #e8eeea}.iv-hero ~ .iv-krow .iv-kpi:first-child{padding-left:0;border-left:0}}
@media (min-width:1024px){.iv-split{padding:12px 14px;gap:6px}}
/* laptop polish self-review: compact Health headline (mockup D) */
@media (min-width:1024px){.iv-headcard .iv-split{gap:4px}.iv-headcard .iv-split .r{line-height:1.2}.iv-headcard .iv-kpi{gap:2px}.iv-headcard .iv-kv{line-height:1.15}.iv-headcard .iv-kl{line-height:1.2}.iv-headcard .iv-gdiv{margin:12px 0 8px}}
/* laptop fix c: Inward and Sales headline cards fit 560 px at 1366 (chart 200 px, tighter tiles) */
@media (min-width:1024px){.iv-card.iv-compact{padding:16px 20px}.iv-compact .iv-split{padding:10px 14px;gap:2px}.iv-compact .iv-big{margin:2px 0 0}.iv-compact .iv-spk{margin:4px 0 2px;min-height:36px}.iv-compact .iv-spk svg{height:36px}.iv-compact .iv-kpi{padding:0 16px;gap:1px}.iv-compact .iv-krow{margin-top:4px!important}.iv-compact .iv-chartbar{margin:4px 0 0}.iv-compact .iv-split{padding:8px 14px;gap:0}.iv-compact .iv-leg{margin:0}}
/* preview round A2: headline cards <= 500 px at 1366 (chart 160 px below 1440) */
@media (min-width:1024px) and (max-width:1439px){.iv-headcard .iv-chart{height:160px!important}}
`
