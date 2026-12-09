import { useEffect, useMemo, useRef, useState } from 'react'
import { C } from '../utils.js'
import { loadDataFile } from '../dataCache.js'
import { useIsMobile } from '../responsive/useBreakpoint.js'
import targets from './weeklyReviewTargets.json'
import { buildModel, weekList, rangeLabel, shortRange, inr, pctStr, numStr, chipOf } from './weeklyReviewLib.js'

// Weekly review (Overview > Weekly review). Reads public/weekly-review.json (built daily by weekly-review.yml) and, for the
// month target card only, the month-to-date gross in sales-data.json. No /api call. A value that is null is left out
// quietly; the reasons are listed in "Data status" at the bottom.

const SECTIONS = [['sales', 'Sales & profit'], ['mkt', 'Marketing & customers'], ['supply', 'Supply'], ['ful', 'Fulfilment'], ['log', 'Logistics'], ['data', 'Data status']]
const EM = { on: 'On track', watch: 'Watch', off: 'Off track' }

const CSS = `
.wr{--wr-card:var(--card,#fff);--wr-ln:var(--b1,#E2E9E6);--wr-tx:var(--t1,#16211D);--wr-mu:var(--t3,#72847E);--wr-t2:var(--t2,#42544E);--wr-g:var(--acc,#1F6F5C);--wr-gl:var(--acl,#E6F2EE);--wr-soft:#faf9f6;
 --wr-good:#2e7d4f;--wr-goodbg:#e3f2e8;--wr-warn:#c27c0e;--wr-warnbg:#fcefd6;--wr-bad:#c0392b;--wr-badbg:#fadcd8;--wr-neu:#5f6662;--wr-neubg:#efede8;
 max-width:1360px;margin:0 auto;color:var(--wr-tx);font-family:var(--font);font-size:13px;-webkit-font-smoothing:antialiased;padding-bottom:36px}
.wr *{box-sizing:border-box}
.wr-card{background:var(--wr-card);border:1px solid var(--wr-ln);border-radius:18px;padding:20px;min-width:0}
.wr-grid{display:grid;gap:16px;margin-bottom:16px}
.wr-ct{display:flex;justify-content:space-between;align-items:baseline;gap:8px;margin-bottom:14px}
.wr-ct h3{font-size:15px;font-weight:700;margin:0}.wr-ct .s{color:var(--wr-mu);font-size:12px;margin-left:8px;font-weight:500}
.wr-scroll{overflow-x:auto;max-width:100%}.wr-sku{font-size:10.5px;color:var(--wr-mu);font-weight:500;margin-top:1px}
/* header */
.wr-head{display:flex;justify-content:space-between;align-items:center;gap:10px;margin-bottom:14px;flex-wrap:wrap}
.wr-wk{display:flex;align-items:center;gap:12px;flex-wrap:wrap;position:relative}
.wr-wkb{display:flex;align-items:center;gap:6px;background:var(--wr-card);border:1px solid var(--wr-ln);border-radius:12px;padding:4px 6px;font-weight:700;font-size:15px}
.wr-wkb button.ar{border:0;background:transparent;color:var(--wr-mu);font-size:18px;line-height:1;width:28px;height:28px;border-radius:8px;cursor:pointer;font-family:inherit}
.wr-wkb button.ar:disabled{opacity:.3;cursor:default}.wr-wkb button.ar:not(:disabled):hover{background:var(--wr-gl)}
.wr-wkb button.lbl{border:0;background:transparent;font:inherit;color:inherit;cursor:pointer;padding:2px 6px;white-space:nowrap}
.wr-menu{position:absolute;top:44px;left:0;background:var(--wr-card);border:1px solid var(--wr-ln);border-radius:12px;box-shadow:0 12px 30px rgba(0,0,0,.14);padding:6px;z-index:30;max-height:340px;overflow:auto;min-width:230px}
.wr-menu button{display:block;width:100%;text-align:left;border:0;background:transparent;padding:8px 10px;border-radius:8px;font:inherit;cursor:pointer;color:var(--wr-tx)}
.wr-menu button:hover,.wr-menu button.on{background:var(--wr-gl);font-weight:700}
.wr-fresh{border-radius:999px;padding:5px 11px;font-size:11.5px;font-weight:600;background:var(--wr-goodbg);color:var(--wr-good);white-space:nowrap}
.wr-fresh.warn{background:var(--wr-warnbg);color:var(--wr-warn)}
.wr-snav{display:flex;gap:6px;margin:0 -2px 16px;padding:8px 2px;position:sticky;top:-16px;z-index:20;background:var(--bg,#EDF1EF);flex-wrap:wrap;align-items:center}
.wr-snav .jl{color:var(--wr-mu);font-weight:600;padding:6px 4px}
.wr-snav button{background:var(--wr-card);border:1px solid var(--wr-ln);border-radius:999px;padding:6px 12px;font:600 12px var(--font);color:var(--wr-t2);display:flex;align-items:center;gap:6px;cursor:pointer}
.wr-snav button:hover{border-color:var(--wr-g);color:var(--wr-tx)}
.wr-dot{width:8px;height:8px;border-radius:50%;display:inline-block;flex:none}
.d-on{background:var(--wr-good)}.d-watch{background:var(--wr-warn)}.d-off{background:var(--wr-bad)}.d-none{background:#c4c9c6}
/* hero */
.wr-hero{display:grid;grid-template-columns:1.75fr 1fr;gap:16px;margin-bottom:16px}
.wr-hero.solo{grid-template-columns:1fr}
.wr-hb{background:linear-gradient(135deg,var(--acm,#175A4A) 0%,var(--acc,#1F6F5C) 100%);color:#fff;border:0;padding:24px 26px;display:grid;grid-template-columns:1.25fr 1fr;gap:26px;align-items:center}
.wr-hb.nostat{grid-template-columns:1fr}
.wr-hb .k{font-size:11px;letter-spacing:.6px;font-weight:700;opacity:.8;text-transform:uppercase}
.wr-hb .big{font-size:46px;font-weight:700;letter-spacing:-1px;margin-top:4px;line-height:1.1;white-space:nowrap}
.wr-hb .wow{display:inline-block;margin-top:8px;font-size:13px;font-weight:700;background:rgba(255,255,255,.16);border-radius:999px;padding:4px 11px}
.wr-hb p{font-size:14px;line-height:1.6;margin:12px 0 0;opacity:.96;max-width:620px}.wr-hb p b{color:#fff}
.wr-hstat{display:grid;grid-template-columns:1fr 1fr;gap:10px}
.wr-hs{background:rgba(255,255,255,.1);border:1px solid rgba(255,255,255,.14);border-radius:14px;padding:11px 13px;min-width:0}
.wr-hs .a{font-size:10.5px;letter-spacing:.5px;font-weight:700;opacity:.75;text-transform:uppercase;white-space:nowrap}
.wr-hs .b{font-size:19px;font-weight:700;margin-top:3px;display:flex;align-items:baseline;gap:6px;white-space:nowrap;flex-wrap:wrap}
.wr-hs .c{font-size:11px;opacity:.8;margin-top:2px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.wr-hs .up{font-size:11px;font-weight:700;color:#bfe6cd}.wr-hs .dn{font-size:11px;font-weight:700;color:#ffc9c2}
.wr-tc{display:flex;flex-direction:column;justify-content:space-between;gap:10px}
.wr-tbig{font-size:30px;font-weight:700;letter-spacing:-.5px;white-space:nowrap}.wr-tbig span{font-size:14px;color:var(--wr-mu);font-weight:500;margin-left:6px;letter-spacing:0}
.wr-tbar{height:12px;background:var(--wr-neubg);border-radius:8px;position:relative;margin:16px 0 8px}
.wr-tbar i{position:absolute;left:0;top:0;bottom:0;border-radius:8px;background:var(--wr-g)}
.wr-tbar u{position:absolute;top:-5px;bottom:-5px;width:2px;background:var(--wr-tx)}
.wr-tleg{display:flex;justify-content:space-between;gap:8px;font-size:11px;color:var(--wr-mu);flex-wrap:wrap}
.wr-tline{display:flex;align-items:center;gap:10px;padding:10px 0;border-top:1px solid #f1efea;font-size:13px}
.wr-tline b{font-size:15px}.wr-ico{width:28px;height:28px;border-radius:9px;display:grid;place-items:center;font-size:13px;flex:none}
.wr-how{font-size:11px;color:var(--wr-mu);background:var(--wr-soft);border-radius:10px;padding:8px 10px;margin-top:6px}
/* tiles */
.wr-sc{display:grid;grid-template-columns:repeat(7,minmax(0,1fr));gap:10px;margin-bottom:12px}
.wr-t{background:var(--wr-card);border:1px solid var(--wr-ln);border-radius:16px;padding:13px;display:flex;flex-direction:column;min-width:0;cursor:pointer;text-align:left;font-family:inherit;color:inherit;transition:box-shadow .15s}
.wr-t:hover{box-shadow:0 4px 14px rgba(0,0,0,.07)}
.wr-th{display:flex;justify-content:space-between;align-items:center;gap:4px;font-size:10.5px;font-weight:700;letter-spacing:.5px;color:var(--wr-mu);text-transform:uppercase;min-height:20px}
.wr-th em{font-style:normal;white-space:nowrap;font-size:9.5px;letter-spacing:.3px;padding:2px 7px;border-radius:999px;text-transform:none;font-weight:700}
.e-on{background:var(--wr-goodbg);color:var(--wr-good)}.e-watch{background:var(--wr-warnbg);color:var(--wr-warn)}.e-off{background:var(--wr-badbg);color:var(--wr-bad)}
.wr-tv{font-size:23px;font-weight:700;letter-spacing:-.4px;margin:9px 0 1px;white-space:nowrap}.wr-tv small{font-size:11.5px;font-weight:600;color:var(--wr-mu);margin-left:4px;letter-spacing:0}
.wr-tctx{font-size:10.5px;color:var(--wr-mu);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;margin-bottom:11px;min-height:14px}
.wr-blt{height:6px;background:var(--wr-neubg);border-radius:6px;position:relative;margin:7px 0 5px}
.wr-blt.sm{height:5px;margin:0 0 9px}
.wr-blf{position:absolute;left:0;top:0;bottom:0;border-radius:6px}
.wr-blm{position:absolute;top:-4px;bottom:-4px;width:2px;background:var(--wr-tx);border-radius:2px}
.f-on{background:var(--wr-good)}.f-watch{background:var(--wr-warn)}.f-off{background:var(--wr-bad)}.f-none{background:var(--wr-g)}
.wr-tf{display:flex;justify-content:space-between;align-items:center;gap:4px;font-size:10.5px;color:var(--wr-mu);margin-top:auto;white-space:nowrap}
.wr-dl{font-size:11px;font-weight:700;border-radius:6px;padding:2px 6px;white-space:nowrap}
.wr-dl.good{background:var(--wr-goodbg);color:var(--wr-good)}.wr-dl.warn{background:var(--wr-warnbg);color:var(--wr-warn)}.wr-dl.bad{background:var(--wr-badbg);color:var(--wr-bad)}.wr-dl.neu{background:var(--wr-neubg);color:var(--wr-neu)}
.wr-lost{display:flex;align-items:center;gap:14px;background:#fff6f4;border:1px solid #f3d4cf;border-radius:14px;padding:12px 16px;margin-top:12px;flex-wrap:wrap}
.wr-lost>b{color:var(--wr-bad);font-size:18px;white-space:nowrap}.wr-lost .it{display:flex;gap:6px 18px;color:#5b3b36;font-size:12.5px;flex-wrap:wrap}.wr-lost .it b{color:#5b3b36}
/* sections */
.wr-sec{display:flex;align-items:center;gap:10px;margin:28px 0 12px;scroll-margin-top:60px;flex-wrap:wrap}
.wr-sec h2{font-size:17px;margin:0}.wr-sec .ln{flex:1;height:1px;background:var(--wr-ln);min-width:20px}
.wr-tag{font-size:11px;font-weight:700;border-radius:999px;padding:3px 9px;white-space:nowrap}
.tg-on{background:var(--wr-goodbg);color:var(--wr-good)}.tg-watch{background:var(--wr-warnbg);color:var(--wr-warn)}.tg-off{background:var(--wr-badbg);color:var(--wr-bad)}.tg-none{background:var(--wr-neubg);color:var(--wr-neu)}
.wr-basis{font-size:10.5px;font-weight:700;color:#2f6fb3;background:#e8f0fa;border-radius:6px;padding:2px 7px;letter-spacing:.2px;white-space:nowrap}
.wr-mat{font-size:9.5px;font-weight:700;color:var(--wr-warn);background:var(--wr-warnbg);border-radius:5px;padding:1px 5px;margin-left:6px;vertical-align:1px}
/* channels */
.wr-chr{display:grid;grid-template-columns:150px minmax(60px,1fr) 82px 52px 80px 96px;align-items:center;gap:10px;padding:8px 0;border-bottom:1px solid #f1efea;min-width:560px}
.wr-chn{font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.wr-chb{height:8px;background:#f1efea;border-radius:6px;overflow:hidden}.wr-chb div{height:100%;background:var(--wr-g);border-radius:6px}
.wr-chv{text-align:right;font-weight:700;white-space:nowrap}.wr-chs{text-align:right;color:var(--wr-mu);font-size:12px}.wr-chw,.wr-chm{text-align:right}
.wr-chsep{font-size:10.5px;font-weight:700;color:var(--wr-mu);letter-spacing:.5px;text-transform:uppercase;padding:12px 0 2px;min-width:560px}
.wr-pill{font-size:11px;font-weight:700;border-radius:999px;padding:3px 9px;white-space:nowrap;display:inline-block}
.p-good{background:var(--wr-goodbg);color:var(--wr-good)}.p-warn{background:var(--wr-warnbg);color:var(--wr-warn)}.p-bad{background:var(--wr-badbg);color:var(--wr-bad)}.p-neu{background:var(--wr-neubg);color:#8a908c}.p-blue{background:#e8f0fa;color:#2f6fb3}
.wr-chtot{display:flex;justify-content:space-between;gap:10px;margin-top:12px;background:var(--wr-soft);border-radius:12px;padding:10px 12px;font-size:12.5px;flex-wrap:wrap}
/* kpi cards */
.wr-kt{display:grid;gap:12px}
.wr-kk{background:var(--wr-soft);border:1px solid #efece6;border-radius:14px;padding:13px 14px;min-width:0}
.wr-kk .l{font-size:10.5px;font-weight:700;letter-spacing:.5px;color:var(--wr-mu);text-transform:uppercase;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.wr-kk .v{display:flex;justify-content:space-between;align-items:flex-end;margin-top:6px;gap:8px}
.wr-kk .v b{font-size:21px;letter-spacing:-.3px;white-space:nowrap}
.wr-kk .f{display:flex;gap:6px;margin-top:6px;flex-wrap:wrap;align-items:center}
.wr-kk .x{font-size:11px;color:var(--wr-mu)}
.wr-spk{display:block;flex:none}
/* bullets */
.wr-bl{padding:9px 0;border-bottom:1px solid #f1efea}
.wr-b2{display:grid;grid-template-columns:1fr 1fr;column-gap:28px}
.wr-blh{display:flex;justify-content:space-between;align-items:baseline;gap:8px}.wr-bll{font-size:12.5px;font-weight:500}.wr-blv{font-weight:700;font-size:14px;white-space:nowrap}
.wr-blf2{display:flex;justify-content:space-between;gap:8px;font-size:11px;color:var(--wr-mu);flex-wrap:wrap}
.wr-bsub{font-size:11px;font-weight:700;letter-spacing:.5px;color:var(--wr-mu);text-transform:uppercase;margin:4px 0 2px}
/* tables */
table.wr-at{width:100%;border-collapse:collapse;min-width:520px}
.wr-at th{font-size:10.5px;font-weight:700;color:var(--wr-mu);letter-spacing:.4px;text-transform:uppercase;text-align:right;padding:0 8px 8px;border-bottom:1px solid var(--wr-ln);white-space:nowrap}
.wr-at td{padding:9px 8px;border-bottom:1px solid #f1efea;text-align:right;font-size:12.5px;white-space:nowrap}
.wr-at th:first-child,.wr-at td:first-child{text-align:left}.wr-at td:first-child{font-weight:600}.wr-at .m{color:var(--wr-mu);font-weight:500;font-size:11.5px}
table.wr-ht{width:100%;border-collapse:separate;border-spacing:0 4px;min-width:480px}
.wr-ht th{font-size:10.5px;font-weight:700;color:var(--wr-mu);text-align:center;letter-spacing:.4px;padding:0 4px 4px;text-transform:uppercase;white-space:nowrap}
.wr-ht th:first-child,.wr-ht td:first-child{text-align:left}.wr-ht td{text-align:center;padding:2px 3px;font-size:12.5px;white-space:nowrap}.wr-ht td:first-child{font-weight:600}
.wr-hc{display:inline-block;min-width:64px;border-radius:8px;padding:5px 8px;font-weight:600}
.h-on{background:var(--wr-goodbg);color:var(--wr-good)}.h-watch{background:var(--wr-warnbg);color:var(--wr-warn)}.h-off{background:var(--wr-badbg);color:var(--wr-bad)}.h-none{background:var(--wr-neubg);color:var(--wr-neu)}.h-grey{background:transparent;color:var(--wr-mu)}
.wr-ob{display:inline-block;height:8px;border-radius:5px;background:var(--wr-g);vertical-align:middle;margin-right:8px}
.wr-days{font-weight:700;border-radius:10px;padding:5px 9px;font-size:12px;display:inline-block;min-width:44px;text-align:center}
.d-bad{background:var(--wr-badbg);color:var(--wr-bad)}.d-warn{background:var(--wr-warnbg);color:var(--wr-warn)}
/* data status */
.wr-ds{display:grid;grid-template-columns:repeat(auto-fill,minmax(180px,1fr));gap:10px}
.wr-ds div{background:var(--wr-soft);border-radius:12px;padding:10px 12px;font-size:11.5px;color:var(--wr-mu)}.wr-ds b{display:block;color:var(--wr-tx);font-size:12.5px;margin-bottom:3px}
.wr-note{margin-top:10px;font-size:11.5px;color:var(--wr-mu);line-height:1.5}
.wr-hid{margin:8px 0 0;padding:0;list-style:none;font-size:11.5px;color:var(--wr-mu)}.wr-hid li{padding:5px 0;border-top:1px solid #f1efea}.wr-hid b{color:var(--wr-tx);font-weight:600}
/* phone rows */
.wr-pcol{background:var(--wr-card);border:1px solid var(--wr-ln);border-radius:14px;padding:13px 14px;margin-bottom:8px;display:flex;justify-content:space-between;align-items:center;font-weight:700;width:100%;font:700 13px var(--font);color:var(--wr-tx);cursor:pointer;text-align:left;gap:8px}
.wr-pcol .l{display:flex;align-items:center;gap:8px}.wr-pcol .r{font-weight:500;color:var(--wr-mu);font-size:12px;white-space:nowrap}
.wr-pbody{margin:-2px 0 12px}
.wr-pbody .wr-card{padding:14px}
@media (max-width:1180px){.wr-sc{grid-template-columns:repeat(4,minmax(0,1fr))}.wr-hero{grid-template-columns:1fr}.wr-hb{grid-template-columns:1fr 1fr}}
@media (max-width:768px){
 .wr{font-size:13px}
 .wr-card{padding:14px;border-radius:16px}
 .wr-sc{grid-template-columns:1fr 1fr;gap:8px}
 .wr-t{padding:10px;border-radius:14px}.wr-tv{font-size:18px;margin-top:6px}
 .wr-hero{grid-template-columns:1fr}
 .wr-hb{grid-template-columns:1fr;padding:16px;gap:12px;border-radius:16px}.wr-hb .big{font-size:32px}.wr-hb p{font-size:13px;margin-top:8px}
 .wr-hstat{grid-template-columns:1fr 1fr 1fr;gap:6px}.wr-hs{padding:7px 8px;border-radius:12px}.wr-hs .a{font-size:9px;white-space:normal}.wr-hs .b{font-size:14px}
 .wr-grid,.wr-b2{grid-template-columns:1fr!important}
 .wr-kt.k4{grid-template-columns:1fr 1fr!important}.wr-kt.k3{grid-template-columns:1fr 1fr!important}
 .wr-kk .l{white-space:normal;overflow:visible;text-overflow:clip;line-height:1.25;min-height:26px}.wr-kk .v{flex-wrap:nowrap;min-width:0}.wr-kk .v b{font-size:19px}.wr-kk svg{display:none}
 .wr-chn{white-space:normal;line-height:1.15}
 .wr-lost{padding:10px 12px}.wr-tbig{font-size:26px}
 .wr-wkb{font-size:13px}.wr-snav{display:none}
 .wr-head{margin-bottom:10px}
}`

