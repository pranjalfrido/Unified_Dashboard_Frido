import { useMemo, useRef, useState, useEffect } from 'react'
import ScrollTabs from '../../sales/desktop/ScrollTabs.jsx'
import FilterDrawer from '../../shell/FilterDrawer.jsx'
import { chipsFor } from '../../shell/filterKit.js'
import { Delta, Seg, SV2_CSS } from '../../sales/desktop/ui.jsx'
import Info, { INFO_CSS } from '../../overview/desktop/InfoTip.jsx'
import { fmtN, fmtBig, exportCSV } from '../../utils.js'
import { monthlyTable, TOTAL_SALES_ROAS_INFO } from '../adsData.js'
import { AD_TAB_ORDER, channelTableRows, d2cPlatformRows, amazonPlatformRows, chartSeries, pacingBox, beStatus, BE_COLOR, monthValue, projectLast, pctChange, channelOrders } from './adsV2Data.js'
import { MetricChart, StackedDaily, MonthlyPairs, PAIR_SPEND, PAIR_REV, Spark } from './AdsCharts.jsx'
import { chColor, money, moneyUnit, setAdsSolo } from './adsFmt.js'
import { ChannelsTable, WatchTable, CampaignsTable, ProductsTable, CredTable } from './AdsTablesV2.jsx'
import { PNL_V2_CSS } from '../../pnl/desktop/PnLFrameV2.jsx'
import SectionHeading from '../../shell/SectionHeading.jsx'
import { NotePill } from '../../shell/EstimatePieces.jsx'
import { useViewportWidth } from '../../responsive/useBreakpoint.js'
import { useAdsMonthly } from '../useAdsMonthly.js'
import { CardState } from '../../shell/Skeleton.jsx'
import AdsActions from '../AdsActions.jsx'

