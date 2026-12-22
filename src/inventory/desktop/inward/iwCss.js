// Inward-only styles for the new Inventory desktop layout (the shared base is IV_CSS). Every class starts with iv-in-.
export const IW_CSS = `
.iv-in-t{table-layout:fixed}
.iv-in-t th{padding:0 8px;overflow:hidden;text-overflow:ellipsis}
.iv-in-t th button{all:unset;cursor:pointer;display:block;width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font:inherit;color:inherit}
.iv-in-t th.r button{text-align:right}.iv-in-t th button.on{color:var(--g)}
.iv-in-t th button:focus-visible{outline:2px solid var(--g);outline-offset:2px;border-radius:4px}
.iv-in-t td{padding:0 8px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.iv-in-t tr.clk{cursor:pointer}.iv-in-t tr.clk:hover td{background:#f7faf8}.iv-in-t tr.clk:focus-visible{outline:2px solid var(--g);outline-offset:-2px}
.iv-in-t td.mu{color:var(--mu)}.iv-in-t td b{font-weight:700}.iv-in-t td em{font-style:normal;color:var(--mu);font-size:11.5px;margin-left:4px}
.iv-in-t td.red b,.iv-in-t td.red{color:var(--bad)}.iv-in-t td.warn{color:#8f2f24}
.iv-in-sku{font-weight:700;letter-spacing:-.1px}
.iv-in-bar{display:inline-flex;align-items:center;gap:8px;width:100%;justify-content:flex-end}.iv-in-bar i{display:block;height:7px;border-radius:4px;background:var(--g3);flex:none;max-width:50%}
.iv-in-empty{text-align:center;color:var(--mu);height:56px!important}
.iv-in-tw{overflow:hidden;border-radius:12px}.iv-in-tw .iv-tbl{border-radius:12px}
.iv-in-tw.sc{overflow:auto;max-height:520px;border:1px solid #e3e9e5}.iv-in-tw.sc .iv-tbl{border:0;border-radius:0}
.iv-in-tw.sc th{position:sticky;top:0;z-index:2}.iv-in-tw.sc tr.tot td{position:sticky;bottom:0;z-index:1}
.iv-in-more{margin-top:10px;font-size:12px;color:var(--mu)}
.iv-in-sr{all:unset;box-sizing:border-box;display:flex;justify-content:space-between;align-items:center;gap:8px;font-size:12.5px;padding:4px 6px;margin:0 -6px;border-radius:8px;cursor:pointer}
.iv-in-sr>span{display:inline-flex;align-items:center;gap:7px;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.iv-in-sr>span i{width:9px;height:9px;border-radius:3px;flex:none}
.iv-in-sr:hover{background:#eaf2ed}.iv-in-sr.on{background:#fff;box-shadow:inset 0 0 0 1.5px var(--g)}.iv-in-sr:focus-visible{outline:2px solid var(--g);outline-offset:1px}
.iv-in-sr b{font-weight:700}.iv-in-sr b em{font-style:normal;font-weight:500;color:var(--mu);margin-right:8px}
.iv-in-fc{background:var(--g);color:#fff;border-radius:10px;font-size:10.5px;font-weight:700;padding:1px 6px;min-width:16px;text-align:center}
.iv-in-fp{min-width:280px;right:0;left:auto;gap:10px;padding:14px;max-height:calc(100vh - 140px);overflow:auto}
.iv-in-chips{display:flex;flex-wrap:wrap;gap:6px;align-items:center;font-size:12px;color:var(--mu)}
.iv-in-chips button{border:1px solid var(--g3);background:#e9f3ed;color:var(--tx);border-radius:999px;font:600 12px/1 inherit;font-family:inherit;height:26px;padding:0 12px;cursor:pointer}
.iv-in-chips button.clr{border-color:#dfe7e2;background:#fff;color:var(--bad)}
.iv-in-tip{background:#fff;border:1px solid #e3e9e5;border-radius:10px;padding:8px 12px;font-size:12px;box-shadow:0 4px 14px rgba(0,0,0,.08);min-width:190px;display:flex;flex-direction:column;gap:3px}
.iv-in-tip>div{display:flex;justify-content:space-between;gap:14px;color:#3f4944}.iv-in-tip>div b{color:var(--tx)}
.iv-in-tip .by{border-top:1px solid #eef2f0;margin-top:4px;padding-top:4px}.iv-in-tip .by em{font-style:normal;color:var(--mu);font-size:11px}
.iv-in-tip .by i{width:8px;height:8px;border-radius:2px;display:inline-block;margin-right:6px}
.iv-in-search{height:34px;border:1px solid #dfe7e2;border-radius:10px;padding:0 12px;font:500 12.5px/1 inherit;font-family:inherit;background:#fff;width:236px}
.iv-in-search:focus{outline:2px solid var(--g);outline-offset:1px}
.iv-in-act{display:flex;gap:8px;align-items:center;justify-content:flex-end;flex-wrap:wrap}
.iv-in-hl{cursor:pointer;border-radius:12px;text-align:left;background:transparent;border:0;font:inherit;color:inherit;padding:0;display:block;width:100%}
.iv-in-hl:focus-visible{outline:2px solid var(--g);outline-offset:4px}
.iv-in-act-slot{display:flex;gap:8px;align-items:center}
.iv-in-active{background:#e3f2e9;color:#1f5a3d;border-radius:999px;font-size:11px;font-weight:700;padding:2px 8px}
.iv-in-foot{font-size:12px;color:var(--mu);margin-top:2px}
.iv-in-dq{display:flex;flex-wrap:wrap;gap:4px 18px;font-size:12.5px;color:#3f4944;margin-bottom:6px}
.iv-in-dqh{display:flex;align-items:center;justify-content:space-between;gap:10px;margin:14px 0 8px}.iv-in-dqh b{font-size:13px}
`
