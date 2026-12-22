// Inventory history card (new Health layout). Every class starts with iv-h-. (The shared base is IV_CSS.)
export const HISTORY_CSS = `
.iv-h-card .iv-ct h3{display:inline-flex;align-items:center;gap:6px}
.iv-h-tools{display:flex;align-items:center;gap:12px;flex-wrap:wrap;margin:0 0 14px}
.iv-h-rg{font-size:12px;color:var(--mu)}
.iv-h-sp{flex:1}
.iv-h-dates{display:inline-flex;align-items:center;gap:6px}
.iv-h-dbtn{height:34px;border:1px solid #dfe7e2;border-radius:10px;background:#fff;padding:0 10px;font:600 12.5px/1 inherit;font-family:inherit;color:#3f4944;display:inline-flex;align-items:center;gap:8px;cursor:pointer}
.iv-h-find{display:inline-flex;align-items:center;gap:7px;height:34px;min-width:230px;border:1px solid #dfe7e2;border-radius:10px;background:#fff;padding:0 11px;font:500 12.5px/1 inherit;font-family:inherit;color:#8a948f;cursor:pointer;text-align:left}
.iv-h-find:hover{border-color:#b9d3c3}
.iv-h-grid{display:grid;grid-template-columns:minmax(0,1.55fr) minmax(0,1fr);gap:18px;align-items:stretch}
.iv-h-l{display:flex;flex-direction:column;min-width:0}
.iv-h-r{border-left:1px solid #eef2ef;padding-left:18px;display:flex;flex-direction:column;min-width:0}
.iv-h-ks{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:8px}
.iv-h-k{border:1px solid #e3e9e5;border-radius:10px;padding:6px 12px;display:flex;flex-direction:column;gap:1px;min-width:0}
.iv-h-k span{font-size:11px;color:#6b756f;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.iv-h-k b{font-size:18px;font-variant-numeric:tabular-nums;white-space:nowrap}
.iv-h-k em{font-style:normal;font-size:11px;color:#8a948f;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.iv-h-pos{color:#1f8a4c}.iv-h-neg{color:#b5483b}
.iv-h-sum{display:flex;flex-direction:column;gap:2px;margin:8px 0 4px;font-size:12.5px;color:#17211c;line-height:1.4}
.iv-h-sum span{display:block}
.iv-h-sum i{display:inline-block;width:7px;height:7px;border-radius:50%;margin-right:7px;vertical-align:1px}
.iv-h-sum i.good{background:#1f5a3d}.iv-h-sum i.bad{background:#b5483b}.iv-h-sum i.watch{background:#c9826f}
.iv-h-ch{display:flex;align-items:center;gap:8px;margin:2px 0 4px;min-height:34px}
.iv-h-ch b{font-size:13px}.iv-h-ch .m{font-size:11.5px;color:var(--mu)}.iv-h-ch .iv-seg,.iv-h-ch .iv-h-seggrp{margin-left:auto}
.iv-h-svgw{flex:1;position:relative;min-height:240px}
.iv-h-chart{position:absolute;inset:0}
.iv-h-nochart{height:100%;display:flex;align-items:center;justify-content:center;color:var(--mu);font-size:12.5px}
.iv-h-tip{position:absolute;z-index:6;background:#fff;border:1px solid #dfe7e2;border-radius:10px;padding:8px 11px;font-size:11.5px;box-shadow:0 8px 24px rgba(15,42,29,.12);min-width:150px;pointer-events:none}
.iv-h-tip .r{display:flex;justify-content:space-between;gap:14px;color:#5d6762}.iv-h-tip .m{color:#8a948f;margin-top:3px}
.iv-h-leg{display:flex;gap:14px;font-size:11.5px;color:#5d6762;margin:2px 0 0}.iv-h-leg i{display:inline-block;width:9px;height:9px;border-radius:3px;margin-right:5px}
.iv-h-rh{display:flex;align-items:center;gap:8px;margin:2px 0 4px;min-height:34px}.iv-h-rh b{font-size:13px}.iv-h-rh .m{font-size:11.5px;color:var(--mu)}.iv-h-rh .iv-seg{margin-left:auto}
.iv-h-g{font-size:11px;font-weight:600;color:#6b756f;margin:4px 0 0}
.iv-h-m{display:grid;grid-template-columns:minmax(0,1fr) 90px 64px;gap:10px;align-items:center;padding:4px 0;border:0;border-bottom:1px solid #f1f4f2;background:transparent;width:100%;text-align:left;font-family:inherit;cursor:pointer;color:inherit}
.iv-h-m:hover .iv-h-mn b{color:#1f5a3d;text-decoration:underline}
.iv-h-mn{display:flex;flex-direction:column;min-width:0}
.iv-h-mn b{font-size:12.5px;font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.iv-h-mn em{font-style:normal;font-size:11px;color:#8a948f;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.iv-h-msp svg{width:90px;height:22px;display:block}
.iv-h-mv{display:flex;flex-direction:column;align-items:flex-end}.iv-h-mv b{font-size:12.5px}.iv-h-mv em{font-style:normal;font-size:11px;color:#8a948f}
.iv-h-all{margin-top:auto;padding-top:8px;font:600 12px/1 inherit;font-family:inherit;color:#1f5a3d;cursor:pointer;background:transparent;border:0;text-align:left}
.iv-h-pick{display:flex;align-items:center;gap:12px;margin:0 0 12px;flex-wrap:wrap}
.iv-h-pw{position:relative}
.iv-h-ps{min-width:380px;height:34px;border:1px solid #dfe7e2;border-radius:10px;background:#fff;padding:0 11px;display:inline-flex;align-items:center;gap:6px;font:500 12.5px/1 inherit;font-family:inherit;color:#17211c;cursor:text}
.iv-h-ps input{border:0;outline:0;background:transparent;font:inherit;flex:1;min-width:0;color:inherit}
.iv-h-ps b{font-weight:700}.iv-h-ps em{font-style:normal;color:#8a948f;font-size:11.5px}
.iv-h-x{margin-left:auto;color:#8a948f;font-size:11px;padding-left:10px;cursor:pointer;background:transparent;border:0}
.iv-h-dd{position:absolute;top:calc(100% + 6px);left:0;width:460px;max-width:80vw;background:#fff;border:1px solid #dde3df;border-radius:12px;box-shadow:0 10px 30px rgba(20,40,30,.14);padding:8px;z-index:20}
.iv-h-dq{display:flex;align-items:center;gap:8px;padding:6px 8px 8px;border-bottom:1px solid #eef2ef;font-size:12.5px}.iv-h-dq .m{font-size:11px;margin-left:auto;color:var(--mu)}
.iv-h-dg{font-size:10.5px;font-weight:700;color:#8a948f;padding:8px 8px 2px}
.iv-h-dd button.it{display:flex;flex-direction:column;width:100%;text-align:left;padding:6px 8px;border-radius:8px;cursor:pointer;border:0;background:transparent;font-family:inherit}
.iv-h-dd button.it:hover,.iv-h-dd button.it.on{background:#f1f6f3}
.iv-h-dd button.it b{font-size:12.5px;color:#17211c}.iv-h-dd button.it em{font-style:normal;font-size:11px;color:#6b756f}
.iv-h-df{font-size:10.5px;color:#8a948f;padding:8px 8px 2px;border-top:1px solid #eef2ef;margin-top:6px}
.iv-h-w{display:grid;grid-template-columns:minmax(0,1.6fr) .9fr .9fr .8fr .9fr;gap:8px;padding:7px 0;border:0;border-bottom:1px solid #f1f4f2;font-size:12.5px;width:100%;text-align:left;background:transparent;font-family:inherit;color:inherit}
button.iv-h-w{cursor:pointer}button.iv-h-w:hover b{color:#1f5a3d}
.iv-h-w .r{text-align:right;white-space:nowrap}.iv-h-w span:first-child{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.iv-h-wh{font-size:11px;color:#6b756f;font-weight:600}
.iv-h-red{color:#b5483b;font-weight:600}
.iv-h-more{position:relative;display:inline-block}
.iv-h-morem{position:absolute;right:0;top:36px;z-index:20;background:#fff;border:1px solid #dfe7e2;border-radius:12px;box-shadow:0 10px 30px rgba(20,40,30,.14);padding:6px;min-width:170px;max-height:260px;overflow:auto}
.iv-h-morem button{display:block;width:100%;text-align:left;border:0;background:transparent;padding:7px 10px;border-radius:8px;font:500 12.5px/1.2 inherit;font-family:inherit;cursor:pointer}.iv-h-morem button:hover{background:#f2f6f3}
.iv-h-t{width:100%;border-collapse:collapse;font-size:12.5px}
.iv-h-t th{font-size:11.5px;font-weight:600;color:#6b756f;text-align:left;padding:7px 10px;border-bottom:1px solid #e3e9e5;white-space:nowrap;background:#fff}
.iv-h-t th.r,.iv-h-t td.r{text-align:right}
.iv-h-t th.s{cursor:pointer}
.iv-h-t td{padding:8px 10px;border-bottom:1px solid #f1f4f2;white-space:nowrap}
.iv-h-t td.n{max-width:0;width:44%;overflow:hidden;text-overflow:ellipsis}
.iv-h-t td .sub{display:block;font-size:11px;color:#8a948f;font-weight:400;overflow:hidden;text-overflow:ellipsis}
.iv-h-t tr.clk{cursor:pointer}.iv-h-t tr.clk:hover td{background:#f7faf8}
.iv-h-t tr.ttl td{font-weight:700;border-top:1px solid #dfe7e2;background:#fafcfb}
.iv-h-more2{font-size:12px;color:var(--mu);margin-top:8px}.iv-h-more2 button{background:transparent;border:0;color:#1f5a3d;font:600 12px/1 inherit;font-family:inherit;cursor:pointer;padding:0}
.iv-h-back{background:transparent;border:0;color:#1f5a3d;font:600 12.5px/1 inherit;font-family:inherit;cursor:pointer;padding:0;margin-right:6px}
.iv-h-msg{padding:28px 0;text-align:center;color:var(--mu);font-size:12.5px}
.iv-h-bot{margin-top:14px;border-top:1px solid #eef2ef;padding-top:10px}
@media (max-width:1279px){.iv-h-grid{grid-template-columns:1fr}.iv-h-r{border-left:0;padding-left:0;border-top:1px solid #eef2ef;padding-top:10px}.iv-h-svgw{min-height:280px}}
@media (max-width:1439px){.iv-h-ks{grid-template-columns:repeat(2,minmax(0,1fr))}.iv-h-ps{min-width:300px}}
`