const cls = s => (s ? s : 'none')

function Spark({ data, color, w = 64, h = 26 }) {
  const pts = (data || []).map((v, i) => [i, v]).filter(p => p[1] != null)
  if (pts.length < 2) return <span style={{ width: w, height: h, display: 'block' }} />
  const n = data.length - 1 || 1
  const ys = pts.map(p => p[1]), lo = Math.min(...ys), hi = Math.max(...ys), span = hi - lo || 1
  const xy = pts.map(([i, v]) => [(i / n) * w, h - 4 - ((v - lo) / span) * (h - 8)])
  const last = xy[xy.length - 1]
  return (
    <svg className="wr-spk" viewBox={`0 0 ${w} ${h}`} width={w} height={h} aria-hidden="true">
      <polyline points={xy.map(p => p.map(x => x.toFixed(1)).join(',')).join(' ')} fill="none" stroke={color} strokeWidth="1.8" strokeLinejoin="round" strokeLinecap="round" />
      <circle cx={last[0]} cy={last[1]} r="2.6" fill={color} />
    </svg>
  )
}
const SPK = { good: '#2e7d4f', bad: '#c0392b', neu: '#8a908c', warn: '#c27c0e' }

function Chip({ c, className = '' }) {
  if (!c) return null
  return <span className={`wr-dl ${c.cls || (c.up ? 'good' : 'bad')} ${className}`}>{c.text}</span>
}

