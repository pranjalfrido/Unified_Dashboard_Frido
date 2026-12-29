// Sales › International desktop look, scoped under .ix (inside the Sales page's .sv2, which brings the shared card, table,
// pill and sub-tab styles). The hero follows the D2C hero (.hc): green caps label, big number, KPI strip with dividers.
export const IX_CSS = `
.ix{display:flex;flex-direction:column;gap:16px;min-width:0}
.ix .sr .ixn{font-size:12px;color:var(--mu);margin:0 4px 6px 0;white-space:nowrap}
.ix .card{--card-pad:18px 20px}
.ix .lab{font-size:11px;font-weight:700;letter-spacing:.06em;text-transform:uppercase;color:var(--g);display:flex;gap:6px;align-items:center}
.ix .hx{display:grid;grid-template-columns:minmax(0,1fr) clamp(300px,26vw,380px);gap:24px;align-items:start}
.ix .big{display:flex;align-items:center;gap:12px;margin-top:6px}.ix .big b{font-size:clamp(32px,2.5vw,42px);font-weight:700;letter-spacing:-.03em;line-height:1.05;white-space:nowrap}
.ix .ctx{margin-top:6px;font-size:13px;color:var(--mu)}
.ix .ins{list-style:none;margin:12px 0 0;padding:0;display:flex;flex-direction:column;gap:6px}
.ix .ins li{display:flex;gap:9px;align-items:baseline;font-size:13px;line-height:1.4;color:var(--tx)}
.ix .dot{width:8px;height:8px;border-radius:50%;flex:none;transform:translateY(-1px);display:inline-block}
.ix .dot.good{background:var(--up)}.ix .dot.bad{background:var(--dn)}.ix .dot.warn{background:var(--am)}
.ix .bc{background:#f6f8f7;border-radius:12px;padding:9px 12px}
.ix .bc h4{margin:0 0 6px;font-size:11px;font-weight:700;letter-spacing:.06em;text-transform:uppercase;color:var(--mu)}
.ix .mix{display:flex;height:8px;border-radius:5px;overflow:hidden;background:#e3e9e5}.ix .mix i{display:block;height:100%}
.ix .bc .row{display:grid;grid-template-columns:minmax(0,1fr) auto 52px 64px;gap:8px;align-items:center;margin-top:5px;font-size:12.5px}
.ix .bc .row .n{display:flex;gap:7px;align-items:center;min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.ix .bc .row .k{width:9px;height:9px;border-radius:2px;flex:none}
.ix .bc .note{margin-top:5px;font-size:11.5px;color:var(--am)}
.ix .kpis{display:grid;grid-template-columns:repeat(6,minmax(0,1fr));margin-top:12px;border-top:1px solid var(--ln);padding-top:10px}
.ix .kpi{border-left:1px solid var(--ln);padding:0 10px 0 14px;min-width:0}.ix .kpi:first-child{border-left:0;padding-left:0}
.ix .kpi .l{font-size:11px;font-weight:700;letter-spacing:.05em;text-transform:uppercase;color:var(--mu);white-space:nowrap;display:flex;gap:5px;align-items:center}
.ix .kpi .vr{display:flex;align-items:center;gap:8px;margin-top:4px;white-space:nowrap}
.ix .kpi .v{font-size:clamp(18px,1.45vw,23px);font-weight:700;letter-spacing:-.02em}
.ix .kpi .w{font-size:11.5px;color:var(--mu);margin-top:3px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.ix .rcx{display:flex;flex-direction:column;gap:8px;min-width:0}
.ix .pace{background:#f6f8f7;border-radius:12px;padding:8px 12px}
.ix .pace .h{display:flex;justify-content:space-between;align-items:baseline;gap:10px}.ix .pace .h span{font-size:11px;font-weight:700;letter-spacing:.06em;text-transform:uppercase;color:var(--mu);display:inline-flex;gap:6px;align-items:center}
.ix .pace .h b{font-size:20px;letter-spacing:-.02em;white-space:nowrap}
.ix .pbar{height:8px;background:#e3e9e5;border-radius:6px;position:relative;margin:6px 0 5px}.ix .pbar i{position:absolute;left:0;top:0;bottom:0;border-radius:6px;background:var(--g)}.ix .pbar u{position:absolute;top:-3px;bottom:-3px;width:2px;background:#18221d}
.ix .pl{display:flex;justify-content:space-between;gap:4px 6px;font-size:11px;color:var(--mu);white-space:nowrap}.ix .pl em{font-style:normal;display:inline-flex;gap:4px;align-items:center}
.ix .kpi.ck{cursor:pointer;position:relative;padding-bottom:10px}.ix .kpi.ck:hover .l{color:var(--tx)}
.ix .kpi.ck[aria-pressed=true] .l{color:var(--g)}.ix .kpi.ck[aria-pressed=true]:after{content:'';position:absolute;left:14px;bottom:0;width:34px;height:3px;border-radius:3px;background:var(--g)}.ix .kpi.ck:first-child[aria-pressed=true]:after{left:0}
.ix .cl{display:flex;justify-content:space-between;align-items:center;gap:12px;margin-top:8px;font-size:12px;color:var(--mu)}.ix .cl b{color:var(--g)}
.ix .cl select{font:inherit;font-size:12.5px;font-weight:600;color:var(--tx);border:0;background:none;cursor:pointer}
.ix .hl{display:flex;gap:18px;flex-wrap:wrap;align-items:center;font-size:11.5px;color:var(--mu);margin-top:4px}.ix .hl .sp{flex:1}
.ix .hl i{display:inline-block;width:18px;height:0;border-top:2.5px solid var(--g);vertical-align:middle;margin-right:6px}.ix .hl i.p{border-top:2px dashed #9aa39e}
.ix .hl .dt{width:8px;height:8px;border-radius:50%;display:inline-block;margin-right:6px}
.ix .chip{font-size:11px;font-weight:700;border-radius:6px;padding:2px 6px;background:#eef0ef;color:#5d6762;white-space:nowrap}
.ix .tg{display:flex;gap:8px;align-items:center;flex-wrap:wrap}
.ix .ch{display:flex;align-items:flex-end;gap:clamp(3px,.5vw,8px);height:190px;padding-top:26px;position:relative}
.ix .ch .c{flex:1 1 0;min-width:0;height:100%;display:flex;flex-direction:column;justify-content:flex-end;align-items:stretch;position:relative;cursor:default}
.ix .ch .st{display:flex;flex-direction:column-reverse;border-radius:4px 4px 0 0;overflow:hidden;min-height:0}
.ix .ch .st i{display:block;width:100%}
.ix .ch .c.mu .st{opacity:.42}
.ix .ch .c:hover .st{opacity:1;outline:2px solid #18221d22}
.ix .ch .vl{position:absolute;left:50%;transform:translateX(-50%);font-size:11px;font-weight:700;white-space:nowrap;color:var(--tx)}
.ix .ch .lv{position:absolute;left:50%;transform:translateX(-50%);font-size:10.5px;font-weight:700;white-space:nowrap;color:var(--g);background:var(--gl);border-radius:5px;padding:1px 6px}
.ix .xl{display:flex;gap:clamp(3px,.5vw,8px);margin-top:6px}.ix .xl span{flex:1 1 0;min-width:0;text-align:center;font-size:11px;color:var(--mu);white-space:nowrap;overflow:hidden}
.ix .xl span.on{color:var(--tx);font-weight:700}
.ix .lg{display:flex;gap:14px;flex-wrap:wrap;align-items:center;margin-top:10px;font-size:12px;color:var(--mu)}.ix .lg .sp{flex:1}
.ix .lg i{display:inline-block;width:9px;height:9px;border-radius:2px;margin-right:6px;vertical-align:middle}
.ix .hov{min-height:18px;font-size:12px;color:var(--tx);margin-top:4px}
.ix .tiles{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:10px;margin-top:14px}
.ix .tile{border:1px solid #e3e9e5;border-radius:12px;padding:10px 12px;min-width:0}
.ix .tile .tv{font-size:20px;font-weight:700;letter-spacing:-.02em}.ix .tile .tv.good{color:var(--up)}.ix .tile .tv.bad{color:var(--dn)}.ix .tile .tv.warn{color:var(--am)}
.ix .tile .tt{font-size:12.5px;font-weight:600;margin-top:2px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.ix .tile .ts{font-size:11.5px;color:var(--mu);margin-top:2px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.ix .rc{font-size:11.5px;color:var(--mu);background:#f6f8f7;border-radius:8px;padding:4px 9px;white-space:nowrap}
.ix .stt{table-layout:fixed}
.ix .smt td{vertical-align:middle;padding-top:9px;padding-bottom:9px}
.ix .smt .spk{display:flex;align-items:flex-end;gap:3px;height:30px;max-width:260px}
.ix .smt .spk .b{flex:1 1 0;min-width:0;height:100%;display:flex;flex-direction:column;justify-content:flex-end;position:relative;cursor:default}
.ix .smt .spk .b i{display:block;width:100%;border-radius:2px 2px 0 0;min-height:1px}
.ix .smt .spk .b i.pc{position:absolute;left:0;right:0;bottom:0;background:none;border:1.5px dashed;border-bottom:0;box-sizing:border-box;min-height:0}
.ix .smt .spk .b:hover i:not(.pc){opacity:1!important;filter:brightness(.9)}
.ix .smt .mx{display:flex;justify-content:space-between;max-width:260px;font-weight:700}
.ix .smt .sub.g{color:var(--up);font-weight:600}.ix .smt .sub.lvt{color:var(--g);font-weight:600}
.ix .smt tr.qt td{color:var(--mu)}.ix .smt tr.qt .spk{opacity:.6}
.ix .stt th,.ix .stt td{padding-left:6px;padding-right:6px}
.ix .stt td{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.ix .stt .sn{display:flex;gap:7px;align-items:center;font-weight:600;min-width:0}.ix .stt .sn .k{width:9px;height:9px;border-radius:2px;flex:none}.ix .stt .sn span{overflow:hidden;text-overflow:ellipsis}
.ix .stt .cc{font-size:10.5px;font-weight:700;color:var(--mu);margin-left:2px}
.ix .stt .sub{display:block;font-size:11px;color:var(--mu);font-weight:500}
.ix .shb{display:inline-block;width:min(64px,45%);height:6px;background:#eef1ef;border-radius:4px;margin-right:7px;vertical-align:middle;position:relative;overflow:hidden}.ix .shb i{position:absolute;left:0;top:0;bottom:0;border-radius:4px}
.ix tr.tot td{position:sticky;bottom:0;background:#f3f6f4;font-weight:700;border-top:1px solid #d6e3db;border-bottom:0;z-index:3}
.ix tr.tot td:first-child{z-index:5}
.ix .g16{display:grid;grid-template-columns:minmax(0,1.6fr) minmax(0,1fr);gap:16px;align-items:stretch}
.ix .rcol{display:flex;flex-direction:column;gap:16px;min-width:0}.ix .rcol>.grow{flex:1 1 auto;display:flex;flex-direction:column}
.ix .amb{font-size:12px;color:#9a6a12;background:#fcf0dc;border-radius:8px;padding:5px 10px;display:inline-block}
.ix .sz{background:#f6f8f7;border-radius:12px;padding:10px 12px;margin-bottom:12px}
.ix .sz .h{display:flex;justify-content:space-between;gap:10px;font-size:12.5px;flex-wrap:wrap}.ix .sz .h b{font-weight:700}
.ix .sz .bar{display:flex;height:22px;border-radius:6px;overflow:hidden;margin-top:8px;gap:2px}
.ix .sz .bar span{display:flex;align-items:center;justify-content:center;font-size:11px;font-weight:700;color:#fff;min-width:0;overflow:hidden;white-space:nowrap}
.ix .sz .s{font-size:12px;color:var(--mu);margin-top:7px}
.ix .pt td{vertical-align:middle}
.ix .pn{font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;min-width:0}
.ix .vc{font-size:11px;font-weight:700;background:var(--gl);color:var(--g);border-radius:5px;padding:1px 6px;flex:none}
.ix .ps{font-size:11.5px;color:var(--mu);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;display:flex;gap:6px;align-items:center;margin-top:2px}.ix .ps>span:last-child{overflow:hidden;text-overflow:ellipsis}
.ix .pcd,.ix .g16>.rcol{align-self:start}.ix .pbx{overflow:auto;border-bottom:1px solid var(--ln2)}.ix .pbx thead th{position:sticky;top:0;background:#fff;z-index:2}
.ix .pf{display:flex;justify-content:space-between;gap:10px;flex-wrap:wrap;margin-top:10px;font-size:12px;color:var(--mu)}
.ix .ar{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:4px 10px;padding:9px 0;border-bottom:1px solid var(--ln2);align-items:center}
.ix .ar:last-of-type{border-bottom:0}
.ix .ar .t{font-size:13px;font-weight:600;min-width:0}.ix .ar .s{font-size:11.5px;color:var(--mu);grid-column:1/-1;min-width:0}
.ix .ok{display:flex;gap:8px;align-items:center;font-size:13px;font-weight:600;color:var(--up);padding:6px 0 10px}
.ix .ok i{width:18px;height:18px;border-radius:50%;background:var(--up);color:#fff;display:inline-flex;align-items:center;justify-content:center;font-style:normal;font-size:11px}
.ix .srw{display:grid;grid-template-columns:minmax(70px,1fr) minmax(40px,1.2fr) auto auto 48px;gap:8px;align-items:center;padding:7px 0;border-bottom:1px solid var(--ln2);font-size:12.5px}
.ix .srw:last-of-type{border-bottom:0}.ix .srw .n{font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.ix .srw .bb{height:6px;background:#eef1ef;border-radius:4px;position:relative;overflow:hidden}.ix .srw .bb i{position:absolute;left:0;top:0;bottom:0;background:var(--g);border-radius:4px}
.ix .si{margin-top:12px;font-size:12px;color:var(--tx);background:#f6f8f7;border-radius:10px;padding:8px 10px}
.ix .ft{font-size:12px;color:var(--mu);line-height:1.6;padding:2px 4px 8px}.ix .ft p{margin:0}
.ix .sk{background:linear-gradient(90deg,#eef1ef,#f6f8f7,#eef1ef);background-size:200% 100%;animation:ixsk 1.2s linear infinite;border-radius:18px}
@keyframes ixsk{to{background-position:-200% 0}}
@media (prefers-reduced-motion:reduce){.ix .sk{animation:none}}
.ix .lk{font:inherit;font-size:12.5px;font-weight:600;color:var(--g);background:none;border:0;padding:0;cursor:pointer}.ix .lk:hover{text-decoration:underline}
.ix .plg{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:24px;align-items:start}
.ix .plh{margin:0 0 6px;font-size:11px;font-weight:700;letter-spacing:.06em;text-transform:uppercase;color:var(--mu);display:flex;gap:8px;align-items:baseline;flex-wrap:wrap}.ix .plh span{font-weight:500;letter-spacing:0;text-transform:none}.ix .plh .lk{font-size:12px;text-transform:none;letter-spacing:0}
.ix .plw .shb{width:46px}.ix .plw{max-height:304px;border-bottom:1px solid var(--ln2)}.ix .plw thead th{position:sticky;top:0;background:#fff;z-index:2;height:30px;padding-top:0;padding-bottom:0}
.ix .plt td{vertical-align:middle;height:34px;padding-top:0;padding-bottom:0}.ix .plt .pnm{font-weight:600}.ix .plt .pnm.m{font-weight:500}
.ix .plt .ptg{font-size:11.5px;color:var(--mu);margin-left:7px;font-weight:500}
.ix .plc{font-size:11.5px;color:var(--mu);margin-top:6px;text-align:right}
.ix .plt tr.ck{cursor:pointer}.ix .plt tr.ck:hover td{background:#f6f8f7}.ix .plt tr.ck.on td{background:var(--gl)}.ix .plt tr.ck.on td:nth-child(2){box-shadow:inset 3px 0 0 var(--g)}
.ix .plt tr.ck:focus-visible{outline:2px solid var(--g);outline-offset:-2px}
.ix .nri{display:flex;gap:12px;align-items:baseline;padding:2px 0 8px}.ix .nri b{font-size:26px;letter-spacing:-.02em;line-height:1}.ix .nri span{font-size:12.5px;color:var(--mu);display:flex;flex-wrap:wrap;gap:2px 8px}
.ix .nri em{font-style:normal;font-weight:600}.ix .nri em.up{color:var(--tx)}.ix .nri em.dn{color:var(--tx)}
.ix .nsg{display:flex;flex-wrap:wrap;gap:6px;margin-top:10px}.ix .nsg span{font-size:11.5px;color:var(--mu);background:#f6f8f7;border-radius:7px;padding:3px 8px}.ix .nsg b{color:var(--tx)}
.ix .nft{font-size:11.5px;color:var(--mu);margin-top:8px}
@media (max-width:1180px){.ix .g16{grid-template-columns:minmax(0,1fr)}.ix .plg{grid-template-columns:minmax(0,1fr)}.ix .tiles{grid-template-columns:repeat(2,minmax(0,1fr))}}
`