const CSS = `
.av2{--g:#1f5a3d;--mu:#76807b;--tx:#18221d;--ln:#e6ebe8;padding:0;display:flex;flex-direction:column;gap:16px;min-width:0}
.av2 .mu{color:var(--mu)}.av2 .sm{font-size:11.5px}
.av2 .sec{margin:4px 0 -6px;display:flex;align-items:baseline;gap:12px;flex-wrap:wrap}.av2 .sec h2{margin:0;font-size:20px;font-weight:700;letter-spacing:-.015em}.av2 .sec .s{color:var(--mu);font-size:13px}
.av2 .hero{display:grid;grid-template-columns:minmax(0,1fr) clamp(340px,29vw,420px);gap:24px;align-items:start}
.av2 .hero .big{display:flex;align-items:center;gap:12px;flex-wrap:wrap;margin-top:6px}
.av2 .lab{font-size:11px;font-weight:700;letter-spacing:.05em;text-transform:uppercase;color:var(--mu);display:inline-flex;gap:6px;align-items:center}
.av2 .bigv{font-size:40px;font-weight:800;letter-spacing:-.025em;line-height:1.05;background:none;border:0;padding:0;font-family:inherit;color:var(--tx);cursor:pointer;text-align:left}
.av2 .subl{margin-top:8px;font-size:12.5px;color:var(--mu)}
.av2 .pace{background:#f3f7f4;border-radius:14px;padding:10px 14px;font-size:11.5px;color:var(--mu)}
.av2 .pace .pt{display:flex;justify-content:space-between;align-items:baseline;gap:10px;font-size:11px;font-weight:700;letter-spacing:.05em;text-transform:uppercase}
.av2 .pace .pv{font-size:22px;font-weight:800;color:var(--tx);letter-spacing:-.02em;text-transform:none}
.av2 .pbar{position:relative;height:12px;border-radius:7px;background:#e3ece6;overflow:hidden;margin:8px 0 5px}
.av2 .pbar i.sp{position:absolute;left:0;top:0;bottom:0;background:#1f5a3d}.av2 .pbar i.pj{position:absolute;top:0;bottom:0;background:repeating-linear-gradient(45deg,#8fb8a0 0 3px,#e3efe8 3px 7px)}
.av2 .pbar i.mk{position:absolute;top:-2px;bottom:-2px;width:2px;background:#18221d}
.av2 .kpis{display:grid;grid-template-columns:repeat(6,minmax(0,1fr));margin-top:14px;border-top:1px solid var(--ln);padding-top:12px}
.av2 .kpi{padding:0 18px;border-left:1px solid var(--ln);min-width:0;background:none;border-top:0;border-right:0;border-bottom:0;text-align:left;font:inherit;color:inherit;display:block}
.av2 .kpi:first-child{border-left:0;padding-left:2px}
@media (min-width:1181px) and (max-width:1599px){.av2 .kpi{padding:0 9px}.av2 .kpi:first-child{padding-left:2px}.av2 .ks{gap:4px}}
.av2 .kpi[role=button]{cursor:pointer;border-radius:0}.av2 .kpi[role=button]:hover .kv{color:#1f5a3d}
.av2 .kpi[aria-pressed=true] .kl{color:#1f5a3d}
.av2 .kl{font-size:11px;font-weight:700;letter-spacing:.05em;text-transform:uppercase;color:var(--mu);display:flex;gap:6px;align-items:center}
.av2 .kv{font-size:24px;font-weight:800;letter-spacing:-.02em;margin:4px 0 0;white-space:nowrap}
.av2 .ks{display:flex;gap:5px;align-items:center;font-size:12px;color:var(--mu);flex-wrap:nowrap}
.av2 .becp{font-size:11.5px;font-weight:700;border-radius:6px;padding:2px 6px;background:#eef0ef;color:#5d6762}
.av2 .chead{display:flex;justify-content:space-between;align-items:center;gap:12px;margin:14px 0 6px;font-size:12.5px;color:var(--mu);flex-wrap:wrap}.av2 .chead b{color:var(--tx)}
.av2 select.inp{font:inherit;font-size:12.5px;font-weight:600;border:0;background:transparent;color:var(--tx);cursor:pointer;padding:4px 6px}
.av2 .legend{display:flex;gap:18px;flex-wrap:wrap;font-size:12px;color:var(--mu);margin-top:8px;align-items:center}
.av2 .legend .ln{display:inline-block;width:18px;border-top:2px solid #1f5a3d;vertical-align:middle;margin-right:6px}.av2 .legend .ln.d{border-top:2px dashed #7d8a83}
.av2-dot{display:inline-block;width:8px;height:8px;border-radius:50%;margin-right:6px;vertical-align:middle}
.av2-tip{position:absolute;z-index:5;background:#17211c;color:#fff;border-radius:10px;padding:8px 10px;font-size:12px;pointer-events:none;box-shadow:0 8px 20px rgba(0,0,0,.2);min-width:140px}.av2-tip .mu{color:#b9c8bf}
.av2 .two{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:16px;align-items:stretch}
@media (max-width:1180px){.av2 .two{grid-template-columns:minmax(0,1fr)}.av2 .hero{grid-template-columns:minmax(0,1fr)}.av2 .kpis{grid-template-columns:repeat(3,minmax(0,1fr));row-gap:18px}.av2 .kpi:nth-child(4){border-left:0;padding-left:2px}}
.av2 .berow{display:grid;grid-template-columns:30px 96px minmax(0,1fr) minmax(130px,auto);gap:12px;align-items:center;padding:7px 0}
.av2 .berow .trk{position:relative;height:12px;background:#eef1ef;border-radius:7px}.av2 .berow .trk i.bar{position:absolute;left:0;top:0;bottom:0;border-radius:7px}
.av2 .berow .trk i.tk{position:absolute;top:-4px;bottom:-4px;width:2px;background:#18221d;border-radius:1px}.av2 .berow .trk em{position:absolute;right:-12px;top:-6px;font-style:normal;color:var(--mu);font-size:13px}
.av2 .shm{display:inline-block;width:92px;height:12px;border-radius:4px;vertical-align:middle;background:linear-gradient(90deg,#ecefe9 25%,#f7f9f5 50%,#ecefe9 75%);background-size:200% 100%;animation:av2shm 1.4s linear infinite}.av2 .trk.sh .bar{opacity:.55}@keyframes av2shm{0%{background-position:200% 0}100%{background-position:-200% 0}}@media (prefers-reduced-motion:reduce){.av2 .shm{animation:none}}
.av2 .berow .rt{text-align:right;line-height:1.25}.av2 .berow .rt b{font-size:15px;display:block}.av2 .berow .rt span{font-size:12px;font-weight:700}
.av2 .lg{width:24px;height:24px;border-radius:7px;display:inline-flex;align-items:center;justify-content:center;color:#fff;font-size:12px;font-weight:700;flex:none}
.av2 .ctab{min-width:640px}.av2 .ctab td{padding:12px 12px}.av2 .ctab .v2l{display:flex;flex-direction:column;align-items:flex-end;line-height:1.3}.av2 .ctab .v2l b{font-size:14px}.av2 .ctab .v2l span{font-size:11.5px;color:var(--mu);display:inline-flex;gap:4px;align-items:center;white-space:nowrap}
.av2 .chn{background:#eef0ef;color:#5d6762;border-radius:6px;padding:1px 6px;font-weight:700;font-size:11px}
.av2 .rb{display:flex;align-items:center;gap:16px}.av2 .rb>b{min-width:50px;font-size:14px}.av2 .rtrk{position:relative;flex:1;height:10px;border-radius:6px;background:#eef1ef;min-width:70px;max-width:190px}.av2 .rtrk .rf{position:absolute;left:0;top:0;bottom:0;border-radius:6px}.av2 .rtrk .rt40{position:absolute;left:40%;top:-4px;bottom:-4px;width:2px;background:#18221d;border-radius:1px}.av2 .lgi{width:26px;height:26px;border-radius:7px;object-fit:contain;flex:none;background:#fff}.av2 .rtrk em{position:absolute;right:-13px;top:-5px;font-style:normal;color:var(--mu);font-size:13px}
.av2 .rtrk.hatch{background:repeating-linear-gradient(45deg,#dfe4e1 0 4px,#f3f5f4 4px 8px)}.av2 .rtrk.sh{background:linear-gradient(90deg,#ecefe9 25%,#f7f9f5 50%,#ecefe9 75%);background-size:200% 100%;animation:av2shm 1.4s linear infinite}
.av2 .rb .rp{font-size:12px;font-weight:700;min-width:70px;white-space:nowrap}
.av2 .vaf{display:flex;align-items:center;justify-content:space-between;padding:10px 14px 4px;font-size:12px;color:#76807b}.av2 .vaf .lk{font-weight:700;font-size:12px}
.av2 .ch11{min-width:0;table-layout:auto}.av2 .ch11 th,.av2 .ch11 td{padding:11px 9px;font-variant-numeric:tabular-nums;white-space:nowrap}.av2 .ch11 th:first-child,.av2 .ch11 td:first-child{padding-left:12px}.av2 .ch11 .nm{display:flex;align-items:center;gap:8px}.av2 .ch11 .nm b{font-size:13px}.av2 .ch11 .hdr{display:inline-flex;align-items:center;justify-content:flex-end;gap:8px}.av2 .ch11 .hdr b{min-width:40px;text-align:right}.av2 .rtrk.thin{flex:none;width:46px;min-width:46px;max-width:46px;height:5px}.av2 .rtrk.thin .rt40{top:-3px;bottom:-3px;width:1.5px}.av2 .ch11 .nbe{display:inline-flex;align-items:center;gap:5px;justify-content:flex-end}.av2 .ch11 .vp{padding:2px 7px;font-size:11px}.av2 .ch11 tr.zero td{color:#76807b}
.av2 .ctab tr.zero td{background:#fafbfa}.av2 .ctab tr.zero i{font-style:italic}.av2 .ctab tr.op td{background:#f6f9f7}.av2 .ctab tr.dt td{background:#f6f9f7;padding:9px 16px;border-bottom:1px solid #f0f3f1}.av2 .dl{display:flex;gap:22px;flex-wrap:wrap;align-items:center;font-size:12.5px;color:var(--mu)}.av2 .dl b{color:var(--tx)}.av2 .dl .lk{margin-left:auto}.av2 .ctab .chev{font-size:14px;width:26px}
.av2 .ks>span:last-child{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;min-width:0}.av2 .camp td .cn.w2{white-space:normal;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
@media (min-width:1181px) and (max-width:1599px){.av2 .ks{font-size:11px;flex-wrap:wrap;row-gap:0}.av2 .ks>span:last-child{white-space:normal;overflow:visible}.av2 .kpis{margin-top:10px;padding-top:10px}.av2 .chead{margin:8px 0 2px}}
@media (min-width:1181px) and (max-width:1339px){.av2 .kpi{padding:0 5px}.av2 .kpi:first-child{padding-left:2px}.av2 .ks{gap:3px;font-size:10.5px}}
@media (max-width:1279px){.av2 table.atbl th,.av2 table.atbl td{padding-left:7px;padding-right:7px}.av2 table.atbl.mt th,.av2 table.atbl.mt td{padding-left:4px;padding-right:4px}.av2 table.atbl.mt{min-width:0}}
.av2 table.atbl tfoot td.l{white-space:normal}
.av2 table.prod th:last-child,.av2 table.camp th:last-child{min-width:86px}
.av2 .tfoot-l{display:flex;justify-content:space-between;gap:12px;align-items:baseline}
.av2 .belegend{display:flex;gap:18px;flex-wrap:wrap;font-size:12px;color:var(--mu);margin-top:10px}.av2 .belegend i{display:inline-block;width:9px;height:9px;border-radius:3px;margin-right:6px}
.av2 .shrow{display:grid;grid-template-columns:30px 96px minmax(0,1fr) 64px;gap:12px;align-items:center;padding:7px 0}
.av2 .shrow .pair{display:flex;flex-direction:column;gap:4px}.av2 .shrow .pair i{display:block;height:6px;border-radius:3px}
.av2 .shrow .pv{text-align:right;line-height:1.25}.av2 .shrow .pv b{display:block;font-size:14px}.av2 .shrow .pv span{font-size:12px;color:var(--mu)}
.av2 .tcard{padding:20px 22px}
.av2 .tw{border:1px solid var(--ln);border-radius:14px;overflow:auto;max-width:100%}.av2 .tw.tall{max-height:560px}
.av2 table.atbl{width:100%;border-collapse:separate;border-spacing:0;min-width:760px}
.av2 table.atbl th{position:sticky;top:0;z-index:3;background:#f1f5f2;font-size:12px;font-weight:700;color:#3c4a42;padding:11px 10px;white-space:nowrap;text-transform:none;letter-spacing:0;border-bottom:1px solid var(--ln)}
.av2 table.atbl td{padding:10px 10px;border-bottom:1px solid #f0f3f1;font-size:13px;vertical-align:middle}
.av2 table.atbl .l{text-align:left}.av2 table.atbl .r{text-align:right;white-space:nowrap}
.av2 table.atbl tbody tr:last-child td{border-bottom:0}
.av2 table.atbl tr.clk{cursor:pointer}.av2 table.atbl tr.clk:hover td{background:#f6f9f7}
.av2 table.atbl tfoot td{position:sticky;bottom:0;background:#eaf2ed;border-top:1px solid #d6e3db;border-bottom:0;font-size:13px;z-index:2}
.av2 table.atbl tr.xtra td{background:#fafbfa}
.av2 .nm{display:flex;gap:11px;align-items:center}.av2 .chk{display:inline-flex;align-items:center;gap:6px;flex:none}.av2 .chk .av2-dot{margin-right:0}.av2 .lg.lgn{background:#eef1ef;color:#18221d}.av2 .nm .lg{width:26px;height:26px}
.av2 .cn{max-width:420px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-weight:600}.av2 table.camp td.l .cn,.av2 table.prod td.l .cn{max-width:100%}
.av2 table.camp td.l,.av2 table.prod td.l{max-width:0}
.av2 .roas{display:inline-flex;flex-direction:row;align-items:baseline;justify-content:flex-end;gap:5px;white-space:nowrap;line-height:1.2}.av2 .roas small{font-size:11.5px;color:var(--mu);font-weight:500}
.av2 table.atbl.prod td.l.mu{white-space:nowrap;padding-right:14px}.av2 table.atbl.prod th,.av2 table.atbl.prod td{padding-left:7px;padding-right:7px}.av2 table.atbl.prod .vp{padding:2px 7px}.av2 .vp{display:inline-flex;align-items:center;gap:3px;white-space:nowrap;border-radius:999px;padding:2px 8px;font-size:11.5px;font-weight:700;line-height:1.3;font-variant-numeric:tabular-nums}.av2 .vp.up{background:#e3f1e8;color:#1f7a47}.av2 .vp.dn{background:#fbe5e2;color:#b5352a}.av2 .vp.nu{background:#eef0ef;color:#5d6762}
.av2 .chip{font-size:11px;font-weight:700;border-radius:6px;padding:2px 7px;display:inline-block;white-space:nowrap}.av2 .chip.red{background:#fbe5e2;color:#c0392b}.av2 .chip.amber{background:#fcf0dc;color:#b7791f}
.av2 .dot{display:inline-block;width:8px;height:8px;border-radius:50%;margin-right:9px}
.av2 .pills{display:flex;gap:8px;flex-wrap:wrap;margin:2px 0 12px}
.av2 .pl{font:inherit;font-size:12.5px;font-weight:600;border:1px solid #e1e8e4;background:#fff;color:var(--tx);border-radius:999px;padding:5px 13px;cursor:pointer;display:inline-flex;gap:7px;align-items:center}.av2 .pl b{color:var(--mu);font-weight:600}
.av2 .pl:hover{background:#f6f9f7}.av2 .pl.on{background:#1f5a3d;border-color:#1f5a3d;color:#fff}.av2 .pl.on b{color:#d6e6dc}
.av2 .note{background:none;border:0;border-radius:0;padding:0;font-size:11.5px;color:#76807b;margin:8px 0 0;line-height:1.4}
.av2 .lk{font:inherit;font-size:12.5px;font-weight:700;color:#1f5a3d;background:none;border:0;cursor:pointer;padding:2px 0;white-space:nowrap}.av2 .lk:hover{text-decoration:underline}
.av2 .pop{position:absolute;right:0;top:100%;margin-top:6px;background:#fff;border:1px solid var(--ln);border-radius:12px;box-shadow:0 8px 24px rgba(24,34,29,.12);padding:10px;z-index:60;text-align:left}
.av2 .pop .pl{display:block;border:0;border-radius:0;padding:5px 4px;font-size:12.5px;font-weight:500;color:var(--tx)}.av2 .pop label{display:flex;gap:8px;align-items:center;font-size:12.5px;padding:5px 4px;cursor:pointer}
.av2 table.watch td{padding:12px 10px}
.av2 .mrow{display:flex;align-items:center;gap:6px}
.av2 .banner{background:#fcf0dc;border:1px solid #efd9a8;color:#7a5a12;border-radius:12px;padding:10px 14px;font-size:12.5px}
.av2 .status{display:flex;gap:22px;flex-wrap:wrap;font-size:12.5px;color:var(--mu);align-items:center}.av2 .status span{display:inline-flex;gap:7px;align-items:center}.av2 .status b{color:var(--tx)}
.av2 .status i{width:8px;height:8px;border-radius:50%;display:inline-block}
.av2 .mt td,.av2 .mt th{white-space:nowrap}.av2 .mt .cell{display:inline-flex;gap:6px;align-items:baseline}.av2 .mt .cell small{font-size:10.5px;color:#9aa39e;font-weight:700}
.av2 .strip{height:4px;background:#eef1ef;border-radius:3px;margin-top:5px;max-width:240px}.av2 .strip i{display:block;height:100%;background:#1f5a3d;border-radius:3px}
.av2 .fpop{width:300px}.av2 .fpop select{width:100%;font:inherit;font-size:13px;padding:6px 8px;border:1px solid #d6e3db;border-radius:8px;margin:3px 0 10px}
.av2 table.camp .dl,.av2 table.prod .dl{background:none;border-radius:0;padding:0;font-size:12.5px}
.av2 .foot.pnote{margin-top:8px;font-size:11.5px}.av2 .foot.pnote .pn{color:#b8862b;font-weight:700}
.av2 .nonote{padding:26px 22px;color:#3c4a42;font-size:13.5px;line-height:1.5}
`

