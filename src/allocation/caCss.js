// Courier allocation desktop page: page-scoped CSS. Rules copied from the v2 mockup
// (docs/responsive/mockups/courier_alloc_desktop_mockup.html) and prefixed with .ca-root so nothing leaks to other pages.
export const CA_CSS = `
.ca-root{--bg:#eef2f0;--card:#fff;--ln:#e6ebe8;--ln2:#f0f3f1;--tx:#18221d;--mu:#76807b;--g:#1f5a3d;--gl:#e6f0ea;--up:#1f8a4c;--dn:#c0392b;--am:#b7791f;font-family:'Inter',sans-serif;background:var(--bg);color:var(--tx);font-size:13px;-webkit-font-smoothing:antialiased;font-variant-numeric:tabular-nums;min-height:100%}
.ca-root *,.ca-root *::before,.ca-root *::after{box-sizing:border-box}
.ca-root h1,.ca-root h2,.ca-root h3,.ca-root p,.ca-root ul{margin:0;padding:0}
.ca-root ul{list-style:none}
.ca-root a{text-decoration:none;color:inherit}
.ca-root table{width:100%;border-collapse:collapse}
.ca-root td{padding:11px 9px;border-bottom:1px solid var(--ln2);font-size:13px;vertical-align:middle}
.ca-root td b,.ca-root td{white-space:nowrap}
.ca-root ::-webkit-scrollbar{width:4px;height:4px}.ca-root ::-webkit-scrollbar-thumb{background:#d5e0d9;border-radius:10px}
.ca-root .ch{height:36px;border:1px solid var(--ln);border-radius:11px;padding:0 12px;font-size:12.5px;font-weight:500;background:#fff;display:flex;gap:7px;align-items:center;position:relative}
.ca-root .wrap{padding:12px var(--gut,24px) 40px;display:flex;flex-direction:column;gap:16px}
.ca-root .card{background:#fff;border:1px solid #e3e9e5;border-radius:18px;padding:var(--card-pad,20px 22px);box-shadow:0 1px 2px rgba(15,42,29,.03),0 8px 24px rgba(15,42,29,.04)}
.ca-root .ct{display:flex;justify-content:space-between;align-items:center;margin-bottom:14px}
.ca-root .ct h3{font-size:15.5px;font-weight:700;letter-spacing:-.01em}
.ca-root .ct .s{color:var(--mu);font-size:12px;font-weight:500;margin-left:8px}
.ca-root .ct .lk{color:var(--g);font-weight:600;font-size:12.5px}
.ca-root .seg{display:flex;background:#f1f4f2;border-radius:9px;padding:3px}
.ca-root .seg span{padding:4px 10px;border-radius:7px;font-size:11.5px;font-weight:600;color:var(--mu)}
.ca-root .seg .on{background:#fff;color:var(--tx);box-shadow:0 1px 2px rgba(0,0,0,.08)}
.ca-root .r{text-align:right;white-space:nowrap}
.ca-root th.r{text-align:right;white-space:nowrap}
.ca-root .m{color:var(--mu);font-size:12px}
.ca-root .hl{margin-top:2px}
.ca-root .ct .s{white-space:nowrap}
.ca-root .ct h3{white-space:nowrap}
.ca-root .tscroll5::-webkit-scrollbar{display:none}
.ca-root .tscr{max-height:425px;overflow:auto;border-radius:10px}
.ca-root .how9{padding:22px 24px 14px}
.ca-root .h9{display:grid;grid-template-columns:minmax(0,1fr) 340px;gap:28px;align-items:center}
.ca-root .g9{cursor:pointer;border-radius:10px;padding:2px 0}
.ca-root .g9 .bigv{font-size:clamp(34px,2.6vw,42px);margin:4px 0 2px}
.ca-root .k9row{display:flex;margin-top:20px;padding:0 0 4px}
.ca-root .k9{flex:1 1 0;min-width:0;padding:2px 22px 6px;border-left:0;cursor:pointer;display:flex;flex-direction:column;gap:4px;position:relative}
.ca-root .k9:first-child{padding-left:0}
.ca-root .k9+.k9:before{content:"";position:absolute;left:0;top:6px;bottom:6px;width:1px;background:#e4eae6}
.ca-root .k9:hover .k9v b{color:var(--g)}
.ca-root .k9l{font-size:11px;font-weight:700;letter-spacing:.04em;text-transform:uppercase;color:#7b857f;display:flex;align-items:center;white-space:nowrap}
.ca-root .k9v{display:flex;align-items:center;gap:8px}
.ca-root .k9v b{font-size:clamp(17px,1.4vw,20px);font-weight:750;letter-spacing:-.3px;white-space:nowrap}
.ca-root .k9.bad .k9v b{color:var(--dn)}
.ca-root .k9f{display:flex;align-items:center;gap:6px;font-size:11px;color:var(--mu);white-space:nowrap;overflow:hidden}
.ca-root .k9f em{font-style:normal;overflow:hidden;text-overflow:ellipsis}
.ca-root .k9.on .k9l{color:var(--g)}
.ca-root .k9.on:after{content:"";position:absolute;left:22px;width:28px;bottom:-3px;height:2.5px;border-radius:2px;background:var(--g)}
.ca-root .k9.on:first-child:after{left:0}
.ca-root .g9.on .hl{color:var(--g)}
.ca-root .pc9{background:#f7faf8;border-radius:14px;padding:12px 16px}
.ca-root .pc9 .pc6h b{font-size:20px}
@media (max-width:1439px){
.ca-root .h9{grid-template-columns:minmax(0,1fr) 330px}
.ca-root .k9{padding:4px 14px 6px}
}
.ca-root .tabs5{top:64px!important;background:#eef2f0!important;backdrop-filter:none!important;box-shadow:0 -10px 0 #eef2f0}
.ca-root .tabs5{padding-left:var(--gut)!important;padding-right:var(--gut)!important}
.ca-root .tabs5{top:64px}
.ca-root .pc6h{display:flex;justify-content:space-between;align-items:baseline}
.ca-root .pc6h b{font-size:20px}
.ca-root .tabs5{position:sticky;top:69px;z-index:3;background:rgba(238,242,240,.96);backdrop-filter:blur(8px);display:flex;align-items:center;gap:10px;padding:10px clamp(20px,2vw,36px);border-bottom:1px solid var(--ln)}
.ca-root .tscroll5{flex:1;min-width:0;display:flex;gap:6px;overflow-x:auto;scrollbar-width:none;-webkit-mask-image:linear-gradient(90deg,#000 95%,transparent);mask-image:linear-gradient(90deg,#000 95%,transparent)}
.ca-root .tscroll5::-webkit-scrollbar{display:none}
.ca-root .cp{display:flex;align-items:center;gap:7px;height:34px;padding:0 12px;border-radius:999px;background:#fff;border:1px solid #e1e8e4;font-size:12.5px;font-weight:600;color:#3f4944;white-space:nowrap;cursor:pointer}
.ca-root .cp small{font-size:11px;color:#8a948f;font-weight:500}
.ca-root .cp:hover{border-color:#b9d3c3}
.ca-root .cp.on{background:var(--g);border-color:var(--g);color:#fff}
.ca-root .cp.on small{color:#cfe3d7}
.ca-root .tact{display:flex;gap:8px;margin-left:8px;padding:6px 0}
.ca-root .wrap{padding-top:16px!important;gap:16px!important}
.ca-root .tp{position:relative;display:inline-grid;place-items:center;width:14px;height:14px;border-radius:50%;border:1px solid #b9c2bd;color:#8a948f;font-size:9px;font-weight:700;font-style:normal;cursor:help;text-transform:none;letter-spacing:0;vertical-align:1px;margin-left:3px}
.ca-root .tp:hover::after{content:attr(data-tip);position:absolute;left:50%;bottom:calc(100% + 8px);transform:translateX(-50%);width:max-content;max-width:280px;background:#17211c;color:#fff;font-size:12px;font-weight:500;line-height:1.45;padding:8px 11px;border-radius:9px;z-index:40;box-shadow:0 8px 20px rgba(0,0,0,.18);text-align:left;white-space:normal}
.ca-root .qh{display:flex;align-items:baseline;gap:12px;margin:14px 0 -4px}
.ca-root .qh h2{font-size:19px;font-weight:750;letter-spacing:-.02em;color:#17211c}
.ca-root .hl{font-size:10.5px;font-weight:700;letter-spacing:.4px;text-transform:uppercase;color:var(--mu)}
.ca-root .bigv{display:flex;align-items:center;gap:12px;font-size:clamp(34px,2.8vw,44px);font-weight:780;letter-spacing:-1px;margin:6px 0 4px}
.ca-root h3.sm{font-size:13.5px}
.ca-root .ch.sm{height:34px;font-size:12.5px;border-radius:10px;cursor:pointer}
.ca-root .pbtn{position:relative}
.ca-root .pop{display:none;position:absolute;right:0;top:40px;z-index:30;background:#fff;border:1px solid #dfe7e2;border-radius:14px;box-shadow:0 14px 40px rgba(15,42,29,.16);padding:14px;min-width:280px;cursor:default;flex-direction:column;gap:6px}
.ca-root .pbtn.open .pop{display:flex}
.ca-root .pop b{font-size:13px;margin-bottom:4px}
.ca-root .pop a{padding:8px 10px;border-radius:9px;font-size:12.5px;color:var(--tx);cursor:pointer}
.ca-root .pop a:hover{background:#f2f6f3}
.ca-root .pop .m{font-size:11px;margin-top:4px;white-space:normal}
.ca-root .fpm{min-width:340px}
.ca-root .fpm label{display:flex;justify-content:space-between;align-items:center;font-size:12.5px;padding:4px 0}
.ca-root .fsel{border:1px solid var(--ln);border-radius:9px;padding:6px 10px;min-width:170px;font-size:12px;color:#3f4944;background:#fff}
.ca-root .fsel.sm{min-width:0;padding:5px 9px}
.ca-root .fpa{display:flex;justify-content:space-between;align-items:center;margin-top:8px;padding-top:10px;border-top:1px solid var(--ln2)}
.ca-root .btn{background:var(--g);color:#fff;border-radius:9px;padding:7px 16px;font-weight:600;font-size:12.5px}
.ca-root .new{font-style:normal;font-size:10px;background:#e3f2e9;color:var(--up);border-radius:5px;padding:1px 5px;margin-left:4px}
.ca-root .ctl{display:flex;gap:8px;align-items:center;flex-wrap:wrap;justify-content:flex-end}
.ca-root .seg span{cursor:pointer}
.ca-root .fitnote{display:none;position:fixed;right:12px;bottom:12px;z-index:50;background:#17211c;color:#fff;font-size:12px;border-radius:10px;padding:7px 11px;opacity:.85}

.ca-root .card .ct{gap:12px}
.ca-root .card .ct h3,.ca-root .card .ct .s{white-space:normal}
.ca-root .card .ct .s{display:inline}
.ca-root .ust tr.qh{display:none}
.ca-root .ptbl{border:1px solid #e3e9e5;border-radius:12px;max-height:500px}
.ca-root .ust thead th{background:#f1f5f2 !important;color:#2f3a34 !important;font-size:12px !important;font-weight:700 !important;height:40px;padding:0 8px !important;border-bottom:1px solid #d9e2dc !important;box-shadow:0 1px 0 #d9e2dc}
.ca-root .ust thead th:first-child{padding-left:14px !important;border-radius:11px 0 0 0}
.ca-root .ust thead th:last-child{border-radius:0 11px 0 0}
.ca-root .ust tbody td:first-child{padding-left:14px}
.ca-root .ust tr.ttl td{border-top:1px solid #cfdcd4 !important;background:#eef4f0 !important;box-shadow:0 -6px 12px -6px rgba(23,33,28,.14);height:48px}
.ca-root .ust tr.ttl td:first-child{padding-left:14px;border-radius:0 0 0 11px}
.ca-root .ust tr.ttl td:last-child{border-radius:0 0 11px 0}
.ca-root .ust tr.ttl b{font-size:13.5px}
.ca-root .ust tr.ttl td{position:sticky;bottom:0;z-index:2;background:#eef4f0;height:44px;border-top:2px solid #1f5a3d;font-weight:700;color:#17211c;font-size:13px;white-space:nowrap}
.ca-root .ust tr.ttl td:first-child{padding-left:12px;border-radius:0 0 0 10px}
.ca-root .ust tr.ttl td:last-child{border-radius:0 0 10px 0}
.ca-root .ust{table-layout:fixed}
.ca-root .ust{width:100%;border-collapse:separate;border-spacing:0;font-size:12.5px}
.ca-root .ust th{position:sticky;top:0;z-index:2;background:#fff;color:#5d6762;font-size:11.5px;font-weight:650;text-transform:none;letter-spacing:0;padding:8px 8px;border-bottom:1px solid #dfe7e2;white-space:nowrap;text-align:left}
.ca-root .ust th.r{text-align:right}
.ca-root .ust td{padding:0 8px;height:46px;border-bottom:1px solid #f0f3f1;white-space:nowrap;vertical-align:middle}
.ca-root .k9.nc{cursor:default}
.ca-root .k9.nc:hover{background:none}
.ca-root .ptbl{max-height:480px}
.ca-root .seg.mini span{font-size:11px;padding:2px 7px}
.ca-root .xc-sbar i{display:block;height:100%}
@keyframes xcin{from{transform:translateX(24px);opacity:.6}to{transform:none;opacity:1}}
.ca-root .xg-kh{font-size:11px;font-weight:700;color:#8a948f;letter-spacing:.02em;margin:14px 0 -6px 2px}
.ca-root .xg-t td{height:40px;white-space:normal;line-height:1.3}
.ca-root .xg-t th{white-space:normal;line-height:1.25}
.ca-root .xg-t{width:100%;font-size:12.5px}
.ca-root .xg-red{color:#b5483b;font-weight:700}
.ca-root .xg-sg{display:inline-flex;align-items:center;gap:6px}
.ca-root .xg-sg em{font-style:normal;font-size:11px;color:#8a948f}
.ca-root .xl-fp{width:300px}
.ca-root .xg-ins{background:#f4f8f5;border-radius:10px;padding:10px 14px 10px;margin:0 0 12px}
.ca-root .xg-ih{display:block;font-size:11px;font-weight:700;color:#1f5a3d;margin-bottom:4px}
.ca-root .xg-ins ul{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:4px}
.ca-root .xg-ins li{display:flex;gap:9px;align-items:flex-start;font-size:12.5px;line-height:1.45;color:#3f4944}
.ca-root .xg-ins li i{width:7px;height:7px;border-radius:50%;margin-top:6px;flex:none;background:#9aa39e}
.ca-root .xg-ins li.good i{background:#2f7a55}
.ca-root .xg-ins li.bad i{background:#b5483b}
.ca-root .xg-ins li.watch i{background:#5e9a78}
.ca-root .xg-ins b{color:#17211c}
.ca-root .xg-t th{white-space:nowrap !important;overflow:hidden;text-overflow:ellipsis}
.ca-root .xu-mb .xu-mr{display:flex;justify-content:space-between;font-size:12px;color:#3f4944;padding:3px 0}
.ca-root .xu-mb .xu-mr span{display:inline-flex;align-items:center;gap:6px}
.ca-root .xu-mb .xu-mr i{width:9px;height:9px;border-radius:3px;display:inline-block}
.ca-root .xu-mb .xc-sbar{margin:8px 0 6px}
.ca-root .xu-mb .m{display:block;font-size:11px;margin-top:4px;line-height:1.35}
.ca-root .card .xu-mb{margin-bottom:4px}
.ca-root .xu-rp{width:330px;flex-direction:column;gap:6px}
.ca-root .open>.xu-rp{display:flex}
.ca-root .xu-rp span{font-size:12px}
.ca-root .xu-more{font-size:12px;color:#5d6762;padding:10px 2px 0}
.ca-root .xu .ptbl,.ca-root .xu .tscr{max-height:none !important}
.ca-root .xu .card{display:flex;flex-direction:column}
.ca-root .xu .card>svg{margin-top:auto}
.ca-root .xu .xg-ins{background:none;padding:0;margin:0}
.ca-root .xu .xg-ins .xg-ih{display:none}
.ca-root .xu .xg-ins ul{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px}
.ca-root .xu .xg-ins li{background:#f7faf8;border:1px solid #e6ece8;border-left:3px solid var(--tc,#5e9a78);border-radius:12px;padding:12px 14px;font-size:13px;line-height:1.45;align-items:flex-start}
.ca-root .xu .xg-ins li.good{--tc:#2f7a55}
.ca-root .xu .xg-ins li.bad{--tc:#b5483b}
.ca-root .xu .xg-ins li.watch{--tc:#c9826f}
.ca-root .xu .xg-ins li>i{margin-top:6px;background:var(--tc) !important}
.ca-root .xu .xg-ins li:last-child:nth-child(odd){grid-column:1/-1}
.ca-root .xu-hsp{display:flex;align-items:center;gap:12px;margin-top:12px}
.ca-root .xu-sp{width:280px;height:42px;display:block}
.ca-root .xu-hsp span{font-size:11px;color:#8a948f}
.ca-root .xu .k9f em{white-space:nowrap}
@media (max-width:1279px){
.ca-root .xu .xg-ins ul{grid-template-columns:1fr}
}
.ca-root .iv-tools{display:flex;flex-wrap:wrap;align-items:center;gap:10px;margin:0 0 12px}
.ca-root .iv-srch{flex:1;min-width:200px;border:1px solid #e3e9e5;border-radius:9px;padding:6px 10px;font-size:12px;color:#9aa39e}
.ca-root .iv-sub{display:block;font-style:normal;font-size:11px;color:#8a948f;font-weight:400}
.ca-root .xu .xg-t td{white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:0}
.ca-root .xu .xg-t td .iv-sub{overflow:hidden;text-overflow:ellipsis}
.ca-root .xu .iv-tools{margin-bottom:10px}
.ca-root .xu .seg{background:#eef2ef;border:1px solid #e1e7e3;border-radius:10px;padding:3px;gap:2px;height:34px;box-sizing:border-box;align-items:stretch}
.ca-root .xu .seg span{display:inline-flex;align-items:center;gap:6px;padding:0 12px;border-radius:7px;font-size:12.5px;font-weight:500;color:#4f5a55;white-space:nowrap;transition:background .12s,color .12s}
.ca-root .xu .seg span:hover{color:#1f2a25;background:rgba(255,255,255,.6)}
.ca-root .xu .seg .on,.ca-root .xu .seg .on:hover{background:#fff;color:#1f5a3d;font-weight:600;box-shadow:0 1px 2px rgba(20,40,30,.10),0 0 0 1px #d5e3da}
.ca-root .xu .seg span i{width:7px;height:7px;border-radius:50%;flex:none}
.ca-root .xu .seg span em{font-style:normal;font-size:11.5px;color:#8a948f;font-weight:500}
.ca-root .xu .seg .on em{color:#5e9a78}
.ca-root .xu .xg-sg em{font-size:12px;color:#6b756f}
.ca-root .iv-sp{flex:1}
.ca-root .xu .ch.sm{height:34px;box-sizing:border-box;display:inline-flex;align-items:center;border-radius:10px}
.ca-root .iv-bc{display:flex;align-items:center;gap:10px}
.ca-root .iv-bc b{font-size:13px;color:#1f2a25}
.ca-root .iv-ol{margin-left:4px;font-weight:600;color:#1f5a3d;cursor:pointer;text-decoration:none}.ca-root .iv-ol:hover{text-decoration:underline;text-underline-offset:2px}
.ca-root .xu[data-tab^="CA-"] .xg-t td,.ca-root .xu[data-tab^="CA-"] .xg-t th{white-space:normal;overflow:visible;text-overflow:clip;line-height:1.4}
.ca-root .xu[data-tab^="CA-"] .xg-t td{padding-top:8px;padding-bottom:8px}
.ca-root .ca-lt{white-space:normal;word-break:break-word}
.ca-root .ca-sts{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:10px}
.ca-root .ca-st{border:1px solid #e3e9e5;border-radius:12px;padding:12px 14px;display:flex;flex-direction:column;gap:4px;border-top:3px solid #c4dccd}
.ca-root .ca-st.p{border-top-color:#1f5a3d}
.ca-root .ca-st.g{border-top-color:#5e9a78}
.ca-root .ca-st.w{border-top-color:#c9826f}
.ca-root .ca-st.n{border-top-color:#c4cbc7}
.ca-root .ca-st>span{font-size:12px;font-weight:600;color:#3f4944;display:flex;align-items:center;gap:6px}
.ca-root .ca-st>b{font-size:20px}
.ca-root .ca-st>em{font-style:normal;font-size:12px;color:#5d6762;line-height:1.45}
.ca-root .ca-pt{table-layout:fixed;width:100%}
.ca-root .ca-pt th{white-space:normal}
.ca-root .ca-pt td{vertical-align:top;font-size:12.5px}
.ca-root .ca-tr2{cursor:pointer}
.ca-root .ca-tr2:hover td{background:#f7faf8}
.ca-root .ca-tr2.open td{background:#f1f6f3}
.ca-root .ca-pt .ca-b{white-space:normal;height:auto;min-height:20px;padding:2px 7px;line-height:1.3}
.ca-root .xu .ca-pt i.ca-chev{display:inline-block;width:6px;height:6px;border-right:1.5px solid #8a948f;border-bottom:1.5px solid #8a948f;transform:rotate(-45deg);margin:0 9px 2px 1px;transition:transform .12s}
.ca-root .xu .ca-pt .ca-tr2.open i.ca-chev{transform:rotate(45deg)}
.ca-root .ca-acc{display:inline-block;font-size:11px;background:#eef2ef;border-radius:6px;padding:2px 6px;color:#3f4944;word-break:normal;line-height:1.35}
.ca-root .ca-x td{background:#f8fbf9;padding:0!important}
.ca-root .ca-x[hidden]{display:none}
.ca-root .ca-xb{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1.15fr);gap:18px;padding:14px 16px 16px 30px;border-bottom:1px solid #e3e9e5}
.ca-root .ca-xt p{margin:6px 0 0;font-size:12.5px;line-height:1.55;color:#17211c}
.ca-root .ca-xt p.m{color:#6b756f;font-size:12px}
.ca-root .ca-xr{display:flex;flex-direction:column;gap:8px}
.ca-root .ca-xh{display:flex;align-items:center;gap:8px}
.ca-root .ca-xh .ch.sm{height:28px;font-size:11.5px}
.ca-root .ca-xn{font-size:11.5px;color:#3f4944}
.ca-root .ca-pc i{font-style:normal;color:#8a948f;margin-left:3px}
.ca-root .ca-sc{display:inline-block;min-width:58px;text-align:center;border-radius:7px;padding:3px 8px;font-weight:600;font-size:12px}
.ca-root .ca-sc.g{background:#e3f0e7;color:#1f5a3d}
.ca-root .ca-sc.a{background:#f1f3f2;color:#3f4944}
.ca-root .ca-sc.r{background:#f6e0dc;color:#8f2f24}
.ca-root .ca-tis{display:flex;flex-direction:column;gap:22px;padding:4px 0 6px}
.ca-root .ca-ti{display:flex;flex-direction:column;gap:10px}
.ca-root .ca-th{display:flex;align-items:center;gap:10px}
.ca-root .ca-th b{font-size:13.5px}
.ca-root .ca-th em{font-style:normal;font-size:12px;color:#5d6762}
.ca-root .ca-tnote{font-size:12px;color:#3f4944;margin-top:14px}
@media (max-width:1279px){
.ca-root .ca-sts{grid-template-columns:repeat(2,minmax(0,1fr))}
.ca-root .ca-xb{grid-template-columns:1fr}
}
.ca-root .ca-b{display:inline-flex;align-items:center;height:20px;padding:0 7px;border-radius:6px;font-size:10.5px;font-weight:600;background:#eef2ef;color:#5d6762;white-space:nowrap}
.ca-root .ca-b.g{background:#e3f0e7;color:#1f5a3d}
.ca-root .ca-b.m{background:#edf3ef;color:#2f7a55}
.ca-root .ca-b.w{background:#f8ece8;color:#9a4a3c}
.ca-root .ca-b.r{background:#f6e0dc;color:#8f2f24}
.ca-root .ca-b.p{background:#1f5a3d;color:#fff}
.ca-root .ca-b.n{background:#eef2ef;color:#5d6762}
.ca-root .ca-gd{color:#1f5a3d}
.ca-root .ca-hold{color:#9a4a3c;font-weight:600;font-size:12px}
.ca-root .ca-bd{display:inline-flex;width:calc(100% - 40px);height:8px;border-radius:4px;overflow:hidden;background:#eef2ef;vertical-align:middle;margin-right:6px}
.ca-root .ca-bd i{display:block;height:100%}
.ca-root .ca-bd i.g{background:#1f5a3d}
.ca-root .ca-bd i.a{background:#c4dccd}
.ca-root .ca-bd i.r{background:#c9826f}
.ca-root .ca-bd+em{font-style:normal;font-size:11px}
.ca-root .ca-lg{display:inline-block;width:9px;height:9px;border-radius:3px;margin:0 3px 0 8px;vertical-align:-1px}
.ca-root .ca-lg.g{background:#1f5a3d}
.ca-root .ca-lg.a{background:#c4dccd}
.ca-root .ca-lg.r{background:#c9826f}
.ca-root .ca-als{display:flex;flex-direction:column}
.ca-root .ca-al{display:grid;grid-template-columns:78px minmax(0,1fr) minmax(0,.62fr);gap:14px;align-items:center;padding:10px 0;border-bottom:1px solid #eef2ef;font-size:12.5px}
.ca-root .ca-al:last-child{border-bottom:0}
.ca-root .ca-at{color:#17211c}
.ca-root .ca-aa{color:#5d6762;font-size:12px}
.ca-root .ca-aa:before{content:"→ ";color:#9aa39e}
.ca-root .ca-pcs{display:flex;flex-wrap:wrap;gap:4px}
.ca-root .ca-pc{font-size:11px;border:1px solid #e3e9e5;border-radius:7px;padding:2px 7px;color:#3f4944;white-space:nowrap}
.ca-root .ca-pc em{font-style:normal;font-weight:700;color:#2f7a55;margin-right:4px}
.ca-root .ca-lt{font-size:12px;line-height:1.9;color:#17211c}
.ca-root .ca-and{font-weight:700;font-size:10.5px;color:#5d6762;background:#fff;border:1px solid #dde9e1;border-radius:6px;padding:1px 6px;margin:0 3px}
.ca-root .ca-pl{color:#1f5a3d;font-weight:600}
.ca-root .ca-lk{display:flex;flex-direction:column;gap:12px}
.ca-root .ca-lki{display:flex;flex-wrap:wrap;gap:10px;align-items:flex-end}
.ca-root .ca-lki label{display:flex;flex-direction:column;gap:3px;border:1px solid #e3e9e5;border-radius:10px;padding:6px 12px;min-width:110px}
.ca-root .ca-lki span{font-size:11px;color:#6b756f}
.ca-root .ca-lki b{font-size:13px}
.ca-root .ca-lki .btn{height:44px;display:inline-flex;align-items:center}
.ca-root .ca-lkr{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:10px}
.ca-root .ca-lkr>div{background:#f4f7f5;border-radius:10px;padding:10px 12px;display:flex;flex-direction:column;gap:2px}
.ca-root .ca-lkr span{font-size:11px;color:#6b756f}
.ca-root .ca-lkr b{font-size:14px}
.ca-root .ca-lkr em{font-style:normal;font-size:11px;color:#5d6762}
.ca-root .ca-tb{position:relative;height:12px;border-radius:6px;background:#eef2ef}
.ca-root .ca-tb i{position:absolute;top:0;height:100%;border-radius:6px}
.ca-root .ca-tb i.now{left:0;background:#1f5a3d}
.ca-root .ca-tb i.new{background:#8fb8a0;border-radius:0 6px 6px 0}
.ca-root .ca-tb u{position:absolute;top:-4px;width:2px;height:20px;background:#5d6762;text-decoration:none}
.ca-root .ca-tb u em{position:absolute;top:22px;left:-20px;white-space:nowrap;font-style:normal;font-size:10.5px;color:#5d6762}
@media (max-width:1279px){
.ca-root .ca-al{grid-template-columns:70px 1fr}
.ca-root .ca-aa{grid-column:2}
.ca-root .ca-lkr{grid-template-columns:repeat(2,minmax(0,1fr))}
}
/* app overrides: the tab strip sticks to the top of the page scroller (the shell header sits outside it) */
.ca-root .tabs5{top:0!important;margin:0;box-sizing:content-box;min-height:40px;padding:8px var(--gut,24px) 0!important;border-bottom:0!important;box-shadow:inset 0 -1px 0 #e3e9e5!important}
.ca-root button.ch,.ca-root button.cp,.ca-root button.seg-b{font:inherit}
.ca-root .seg span{user-select:none}
.ca-root .ca-state{padding:48px 24px;text-align:center;color:var(--mu);font-size:13px}
.ca-root .ca-state b{display:block;color:var(--tx);font-size:15px;margin-bottom:6px}
.ca-root .ca-stale{background:#fff5e6;border:1px solid #f0d9b0;color:#7a5410;border-radius:12px;padding:9px 14px;font-size:12.5px}
.ca-root .iv-srch input{border:0;outline:0;background:transparent;font:inherit;width:100%;min-width:0;color:var(--tx)}
.ca-root .ca-copied{color:var(--up);font-weight:600;font-size:12px}
.ca-root .ca-lki input,.ca-root .ca-lki select{border:1px solid var(--ln);border-radius:9px;padding:6px 10px;font:inherit;font-size:13px;font-weight:600;background:#fff;color:var(--tx);min-width:0;width:100%}
.ca-root .ca-grp td{background:#f7faf8;font-weight:700;color:#2f3a34;font-size:12px;padding:8px 14px}
.ca-root .tp:focus-visible::after{content:attr(data-tip);position:absolute;left:50%;bottom:calc(100% + 8px);transform:translateX(-50%);width:max-content;max-width:280px;background:#17211c;color:#fff;font-size:12px;font-weight:500;line-height:1.45;padding:8px 11px;border-radius:9px;z-index:40;text-align:left;white-space:normal}

.ca-root .fsel{border:1px solid var(--ln);border-radius:8px;padding:4px 8px;font:inherit;font-size:12.5px;background:#fff;color:var(--tx);max-width:190px}
.ca-root .ca-lki button.btn{border:0;cursor:pointer;font:inherit;font-weight:600}
.ca-root .ca-rb{display:flex;flex-direction:column;gap:8px}
.ca-root .ca-rb+.ca-rb{border-top:1px dashed var(--ln);padding-top:10px}
.ca-root .ca-rn{font-size:11.5px;color:var(--mu);font-family:ui-monospace,Consolas,monospace;margin-left:8px;white-space:normal;word-break:break-all}
.ca-root .ca-x td{white-space:normal}
.ca-root .ca-tr2{cursor:pointer}
.ca-root .ca-tr2:focus-visible{outline:2px solid var(--g);outline-offset:-2px}
.ca-root .ca-mb{display:flex;align-items:flex-end;gap:10px;height:190px;padding:8px 4px 0}
.ca-root .ca-mbc{flex:1 1 0;display:flex;flex-direction:column;align-items:center;justify-content:flex-end;height:100%;gap:4px;min-width:0}
.ca-root .ca-mbc i{display:block;width:70%;max-width:46px;background:#2f7a55;border-radius:6px 6px 2px 2px}
.ca-root .ca-mbc span{font-size:11px;color:#5d6762}
.ca-root .ca-mbc em{font-style:normal;font-size:11px;color:var(--mu)}
.ca-root .xu-hsp{display:flex;align-items:center;gap:8px;margin-top:8px;color:var(--mu);font-size:11.5px}
@media print{.ca-root .tabs5,.ca-root .pbtn{display:none!important}.ca-root .tscr{max-height:none!important;overflow:visible!important}}
.ca-root .xc-sbar{display:flex;height:10px;border-radius:6px;overflow:hidden;background:#eef2ef}
.ca-root .iv-srch{display:flex;align-items:center;gap:6px;max-width:280px}
.ca-root .ca-acc{white-space:normal;word-break:break-word}
.ca-root .xu .xg-t th{white-space:normal!important;overflow:visible;text-overflow:clip;vertical-align:bottom}
.ca-root button.ca-more{margin-top:10px;background:none;color:var(--g);border:1px solid var(--line,#dfe5e2);cursor:pointer;font:inherit;font-size:12.5px;font-weight:600}
.ca-root button.ca-more:hover{background:var(--g2,#eef3f0)}
.ca-root .ca-mbc.part i{opacity:.4}
.ca-root .ca-mbc.part em{white-space:nowrap}
.ca-root .ca-dash{position:relative;cursor:help;color:#8a948f;border-bottom:1px dotted #b9c2bd;outline:none}
.ca-root .ca-dash:hover::after,.ca-root .ca-dash:focus-visible::after{content:attr(data-tip);position:absolute;right:calc(100% + 8px);top:50%;transform:translateY(-50%);width:max-content;max-width:240px;background:#17211c;color:#fff;font-size:12px;font-weight:500;line-height:1.45;padding:7px 10px;border-radius:9px;z-index:40;box-shadow:0 8px 20px rgba(0,0,0,.18);text-align:left;white-space:normal}
.ca-root .ch2.how9{padding:14px 20px 8px}
.ca-root .ch2-top{display:grid;grid-template-columns:minmax(230px,260px) minmax(0,1fr) 410px;gap:20px;align-items:stretch}
.ca-root .ch2-l{display:flex;flex-direction:column;justify-content:center;gap:2px;min-width:0}
.ca-root .ch2-l .bigv{font-size:clamp(34px,2.6vw,42px);font-weight:700;margin:2px 0 2px}
.ca-root .ch2-l .m{font-size:11.5px;line-height:1.45}
.ca-root .ch2-m{display:flex;flex-direction:column;min-width:0;min-height:0}
.ca-root .ch2-mt{font-size:12px;color:#6b7570;margin-bottom:4px}
.ca-root .ch2-mc{position:relative;flex:1 1 auto;min-height:74px}
.ca-root .ch2-mc svg{position:absolute;inset:0;width:100%;height:100%;display:block}
.ca-root .ch2-dot{position:absolute;width:7px;height:7px;margin:-3.5px 0 0 -3.5px;border-radius:50%;background:#1f5a3d;pointer-events:none}
.ca-root .ch2-tip{position:absolute;top:0;transform:translateX(8px);background:#17211c;color:#fff;font-size:11.5px;padding:4px 8px;border-radius:7px;white-space:nowrap;pointer-events:none;z-index:5}
.ca-root .ch2-tip.l{transform:translateX(calc(-100% - 8px))}
.ca-root .ch2-ax{display:flex;justify-content:space-between;font-size:10.5px;color:#8a948f;padding-top:2px}
.ca-root .ch2-r{margin:0;padding:10px 14px}
.ca-root .ch2-r .pc6h b{font-size:17px}
.ca-root .ch2-r .xu-mr{padding:2px 0;font-size:11.5px}
.ca-root .ch2-r .xc-sbar{margin:6px 0 4px}
.ca-root .ch2-lg{display:grid;grid-auto-flow:column;grid-template-rows:repeat(3,auto);grid-template-columns:1fr 1fr;column-gap:16px}
.ca-root .ch2-lg .xu-mr{gap:8px;min-width:0}
.ca-root .ch2-lg .xu-mr span{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.ca-root .ch2-lg .xu-mr b{font-weight:600;flex:none}
.ca-root .ch2-k{margin-top:10px;padding-top:8px;border-top:1px solid #e4eae6}
.ca-root .ch2-k .k9{padding:2px 18px 4px}
.ca-root .ch2-k .k9:first-child{padding-left:0}
.ca-root .ch2-k .k9v b{font-weight:600}
@media (max-width:1279px){.ca-root .ch2-top{grid-template-columns:minmax(180px,210px) minmax(0,1fr) 370px;gap:14px}}
`
