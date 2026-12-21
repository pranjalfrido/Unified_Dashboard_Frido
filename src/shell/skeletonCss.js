// CSS for the one shared desktop loading kit (see Skeleton.jsx). Injected once into <head> on first use.
// Desktop / new layout only: nothing here is rendered on phone or tablet.
// Shimmer is soft; under prefers-reduced-motion the shimmer is switched off completely (static grey blocks).
export const SKELETON_CSS = `
.nsk{display:flex;flex-direction:column;gap:12px;box-sizing:border-box;width:100%}
.nsk-b{display:block;border-radius:8px;background:linear-gradient(90deg,#e2e9e5 0%,#eef2f0 50%,#e2e9e5 100%);background-size:200% 100%;animation:nskShim 1.6s ease-in-out infinite;pointer-events:none}
@keyframes nskShim{0%{background-position:100% 0}100%{background-position:-100% 0}}
.nsk-tiles{display:grid;gap:12px}
.nsk-tile{border:1px solid #e6ebe8;border-radius:12px;background:#fff;padding:14px 16px;display:flex;flex-direction:column;gap:10px;box-sizing:border-box}
.nsk-chart{border:1px solid #e6ebe8;border-radius:12px;background:#fff;padding:14px 16px;box-sizing:border-box;display:flex;flex-direction:column;gap:12px}
.nsk-bars{flex:1;display:flex;align-items:flex-end;gap:8px;min-height:170px}
.nsk-bars .nsk-b{flex:1;max-width:none;border-radius:6px 6px 2px 2px}
.nsk-table{border:1px solid #e6ebe8;border-radius:12px;background:#fff;padding:12px 16px;box-sizing:border-box;display:flex;flex-direction:column;gap:10px}
.nsk-still{font-size:12px;color:#76807b;padding:2px 4px}
.nsk-still-in{text-align:center;padding:4px 0 0}
.nsk-keep{box-sizing:border-box}
.nsk-err{border:1px solid #e6ebe8;border-radius:12px;background:#fff;box-sizing:border-box;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:10px;padding:16px;text-align:center}
.nsk-err b{font-size:13px;font-weight:600;color:#18221d}
.nsk-err span{font-size:12px;color:#76807b}
.nsk-err button{font:600 12px var(--font),system-ui,sans-serif;border:1px solid #1f5a3d;background:#fff;color:#1f5a3d;border-radius:8px;padding:6px 14px;cursor:pointer}
.nsk-err button:hover{background:#f1f6f3}
.nsk-page{display:flex;flex-direction:column;gap:16px;padding:0}
.nsk-veil{position:absolute;inset:0;z-index:20;pointer-events:none;overflow:hidden;background:rgba(246,248,247,.5)}
.nsk-veil-note{position:absolute;top:12px;left:50%;transform:translateX(-50%);background:#fff;border:1px solid #e6ebe8;border-radius:999px;padding:4px 12px;box-shadow:0 1px 4px rgba(0,0,0,.08)}
.nsk-veil::after{content:"";position:absolute;inset:0;background:linear-gradient(100deg,transparent 30%,rgba(255,255,255,.7) 50%,transparent 70%);background-size:250% 100%;animation:nskSweep 1.6s ease-in-out infinite}
@keyframes nskSweep{0%{background-position:150% 0}100%{background-position:-50% 0}}
/* Phone / tablet placeholders (variant "m", < 1024 px): same blocks and shimmer, mobile palette and radii (card 18, tile 12). */
.nsk-m .nsk-b{background:linear-gradient(90deg,#e6e2d8 0%,#f1eee8 50%,#e6e2d8 100%);background-size:200% 100%}
.nsk-m.nsk-tiles{gap:8px}
.nsk-m .nsk-tile{border:1px solid rgba(31,90,61,.08);border-radius:12px;background:#f4f2ed;padding:8px;gap:6px}
.nsk-m.nsk-chart,.nsk-m.nsk-table,.nsk-m.nsk-list,.nsk-m.nsk-hero{border:1px solid #eeebe4;border-radius:18px;background:#fff;padding:14px;box-sizing:border-box;gap:10px}
.nsk-m .nsk-bars{gap:6px;min-height:100px}
.nsk-m .nsk-bars .nsk-b{max-width:none;border-radius:4px 4px 2px 2px}
.nsk-m .nsk-row{display:flex;flex-direction:column;justify-content:center;gap:6px;height:52px;border-top:1px solid #eeebe4;box-sizing:border-box;padding-top:2px}
.nsk-m .nsk-row:first-of-type{border-top:0}
.nsk-m .nsk-row-l{display:flex;justify-content:space-between;gap:12px}
.nsk-m.nsk-pills{flex-direction:row;gap:8px;overflow:hidden;border:0;background:transparent;padding:0}
.nsk-m.nsk-pills .nsk-b{border-radius:999px;flex:0 0 auto}
.nsk-m.nsk-hero .nsk-hero-v{margin:4px 0 2px}
.nsk-m-grid{display:grid;gap:8px}
.nsk-m.nsk-hero .nsk-tile{background:#f7f5f0}
.nsk-m-flat .nsk-m{border:0;background:transparent;padding:6px 0}
.nsk-err.nsk-m-flat{border:0;background:transparent}
.nsk-m-page{display:flex;flex-direction:column;gap:12px;padding:0;box-sizing:border-box;width:100%}
.nsk-m-err{border:1px solid #eeebe4;border-radius:18px;background:#fff}
.nsk-m-err b{color:#1c2420}.nsk-m-err span{color:#7b847f}
.nsk-m-err button{border-color:#1f5a3d;color:#1f5a3d;min-height:44px;padding:0 18px;border-radius:12px;font-size:13px}
.nsk-m-still{font-size:12px;color:#7b847f;padding:2px 4px}
.nsk-mveil{position:absolute;left:0;right:0;bottom:0;z-index:20;pointer-events:none;overflow:hidden;background:rgba(244,242,237,.35)}
.nsk-mveil::after{content:"";position:absolute;inset:0;background:linear-gradient(100deg,transparent 30%,rgba(255,255,255,.65) 50%,transparent 70%);background-size:250% 100%;animation:nskSweep 1.6s ease-in-out infinite}
.nsk-mveil-note{position:absolute;top:12px;left:50%;transform:translateX(-50%);background:#fff;border:1px solid #eeebe4;border-radius:999px;padding:4px 12px;box-shadow:0 1px 4px rgba(0,0,0,.08);z-index:1}
@media (prefers-reduced-motion:reduce){.nsk-b{animation:none}.nsk-veil::after{animation:none;display:none}.nsk-mveil::after{animation:none;display:none}}
`

let injected = false
export function ensureSkeletonCss() {
  if (injected || typeof document === 'undefined') return
  injected = true
  const s = document.createElement('style')
  s.setAttribute('data-nsk', '')
  s.textContent = SKELETON_CSS
  document.head.appendChild(s)
}
