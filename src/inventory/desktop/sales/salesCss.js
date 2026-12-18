// Sales & allocation additions to the Inventory desktop CSS (shared base: ../shared/ivCss.js). Every class is iv-prefixed.
export const SALES_CSS = `
.iv-fhd{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:18px;margin-bottom:12px}
.iv-fbig{font-size:26px;font-weight:700;font-variant-numeric:tabular-nums;display:flex;flex-direction:column;letter-spacing:-.4px}
.iv-fbig.bad{color:var(--bad)}
.iv-fbig em{font-style:normal;font-size:11.5px;font-weight:400;color:#5d6762;letter-spacing:0}
.iv-fbar{display:flex;height:16px;border-radius:8px;overflow:hidden;gap:2px;margin:4px 0 10px}
.iv-fbar i{display:block;height:100%}
.iv-fks{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:10px;margin-bottom:14px}
.iv-fks.n5{grid-template-columns:repeat(5,minmax(0,1fr))}
.iv-fk{display:flex;flex-direction:column;font-size:12px;border:1px solid #e3e9e5;border-radius:10px;padding:8px 10px;min-width:0}
.iv-fk span{display:flex;align-items:center;gap:6px;color:#3f4944;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.iv-fk i{width:9px;height:9px;border-radius:3px;flex:none}
.iv-fk b{font-size:16px}.iv-fk em{font-style:normal;color:#8a948f;font-size:11px}
.iv-sub{font-size:12.5px;font-weight:600;margin:18px 0 8px;color:#17211c}
.iv-sub:first-child{margin-top:0}
.iv-tscr{overflow:auto;border-radius:12px}
@media (min-width:1280px){.iv-g2.iv-eq:not(.iv-open)>.iv-card{height:560px;min-height:0}.iv-g2.iv-eq:not(.iv-open) .iv-tpb{flex:1 1 0;min-height:0;overflow:hidden}.iv-g2.iv-eq:not(.iv-open) .iv-tscr{flex:1 1 0;min-height:0;overflow:hidden}}
.iv-g2.iv-eq.iv-open{align-items:start}
.iv-fm td.dg{background:#e3f0e7;font-weight:700;color:#1f5a3d}
.iv-fm td.fr{font-variant-numeric:tabular-nums}
.iv-fm td:first-child,.iv-fm th:first-child{white-space:nowrap;font-weight:600}
.iv-fm th.r,.iv-fm td.r{text-align:right}
.iv-fm tr.tot td{font-weight:700}
.iv-sbar2{display:flex;height:9px;border-radius:5px;overflow:hidden;gap:1px;min-width:90px;background:#eef2ef}
.iv-sbar2 i{display:block;height:100%}
.iv-redt{color:var(--bad);font-weight:700}
.iv-f2{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:22px;margin-top:18px}
.iv-sl{display:flex;flex-direction:column}
.iv-slr{display:grid;grid-template-columns:minmax(0,1.5fr) minmax(0,1fr) 56px;gap:12px;align-items:center;padding:7px 0;border-bottom:1px solid #f0f3f1;font-size:12.5px}
.iv-slr>span:first-child{display:flex;flex-direction:column;min-width:0}
.iv-slr>span:first-child b{white-space:nowrap;overflow:hidden;text-overflow:ellipsis;font-weight:600}
.iv-slr em{font-style:normal;font-size:11px;color:#8a948f}
.iv-slr .hb{height:9px;border-radius:5px;background:#eef2ef;overflow:hidden;display:block}.iv-slr .hb i{display:block;height:100%;border-radius:5px;background:var(--g)}
.iv-slr.pl .hb i{background:var(--g3)}
.iv-slr>b{text-align:right}
.iv-more{font-size:12px;color:#5d6762;padding:10px 2px 0;display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap}
.iv-lk{border:0;background:transparent;padding:0;font:700 12px/1.2 inherit;font-family:inherit;color:var(--g);cursor:pointer}
.iv-lk:hover{text-decoration:underline}
.iv-tools{display:flex;flex-wrap:wrap;align-items:center;gap:8px 10px;margin:0 0 12px}
.iv-fc{font-size:11.5px;color:#5d6762;background:#f1f4f2;border-radius:7px;padding:5px 9px}
.iv-part{font-style:normal;font-size:10px;font-weight:700;color:#76807b;background:#eef2ef;border-radius:5px;padding:1px 5px;margin-left:5px;vertical-align:1px}
.iv-mtx th{cursor:pointer;user-select:none}
.iv-mtx td:first-child,.iv-mtx th:first-child{position:sticky;left:0;background:#fff;z-index:1}
.iv-mtx th:first-child{background:#f1f5f2;z-index:3}
.iv-mtx tr.cat td{font-weight:700}
.iv-mtx tr.cat td:first-child{background:#fff}
.iv-mtx tr.sub td{font-size:12px;color:#3f4944}
.iv-mtx tr.sku td{font-size:11.5px;color:#76807b}
.iv-mtx tr.tot td{background:#eef4f0;position:sticky;bottom:0;z-index:2}
.iv-mtx tr.tot td:first-child{z-index:3}
.iv-car{display:inline-block;transition:transform .15s;margin-right:6px;color:#8a948f;font-size:10px}
.iv-car.o{transform:rotate(90deg)}
.iv-dp{display:inline-flex;align-items:center;gap:8px;height:34px;border:1px solid #dfe7e2;background:#fff;border-radius:10px;padding:0 12px;font:600 12.5px/1 inherit;font-family:inherit;color:#3f4944;cursor:pointer;white-space:nowrap}
.iv-dp em{font-style:normal;color:#8a948f;font-weight:500}
.iv-dp:hover{background:#f3f8f5}
.iv-pop{position:absolute;right:0;top:40px;z-index:30;background:#fff;border:1px solid #dfe7e2;border-radius:14px;box-shadow:0 14px 40px rgba(15,42,29,.16);padding:12px;display:flex;flex-direction:column;gap:8px;min-width:250px;max-width:min(300px,calc(100vw - 32px))}
.iv-pop b{font-size:12.5px}
.iv-pre{display:flex;flex-wrap:wrap;gap:6px}
.iv-pre button{height:28px;padding:0 10px;border:1px solid #dfe7e2;border-radius:8px;background:#fff;font:600 12px/1 inherit;font-family:inherit;color:#3f4944;cursor:pointer}
.iv-pre button.on{background:var(--g);border-color:var(--g);color:#fff}
.iv-pop input[type=date]{height:32px;border:1px solid #dfe7e2;border-radius:8px;padding:0 8px;font:500 12.5px/1 inherit;font-family:inherit;color:var(--tx);min-width:0;flex:1}
.iv-pop label.ck{display:flex;align-items:center;gap:8px;font-size:12.5px;color:#3f4944}
.iv-fpop{width:290px;max-height:70vh;overflow-y:auto}
.iv-fcount{background:var(--g);color:#fff;border-radius:999px;font-size:11px;min-width:18px;height:18px;display:inline-flex;align-items:center;justify-content:center;padding:0 5px}
.iv-in{height:34px;border:1px solid #dfe7e2;border-radius:10px;padding:0 11px;font:500 12.5px/1 inherit;font-family:inherit;color:var(--tx);background:#fff;min-width:0;width:130px}
.iv-in:focus{outline:2px solid var(--g);outline-offset:1px}
.iv-nf{font-size:12.5px;color:#5d6762;background:#f6f9f7;border-radius:12px;padding:14px 16px;line-height:1.5}
@media (max-width:1279px){.iv-fhd{grid-template-columns:repeat(2,minmax(0,1fr))}.iv-fks,.iv-fks.n5{grid-template-columns:repeat(2,minmax(0,1fr))}.iv-f2{grid-template-columns:minmax(0,1fr)}}
`
