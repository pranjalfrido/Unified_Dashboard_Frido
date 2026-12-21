// Product Cost Analysis, new desktop layout (docs/responsive/PC_INTERACTIONS.md). Every class is prefixed xc- so nothing clashes with the
// Sales / P&L / Ads styles. The part from the SKU cost explorer down is today's components; `.xc-body` restyles them to the dashboard
// theme (cards, framed table, list rows, colours, spacing) without touching their numbers.
export const PC_V2_CSS = `
.xc-root{display:flex;flex-direction:column;height:100%;min-width:0;background:#eef2f0;color:#18221d;font-variant-numeric:tabular-nums}
.xc-strip-r{display:flex;align-items:center;gap:10px}
.xc-search{display:flex;align-items:center;gap:7px;height:34px;padding:0 12px;border:1px solid #e1e8e4;border-radius:999px;background:#fff;color:#76807b}
.xc-search input{border:0;outline:0;background:transparent;font:600 13px var(--font);color:#18221d;width:150px}
.xc-search input::placeholder{color:#76807b;font-weight:500}
.xc-pop{position:absolute;right:0;top:40px;width:300px;background:#fff;border:1px solid #e3e9e5;border-radius:14px;box-shadow:0 10px 28px rgba(24,34,29,.14);padding:14px;z-index:70;display:grid;gap:10px}
.xc-pop b{font-size:13.5px}.xc-pop .xc-mu{font-size:11.5px;color:#76807b;line-height:1.45}
.xc-pop button.xc-lk{border:0;background:none;color:#1f5a3d;font:600 12.5px var(--font);cursor:pointer;padding:0;justify-self:start}
.xc-body{flex:1;min-height:0;overflow:auto;padding:12px var(--gut,24px) 40px;display:flex;flex-direction:column;gap:16px;box-sizing:border-box;background:#eef2f0}
.xc-body>*{flex:none}
.xc-card{background:#fff;border:1px solid #e3e9e5;border-radius:18px;padding:var(--card-pad,22px 24px);box-shadow:0 1px 2px rgba(15,42,29,.03),0 8px 24px rgba(15,42,29,.04);min-width:0}
.xc-hero{display:grid;grid-template-columns:minmax(0,1fr) clamp(300px,26vw,420px);gap:20px;align-items:start}
.xc-eye{font-size:10.5px;font-weight:700;color:#76807b;letter-spacing:.5px;text-transform:uppercase;display:flex;align-items:center;gap:6px}
.xc-big{font-size:clamp(34px,3.4vw,48px);font-weight:700;letter-spacing:-.03em;line-height:1.05;margin-top:8px;display:flex;align-items:center;gap:12px;flex-wrap:wrap}
.xc-ctx{font-size:12.5px;color:#76807b;margin-top:8px;line-height:1.5}
.xc-chip{font-size:12px;font-weight:700;border-radius:7px;padding:3px 8px;white-space:nowrap}
.xc-chip.bad{background:#fbe5e2;color:#c0392b}.xc-chip.good{background:#e3f2e9;color:#1f8a4c}.xc-chip.nu{background:#eef0ef;color:#5d6762}
.xc-box{background:#f4f7f5;border-radius:14px;padding:16px 18px;min-width:0}
.xc-box .xc-bt{display:flex;justify-content:space-between;align-items:baseline;gap:10px}
.xc-box .xc-tot{font-size:22px;font-weight:700;letter-spacing:-.02em;white-space:nowrap}
.xc-sbar{display:flex;height:10px;border-radius:6px;overflow:hidden;margin:12px 0 10px;background:#e6ebe8}
.xc-sleg{display:flex;flex-wrap:wrap;gap:6px 16px;font-size:12px;color:#5d6762}
.xc-sleg b{color:#18221d;font-weight:600;margin-left:4px}.xc-sw{display:inline-block;width:9px;height:9px;border-radius:3px;margin-right:6px}
.xc-kpis{display:grid;grid-template-columns:repeat(5,minmax(0,1fr));margin-top:22px;border-top:1px solid #f0f3f1;padding-top:18px}
.xc-kpi{padding:0 18px;border-left:1px solid #e6ebe8;min-width:0;cursor:default;background:none;border-top:0;border-right:0;border-bottom:0;text-align:left;font-family:inherit;color:inherit}
.xc-kpi:first-child{padding-left:0;border-left:0}
.xc-kpi[role=button]{cursor:pointer;border-radius:10px}.xc-kpi[role=button]:hover{background:#f6f9f7}
.xc-kpi.sel{background:linear-gradient(160deg,#dcebe2,#f2f8f4);box-shadow:inset 0 3px 0 #1f5a3d;border-radius:10px;padding-top:6px}
.xc-kv{font-size:clamp(20px,1.9vw,26px);font-weight:700;letter-spacing:-.02em;margin-top:6px;white-space:nowrap}
.xc-kf{display:flex;gap:6px;align-items:center;font-size:11.5px;color:#76807b;margin-top:6px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;min-width:0}
.xc-chcap{font-size:12px;color:#76807b;margin:20px 0 6px}.xc-chcap b{color:#18221d}
.xc-chart{max-width:100%;height:auto;display:block}
.xc-rev{display:flex;align-items:center;gap:16px;flex-wrap:wrap;padding:14px 20px}
.xc-status{font-size:11.5px;color:#76807b;line-height:1.6;padding:4px 2px}
.xc-hl{display:flex;align-items:center;gap:10px}
.xc-prev{font-size:11.5px;font-weight:600;color:#7a5a12;background:#fbf4e4;border-radius:999px;padding:4px 10px;cursor:pointer;border:0;display:inline-flex;align-items:center;gap:6px;white-space:nowrap}
.xc-prev i{width:6px;height:6px;border-radius:50%;background:#b8862b;display:inline-block}
.xc-skel{border-radius:10px;background:linear-gradient(90deg,#edf1ef,#f6f9f7,#edf1ef);background-size:200% 100%;animation:xcsk 1.3s ease-in-out infinite}
@keyframes xcsk{to{background-position:-200% 0}}
.xc-err{display:flex;flex-direction:column;gap:10px;align-items:flex-start}
.xc-err button{border:1px solid #d6e3db;background:#fff;border-radius:999px;height:34px;padding:0 16px;font:600 13px var(--font);color:#1f5a3d;cursor:pointer}
.xc-inh{max-width:640px;margin:40px auto;text-align:center}
.xc-inh h2{margin:0 0 8px;font-size:20px;font-weight:700}
.xc-inh .xc-blocks{display:grid;grid-template-columns:repeat(2,1fr);gap:10px;margin-top:16px;text-align:left}
.xc-inh .xc-blocks div{border:1px solid #e6ebe8;border-radius:12px;padding:12px 14px;font-size:13px;font-weight:600}
.xc-inh .xc-blocks span{display:block;font-size:11.5px;font-weight:500;color:#76807b;margin-top:3px}
/* today's components, restyled to the dashboard theme (numbers and wording unchanged) */
.xc-body>div>section,.xc-body>section,.xc-body .pc-row2>section{border-radius:18px!important;border:1px solid #e3e9e5!important;box-shadow:0 1px 2px rgba(15,42,29,.03),0 8px 24px rgba(15,42,29,.04)!important;padding:var(--card-pad,22px 24px)!important}
.xc-body section h2{font-size:15.5px!important;letter-spacing:-.01em}
.xc-body [role=group]{background:#f1f4f2!important;border-radius:9px!important}
.xc-body .pc-skus-box{border-color:#e6ebe8!important;border-radius:12px!important}
.xc-body .pc-skus-box th,.xc-body .pc-skus-box [role=columnheader]{background:#f6f9f7!important}
.xc-body .pc-skurow:hover{background:#f6f9f7!important}
.xc-body .pc-attention button{border-top-color:#f0f3f1!important}
.xc-body .pc-list>*{border-color:#f0f3f1!important}
/* sweep: in a pair of cards the footer link sits at the bottom of the shorter card, and the Needs attention rows share the card height */
@media (min-width:1024px){.xc-body section>div[style*="flex: 1 1 0"]>button:last-child{margin-top:auto!important}.xc-body .pc-row2 .pc-attention{flex:1 1 auto;justify-content:space-between}.xc-body .pc-row2 .pc-attention>button{flex:1 1 auto}.xc-body .pc-row2 .pc-list{flex:1 1 auto;display:flex;flex-direction:column}.xc-body .pc-row2 .pc-list>*{flex:1 1 auto}}
@media (max-width:1099px){.xc-hero{grid-template-columns:minmax(0,1fr)}}
@media (max-width:1279px){.xc-kpis{grid-template-columns:repeat(3,minmax(0,1fr));row-gap:16px}.xc-kpi:nth-child(4){padding-left:0;border-left:0}}

/* round 3 D3: compact headline (desktop only): delta beside the number, tighter spacing */
@media (min-width:1024px){
.xc-card[aria-label=Headline] .xc-hero{gap:16px}
.xc-card[aria-label=Headline] .xc-big{font-size:clamp(30px,3vw,40px);margin-top:4px}
.xc-card[aria-label=Headline] .xc-ctx{margin-top:4px}
.xc-card[aria-label=Headline] .xc-box{padding:12px 16px}
.xc-card[aria-label=Headline] .xc-sbar{margin:8px 0 6px}
.xc-card[aria-label=Headline] .xc-kpis{margin-top:12px;padding-top:12px}
.xc-card[aria-label=Headline] .xc-kvr{display:flex;align-items:center;gap:8px;margin-top:4px;min-width:0}
.xc-card[aria-label=Headline] .xc-kvr .xc-kv{margin-top:0}
.xc-card[aria-label=Headline] .xc-kf{margin-top:3px}
.xc-card[aria-label=Headline] .xc-chcap{margin:10px 0 2px}
.xc-card[aria-label=Headline] .xc-chart{max-height:200px}
}
`
