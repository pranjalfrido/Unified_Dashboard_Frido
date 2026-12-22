import { useState } from 'react'
import { C } from '../utils.js'
import { BAR_ONE } from '../shell/seriesPalette.js'
import { rsTotal as fmt, rsUnit } from '../responsive/phoneMoney.js'
import { marketingData, ROAS_FORMULA } from './desktop/marketingData.js'
import KpiTile from '../responsive/KpiTile.jsx'
import DeltaBadge from '../responsive/DeltaBadge.jsx'
import InfoPopover from '../responsive/InfoPopover.jsx'

// Overview > Marketing (phone / tablet): ad spend, ROAS, CAC (D2C), ad spend % of sales, and the platform rows, from the same
// marketingData() the desktop card uses. Shown only with the overview:ads section (src/overview/sectionAccess.js), like the desktop.
const M = C.m
const roasTxt = v => (v == null ? '—' : `${v.toFixed(2)}x`)
const TOP = 4
const NOTE = "Each row's ROAS is that channel's ex-GST sales ÷ its ad spend (D2C = Shopify sales ÷ Meta + Google spend). Channels with no spend are not listed. Same numbers as the Ads page."

export default function MarketingMobile({ data, custKpis = {}, custPrev = {}, partial = false, onOpenAds }) {
  const [all, setAll] = useState(false)
  const m = marketingData({ ads: data.ads, chMap: data.chMap, prevChMap: data.prevChMap, prevFallback: { Shopify: data.shopify?.prevExcRev, Amazon: data.amzSC?.prevExcRev, Flipkart: data.flipkart?.prevExcRev }, cred: data.cred, custKpis, custPrev })
  const d = x => (partial ? null : x)
  const rows = all ? m.rows : m.rows.slice(0, TOP)
  const rest = m.rows.slice(TOP)
  return (
    <section aria-label="Marketing" style={{ background: M.card, borderRadius: M.radius.card, padding: 16, boxShadow: M.cardShadow, minWidth: 0 }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
        <h2 style={{ margin: 0, fontSize: M.type.cardTitle, fontWeight: 700, color: M.ink, display: 'inline-flex', alignItems: 'center', gap: 6 }}>Marketing<InfoPopover title="Marketing" text={NOTE} /></h2>
        {onOpenAds && <button type="button" onClick={onOpenAds} style={{ border: 'none', background: 'none', color: M.green, fontSize: 13, fontWeight: 600, minHeight: 44, padding: 0, cursor: 'pointer', fontFamily: 'var(--font)' }}>Open Ads →</button>}
      </div>
      <div style={{ fontSize: 12, color: M.muted, marginTop: -6, marginBottom: 10 }}>ad spend and return</div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0,1fr))', gap: 8 }}>
        <KpiTile label="Ad spend" value={fmt(m.spend)} delta={d(m.spendDelta)} deltaNeutral def="Total ad spend across all platforms in the range (same as the Ads page)." />
        <KpiTile label="ROAS" value={roasTxt(m.roas)} deltaHidden def={ROAS_FORMULA} />
        <KpiTile label="CAC (D2C)" value={m.cac != null ? rsUnit(m.cac) : '—'} delta={d(m.cacDelta)} lowerIsBetter def="D2C customer acquisition cost (Customer page formula)." />
        <KpiTile label="Ad spend % sales" value={m.spendPct != null ? `${m.spendPct.toFixed(1)}%` : '—'} delta={d(m.spendPctDelta)} deltaPts lowerIsBetter def="Ad spend ÷ ex-GST sales of the channels that run ads (1 ÷ ROAS). Change is in percentage points vs the previous period." />
      </div>
      <div style={{ marginTop: 12 }}>
        {rows.map(r => (
          <div key={r.key} style={{ display: 'grid', gridTemplateColumns: 'minmax(0,1fr) auto', alignItems: 'baseline', columnGap: 10, padding: '8px 0', borderTop: `1px solid ${M.line}` }}>
            <span style={{ fontSize: M.type.listValue, fontWeight: 600, color: M.ink, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{r.name}</span>
            <span style={{ display: 'inline-flex', alignItems: 'baseline', gap: 8, justifyContent: 'flex-end' }}>
              <b style={{ fontSize: M.type.listValue, fontVariantNumeric: 'tabular-nums' }}>{fmt(r.spend)}</b>
              <span style={{ minWidth: 52, textAlign: 'right' }}>{partial || r.delta == null ? <span style={{ fontSize: 12, color: M.muted }}>—</span> : <DeltaBadge delta={r.delta} neutral size={12} />}</span>
            </span>
            <span aria-hidden="true" style={{ gridColumn: '1 / -1', height: 3, background: M.line, borderRadius: 2, overflow: 'hidden', margin: '5px 0 3px' }}><i style={{ display: 'block', height: '100%', width: `${Math.max(1, Math.min(100, r.share))}%`, background: BAR_ONE, borderRadius: 2 }} /></span>
            <span style={{ gridColumn: '1 / -1', fontSize: 12, color: M.muted, fontVariantNumeric: 'tabular-nums' }}>{r.share.toFixed(1)}% of spend · ROAS {roasTxt(r.roas)}</span>
          </div>
        ))}
      </div>
      {rest.length > 0 && <button type="button" onClick={() => setAll(a => !a)} style={{ marginTop: 8, width: '100%', minHeight: 44, borderRadius: 12, border: `1px solid ${M.line}`, background: '#fff', color: M.green, fontSize: 13.5, fontWeight: 600, cursor: 'pointer', fontFamily: 'var(--font)' }}>{all ? `Show top ${TOP}` : `Show all ${m.rows.length} platforms · + ${fmt(rest.reduce((a, r) => a + r.spend, 0))}`}</button>}
    </section>
  )
}
