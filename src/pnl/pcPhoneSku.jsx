import { useState } from 'react'
import { monthLabel, basisOf, packBasisLabel, bandLabel, aspInfo } from './productCostViews.js'
import { unit, total, fmtDate, signedPct } from './productCostFmt.js'
import { useApi, RULE } from './pcDetailApi.js'
import { CogsPill, SectionHead, BuildUp, Codes } from './pcPhoneKit.jsx'
import { M, AMBER, AMBER_BG, GOOD, GOOD_BG, BAD, BAD_BG, NUMS, nSkus, rupee, rate, buildUpOf, BUILD_COLORS } from './pcPhoneData.js'
import { ReviewBlock, ExcludeAction, PkgOverrideAction, ExcludedLines, PkgPurchaseLines } from './pcReviewParts.jsx'
import { MListLoading } from '../shell/Skeleton.jsx'

// Product Cost phone view: the SKU cost row and the SKU sheet (path line + phone layout of the laptop drawer's content).
// Display only: same figures as the laptop drawer (ProductCostDetail.jsx), laid out as rows instead of tables.
const grey = { fontSize: 12, lineHeight: '16px', color: M.muted }
const one = { whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }
const NB = String.fromCharCode(160) // no-break space: flex items drop plain edge spaces
// SKU cost row (sub-category or SKU level), three lines:
//   name (bold, up to 2 lines)                  Sales 60d (bold)
//   N SKUs · Category · Source (grey)            COGS % pill
//   COGS ₹x · ASP ₹y · ±z% vs Sep  — full width, never cut
export function CostRow({ it, partial, prevLabel, onClick, last = false }) {
  const meta = (it.kind === 'sub' ? [nSkus(it.n), it.cat, it.src] : [it.sub, it.src]).filter(Boolean).join(' · ')
  const l3 = [`COGS ${rupee(it.cogs)}`, `ASP ${rupee(it.asp)}`, !partial && it.d != null ? `${signedPct(it.d).replace('-', '−')} vs ${prevLabel}` : null].filter(Boolean).join(' · ')
  const Tag = onClick ? 'button' : 'div'
  return (
    <Tag type={onClick ? 'button' : undefined} onClick={onClick} className="pcm-row pcm-cost"
      style={{ display: 'grid', gridTemplateColumns: 'minmax(0,1fr) auto', columnGap: 10, rowGap: 2, alignItems: 'center', width: '100%', minHeight: 64, padding: '11px 0', border: 'none', borderBottom: last ? 'none' : `1px solid ${M.line}`,
        background: 'transparent', textAlign: 'left', fontFamily: 'var(--font)', color: M.ink, cursor: onClick ? 'pointer' : 'default' }}>
      <span className="pcm-name" style={{ alignSelf: 'start', display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden', fontSize: M.type.listValue, fontWeight: 700, lineHeight: '17px' }}><Codes>{it.name}</Codes></span>
      <span className="pcm-val" style={{ alignSelf: 'start', fontSize: M.type.listValue, fontWeight: 700, lineHeight: '17px', whiteSpace: 'nowrap', textAlign: 'right', ...NUMS }}>{it.sales ? total(it.sales) : '—'}</span>
      <span className="pcm-meta" style={{ ...grey, ...one, minWidth: 0 }}>{meta}</span>
      <span style={{ textAlign: 'right' }}><CogsPill pct={it.pct} style={{ marginTop: 0 }} /></span>
      <span className="pcm-l3" style={{ ...grey, gridColumn: '1 / -1', whiteSpace: 'nowrap', marginTop: 1, ...NUMS }}>{l3}</span>
    </Tag>
  )
}

// SKU sheet subtitle: one grey line "‹ Category › Sub-category · Source · Oct 26". The sub-category gives way (…) first;
// with a sheet to go back to, the line is the back link.
export function SkuPath({ cat, sub, src, month, onBack }) {
  const inner = (
    <span style={{ display: 'flex', alignItems: 'baseline', minWidth: 0, whiteSpace: 'nowrap', ...grey }}>
      <span style={{ flex: 'none' }}>{onBack ? `‹${NB}` : ''}{cat || '—'}{sub ? `${NB}›${NB}` : ''}</span>
      {sub && <span style={{ minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis' }}>{sub}</span>}
      <span style={{ flex: 'none' }}>{[src, month].filter(Boolean).map(x => `${NB}·${NB}${x}`).join('')}</span>
    </span>
  )
  if (!onBack) return <span className="pcm-path" style={{ display: 'block', minWidth: 0 }}>{inner}</span>
  return (
    <button type="button" className="pcm-path" onClick={onBack} aria-label={`Back to ${sub || cat}`}
      style={{ display: 'block', maxWidth: '100%', minWidth: 0, padding: '6px 0', margin: '-6px 0', border: 'none', background: 'none', textAlign: 'left', fontFamily: 'var(--font)', cursor: 'pointer' }}>{inner}</button>
  )
}

// One phone detail row: left lines, right value lines. Fixed padding; text wraps or ellipsises, never squeezes a column.
function DRow({ l1, l2, l3, r1, r2, onClick, open, last, children }) {
  const Tag = onClick ? 'button' : 'div'
  return (
    <div style={{ borderBottom: last ? 'none' : `1px solid ${M.line}` }}>
      <Tag type={onClick ? 'button' : undefined} onClick={onClick} aria-expanded={onClick ? !!open : undefined} className="pcm-drow"
        style={{ display: 'grid', gridTemplateColumns: 'minmax(0,1fr) auto', columnGap: 10, alignItems: 'start', width: '100%', padding: '10px 0', border: 'none', background: 'none', textAlign: 'left', fontFamily: 'var(--font)', color: M.ink, cursor: onClick ? 'pointer' : 'default' }}>
        <span style={{ minWidth: 0 }}>
          <span style={{ display: 'block', fontSize: 13, fontWeight: 600, lineHeight: '17px', ...one }}>{l1}</span>
          {l2 && <span style={{ display: 'block', fontSize: 12.5, lineHeight: '17px', marginTop: 1, ...one }}>{l2}</span>}
          {l3 && <span style={{ display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden', ...grey, marginTop: 1 }}>{l3}</span>}
        </span>
        <span style={{ textAlign: 'right', ...NUMS }}>
          <span style={{ display: 'block', fontSize: 13, fontWeight: 700, lineHeight: '17px', whiteSpace: 'nowrap' }}>{r1}</span>
          {r2 && <span style={{ display: 'block', ...grey, marginTop: 1, whiteSpace: 'nowrap' }}>{r2}</span>}
        </span>
      </Tag>
      {children}
    </div>
  )
}
const pill = (fg, bg) => ({ display: 'inline-block', fontSize: 12, fontWeight: 600, lineHeight: '18px', color: fg, background: bg, borderRadius: 999, padding: '1px 8px', whiteSpace: 'nowrap' })
const SHIP = { complete: [GOOD, GOOD_BG, 'Complete'], pending: [AMBER, AMBER_BG, 'Charges pending'], flagged: [BAD, BAD_BG, 'Flagged'] }

// Purchase lines: date · voucher / vendor / Tally name; qty × rate and value on the right.
function Lines({ data, overall, rv, sku }) {
  const lines = data.lines?.length ? data.lines : data.sourceLines || []
  if (!lines.length && overall) return null
  // One Tally name for every line: shown once under the heading instead of on each row.
  const common = lines.length && lines[0].name && lines.every(l => l.name === lines[0].name) ? lines[0].name : null
  return (
    <div id="pcm-lines">
      <SectionHead>{overall ? 'Domestic purchase lines' : 'Purchase lines'}</SectionHead>
      {!data.lines?.length && data.sourceMonth && <div style={{ ...grey, marginTop: 2 }}>None this month, rate carried from {monthLabel(data.sourceMonth)}</div>}
      {common && <div className="pcm-tally" style={{ ...grey, marginTop: 2 }}>{common}</div>}
      {lines.map((l, i) => <DRow key={i} l1={[fmtDate(l.date), l.voucher].filter(Boolean).join(' · ')} l2={l.vendor} l3={common ? null : l.name}
        r1={total(l.value)} r2={`${l.qty.toLocaleString('en-IN')} × ${rate(l.rate)}`} last={i === lines.length - 1}>
        {rv?.can && <ExcludeAction rv={rv} line={l} ledger="domestic" sku={sku} phone />}</DRow>)}
      {!lines.length && <div style={{ ...grey, padding: '8px 0' }}>No purchase lines.</div>}
    </div>
  )
}

// Import shipments: invoice · date / vendor / status; landed ₹/unit and goods on the right; tap → its charge vouchers.
function Shipments({ data }) {
  const [open, setOpen] = useState(null)
  const list = data.shipments || []
  if (!list.length) return null
  return (
    <div id="pcm-ships">
      <SectionHead>Import shipments</SectionHead>
      {data.sourceMonth && <div style={{ ...grey, marginTop: 2 }}>Landed rate carried from {monthLabel(data.sourceMonth)}</div>}
      {list.map((s, i) => {
        const st = SHIP[s.status] || SHIP.complete
        const isOpen = open === s.id
        return (
          <DRow key={s.id} l1={`${s.voucher} · ${fmtDate(s.date)}`} l2={s.vendor} l3={<span style={pill(st[0], st[1])}>{st[2]}</span>}
            r1={`${unit(s.landed / (s.qty || 1))}/unit`} r2={`goods ${total(s.goods)}`} onClick={() => setOpen(isOpen ? null : s.id)} open={isOpen} last={i === list.length - 1}>
            {isOpen && (
              <div style={{ margin: '0 0 10px', padding: '2px 10px', borderRadius: M.radius.tile, background: M.soft }}>
                <div style={{ ...grey, padding: '6px 0 2px', ...NUMS }}>{`Qty ${Math.round(s.qty).toLocaleString('en-IN')} · $${Math.round(s.usd).toLocaleString('en-IN')} × ${s.roe?.toFixed(2)} · duty ${total(s.duty)} · freight ${total(s.freight)} · CHA ${total(s.cha)}`}</div>
                {(s.charges || []).map((c, j) => (
                  <DRow key={j} l1={c.ledger} l2={null} r1={total(c.toSku)} r2="to this SKU" last={j === s.charges.length - 1}
                    l3={<>{[c.voucher, RULE[c.rule] || 'not linked', c.days != null ? `${c.days} day${c.days === 1 ? '' : 's'}` : null].filter(Boolean).join(' · ')}
                      {c.flag && <span style={{ display: 'block', color: AMBER }}>{c.flag === 'over60' ? `${(c.ratio * 100).toFixed(0)}% of goods: check` : 'Part not linked'}</span>}</>} />
                ))}
                {!s.charges?.length && <div style={{ ...grey, padding: '8px 0' }}>No charge vouchers linked yet.</div>}
              </div>
            )}
          </DRow>
        )
      })}
    </div>
  )
}

function Bom({ bom, rv, month, months }) {
  const from = b => (b.basis === 'ledger' ? 'Packaging ledger' : b.basis === 'carried' ? `Ledger, carried from ${monthLabel(b.from)}` : b.basis === 'master' ? 'Master (fallback)' : b.basis === 'override' ? `Review override from ${monthLabel(b.from)}` : 'Missing')
  return (
    <div>
      <SectionHead>Packaging BOM</SectionHead>
      {bom.length ? bom.map((b, i) => <DRow key={i} l1={<Codes>{b.pkgSku}</Codes>} l2={null} l3={[b.name, from(b)].filter(Boolean).join(' · ')} r1={unit(b.cost)} r2={`qty ${b.qty} / unit`} last={i === bom.length - 1}>
        {rv?.can && <PkgOverrideAction rv={rv} b={b} month={month} months={months} phone />}</DRow>)
        : <div style={{ ...grey, padding: '6px 0' }}>No packaging BOM for this SKU, so packaging is ₹0.</div>}
    </div>
  )
}

// 6-month COGS per unit: stacked columns in the build-up colours, ₹ (whole) above each, month under it; no axes.
const TREND_PARTS = [['product', 'Goods', BUILD_COLORS.goods], ['duty', 'Duty', BUILD_COLORS.duty], ['fc', 'Freight + CHA', BUILD_COLORS.fc], ['packaging', 'Packaging', BUILD_COLORS.pack], ['dexp', 'Direct exp', BUILD_COLORS.dexp]]
const BAR_H = 110
function PhoneTrend({ trend }) {
  if (!trend.length) return null
  const val = (t, k) => Number(t[k]) || 0
  const has = t => t.product != null
  const sum = t => TREND_PARTS.reduce((a, [k]) => a + val(t, k), 0)
  const max = Math.max(...trend.filter(has).map(sum), 0) || 1
  const used = TREND_PARTS.filter(([k]) => trend.some(t => val(t, k) > 0))
  const cols = { display: 'grid', gridTemplateColumns: `repeat(${trend.length}, minmax(0,1fr))`, gap: 6 }
  return (
    <div className="pcm-trend">
      <SectionHead>6-month COGS trend · per unit</SectionHead>
      <div role="img" aria-label={trend.map(t => `${monthLabel(t.m)} ${has(t) ? rupee(t.cogs ?? sum(t)) : 'no cost'}`).join(', ')} style={{ ...cols, alignItems: 'end', marginTop: 8 }}>
        {trend.map(t => (
          <div key={t.m} style={{ display: 'flex', flexDirection: 'column', justifyContent: 'flex-end', minWidth: 0, height: BAR_H + 18 }}>
            <span style={{ fontSize: 11, lineHeight: '14px', color: M.muted, textAlign: 'center', whiteSpace: 'nowrap', marginBottom: 3, ...NUMS }}>{has(t) ? rupee(t.cogs ?? sum(t)) : '—'}</span>
            <div style={{ display: 'flex', flexDirection: 'column-reverse', height: has(t) ? Math.max(2, Math.round((sum(t) / max) * BAR_H)) : 0, borderRadius: '4px 4px 0 0', overflow: 'hidden' }}>
              {has(t) && used.map(([k, , c]) => <div key={k} style={{ flex: `0 0 ${(val(t, k) / (sum(t) || 1)) * 100}%`, background: c }} />)}
            </div>
          </div>
        ))}
      </div>
      <div style={{ ...cols, borderTop: `1px solid ${M.line}`, paddingTop: 4 }}>
        {trend.map(t => <span key={t.m} style={{ fontSize: 11, color: M.muted, textAlign: 'center', whiteSpace: 'nowrap' }}>{monthLabel(t.m)}</span>)}
      </div>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '3px 12px', fontSize: 12, color: '#3d4642', marginTop: 8 }}>
        {used.map(([k, l, c]) => <span key={k} style={{ whiteSpace: 'nowrap' }}><b style={{ color: c }} aria-hidden="true">■</b> {l}</span>)}
      </div>
    </div>
  )
}

const chip = { display: 'inline-block', fontSize: 12, fontWeight: 600, lineHeight: '18px', color: '#3d4642', background: '#eceae6', borderRadius: 999, padding: '1px 8px', whiteSpace: 'nowrap' }

// SKU sheet body below the stat tiles: build-up (basis chips, bar, P&L COGS today), then purchase lines / shipments,
// packaging BOM and the 6-month trend. Same request and figures as the laptop drawer.
// rv (reviewers): review block with big buttons, Exclude / Override actions; onNext(item): "Approve & next".
export function SkuPhoneDetail({ source, sku, month, row, skuInfo, rv = null, months = [], onNext = null }) {
  const key = sku && month ? `${source}|${sku}|${month}|${rv?.ver || 0}` : null
  const { loading, data, error, retry } = useApi(key, { action: 'detail', ...(source !== 'domestic' ? { source } : {}), sku, month })
  const cur = row?.cur > 0 ? row.cur : null
  const chips = row ? [basisOf(row).label, row.pb === 'noBom' ? 'No BOM' : null, row.band != null ? `Band ${bandLabel(row.band)}` : null].filter(Boolean) : []
  const sold = aspInfo(skuInfo)
  return (
    <div>
      {rv?.can && <div style={{ marginTop: 4 }}><ReviewBlock rv={rv} k={sku} month={month} row={row} months={months} onNext={onNext} phone /></div>}
      <SectionHead>COGS build-up · per unit</SectionHead>
      {chips.length > 0 && <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, margin: '6px 0 8px' }}>{chips.map(c => <span key={c} style={chip}>{c}</span>)}
        {row?.pb && row.pb !== 'noBom' && row.pb !== 'ledger' && <span style={{ ...chip, color: AMBER, background: AMBER_BG }}>{packBasisLabel(row.pb)}</span>}</div>}
      <BuildUp parts={buildUpOf([row], { [row.k]: skuInfo })} />
      {cur && <div className="pcm-cur" style={{ fontSize: 12.5, color: M.ink, marginTop: 8, ...NUMS }}>P&amp;L COGS today <b>{unit(cur)}</b> · {signedPct((row.cogs - cur) / cur).replace('-', '−')}</div>}
      {row?.prov && <div style={{ fontSize: 12, color: AMBER, marginTop: 4 }}>Provisional: import charges pending</div>}
      {!sold && <div style={{ ...grey, marginTop: 4 }}>Not sold in the last 60 days.</div>}
      {loading && <MListLoading rows={3} label="Loading purchase detail" />}
      {error && <MListLoading rows={3} label="Loading purchase detail" error={error} retry={retry} />}
      {data && <>
        {source !== 'domestic' && <Shipments data={data} />}
        {source !== 'import' && <Lines data={data} overall={source === 'overall'} rv={rv} sku={sku} />}
        <Bom bom={data.bom || []} rv={rv} month={month} months={months} />
        {rv?.can && <PkgPurchaseLines rv={rv} list={data.pkgPurchase} phone />}
        {rv?.can && data.excludedLines?.length > 0 && <div style={{ marginTop: 12 }}><ExcludedLines rv={rv} lines={data.excludedLines} phone /></div>}
        <PhoneTrend trend={data.trend || []} />
      </>}
    </div>
  )
}