function Kpi({ label, value, kpi, sub, spark = true, strip = false }) {
  if (!kpi || kpi.value == null || value == null) return null
  const chip = chipOf(kpi.delta, kpi.kind, kpi.higher)
  return (
    <div className="wr-kk">
      <div className="l">{label}</div>
      <div className="v"><b>{value}</b>{spark && <Spark data={kpi.spark} color={SPK[chip?.cls || 'neu']} w={strip ? 90 : 64} />}</div>
      <div className="f"><Chip c={chip} />{(sub ?? kpi.sub) && <span className="x">{sub ?? kpi.sub}</span>}</div>
    </div>
  )
}

function Tile({ t, onJump }) {
  const hasBar = t.target > 0 && t.num != null
  const scale = hasBar ? Math.max(t.num, t.target) * 1.15 : 1
  const fill = hasBar ? Math.min(100, (t.num / scale) * 100) : 0
  const marker = hasBar ? Math.min(100, (t.target / scale) * 100) : 0
  return (
    <button type="button" className="wr-t" onClick={() => onJump(t.jump)}>
      <div className="wr-th"><span>{t.label}</span>{t.status && <em className={`e-${t.status}`}>{EM[t.status]}</em>}</div>
      <div className="wr-tv">{t.value}<small>{t.unit}</small></div>
      <div className="wr-tctx">{t.ctx || ' '}</div>
      <div className="wr-blt sm" style={hasBar ? undefined : { background: 'transparent' }}>
        {hasBar && <><div className={`wr-blf f-${cls(t.status)}`} style={{ width: `${fill}%` }} /><div className="wr-blm" style={{ left: `${marker}%` }} /></>}
      </div>
      <div className="wr-tf"><span>{t.tgtLabel || ' '}</span><Chip c={t.chip} /></div>
    </button>
  )
}