export const ADS_V2_CSS = SV2_CSS + INFO_CSS + CSS

// ── frame pieces ────────────────────────────────────────────────────────────────────────────────────────────────
function StripControls({ filters, exportItems }) {
  const [eo, setEo] = useState(false)
  const ref = useRef(null)
  useEffect(() => {
    if (!eo) return
    const on = e => { if (ref.current && !ref.current.contains(e.target)) setEo(false) }
    document.addEventListener('mousedown', on)
    return () => document.removeEventListener('mousedown', on)
  }, [eo])
  const f = filters
  const n = f.selCat.length + f.selSubCat.length
  const chips = f.enabled ? [
    ...chipsFor('Category', f.selCat, v => { f.setSelCat(v); f.setSelSubCat([]) }, 'cat'),
    ...chipsFor('Sub-category', f.selSubCat, f.setSelSubCat, 'sub'),
  ] : null
  return (
    <div className="pv2-ctl" ref={ref}>
      <FilterDrawer count={n} chips={chips} disabled={!f.enabled} buttonTitle={f.enabled ? undefined : 'Filters come in the next step'}
        onClear={() => { f.setSelCat([]); f.setSelSubCat([]) }}
        hint={<p className="mu sm" style={{ margin: '4px 0 0', fontSize: 11.5, color: '#76807b', lineHeight: 1.45 }}>Filters the KPIs, the chart, the campaigns linked to those products and the product tables. Clicks, impressions, orders, cost / order, CTR, CPC and CPM are not available by category; CAC, pacing, the channel tables and Last 6 months stay unfiltered.</p>}>
        <label style={{ display: 'block' }}><span style={{ display: 'block', fontSize: 12, fontWeight: 700, color: '#18221d', marginBottom: 5 }}>Category</span>
          <select aria-label="Category" style={{ width: '100%', font: 'inherit', fontSize: 13, padding: '8px 10px', border: '1px solid #d6e3db', borderRadius: 10, background: '#fff' }} value={f.selCat[0] || ''} onChange={e => { f.setSelCat(e.target.value ? [e.target.value] : []); f.setSelSubCat([]) }}><option value="">All</option>{f.catOptions.map(c => <option key={c} value={c}>{c}</option>)}</select></label>
        <label style={{ display: 'block' }}><span style={{ display: 'block', fontSize: 12, fontWeight: 700, color: '#18221d', marginBottom: 5 }}>Sub-category</span>
          <select aria-label="Sub-category" style={{ width: '100%', font: 'inherit', fontSize: 13, padding: '8px 10px', border: '1px solid #d6e3db', borderRadius: 10, background: '#fff' }} value={f.selSubCat[0] || ''} onChange={e => f.setSelSubCat(e.target.value ? [e.target.value] : [])}><option value="">All</option>{f.subCatOptions.map(c => <option key={c} value={c}>{c}</option>)}</select></label>
      </FilterDrawer>
      <div style={{ position: 'relative' }}>
        <button type="button" className="pv2-btn" aria-haspopup="menu" aria-expanded={eo} onClick={() => setEo(o => !o)}>Export ▾</button>
        {eo && (
          <div className="pv2-menu" role="menu">
            {exportItems.map(it => <button key={it.label} type="button" role="menuitem" onClick={() => { setEo(false); it.onClick() }}>{it.label}</button>)}
          </div>
        )}
      </div>
    </div>
  )
}