function Bullet({ it, fmt = v => pctStr(v), max }) {
  const hasT = it.target != null
  const scale = Math.max(it.value, it.target || 0, max || 0) * 1.15 || 1
  const tgt = hasT ? `target ${it.higher ? '≥' : '≤'} ${it.unit === '#' ? numStr(it.target) : it.target + '%'}` : null
  const note = [tgt, it.note].filter(Boolean).join(' · ')
  return (
    <div className="wr-bl">
      <div className="wr-blh"><span className="wr-bll">{it.label}</span><span className="wr-blv" style={it.status ? { color: `var(--wr-${it.status === 'on' ? 'good' : it.status === 'watch' ? 'warn' : 'bad'})` } : undefined}>{fmt(it.value)}</span></div>
      <div className="wr-blt"><div className={`wr-blf f-${cls(it.status)}`} style={{ width: `${Math.min(100, (it.value / scale) * 100)}%` }} />{hasT && <div className="wr-blm" style={{ left: `${Math.min(100, (it.target / scale) * 100)}%` }} />}</div>
      <div className="wr-blf2"><span>{note || ' '}</span><Chip c={it.chip} /></div>
    </div>
  )
}

const bulletFmt = it => (it.unit === '#' ? v => numStr(v) : v => pctStr(v))

function Section({ id, title, tags, basis, right, mobile, open, onToggle, children }) {
  if (mobile) {
    return (
      <div id={`wr-${id}`}>
        <button type="button" className="wr-pcol" aria-expanded={open} onClick={onToggle}>
          <span className="l">{tags?.dot && <span className={`wr-dot d-${cls(tags.dot)}`} />}{title}{basis && <span className="wr-basis">{basis.short}</span>}</span>
          <span className="r">{right} {open ? '▾' : '›'}</span>
        </button>
        {open && <div className="wr-pbody">{children}</div>}
      </div>
    )
  }
  return (
    <section id={`wr-${id}`}>
      <div className="wr-sec"><h2>{title}</h2>{basis && <span className="wr-basis">{basis.long}</span>}{(tags?.list || []).map((t, i) => <span key={i} className={`wr-tag tg-${cls(t.s)}`}>{t.text}</span>)}<div className="ln" /></div>
      {children}
    </section>
  )
}

function TrendChart({ trend }) {
  const W = 560, H = 230, L = 36, R = 552, base = 200, top = 30
  const vals = trend.map(t => t.gross).filter(v => v != null)
  if (vals.length < 2) return null
  const crs = vals.map(v => v / 1e7)
  const lo = Math.max(0, Math.floor(Math.min(...crs) * 0.85)), hi = Math.ceil(Math.max(...crs) * 1.06)
  const ys = c => base - ((c - lo) / (hi - lo || 1)) * (base - top)
  const slot = (R - L) / trend.length, bw = Math.min(42, slot * 0.66)
  const grid = [lo, (lo + hi) / 2, hi]
  const lineVals = trend.map(t => t.d2cCm2Pct)
  const lv = lineVals.filter(v => v != null)
  const lmin = Math.min(...lv), lmax = Math.max(...lv)
  const ly = v => 150 - ((v - lmin) / (lmax - lmin || 1)) * 110 - 10
  const pts = trend.map((t, i) => (t.d2cCm2Pct == null ? null : [L + slot * i + slot / 2, ly(t.d2cCm2Pct)])).filter(Boolean)
  return (
    <svg viewBox={`0 0 ${W} ${H}`} width="100%" height={230} role="img" aria-label="Last 8 weeks: gross revenue and D2C CM2 percent" style={{ display: 'block', maxWidth: '100%' }}>
      {grid.map((g, i) => <g key={i}><line x1={L} y1={ys(g)} x2={R} y2={ys(g)} stroke={i === 0 ? '#e7e4de' : '#f1efea'} /><text x="0" y={ys(g) + 3} fontSize="10" fill="#8a908c">₹{g % 1 ? g.toFixed(1) : g}</text></g>)}
      {trend.map((t, i) => {
        if (t.gross == null) return null
        const x = L + slot * i + slot / 2, y = ys(t.gross / 1e7)
        return (
          <g key={i}>
            <rect x={x - bw / 2} y={y} width={bw} height={Math.max(0, base - y)} rx="6" fill={t.current ? 'var(--acc,#1F6F5C)' : '#cfe2d6'} />
            <text x={x} y={y - 6} textAnchor="middle" fontSize="10" fill={t.current ? 'var(--acc,#1F6F5C)' : '#6b726e'} fontWeight={t.current ? 700 : 500}>{(t.gross / 1e7).toFixed(1)}</text>
            <text x={x} y="216" textAnchor="middle" fontSize="10.5" fill={t.current ? '#17211c' : '#8a908c'} fontWeight={t.current ? 700 : 500}>{t.label}</text>
          </g>
        )
      })}
      {pts.length >= 2 && <>
        <polyline points={pts.map(p => p.join(',')).join(' ')} fill="none" stroke="#c27c0e" strokeWidth="2.4" strokeDasharray="5 4" />
        {pts.map((p, i) => <circle key={i} cx={p[0]} cy={p[1]} r="3" fill="#fff" stroke="#c27c0e" strokeWidth="2" />)}
        {(() => { const p = pts[pts.length - 1], v = lineVals[lineVals.length - 1]; if (v == null) return null; const bx = Math.min(p[0] - 25, R - 50); return <g><rect x={bx} y={p[1] + 8} width="50" height="20" rx="6" fill="#fff" stroke="#f3d9a8" /><text x={bx + 25} y={p[1] + 22} fontSize="11" fontWeight="700" fill="#c27c0e" textAnchor="middle">{v.toFixed(1)}%</text></g> })()}
      </>}
    </svg>
  )
}

const heat = (v, s, fmt = pctStr) => (v == null ? null : <span className={`wr-hc h-${cls(s)}`}>{fmt(v)}</span>)