const KpiTip = ({ t }) => <Info text={t} label="Definition" />

// ── main ────────────────────────────────────────────────────────────────────────────────────────────────────────
export default function AdsDesktopV2({ m, onNearBE }) {
  setAdsSolo(m.series.length === 1)
  const vw = useViewportWidth()
  const { tab, tabLabel, prevLabel } = m
  const isOverall = !tab, isD2C = tab === 'D2C', isAmazon = tab === 'Amazon', isCred = tab === 'CRED', credLike = isCred
  const [metric, setMetric] = useState('spend')
  const [gran, setGran] = useState('daily')
  const [dailyMode, setDailyMode] = useState('abs')
  const [monthMetric, setMonthMetric] = useState('spend')
  const campPill = useState('all'), prodPill = useState('all')
  // the breakeven pass (Overall) starts once the page has painted: the main ads data is already in (this component only mounts with it)
  useEffect(() => {
    if (!onNearBE) return undefined
    const ric = typeof requestIdleCallback === 'function' ? requestIdleCallback : cb => setTimeout(cb, 200)
    const cic = typeof cancelIdleCallback === 'function' ? cancelIdleCallback : clearTimeout
    const id = ric(() => onNearBE(), { timeout: 1500 })
    return () => cic(id)
  }, [onNearBE])
  const filtered = m.filter.active
  const bePending = r => m.beState === 'loading' && (r.be === undefined || r.be === null) && !['Myntra', 'CRED'].includes(r.id)

  // orders (D1: Overall = ad channels only, D2: Sales basis)
  const month3 = MONS[+m.end.slice(5, 7) - 1]
  const table = useMemo(() => {
    if (isOverall) { const t = channelTableRows({ totals: m.totals, prevTotals: m.prevTotals, netRev: m.netRev, prevNetRev: m.prevNetRev, credSpend: m.credSpend, data: m.data, be: m.channelBE, ordersReady: m.ordersReady }); return { rows: t.rows, total: { ...t.total, prevRev: m.prevRevenue > 0 ? m.prevRevenue : t.total.prevRev } } }
    if (isD2C) { const o = channelOrders(m.data, 'D2C'); return d2cPlatformRows({ totals: m.totals, prevTotals: m.prevTotals, shopifyRev: m.netRev.D2C, prevShopifyRev: m.prevNetRev?.D2C, additionalSpend: m.additionalSpend, be: m.tabBE, orders: m.ordersReady ? o.cur : null, prevOrders: m.ordersReady ? o.prev : null }) }
    if (isAmazon) {
      const t = amazonPlatformRows({ byAdType: m.ads.byAdType || [] }), o = channelOrders(m.data, 'Amazon'), rev = m.netRev.Amazon, spend = t.total.spend
      return { rows: t.rows, total: { ...t.total, label: 'Amazon total', spend, prevSpend: m.prevTotals.Amazon?.spend ?? t.total.prevSpend, rev, prevRev: m.prevNetRev?.Amazon ?? null, roas: spend > 0 && rev > 0 ? rev / spend : 0, orders: m.ordersReady ? o.cur : null, cpo: m.ordersReady && o.cur > 0 ? spend / o.cur : null } }
    }
    return channelTableRows({ totals: m.totals, prevTotals: m.prevTotals, netRev: m.netRev, prevNetRev: m.prevNetRev, credSpend: m.credSpend, data: m.data, be: { [tab]: m.tabBE }, ordersReady: m.ordersReady, only: tab })
  }, [isOverall, isD2C, isAmazon, tab, m.totals, m.prevTotals, m.netRev, m.prevNetRev, m.credSpend, m.data, m.channelBE, m.ordersReady, m.additionalSpend, m.tabBE, m.ads.byAdType, m.prevRevenue])
  const ord = useMemo(() => {
    if (filtered || !m.ordersReady) return { cur: null, prev: null }
    if (isOverall) return { cur: table?.total.orders ?? null, prev: table?.total.prevOrders ?? null }
    return channelOrders(m.data, tab === 'D2C' ? 'D2C' : tab)
  }, [filtered, m.ordersReady, isOverall, table, m.data, tab])
  const cpo = ord.cur > 0 ? m.heroSpend / ord.cur : null
  const prevCpo = ord.prev > 0 && m.prevSpend > 0 ? m.prevSpend / ord.prev : null
  const beTab = isOverall ? (table?.total && m.channelBEAll != null ? m.channelBEAll : null) : m.tabBE
  const roasStatus = beStatus(m.roas, beTab)

  const chart = useMemo(() => chartSeries(m.dailyArr, m.prevDaily, metric, gran, m.pendingAfter), [m.dailyArr, m.prevDaily, metric, gran, m.pendingAfter])
  const metricName = metric === 'spend' ? 'Ad spend' : metric === 'revenue' ? 'Revenue' : 'ROAS'
  const fmtVal = metric === 'roas' ? v => (v == null ? '—' : `${v.toFixed(2)}x`) : v => (v == null ? '—' : money(v))

  // pacing + monthly
  // CRED has no ad series, so the page does not load the monthly figures for it: load them here (same single request / session cache) for its revenue-only Last 6 months
  const credMonthly = useAdsMonthly(isCred)
  const monthly = isCred ? credMonthly : m.monthly
  const mSeries = useMemo(() => (isCred ? [{ key: 'CRED', label: 'CRED', platforms: ['CRED'], sales: 'CRED' }] : m.series), [isCred, m.series])
  const mt = useMemo(() => (monthly?.status === 'ready' && monthly.data ? monthlyTable(monthly.data, monthly.win, mSeries) : null), [monthly, mSeries])
  const pacing = useMemo(() => {
    const p = m.pacing
    if (!p) return null
    const lastKey = mt && mt.months.length >= 2 ? mt.months[mt.months.length - 2].key : null
    const lastSpend = lastKey ? mt.total[lastKey]?.spend : null
    const lastLabel = lastKey ? mt.months[mt.months.length - 2].label : null
    return pacingBox({ spent: p.spent, daysElapsed: p.daysElapsed, daysInMonth: p.daysInMonth, lastMonth: lastSpend, monthLabel: p.monthLabel, lastLabel })
  }, [m.pacing, mt])

  const onShow = (to, pill) => {
    if (to === 'campaigns') campPill[1](pill); else prodPill[1](pill)
    const el = document.getElementById(to === 'campaigns' ? 'ads-campaigns' : 'ads-products')
    if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }

  // "Is the spend working?": one takeaway sentence
  const working = (() => {
    if (!table || isCred) return null
    if (isOverall) {
      const rows = table.rows.filter(r => r.spend > 0)
      if (!rows.length) return null
      const top = [...rows].sort((a, b) => b.spend - a.spend)[0], st = beStatus(top.roas, top.be)
      if (st.kind === 'none' || st.pct == null) return `${top.label} takes ${top.share.toFixed(0)}% of ad spend at ${top.roas.toFixed(1)}x`
      const phrase = st.pct < 0 ? 'below' : st.pct < 15 ? 'just above' : st.pct < 50 ? 'above' : 'well above'
      const rest = rows.filter(r => r !== top).map(r => ({ r, p: beStatus(r.roas, r.be).pct })).filter(x => x.p != null)
      const well = rest.filter(x => x.p >= 50).sort((a, b) => b.p - a.p).slice(0, 3).map(x => x.r.label), bad = rest.filter(x => x.p < 0).map(x => x.r.label)
      const join = l => (l.length > 1 ? `${l.slice(0, -1).join(', ')} and ${l[l.length - 1]}` : l[0])
      return `${top.label} takes ${top.share.toFixed(0)}% of ad spend at ${top.roas.toFixed(1)}x, ${phrase} its ${top.be.toFixed(2)}x breakeven${well.length ? `; ${join(well)} sit well above theirs` : ''}${bad.length ? `${well.length ? ' and ' : '; '}${join(bad)} ${bad.length > 1 ? 'sit' : 'sits'} below ${bad.length > 1 ? 'theirs' : 'its own'}` : ''}`
    }
    const loss = m.watch?.rules?.find(r => r.id === 'loss')
    if (!loss) return m.beState === 'loading' ? null : undefined
    if (!loss.count) return 'No product spends below its breakeven'
    const worst = [...(loss.items || [])].sort((a, b) => a.impact - b.impact)[0]?.row
    const nm = worst ? (worst.category && worst.subCategory.startsWith(`${worst.category} `) ? worst.subCategory.slice(worst.category.length + 1) : worst.subCategory) : null
    return `${loss.count} ${loss.count === 1 ? 'product spends' : 'products spend'} below their breakeven${nm ? `; ${nm} is the biggest` : ''}`
  })()
  const logos = Object.fromEntries(m.platforms.filter(p => p.logo && p.id !== 'All').map(p => [p.id, p.logo]))
  const noBe = r => ['Myntra', 'CRED'].includes(r.id)
  const rowNotes = {
    Flipkart: m.data?.flipkart?.estimatedDays > 0 ? `revenue includes ${m.data.flipkart.estimatedDays} estimated ${m.data.flipkart.estimatedDays === 1 ? 'day' : 'days'}` : undefined,
    Myntra: 'no P&L CM1, so no breakeven', Blinkit: 'ad report lags a day', Zepto: 'ad report lags a day', Instamart: 'ad report lags a day',
    CRED: m.credSpend > 0 ? 'one monthly manual figure' : `one monthly manual figure, ₹0 entered for ${month3}`,
    Additional: m.additionalSpend > 0 ? 'manual marketing spend' : `manual marketing spend · ₹0 entered for ${month3}`,
  }
  const showSplit = isOverall || isD2C || isAmazon // E5: the Platforms table and the Daily-spend-by-platform chart exist only where a channel has several platforms (D2C: Meta / Google, Amazon: SP / SD / SB)
  const tableTitle = isOverall ? 'Channels' : 'Platforms'
  const tableSub = isOverall ? 'click a row for clicks, CTR and CPC' : isD2C ? 'Meta, Google and manual marketing spend · sales split by each day’s spend share' : isAmazon ? 'Sponsored Products, Brands and Display' : `${tabLabel} ad spend and the sales it drives · click the row for clicks, CTR and CPC`
  const tableNotes = isOverall ? ['Sales = total channel sales ex GST, so ROAS is total-sales ROAS (same as P&L)', 'the line in each bar is that channel’s breakeven ROAS from P&L', 'click a row for clicks, CTR and CPC', 'CRED spend is one monthly manual figure']
    : isD2C ? ['Shopify sales are split between Meta and Google by each day’s spend share, so both show the same ROAS. Additional spend = manual marketing entries.']
    : isAmazon ? ['Amazon reports no total sales per ad type: sales, ROAS and orders are only available for the channel as a whole']
    : [`Sales = ${tabLabel} sales ex GST, so ROAS is total-sales ROAS (same as P&L) · the line in the bar is the channel’s breakeven ROAS from P&L`]

  // exports
  const exportItems = [
    ...(table && showSplit ? [{ label: `${isOverall ? 'Channels' : 'Platforms'} (CSV)`, onClick: () => window.__adsExportChannels?.() }] : []),
    ...(m.hasCampaigns ? [{ label: 'Campaigns (CSV)', onClick: () => window.__adsExportCampaigns?.() }] : []),
    { label: 'Products (CSV)', onClick: () => window.__adsExportProducts?.() },
    ...(isCred ? [] : [{ label: 'Daily spend (CSV)', onClick: () => exportCSV(m.dailyArr.map(d => ({ Date: d.date, Spend: Math.round(d.spend || 0), 'Revenue ex GST': Math.round(d.revenue || 0), ROAS: d.spend > 0 ? +(d.revenue / d.spend).toFixed(2) : '' })), `ads_daily_${(tab || 'overall').toLowerCase()}.csv`) }]),
  ]

  const tabs = AD_TAB_ORDER.map(id => m.platforms.find(p => p.id === id)).filter(Boolean)
  const rowsForStack = m.dayRows
  const stackTotals = m.series.map(s => ({ ...s, total: rowsForStack.reduce((t, r) => t + (r.spend[s.key] || 0), 0) }))
  const sc = m.series.map(s => ({ key: s.key, label: s.label }))
  const cells = useMemo(() => {
    if (!mt) return null
    const c = {}, tot = {}
    mt.months.forEach(mo => { c[mo.key] = {}; let ts = 0, tr = 0; mt.rows.forEach(r => { const cell = r.byMonth[mo.key]; c[mo.key][r.key] = monthMetricVal(cell, monthMetric); ts += cell?.spend || 0; tr += cell?.rev || 0 }); tot[mo.key] = monthMetric === 'spend' ? ts : monthMetric === 'revenue' ? tr : ts > 0 ? tr / ts : null })
    return { c, tot }
  }, [mt, monthMetric])
  const winL = monthly?.win
  const projected = useMemo(() => {
    if (!mt || !winL || monthMetric === 'roas' || !cells) return null
    const lastK = mt.months[mt.months.length - 1].key
    return projectLast(cells.tot[lastK], winL)
  }, [mt, winL, monthMetric, cells])
  const pairProj = useMemo(() => {
    if (!mt || !winL) return null
    const t = mt.total[mt.months[mt.months.length - 1].key] || {}, sp = projectLast(t.spend, winL), rv = projectLast(t.rev, winL)
    return sp || rv ? { spend: sp || t.spend || 0, rev: rv || t.rev || 0 } : null
  }, [mt, winL])
  const fmtM = monthMetric === 'roas' ? v => (v == null ? '—' : `${v.toFixed(2)}x`) : money

  const statusItems = [
    { c: '#2f7a55', t: <><b>Sales &amp; P&amp;L</b> {m.salesUpdated}</> },
    { c: m.beState === 'ready' ? '#2f7a55' : m.beState === 'none' ? '#9aa39e' : '#b8862b', t: <><b>Breakeven ROAS</b> {m.beState === 'ready' ? 'from P&L' : m.beState === 'none' ? 'not available for this tab' : 'loading from P&L…'}</> },
    { c: '#2f7a55', t: <><b>Ads</b> {m.adsSource}</> },
    ...(m.pendingNote ? [{ c: '#b8862b', t: <><b>Flipkart, Myntra</b> late reports</> }] : []),
  ]

  return (
    <div className="av2-root" style={{ display: 'flex', flexDirection: 'column', height: '100%', minWidth: 0 }}>
      <style>{PNL_V2_CSS}{ADS_V2_CSS}</style>
      <ScrollTabs activeKey={tab || 'All'} right={<StripControls filters={m.filter} exportItems={exportItems} />}>
        {tabs.map(p => {
          const allowed = !m.allowedTabs || m.allowedTabs.includes(m.keyMap[p.id])
          const isActive = p.id === 'All' ? !tab : tab === p.id
          return (
            <button key={p.id} type="button" onClick={() => { if (allowed) m.setTab(p.id === 'All' ? null : p.id) }} className={`stab${isActive ? ' active' : ''}`} aria-selected={isActive} role="tab" aria-disabled={!allowed} style={{ ...(p.id === 'All' ? { fontWeight: isActive ? 800 : 700, fontSize: 13 } : {}), ...(!allowed ? { opacity: 0.35, cursor: 'not-allowed' } : {}) }}>
              {p.logo && <img src={p.logo} alt="" style={{ width: 14, height: 14, borderRadius: 3, flexShrink: 0, objectFit: 'contain', filter: p.id === 'CRED' ? 'invert(1)' : 'none' }} />}
              {p.label}
            </button>
          )
        })}
      </ScrollTabs>
      <div className="page-scroll pg-strip" style={{ flex: 1, minHeight: 0 }}>
        <div className="sv2 av2">

          {/* Headline + KPIs + chart */}
          <section className="card" aria-label="Headline">
            <div className="hero">
              <div>
                <div className="lab">{m.heroLabel} <KpiTip t={`Total ad spend in the period. D2C includes manually entered additional marketing spend; Overall adds CRED's monthly figure. ▼ spend is green: less spend.${isOverall ? ' The P&L page leaves Myntra out of its ad spend (Myntra has no CM1 there), so its total is lower than this one.' : ''}`} /></div>
                <div className="big">
                  <button type="button" className="bigv" aria-pressed={metric === 'spend'} onClick={() => setMetric('spend')} title="Chart ad spend">{money(m.heroSpend)}</button>
                  <Delta value={pctChange(m.heroSpend, m.prevSpend)} lowerIsBetter />
                  {m.lagNote && <NotePill label="latest day still coming in" note={m.lagNote} />}
                  {filtered && <NotePill tone="grey" label={`Filtered: ${[...m.filter.selCat, ...m.filter.selSubCat].length > 1 ? `${[...m.filter.selCat, ...m.filter.selSubCat].length} selected` : [...m.filter.selCat, ...m.filter.selSubCat][0]}`} note={`Filtered by ${[...m.filter.selCat, ...m.filter.selSubCat].join(', ')}: the headline, KPIs, chart, campaigns and product tables follow the filter. The channel / platform tables, daily-by-channel chart, pacing and Last 6 months below are not filtered.`} />}
                </div>
                <div className="subl">{money(m.revenue)} {m.revLabel} · <b style={{ color: '#18221d' }}>{m.roas > 0 ? `${m.roas.toFixed(2)}x` : '—'}</b> total-sales ROAS · {m.prevSpend > 0 ? `${money(m.prevSpend)} in ${prevLabel}` : `no spend in ${prevLabel}`}</div>
              </div>
              {pacing && (
                <div className="pace" aria-label="Month pacing">
                  <div className="pt"><span>{pacing.monthLabel} pacing <Info text="Projection = spend so far ÷ days elapsed × days in the month. There is no budget source in the data, so this is a run-rate, not budget pacing." label="Pacing" /></span><span className="pv">{money(pacing.projected)}</span></div>
                  <div className="pbar"><i className="sp" style={{ width: `${Math.min(100, pacing.spent / Math.max(pacing.projected, pacing.lastMonth || 0) * 100)}%` }} /><i className="pj" style={{ left: `${Math.min(100, pacing.spent / Math.max(pacing.projected, pacing.lastMonth || 0) * 100)}%`, width: `${Math.max(0, (pacing.projected - pacing.spent) / Math.max(pacing.projected, pacing.lastMonth || 0) * 100)}%` }} />{pacing.lastMonth && <i className="mk" style={{ left: `${Math.min(99.5, pacing.lastMonth / Math.max(pacing.projected, pacing.lastMonth) * 100)}%` }} title={`${pacing.lastLabel} total`} />}</div>
                  <div style={{ display: 'flex', justifyContent: 'space-between' }}><span>{money(pacing.spent)} spent · {pacing.daysElapsed} of {pacing.daysInMonth} days</span>{pacing.lastMonth && <span>{pacing.lastLabel} {money(pacing.lastMonth)}</span>}</div>
                  <div style={{ marginTop: 4 }}>Run rate <b style={{ color: '#18221d' }}>{money(pacing.run)}/day</b> · on track for {money(pacing.projected)}{pacing.vsLast != null && <>, <b style={{ color: '#18221d' }}>{pacing.vsLast >= 0 ? '▲' : '▼'} {Math.abs(pacing.vsLast).toFixed(1)}%</b> vs {pacing.lastLabel}</>}</div>
                </div>
              )}
            </div>

            <div className="kpis">
              <div role="button" tabIndex={0} className="kpi" aria-pressed={metric === 'revenue'} onClick={() => setMetric('revenue')} onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setMetric('revenue') } }}>
                <div className="kl">Revenue ex GST <KpiTip t={TOTAL_SALES_ROAS_INFO + (isD2C ? ' D2C = Shopify India sales, International excluded.' : '')} /></div>
                <div className="kv">{money(m.revenue)}</div>
                <div className="ks"><Delta value={pctChange(m.revenue, m.prevRevenue)} /> <span>{isOverall ? `was ${m.prevRevenue > 0 ? money(m.prevRevenue) : '—'}` : isD2C ? 'D2C, International excluded' : `${tabLabel} sales ex GST`}</span></div>
              </div>
              <div role="button" tabIndex={0} className="kpi" aria-pressed={metric === 'roas'} onClick={() => setMetric('roas')} onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setMetric('roas') } }}>
                <div className="kl">ROAS <KpiTip t={`${TOTAL_SALES_ROAS_INFO} BE = breakeven ROAS from P&L (gross ex GST ÷ CM1): the ROAS at which profit after ads is zero.`} /></div>
                <div className="kv">{m.roas > 0 ? `${m.roas.toFixed(2)}x` : '—'}</div>
                <div className="ks"><Delta value={pctChange(m.roas, m.prevRoas)} />{!filtered && beTab != null && beTab !== Infinity ? <span className="becp" style={{ color: BE_COLOR[roasStatus.kind] }}>BE {beTab.toFixed(2)}x</span> : <span>was {m.prevRoas > 0 ? `${m.prevRoas.toFixed(2)}x` : '—'}</span>}</div>
              </div>
              <div className="kpi">
                <div className="kl">Orders <KpiTip t={filtered ? 'Not available by category.' : isOverall ? 'Orders of the ad channels only (EBO and offline are left out). Vendor Central and quick commerce report units, counted as orders. Same figure as the Sales page per channel.' : 'Same order count as the Sales page for this channel (Amazon: Seller Central orders + Vendor Central units, Flipkart: with its estimated days, quick commerce: units).'} /></div>
                <div className="kv">{filtered || ord.cur == null ? '—' : fmtN(Math.round(ord.cur))}</div>
                <div className="ks">{filtered ? <span>not by category</span> : <><Delta value={pctChange(ord.cur, ord.prev)} /> <span>{isOverall ? 'ad channels only' : isD2C ? 'Shopify orders' : 'orders'}</span></>}</div>
              </div>
              {isCred ? (
                <>
                  <div className="kpi"><div className="kl">Cost / order <KpiTip t="The monthly CRED figure ÷ orders." /></div><div className="kv">{m.cred?.spend > 0 && m.cred.orders > 0 ? moneyUnit(m.cred.spend / m.cred.orders) : '—'}</div><div className="ks"><span>spend ÷ orders</span></div></div>
                  <div className="kpi"><div className="kl">Units <KpiTip t="Items sold on CRED in the period." /></div><div className="kv">{fmtN(m.cred?.units || 0)}</div><div className="ks"><span>items sold</span></div></div>
                  <div className="kpi"><div className="kl">AOV <KpiTip t="Average order value, gross inc GST." /></div><div className="kv">{m.cred?.aov != null ? moneyUnit(m.cred.aov) : '—'}</div><div className="ks"><span>per order</span></div></div>
                </>
              ) : (
                <>
              {isD2C ? (
                <div className="kpi">
                  <div className="kl">CAC <KpiTip t={`Meta + Google spend + additional spend ÷ new customers (first Shopify order in the period). No previous new-customer count exists, so no ▲/▼.${filtered ? ' Not filtered by category.' : ''}`} /></div>
                  <div className="kv">{m.cac > 0 ? `₹${Math.round(m.cac).toLocaleString('en-IN')}` : '—'}</div>
                  <div className="ks"><span className="becp">—</span> <span>{fmtN(m.newCustomers)} new customers{filtered ? ' (unfiltered)' : ''}</span></div>
                </div>
              ) : (
                <div className="kpi">
                  <div className="kl">Cost / order <KpiTip t={filtered ? 'Not available by category.' : 'Ad spend ÷ orders.'} /></div>
                  <div className="kv">{filtered || cpo == null ? '—' : moneyUnit(cpo)}</div>
                  <div className="ks">{filtered ? <span>not by category</span> : <><Delta value={pctChange(cpo, prevCpo)} lowerIsBetter /> <span>spend ÷ orders</span></>}</div>
                </div>
              )}
              <div className="kpi">
                <div className="kl">CTR <KpiTip t={filtered ? 'Not available by category.' : 'Clicks ÷ impressions.'} /></div>
                <div className="kv">{filtered || !(m.impressions > 0) ? '—' : `${m.ctr.toFixed(2)}%`}</div>
                <div className="ks">{filtered ? <span>not by category</span> : <><Delta value={pctChange(m.ctr, m.prevCtr)} /> <span>{fmtBig(m.clicks)} clicks</span></>}</div>
              </div>
              <div className="kpi">
                <div className="kl">CPC <KpiTip t={filtered ? 'Not available by category.' : 'Spend ÷ clicks. CPM = cost per 1,000 impressions.'} /></div>
                <div className="kv">{filtered || !(m.clicks > 0) ? '—' : `₹${m.cpc.toFixed(2)}`}</div>
                <div className="ks">{filtered ? <span>not by category</span> : <><Delta value={pctChange(m.cpc, m.prevCpc)} lowerIsBetter /> <span>CPM {m.cpm > 0 ? `₹${Math.round(m.cpm)}` : '—'}</span></>}</div>
              </div>
                </>
              )}
            </div>

            {isCred ? (m.heroSpend > 0 || m.revenue > 0 ? <p className="note" style={{ margin: '14px 0 0' }}>CRED has no ad report: its spend is one manual figure per month, shared over the days by revenue. There is no daily spend, click or campaign data to chart, so the watchlist, campaigns and daily bars are left out for this tab.{!(m.heroSpend > 0) ? ` No CRED spend is entered for ${month3} yet, so ROAS and cost / order stay blank until it is.` : ''}</p> : <p className="empty" style={{ margin: '14px 0 0' }}>No CRED sales or spend in this period. Earlier months are in Last 6 months below.</p>) : (
              <>
            <div className="chead">
              <span>Charting <b>{metricName}</b> · click Ad spend, Revenue or ROAS above to chart it instead{metric !== 'spend' ? ' · previous period is shown for spend only' : ''}</span>
              <select className="inp" aria-label="Chart period" value={gran} onChange={e => setGran(e.target.value)}><option value="daily">Daily</option><option value="weekly">Weekly</option><option value="monthly">Monthly</option></select>
            </div>
            <MetricChart points={chart.points} hi={chart.hi} lo={chart.lo} metric={metric} fmtValue={fmtVal} height={vw >= 1440 ? 260 : 164} />
            <div className="legend">
              <span><i className="ln" />{+m.start.slice(8)} – {+m.end.slice(8)} {rangeMon(m.start, m.end)}</span>{chart.points.some(p => p.prev != null) && <span><i className="ln d" />{prevLabel}</span>}{chart.points.some(p => p.partial) && <span><i className="ln d" />today, partial day (not in highest / lowest)</span>}
              {metric !== 'roas' && chart.hi != null && <span style={{ marginLeft: 'auto' }}><i className="av2-dot" style={{ background: '#1f5a3d' }} />highest-{metric === 'spend' ? 'spend' : 'revenue'} {gran === 'daily' ? 'day' : gran === 'weekly' ? 'week' : 'month'}</span>}
              {metric !== 'roas' && chart.lo != null && chart.points.length > 2 && <span><i className="av2-dot" style={{ background: '#5e9a78' }} />lowest-{metric === 'spend' ? 'spend' : 'revenue'} {gran === 'daily' ? 'day' : gran === 'weekly' ? 'week' : 'month'}</span>}
            </div>
            {(tab === 'Flipkart' || tab === 'Myntra') && chart.points.some(p => p.pending) && <p className="foot pnote" role="note"><span className="pn">◌</span> {m.pendingNote.replace(/^◌ /, '')} · ○ marks them on the chart, left out of the revenue and ROAS views</p>}
              </>
            )}
          </section>

          {/* What to do: action cards (not under a category filter: the rules read the whole tab) */}
          {!isCred && !filtered && <AdsActions model={{
            tab: m.tab, tabLabel, start: m.start, end: m.end, watch: m.watch, productRows: m.productRows, beByProd: m.beByProd, prevByProd: m.prevByProd,
            campaigns: (m.campaigns || []).filter(c => !m.campaignPlatforms || m.campaignPlatforms.includes(c.platform)), campaignsStatus: m.campaignsStatus,
            adTypes: (m.ads?.byAdType || []).filter(r => !m.campaignPlatforms || m.campaignPlatforms.includes(r.platform)),
            channelRows: isOverall && table ? table.rows : [], channelBE: m.channelBE, tabBE: m.tabBE, unattributed: m.unattributed, totalSpend: m.totalSpendForShare,
          }} />}

          {/* Is the spend working? */}
          {<>
          {!isCred && <SectionHeading title="Spend and return" note={working || undefined} />}
          {table && showSplit && (
            <ChannelsTable title={tableTitle} subtitle={tableSub} kind={isOverall ? 'Channel' : 'Platform'} rows={table.rows} total={table.total} onOpen={isOverall ? id => m.setTab(id) : null}
              ordersInfo={isOverall ? 'Ad channels only. Vendor Central and quick commerce report units, counted as orders.' : null} bePending={bePending} noBe={noBe} rowNotes={rowNotes} logos={logos} notes={tableNotes}
              roasInfo={`Breakeven = the ROAS at which profit after ads is zero (gross ex GST ÷ CM1, from P&L). The dark line marks it at the same spot on every row, so each bar reads how far past breakeven the channel is. Green at +15% or more, amber 0–15%, red below.${isD2C ? ' Meta and Google share Shopify sales by each day’s spend share, so their ROAS is the same by design.' : ''}`} />
          )}
          </>}
          {!credLike && <WatchTable watch={m.watch} prevLabel={prevLabel} onShow={onShow} rulesLines={m.watch?.rulesLines || []} unattributed={m.unattributed} />}

          {isCred && m.cred && <><SectionHeading title="Revenue by category" note="CRED sales by category and product" /><CredTable cred={m.cred} /></>}
          {!isCred && <>
          <SectionHeading title="Campaigns and products" note="campaigns and the products they push" />
          {m.hasCampaigns && <CampaignsTable campaigns={m.campaigns} status={m.campaignsStatus} onRetry={m.campaignsRetry} tabLabel={tabLabel} platforms={m.campaignPlatforms} productRows={m.productRows} beByProd={m.beByProd} flagsByKey={m.watch?.flagsByKey || {}} prevByProd={m.prevByProd} prevLabel={prevLabel} tabSpend={m.heroSpend} pillRef={campPill} filtered={filtered} hasLink selCat={m.filter.selCat} selSubCat={m.filter.selSubCat} />}
          <ProductsTable tabLabel={tabLabel} productRows={m.productRows} categoryRows={m.categoryRows} extraRows={m.extraRows} unattributed={m.unattributed} totalSpend={m.totalSpendForShare} beByProd={m.beByProd} flagsByKey={m.watch?.flagsByKey || {}} prevByProd={m.prevByProd} prevByCat={m.prevByCat} prevLabel={prevLabel} pillRef={prodPill} filtered={filtered} />

          </>}
          {<>
          {/* Over time */}
          <SectionHeading title="Trend over time" />
          {showSplit && <section className="card" aria-label="Daily spend by channel">
            <div className="ct"><div><h3>Daily spend by {isOverall ? 'channel' : 'platform'}</h3> <span className="s">{isOverall ? 'stacked by channel · hover a bar for each channel\'s spend' : 'stacked by platform'}</span></div>
              <Seg value={dailyMode} onChange={setDailyMode} options={[['abs', '₹ stacked'], ['share', 'Share %']]} label="Daily spend view" /></div>
            <StackedDaily rows={rowsForStack} series={sc} mode={dailyMode} />
            <div className="legend">{stackTotals.map(s => <span key={s.key}><i className="av2-dot" style={{ background: chColor(s.key) }} />{s.label} <b style={{ color: '#18221d' }}>{money(s.total)}</b></span>)}</div>
            {m.pendingNote && <p className="foot">◌ {m.pendingNote.replace(/^◌ /, '')}</p>}
          </section>}
          <section className="card" aria-label="Last 6 months">
            <div className="ct"><div><h3>Last 6 months</h3> <span className="s">{isCred ? 'revenue ex GST per month (the CRED spend is one manual figure per month and is not charted)' : 'ad spend and revenue ex GST per month'}{isCred ? '' : ' · hover a month for ROAS'} · fixed months, not the date picker{filtered ? ' · not filtered by category' : ''}</span></div></div>
            {!mt || !cells ? <CardState loading={monthly?.status !== 'error'} error={monthly?.status === 'error' ? true : null} retry={monthly?.retry} shape="chart" height={220} label="Loading the last 6 months" keepHeight={false} /> : (
              <>
                <MonthlyPairs months={mt.months} total={mt.total} proj={pairProj} noSpend={isCred} />
                <div className="legend">{!isCred && <span><i className="av2-dot" style={{ background: PAIR_SPEND }} />Spend</span>}<span><i className="av2-dot" style={{ background: PAIR_REV }} />Revenue ex GST</span></div>
                {isOverall && <div className="chead" style={{ marginTop: 14 }}><span>By channel, per month</span><Seg value={monthMetric} onChange={setMonthMetric} options={[['spend', 'Spend'], ['revenue', 'Revenue'], ['roas', 'ROAS']]} label="Monthly metric" /></div>}
                {isOverall && <div className="tw" style={{ marginTop: 4 }}>
                  <table className="atbl mt" style={{ minWidth: 700 }}>
                    <thead><tr><th className="l">{isOverall ? 'Channel' : 'Series'}</th>{mt.months.map((mo, i) => <th key={mo.key} className="r">{i === mt.months.length - 1 && mo.partial ? `${mo.label} (so far)` : mo.label}</th>)}<th className="r">Trend</th></tr></thead>
                    <tbody>
                      {mt.rows.map(r => {
                        const vals = mt.months.map(mo => monthMetricVal(r.byMonth[mo.key], monthMetric))
                        return (
                          <tr key={r.key}><td className="l"><div className="nm"><span className="chk"><i className="av2-dot" style={{ background: chColor(r.key) }} />{logos[r.key] ? <img src={logos[r.key]} alt="" className="lgi" /> : null}</span><b>{r.label}</b></div></td>
                            {vals.map((v, i) => { const d = i > 0 ? pctChange(v, vals[i - 1]) : null; return <td key={i} className="r"><span className="cell">{d != null && Math.abs(d) >= 0.5 && monthMetric !== 'roas' ? <small>{d > 0 ? '▲' : '▼'}{Math.abs(d).toFixed(0)}%</small> : null}{fmtM(v)}</span></td> })}
                            <td className="r"><Spark values={vals} mark /></td></tr>
                        )
                      })}
                    </tbody>
                    <tfoot><tr className="tot"><td className="l"><b>Total</b></td>{mt.months.map(mo => <td key={mo.key} className="r b">{fmtM(cells.tot[mo.key])}</td>)}<td /></tr></tfoot>
                  </table>
                </div>}
                <p className="foot">{(() => { const L = mt.months[mt.months.length - 1], pt = L.partial ? String(L.partial).replace('–', ' – ') : null, full = FULL_MON[MONS.indexOf(String(L.label).slice(0, 3))] || L.label; return `${pt ? `${full} = ${pt} so far${pairProj ? ' (solid) + projected at today’s run rate (hatched)' : ''}${isOverall ? ' · ' : '.'}` : ''}${isOverall ? `▲/▼ vs the month before${projected ? `; ${L.label} change uses the projection` : ''}.` : ''}` })()}</p>
              </>
            )}
          </section>

          </>}

          <section className="card" aria-label="Data status">
            <div className="status">{statusItems.map((s, i) => <span key={i}><i style={{ background: s.c }} />{s.t}</span>)}</div>
            <p className="foot" style={{ textAlign: 'right' }}>Hover ⓘ for definitions · ▲/▼ compare with {prevLabel} · rule bars from the approved P&amp;L targets</p>
          </section>
        </div>
      </div>
    </div>
  )
}

const FULL_MON = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
const MONS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const rangeMon = (s, e) => (s.slice(5, 7) === e.slice(5, 7) ? MONS[+s.slice(5, 7) - 1] : `${MONS[+s.slice(5, 7) - 1]}–${MONS[+e.slice(5, 7) - 1]}`)
const monthMetricVal = (cell, metric) => monthValue(cell, metric)