export default function WeeklyReviewPage({ canReadSalesCut = true }) {
  const [file, setFile] = useState(undefined) // undefined = loading, null = not available
  const [mtd, setMtd] = useState(null)
  const [sel, setSel] = useState(null)
  const [menu, setMenu] = useState(false)
  const [open, setOpen] = useState({})
  const mobile = useIsMobile()
  const root = useRef(null)

  useEffect(() => {
    let live = true
    loadDataFile('/weekly-review.json', { accept: j => !!j?.weeks?.length, onFresh: j => { if (live && j?.weeks?.length) setFile(j) } })
      .then(j => { if (live) setFile(j?.weeks?.length ? j : null) }).catch(() => { if (live) setFile(null) })
    if (canReadSalesCut) {
      loadDataFile('/sales-data.json', { accept: j => !!j?.mtdStart, onFresh: j => { if (live && j?.mtdStart) setMtd({ gross: j.totalRev, days: j.nDays, start: j.mtdStart }) } })
        .then(j => { if (live && j?.mtdStart) setMtd({ gross: j.totalRev, days: j.nDays, start: j.mtdStart }) }).catch(() => {})
    }
    return () => { live = false }
  }, [canReadSalesCut])

  const model = useMemo(() => (file ? buildModel({ file, weekStart: sel, targets, mtd }) : null), [file, sel, mtd])
  const weeks = useMemo(() => (file ? weekList(file) : []), [file])

  if (file === undefined) return <div className="wr" style={{ padding: 24, color: C.t3 }}><style>{CSS}</style>Loading the weekly review…</div>
  if (!model) return <div className="wr" style={{ padding: 24 }}><style>{CSS}</style><div className="wr-card">The weekly review data is not available right now. It is rebuilt every morning; try again later.</div></div>

  const m = model, h = m.hero, w = m.week
  const idx = weeks.findIndex(x => x.start === w.start)
  const jump = id => {
    if (mobile) setOpen(o => ({ ...o, [id]: true }))
    setTimeout(() => document.getElementById(`wr-${id}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 30)
  }
  const dsx = m.dataStatus
  const ss = m.sectionStatus
  const tog = id => setOpen(o => ({ ...o, [id]: !o[id] }))
  const showSupply = !!m.supply

  // hero stats (null ones are dropped; phone keeps three)
  const dl = (v, kind, higher) => { const c = chipOf(v, kind, higher); return c ? <span className={c.cls === 'bad' ? 'dn' : 'up'}>{c.text}</span> : null }
  const stats = [
    h.orders != null && { k: 'orders', a: 'Orders', b: numStr(h.orders), d: dl(h.ordersDelta, 'pct', true), c: 'this week' },
    h.aov != null && { k: 'aov', a: 'AOV', b: `₹${Math.round(h.aov).toLocaleString('en-IN')}`, d: dl(h.aovDelta, 'pct', true), c: 'this week' },
    h.yoy != null && { k: 'yoy', a: 'vs last year', b: `${h.yoy >= 0 ? '▲' : '▼'} ${Math.abs(h.yoy * 100).toFixed(0)}%`, c: `same week 2025` },
    h.vs4w != null && { k: 'v4', a: 'vs 4-week avg', b: `${h.vs4w >= 0 ? '▲' : '▼'} ${Math.abs(h.vs4w * 100).toFixed(1)}%`, c: `${inr(h.avg4, { cr: 1 })} avg` },
    h.rto != null && { k: 'rto', a: 'RTO % · matured', b: pctStr(h.rto), d: dl(h.rtoDelta, 'pts', false), c: `${h.maturedShort} shipments` },
    h.returns != null && { k: 'ret', a: 'Returns % · matured', b: pctStr(h.returns), d: dl(h.returnsDelta, 'pts', false), c: `${h.maturedShort} orders` },
  ].filter(Boolean)
  const phoneStats = [
    h.wow != null && { k: 'wow', a: 'WoW', b: `${h.wow >= 0 ? '▲' : '▼'} ${Math.abs(h.wow * 100).toFixed(1)}%` },
    m.target && { k: 'pace', a: `${m.target.month.slice(0, 3)} pace`, b: `${(m.target.pacePct * 100).toFixed(0)}%` },
    h.rto != null && { k: 'rto', a: 'RTO · mat.', b: pctStr(h.rto) },
  ].filter(Boolean)
  const shownStats = mobile ? phoneStats : stats

  const lostBlock = m.lost && (
    <div className="wr-lost"><b>≈ {inr(m.lost.total, { cr: 1 })}</b>
      <div><div style={{ fontWeight: 700, color: '#5b3b36', marginBottom: 2 }}>lost to operations this week (est.)</div>
        <div className="it">{m.lost.parts.map(p => <span key={p.key}><b>{inr(p.value, { cr: 1 })}</b> {p.label}</span>)}</div></div></div>
  )

  const ch = m.channels
  const chTotal = ch.total
  const pill = r => {
    if (r.name === 'Offline Sales') return r.cm1Pct != null ? <span className="wr-pill p-neu" style={{ background: '#e8f0fa', color: '#2f6fb3' }}>CM1 {r.cm1Pct.toFixed(1)}%</span> : <span className="wr-pill p-neu">—</span>
    if (r.cm2Pct == null) return <span className="wr-pill p-neu">—</span>
    return <span className={`wr-pill ${r.cm2Pct >= 10 ? 'p-good' : r.cm2Pct >= 0 ? 'p-warn' : 'p-bad'}`}>CM2 {r.cm2Pct.toFixed(1)}%</span>
  }
  const chRow = r => (
    <div className="wr-chr" key={r.name}>
      <div className="wr-chn">{r.name}</div><div className="wr-chb"><div style={{ width: `${Math.max(2, (r.gross / ch.maxGross) * 100)}%` }} /></div>
      <div className="wr-chv">{inr(r.gross)}</div><div className="wr-chs">{r.share != null ? `${r.share.toFixed(1)}%` : ''}</div>
      <div className="wr-chw"><Chip c={chipOf(r.wow, 'pct', true)} /></div><div className="wr-chm">{pill(r)}</div>
    </div>
  )

  const sales = (
    <>
      <div className="wr-grid" style={{ gridTemplateColumns: mobile ? '1fr' : '1.2fr 1fr' }}>
        {ch.pnl.length > 0 && (
          <div className="wr-card">
            <div className="wr-ct"><h3>Channels<span className="s">revenue · share · vs last week · CM2</span></h3></div>
            <div className="wr-scroll">
              {ch.pnl.map(chRow)}
              {ch.revenueOnly.length > 0 && <div className="wr-chsep">P&amp;L not ready yet · revenue only</div>}
              {ch.revenueOnly.map(chRow)}
            </div>
            {chTotal && (
              <div className="wr-chtot">
                <span><b>{chTotal.count} channels with P&amp;L</b> · {inr(chTotal.gross)}{chTotal.shareOfRevenue != null ? ` · ${chTotal.shareOfRevenue.toFixed(1)}% of revenue` : ''}</span>
                <span>{chTotal.cm1Pct != null && <>CM1 <b>{chTotal.cm1Pct.toFixed(1)}%</b> · </>}{chTotal.cm2 != null && chTotal.cm2Pct != null && <>CM2 <b>{inr(chTotal.cm2, { cr: 2 })} · {chTotal.cm2Pct.toFixed(1)}%</b> </>}<Chip c={chipOf(chTotal.cm2Delta, 'pts', true)} /></span>
              </div>
            )}
            {chTotal?.cm2Pct != null && <div className="wr-how" style={{ marginTop: 8 }}>CM2 % = total CM2 ₹ of the {chTotal.cm2Channels} channels with marketing spend ÷ their total net revenue (weighted, not an average of channel %). Offline Sales shows CM1 only.</div>}
          </div>
        )}
        <div className="wr-card" style={{ display: 'flex', flexDirection: 'column' }}>
          <div className="wr-ct"><h3>Last 8 weeks<span className="s">bars: revenue ₹ Cr · line: D2C CM2 %</span></h3></div>
          <TrendChart trend={m.trend} />
          <div className="wr-kt" style={{ gridTemplateColumns: '1fr 1fr', marginTop: 14 }}>
            <Kpi label="Net revenue" value={inr(m.kpis.net?.value)} kpi={m.kpis.net} />
            <Kpi label="Orders" value={numStr(m.kpis.orders?.value)} kpi={m.kpis.orders} />
            <Kpi label="Discount % · D2C" value={pctStr(m.kpis.discount?.value)} kpi={m.kpis.discount} />
            <Kpi label="Returns % · matured" value={pctStr(m.kpis.returns?.value)} kpi={m.kpis.returns} />
          </div>
        </div>
      </div>
    </>
  )

  const mk = m.marketing, cu = m.customers
  const roasPill = g => {
    const t = targets.roasMin
    const c = g.roas == null ? 'neu' : t ? (g.roas >= t ? 'good' : g.roas >= t * 0.6 ? 'warn' : 'bad') : 'neu'
    return g.roas == null ? null : <span className={`wr-pill p-${c}`}>{g.roas.toFixed(1)}x</span>
  }
  const hasCustomers = cu.repeatRevenue || cu.newCustomers || cu.cir || cu.contacts != null || cu.whatsapp != null || cu.abandon != null
  const hasMkt = mk.spend || mk.roas || mk.cac || mk.groups.length
  const marketing = (
    <div className="wr-grid" style={{ gridTemplateColumns: mobile || !(hasMkt && hasCustomers) ? '1fr' : '1fr 1fr' }}>
      {hasMkt && (
        <div className="wr-card">
          <div className="wr-ct"><h3>Marketing<span className="s">all channels</span></h3></div>
          <div className="wr-kt k3" style={{ gridTemplateColumns: 'repeat(3,minmax(0,1fr))', marginBottom: 14 }}>
            <Kpi label="Ad spend" value={inr(mk.spend?.value)} kpi={mk.spend} />
            <Kpi label="ROAS (total sales)" value={mk.roas ? `${mk.roas.value.toFixed(1)}x` : null} kpi={mk.roas} />
            <Kpi label="CAC" value={mk.cac ? `₹${Math.round(mk.cac.value).toLocaleString('en-IN')}` : null} kpi={mk.cac} />
          </div>
          {mk.groups.length > 0 && <>
            <div className="wr-bsub">Spend and ROAS by platform</div>
            <div className="wr-scroll">
              {mk.groups.map(g => (
                <div className="wr-chr" key={g.name} style={{ gridTemplateColumns: mobile ? '118px minmax(12px,1fr) 60px 46px' : '140px minmax(60px,1fr) 78px 64px', minWidth: mobile ? 0 : 380 }}>
                  <div className="wr-chn">{g.name}</div><div className="wr-chb"><div style={{ width: `${Math.max(2, (g.spend / mk.maxSpend) * 100)}%`, background: g.name === 'Meta + Google' ? '#c27c0e' : undefined }} /></div>
                  <div className="wr-chv">{inr(g.spend, { cr: 2 })}</div><div className="wr-chw">{roasPill(g)}</div>
                </div>
              ))}
            </div>
          </>}
        </div>
      )}
      {hasCustomers && (
        <div className="wr-card">
          <div className="wr-ct"><h3>Customers &amp; returns<span className="s">D2C</span></h3></div>
          <div className="wr-kt" style={{ gridTemplateColumns: 'repeat(2,minmax(0,1fr))' }}>
            <Kpi label="Repeat revenue" value={pctStr(cu.repeatRevenue?.value)} kpi={cu.repeatRevenue} />
            <Kpi label="New customers" value={numStr(cu.newCustomers?.value)} kpi={cu.newCustomers} />
            <Kpi label="Returns (CIR)" value={pctStr(cu.cir?.value)} kpi={cu.cir} />
            {cu.contacts != null && <Kpi label="Contacts / 100 orders" value={numStr(cu.contacts, 1)} kpi={{ value: cu.contacts, spark: [] }} spark={false} />}
            {cu.whatsapp != null && <Kpi label="WhatsApp first reply" value={`${Math.round(cu.whatsapp)} min`} kpi={{ value: cu.whatsapp, spark: [] }} spark={false} />}
            {cu.abandon != null && <Kpi label="Call abandonment" value={pctStr(cu.abandon)} kpi={{ value: cu.abandon, spark: [] }} spark={false} />}
          </div>
        </div>
      )}
    </div>
  )

  const sp = m.supply
  const supplyBlock = sp && (
    <>
      <div className="wr-kt k4" style={{ gridTemplateColumns: 'repeat(4,minmax(0,1fr))', marginBottom: 16 }}>
        {sp.stockValue != null && <div className="wr-kk"><div className="l">Stock value</div><div className="v"><b>{inr(sp.stockValue)}</b></div>{sp.doi != null && <div className="f"><span className="x">DOI {numStr(sp.doi)} d</span></div>}</div>}
        {sp.inwardUnits != null && <div className="wr-kk"><div className="l">Inward · last 7 days</div><div className="v"><b>{numStr(sp.inwardUnits)} u</b></div>{sp.inwardVendors != null && <div className="f"><span className="x">from {sp.inwardVendors} vendors</span></div>}</div>}
        {sp.oosLoss != null && <div className="wr-kk"><div className="l">OOS loss (week)</div><div className="v"><b>{inr(sp.oosLoss)}</b></div></div>}
        {sp.excessValue != null && <div className="wr-kk"><div className="l">Excess (DOI &gt; 45 d)</div><div className="v"><b>{inr(sp.excessValue)}</b></div></div>}
      </div>
      {sp.rows.length > 0 && (
        <div className="wr-card" style={{ marginBottom: 16 }}>
          <div className="wr-ct"><h3>Top sellers running low<span className="s">top 50 products by revenue · under 7 days of stock · {inr(sp.atRisk, { cr: 1 })} / week at risk</span></h3></div>
          <div className="wr-scroll">
            <table className="wr-at"><thead><tr><th>Product</th><th>Warehouse</th><th>Stock</th><th>Sales</th><th>Days left</th><th>Revenue at risk / wk</th></tr></thead>
              <tbody>{sp.rows.slice(0, 10).map((r, i) => (
                <tr key={r.sku + r.warehouse + i}><td>{r.product}<div className="wr-sku">{r.sku}</div></td><td className="m">{r.warehouse}</td><td>{numStr(r.stock)}</td><td>{numStr(r.salesPerDay)}/day</td>
                  <td><span className={`wr-days ${r.daysLeft <= 3 ? 'd-bad' : 'd-warn'}`}>{r.daysLeft} d</span></td><td><b>{inr(r.revenueAtRiskPerWeek, { cr: 1 })}</b></td></tr>
              ))}</tbody></table>
          </div>
          {sp.rows.length > 10 && <div className="wr-note">Showing the 10 largest of {sp.rows.length} product-warehouse rows under 7 days.</div>}
        </div>
      )}
    </>
  )

  const fu = m.fulfilment
  const warehouses = m.warehouses
  const fulfilmentBlock = fu && (
    <>
      <div className="wr-card" style={{ marginBottom: 16 }}>
        <div className="wr-ct"><h3>Order processing<span className="s">orders placed {rangeLabel(m.matured.start, m.matured.end)} (at least 15 days old) · bar = week · │ = target · vs W{m.matured.week - 1}</span></h3></div>
        <div className="wr-b2">{fu.items.map(it => <Bullet key={it.key} it={it} fmt={bulletFmt(it)} />)}</div>
      </div>
      {warehouses && (
        <div className="wr-card" style={{ marginBottom: 16 }}>
          <div className="wr-ct"><h3>Warehouse scorecard<span className="s">matured W{m.matured.week} · green on target · amber close · red off</span></h3></div>
          <div className="wr-scroll">
            <table className="wr-ht"><thead><tr><th>Warehouse</th><th style={{ textAlign: 'left' }}>Share of orders</th><th>Processed ≤ 24 h</th><th>Cancel %</th></tr></thead>
              <tbody>{warehouses.map(x => (
                <tr key={x.code} style={x.grey ? { color: 'var(--wr-mu)' } : undefined}>
                  <td>{x.label}</td>
                  <td style={{ textAlign: 'left' }}>{x.share != null && <><span className="wr-ob" style={{ width: Math.max(3, x.share * 1.9), background: x.grey ? '#b9bfbc' : undefined }} /><span className="m" style={{ color: 'var(--wr-mu)', fontWeight: 500 }}>{x.share.toFixed(0)}%</span></>}</td>
                  <td>{heat(x.processed, x.grey ? 'grey' : x.processedStatus)}</td><td>{heat(x.cancel, x.grey ? 'grey' : x.cancelStatus)}</td>
                </tr>))}</tbody></table>
          </div>
          {warehouses.some(x => x.grey) && <div className="wr-note">"No AWB" = orders with no shipment yet (mostly cancelled or waiting on stock). Warehouse = pickup city of the order's first shipment.</div>}
        </div>
      )}
    </>
  )

  const lg = m.logistics
  const logisticsBlock = lg && (
    <>
      <div className="wr-kt k4" style={{ gridTemplateColumns: `repeat(${Math.max(1, lg.kpis.length)},minmax(0,1fr))`, marginBottom: 16 }}>
        {lg.kpis.map(k => (
          <div className="wr-kk" key={k.key}>
            <div className="l">{k.label}</div>
            <div className="v"><b>{pctStr(k.value)}</b><Spark data={k.spark} color={SPK[k.chip?.cls || 'neu']} w={90} /></div>
            <div className="f"><Chip c={k.chip} />{k.target != null && <span className="x">target {k.higher ? '≥' : '≤'} {k.target}%</span>}</div>
          </div>
        ))}
      </div>
      <div className="wr-grid" style={{ gridTemplateColumns: mobile || !lg.reverse.length ? '1fr' : '1fr 1fr', alignItems: 'stretch' }}>
        <div className="wr-card"><div className="wr-ct"><h3>Forward delivery<span className="s">shipments created {rangeLabel(m.matured.start, m.matured.end)}</span></h3></div>{lg.forward.map(it => <Bullet key={it.key} it={it} />)}</div>
        {lg.reverse.length > 0 && <div className="wr-card"><div className="wr-ct"><h3>Reverse &amp; refunds<span className="s">requests raised {rangeLabel(m.matured.start, m.matured.end)}</span></h3></div>{lg.reverse.map(it => <Bullet key={it.key} it={it} />)}</div>}
      </div>
      {m.couriers && (
        <div className="wr-card" style={{ marginBottom: 16 }}>
          <div className="wr-ct"><h3>Courier scorecard<span className="s">matured W{m.matured.week} · forward shipments</span></h3></div>
          <div className="wr-scroll">
            <table className="wr-ht"><thead><tr><th>Courier</th><th>Share</th><th>Picked ≤ 24 h</th><th>Delivered in 3 d</th><th>EDD breach</th><th>First attempt</th><th>RTO %</th></tr></thead>
              <tbody>{m.couriers.map(c => (
                <tr key={c.name}><td>{c.name}</td><td style={{ color: 'var(--wr-mu)', fontSize: 11 }}>{c.share != null ? `${c.share.toFixed(0)}%` : ''}</td>
                  <td>{heat(c.cells.picked.v, c.cells.picked.s)}</td><td>{heat(c.cells.d3.v, c.cells.d3.s)}</td><td>{heat(c.cells.edd.v, c.cells.edd.s)}</td><td>{heat(c.cells.first.v, c.cells.first.s)}</td><td>{heat(c.cells.rto.v, c.cells.rto.s)}</td></tr>
              ))}</tbody></table>
          </div>
        </div>
      )}
    </>
  )

  const dataBlock = (
    <div className="wr-card">
      <div className="wr-ct"><h3>Data status</h3></div>
      <div className="wr-ds">{dsx.rows.map(r => <div key={r.name}><b>{r.name} <span style={{ color: 'var(--wr-good)' }}>✓</span></b>{[r.at && `updated ${r.at}${/:/.test(r.at) ? " IST" : ""}`, r.note].filter(Boolean).join(' · ')}</div>)}</div>
      {dsx.warnings.length > 0 && <ul className="wr-hid">{dsx.warnings.map((x, i) => <li key={i} style={{ color: 'var(--wr-warn)' }}>⚠ {x}</li>)}</ul>}
      <div className="wr-note">{[dsx.reviewNote, dsx.maturedNote, targets._note ? 'Targets are examples until set by each team.' : null].filter(Boolean).join(' ')}</div>
      {(dsx.hidden.length > 0 || !m.isLatest) && (
        <>
          <div className="wr-bsub" style={{ marginTop: 14 }}>Not shown, and why</div>
          <ul className="wr-hid">
            {!m.isLatest && <li><b>Supply, top sellers, support and the "lost to operations" strip</b>: they are a snapshot of the latest week, so they are shown only for {file.reviewWeek.label}.</li>}
            {dsx.hidden.map((x, i) => <li key={i}><b>{x.what}</b>: {x.reason}</li>)}
          </ul>
        </>
      )}
    </div>
  )

  const worstTag = (s, text) => ({ s, text })
  const sectionDefs = [
    { id: 'sales', title: 'Sales & profit', tags: { dot: ss.sales, list: [m.tiles.find(t => t.key === 'rev')?.status && m.target && m.isLatest ? worstTag(m.tiles.find(t => t.key === 'rev').status, `${(m.target.pacePct * 100).toFixed(0)}% of target`) : null, m.tiles.find(t => t.key === 'profit') ? worstTag(m.tiles.find(t => t.key === 'profit').status, `CM2 ${pctStr(m.tiles.find(t => t.key === 'profit').num)}`) : null].filter(Boolean) }, right: inr(h.gross), body: sales, show: true },
    { id: 'mkt', title: 'Marketing & customers', tags: { dot: ss.mkt, list: [mk.roas ? worstTag(m.tiles.find(t => t.key === 'mkt')?.status, `ROAS ${mk.roas.value.toFixed(1)}x · all channels`) : null, cu.repeatRevenue ? worstTag(m.tiles.find(t => t.key === 'cust')?.status, `${pctStr(cu.repeatRevenue.value)} repeat revenue`) : null].filter(Boolean) }, right: mk.roas ? `ROAS ${mk.roas.value.toFixed(1)}x` : '', body: marketing, show: hasMkt || hasCustomers },
    { id: 'supply', title: 'Supply', tags: { dot: ss.supply, list: sp ? [worstTag(ss.supply, `${sp.lowSkus} top-selling products under 7 days`)] : [] }, right: sp ? `${sp.lowSkus} products low` : '', body: supplyBlock, show: showSupply },
    { id: 'ful', title: 'Fulfilment', basis: { long: `MATURED · ${m.matured?.label?.replace(/^W(\d+) \(/, 'W$1 (')}`, short: 'matured' }, tags: { dot: ss.ful, list: fu?.items[0] ? [worstTag(fu.items[0].status, `${pctStr(fu.items[0].value)} processed in 24 h`)] : [] }, right: fu?.items[0] ? `${pctStr(fu.items[0].value)} in 24 h` : '', body: fulfilmentBlock, show: !!fu },
    { id: 'log', title: 'Logistics', basis: { long: `MATURED · ${m.matured?.label}`, short: 'matured' }, tags: { dot: ss.log, list: lg ? lg.kpis.slice(0, 2).map(k => worstTag(k.status, k.key === 'del' ? `${pctStr(k.value)} delivered` : `${k.label} ${pctStr(k.value)}`)) : [] }, right: lg?.kpis[0] ? `${pctStr(lg.kpis[0].value)} delivered` : '', body: logisticsBlock, show: !!lg },
    { id: 'data', title: 'Data status', tags: {}, right: dsx.asOfLabel ? `built ${dsx.asOfLabel}` : '', body: dataBlock, show: true },
  ]

  const visibleJump = SECTIONS.filter(([id]) => sectionDefs.find(s => s.id === id)?.show)
  const heroStatBlock = shownStats.length > 0 && (
    <div className="wr-hstat">{shownStats.map(s => <div className="wr-hs" key={s.k}><div className="a">{s.a}</div><div className="b">{s.b}{s.d}</div>{s.c && <div className="c">{s.c}</div>}</div>)}</div>
  )
  const T = m.target
  const targetCard = T && !mobile && (
    <div className="wr-card wr-tc">
      <div>
        <div className="wr-ct" style={{ marginBottom: 6 }}><h3>{T.month} target</h3></div>
        <div className="wr-tbig">{inr(T.mtd)}<span>of {inr(T.target, { cr: 1 })}</span></div>
        <div className="wr-tbar"><i style={{ width: `${Math.min(100, T.mtdPct * 100)}%` }} /><u style={{ left: `${Math.min(100, (T.expectedByToday / T.target) * 100)}%` }} /></div>
        <div className="wr-tleg"><span>Done so far ({T.daysPassed} of {T.daysInMo} days)</span><span>│ where we should be today: {inr(T.expectedByToday, { cr: 1 })}</span></div>
      </div>
      <div>
        <div className="wr-tline"><span className="wr-ico" style={{ background: T.pacePct >= 1 ? 'var(--wr-goodbg)' : 'var(--wr-warnbg)', color: T.pacePct >= 1 ? 'var(--wr-good)' : 'var(--wr-warn)' }}>↗</span><div>On pace for <b>{inr(T.pace)}</b> <span style={{ color: 'var(--wr-mu)' }}>· {(T.pacePct * 100).toFixed(0)}% of target</span></div></div>
        {T.needPerDay != null && <div className="wr-tline"><span className="wr-ico" style={{ background: '#e8f0fa', color: '#2f6fb3' }}>₹</span><div>Need <b>{inr(T.needPerDay)} / day</b> <span style={{ color: 'var(--wr-mu)' }}>· now {inr(T.nowPerDay)} / day</span></div></div>}
        <div className="wr-how">How: pace = {inr(T.mtd)} ÷ {T.daysPassed} days × {T.daysInMo} days.</div>
      </div>
    </div>
  )
  const mobileTarget = T && mobile && (
    <div>
      <button type="button" className="wr-pcol" aria-expanded={!!open.target} onClick={() => tog('target')}><span className="l">{T.month} target</span><span className="r">{(T.pacePct * 100).toFixed(0)}% pace {open.target ? '▾' : '›'}</span></button>
      {open.target && <div className="wr-pbody"><div className="wr-card wr-tc">
        <div className="wr-tbig">{inr(T.mtd)}<span>of {inr(T.target, { cr: 1 })}</span></div>
        <div className="wr-tbar"><i style={{ width: `${Math.min(100, T.mtdPct * 100)}%` }} /><u style={{ left: `${Math.min(100, (T.expectedByToday / T.target) * 100)}%` }} /></div>
        <div className="wr-tleg"><span>Done so far ({T.daysPassed} of {T.daysInMo} days)</span><span>│ should be {inr(T.expectedByToday, { cr: 1 })}</span></div>
        <div className="wr-tline">On pace for <b>{inr(T.pace)}</b> · {(T.pacePct * 100).toFixed(0)}% of target</div>
        {T.needPerDay != null && <div className="wr-tline">Need <b>{inr(T.needPerDay)} / day</b> · now {inr(T.nowPerDay)} / day</div>}
      </div></div>}
    </div>
  )
  const parts = h.summary ? h.summary.split('**') : null

  return (
    <div className="wr" ref={root}>
      <style>{CSS}</style>
      <div className="wr-head">
        <div className="wr-wk">
          <div className="wr-wkb">
            <button type="button" className="ar" aria-label="Previous week" disabled={idx <= 0} onClick={() => setSel(weeks[idx - 1].start)}>‹</button>
            <button type="button" className="lbl" onClick={() => setMenu(v => !v)} aria-haspopup="listbox" aria-expanded={menu}>{mobile ? shortRange(w.start, w.end) : `Week ${w.week} · ${rangeLabel(w.start, w.end)}`}</button>
            <button type="button" className="ar" aria-label="Next week" disabled={idx >= weeks.length - 1} onClick={() => setSel(weeks[idx + 1].start)}>›</button>
          </div>
          {menu && <div className="wr-menu" role="listbox">{weeks.slice().reverse().map(x => <button type="button" key={x.start} className={x.start === w.start ? 'on' : ''} onClick={() => { setSel(x.start); setMenu(false) }}>Week {x.week} · {shortRange(x.start, x.end)}{x.start === file.reviewWeek?.start ? ' (latest)' : ''}</button>)}</div>}
          <span className={`wr-fresh${dsx.fresh ? '' : ' warn'}`}>{dsx.fresh ? '✓ Data fresh' : dsx.ageHours != null && dsx.ageHours > 36 ? `Data is ${Math.round(dsx.ageHours / 24)} days old` : '! Check Data status'}{dsx.asOfLabel && !mobile ? ` · ${dsx.asOfLabel}` : ''}</span>
        </div>
      </div>
      <div className="wr-snav" role="navigation" aria-label="Jump to"><span className="jl">Jump to</span>
        {visibleJump.map(([id, label]) => { const d = sectionDefs.find(s => s.id === id); return <button type="button" key={id} onClick={() => jump(id)}>{d.tags?.dot !== undefined && id !== 'data' && <span className={`wr-dot d-${cls(d.tags.dot)}`} />}{label}</button> })}
      </div>

      <div className={`wr-hero${T && !mobile ? '' : ' solo'}`}>
        <div className={`wr-card wr-hb${shownStats.length ? '' : ' nostat'}`}>
          <div>
            <div className="k">Gross revenue · week {w.week} · {shortRange(w.start, w.end)}</div>
            {h.gross != null && <div className="big">{inr(h.gross)}</div>}
            {h.wow != null && <div><span className="wow">{h.wow >= 0 ? '▲' : '▼'} {Math.abs(h.wow * 100).toFixed(1)}% vs last week</span></div>}
            {parts && <p>{parts.map((x, i) => (i % 2 ? <b key={i}>{x}</b> : x))}</p>}
          </div>
          {heroStatBlock}
        </div>
        {targetCard}
      </div>
      {mobileTarget}

      <div className="wr-sc">{m.tiles.map(t => <Tile key={t.key} t={t} onJump={jump} />)}</div>
      {lostBlock}

      {sectionDefs.filter(s => s.show).map(s => (
        <Section key={s.id} id={s.id} title={s.title} tags={s.tags} basis={s.basis} right={s.right} mobile={mobile} open={!!open[s.id]} onToggle={() => tog(s.id)}>{s.body}</Section>
      ))}
    </div>
  )
}
