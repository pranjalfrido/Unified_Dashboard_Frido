// The one loading kit for the desktop / new layout (Round 5, item 5).
//
//   <Skeleton shape="tiles" | "chart" | "table" />   three shapes, fixed height, soft shimmer (none under prefers-reduced-motion)
//   <CardState loading error retry shape height>     one card: skeleton -> "Still loading" after 8 s -> error + Try again -> children
//   <CardError retry />                              "Couldn't load this card" + Try again, only for the card that failed
//   <PageSkeleton />                                 a whole page of per-card skeletons (tile row, chart, table) while ONE payload is on its way
//   useStillLoading(active)                          true once a card has been loading for 8 s
//
// Desktop callers gate on isDesktopNL(). Phone / tablet (< 1024 px) use the SAME components with `m` (the phone-shaped variant:
// 2-column tiles, mobile chart height, 5 ranked-list rows, segment pills) and gate on isPhoneShell() / live in phone-only components:
//   <MSkeletonStack kind="dash|list|detail" />       phone page of per-card skeletons while ONE payload is on its way
//   <MCardState> = <CardState m>                      one phone card
//   <ReloadVeil m />                                  phone reload sweep below the page header
import { useEffect, useRef, useState } from 'react'
import { ensureSkeletonCss } from './skeletonCss.js'
import { isDesktopNL, isPhoneShell } from './seriesPalette.js'
import { useStillLoading, STILL_LOADING_TEXT, ERROR_TEXT, SK_HEIGHT, SK_M, skMHeight, PAGE_LAYOUTS } from './skeletonKit.js'
import { useBreakpoint } from '../responsive/useBreakpoint.js'

const Bar = ({ w = '100%', h = 12, style, className = '' }) => <span className={`nsk-b ${className}`.trim()} style={{ width: w, height: h, ...style }} />

export function Skeleton({ shape = 'chart', height, rows = 5, tiles: tilesProp, cols, label = 'Loading', className = '', m = false, note = null }) {
  ensureSkeletonCss()
  if (m) return <MSkeleton shape={shape} height={height} rows={rows} tiles={tilesProp} cols={cols} label={label} className={className} />
  const tiles = tilesProp ?? 4
  const h = height ?? SK_HEIGHT[shape] ?? SK_HEIGHT.chart
  const common = { role: 'status', 'aria-busy': 'true', 'aria-label': label, 'data-shape': shape }
  if (shape === 'tiles') {
    return (
      <div className={`nsk nsk-tiles ${className}`.trim()} {...common} style={{ gridTemplateColumns: `repeat(${tiles},minmax(0,1fr))`, minHeight: h }}>
        {Array.from({ length: tiles }, (_, i) => (
          <div className="nsk-tile" key={i} style={{ minHeight: h }}>
            <Bar w="45%" h={11} /><Bar w="70%" h={22} /><Bar w="35%" h={10} />
          </div>
        ))}
        {note && <div className="nsk-still nsk-still-in" role="status" style={{ gridColumn: '1 / -1' }}>{note}</div>}
      </div>
    )
  }
  if (shape === 'table') {
    return (
      <div className={`nsk nsk-table ${className}`.trim()} {...common} style={{ minHeight: h }}>
        <Bar w="100%" h={14} style={{ opacity: .8 }} />
        {Array.from({ length: rows }, (_, i) => <Bar key={i} w="100%" h={28} />)}
        {note && <div className="nsk-still nsk-still-in" role="status">{note}</div>}
      </div>
    )
  }
  // bars spread over the whole card width (like the real chart), their height scaled to the card
  const bars = [46, 62, 38, 74, 55, 82, 49, 68, 58, 90, 64, 52, 70, 44, 78, 60, 86, 50, 66, 72, 42, 80, 56, 64, 48, 76, 58, 68]
  return (
    <div className={`nsk nsk-chart ${className}`.trim()} {...common} style={{ minHeight: h }}>
      <Bar w="30%" h={12} />
      <div className="nsk-bars" aria-hidden="true">{bars.map((p, i) => <span key={i} className="nsk-b" style={{ height: Math.round(p / 100 * (h - 76)) }} />)}</div>
      {note && <div className="nsk-still nsk-still-in" role="status">{note}</div>}
    </div>
  )
}

// Phone shapes (variant "m"): tiles = 2-column grid of KPI tiles, chart = chart card, hero = trend card (value + chart),
// list / table = title + 5 ranked rows, pills = a row of segment pills.
function MSkeleton({ shape, height, rows, tiles, cols, label, className }) {
  const tablet = useBreakpoint().width >= 768
  const hero = shape === 'hero'
  const n = shape === 'tiles' ? (tiles || 6) : hero ? (tiles ?? 6) : rows
  const nc = cols || (tablet && hero ? 4 : 2)
  const gridH = Math.ceil(n / nc) * SK_M.tile + (Math.ceil(n / nc) - 1) * SK_M.tileGap
  const h = height ?? (shape === 'tiles' ? gridH : skMHeight(shape, rows, tablet))
  const common = { role: 'status', 'aria-busy': 'true', 'aria-label': label, 'data-shape': shape, 'data-m': '' }
  const tileGrid = k => (
    <div className="nsk-m-grid" style={{ gridTemplateColumns: `repeat(${nc},minmax(0,1fr))` }}>
      {Array.from({ length: k }, (_, i) => (
        <div className="nsk-tile" key={i} style={{ minHeight: SK_M.tile }}><Bar w="55%" h={10} /><Bar w="70%" h={18} /></div>
      ))}
    </div>
  )
  if (shape === 'tiles') {
    return (
      <div className={`nsk nsk-m nsk-tiles ${className}`.trim()} {...common} style={{ gridTemplateColumns: `repeat(${nc},minmax(0,1fr))`, minHeight: h }}>
        {Array.from({ length: n }, (_, i) => (
          <div className="nsk-tile" key={i} style={{ minHeight: SK_M.tile }}>
            <Bar w="55%" h={10} /><Bar w="70%" h={18} />
          </div>
        ))}
      </div>
    )
  }
  if (shape === 'pills') {
    return (
      <div className={`nsk nsk-m nsk-pills ${className}`.trim()} {...common} style={{ minHeight: h }}>
        {[64, 52, 72, 58].map((w, i) => <Bar key={i} w={w} h={SK_M.pills - 4} />)}
      </div>
    )
  }
  if (shape === 'list' || shape === 'table') {
    return (
      <div className={`nsk nsk-m nsk-list ${className}`.trim()} {...common} style={{ minHeight: h }}>
        <Bar w="38%" h={14} />
        {Array.from({ length: n }, (_, i) => (
          <div className="nsk-row" key={i}><div className="nsk-row-l"><Bar w="46%" h={12} /><Bar w="22%" h={12} /></div><Bar w="100%" h={6} /></div>
        ))}
      </div>
    )
  }
  const bars = [46, 62, 38, 74, 55, 82, 49, 68, 58, 90, 64, 52, 70, 60]
  return (
    <div className={`nsk nsk-m ${hero ? 'nsk-hero' : 'nsk-chart'} ${className}`.trim()} {...common} style={{ minHeight: h }}>
      <Bar w="34%" h={11} />
      {hero && <Bar w="46%" h={26} className="nsk-hero-v" />}
      {hero && <Bar w="62%" h={11} />}
      <div className="nsk-bars" aria-hidden="true" style={hero ? { flex: 'none', height: 130, minHeight: 0 } : undefined}>{bars.map((p, i) => <span key={i} className="nsk-b" style={{ height: Math.max(14, Math.round(p * (hero ? 1.2 : 1.3))) }} />)}</div>
      {hero && n > 0 && <div style={{ marginTop: 'auto' }}>{tileGrid(n)}</div>}
    </div>
  )
}

// One shimmer line for a spot inside a row that is still loading (phone rows whose name is known but whose figure is not).
export function SkeletonLine({ w = '55%', h = 10, m = true, style }) {
  ensureSkeletonCss()
  return <span className={m ? 'nsk-m' : undefined} style={{ display: 'block', ...style }}><Bar w={w} h={h} /></span>
}

export function CardError({ retry, height, detail, className = '', m = false, text }) {
  ensureSkeletonCss()
  return (
    <div className={`nsk-err ${m ? 'nsk-m-err ' : ''}${className}`.trim()} role="alert" style={height ? { minHeight: Math.min(height, 140) } : undefined} title={detail ? String(detail).slice(0, 200) : undefined}>
      <b>{text || ERROR_TEXT}</b>
      {retry && <button type="button" onClick={retry}>Try again</button>}
    </div>
  )
}

export function CardState({ loading, error, retry, shape = 'chart', height, rows, tiles, cols, label, keepHeight = true, children, className = '', m = false, note: noteProp = null }) {
  const h = height ?? (m ? undefined : SK_HEIGHT[shape] ?? SK_HEIGHT.chart)
  const keepH = h ?? (m ? skMHeight(shape, rows) : undefined)
  const still = useStillLoading(!!loading && !error)
  if (error && !loading) return <CardError retry={retry} height={keepH} detail={typeof error === 'string' ? error : error?.message} className={className} m={m} />
  if (loading) {
    return (
      <div className={className || undefined} aria-busy="true">
        <Skeleton shape={shape} height={h} rows={rows} tiles={tiles} cols={cols} label={label} m={m} note={m ? null : still ? STILL_LOADING_TEXT : noteProp} />
        {m && still && <div className="nsk-still nsk-m-still" role="status">{STILL_LOADING_TEXT}</div>}
      </div>
    )
  }
  return keepHeight ? <div className={`nsk-keep ${className}`.trim()} style={{ minHeight: keepH }}>{children}</div> : (children ?? null)
}

// A page's worth of per-card skeletons (tile row, chart, table), without the scroll wrapper. `error` makes it one error card.
// `layout` picks the shape of the page it stands in for (tile count, chart height, table rows), so the loaded page lands without a jump:
// headline tile row + full-width chart + a 5-row table (the headline card of the real pages is 460-500 px: tiles 96 + chart ~340).
export function SkeletonStack({ error, retry, label = 'Loading', note, layout = 'default' }) {
  ensureSkeletonCss()
  const still = useStillLoading(!error)
  if (error) return <div className="nsk-page"><CardError retry={retry} height={140} detail={typeof error === 'string' ? error : error?.message} /></div>
  const L = PAGE_LAYOUTS[layout] || PAGE_LAYOUTS.default
  // one "Still loading" note for the whole page, inside the last card (under the table rows)
  return (
    <div className="nsk-page" aria-busy="true" data-layout={layout}>
      <Skeleton shape="tiles" tiles={L.tiles} label={label} />
      <Skeleton shape="chart" height={L.chartH} label={label} />
      <Skeleton shape="table" rows={L.rows} label={label} note={note || (still ? STILL_LOADING_TEXT : null)} />
    </div>
  )
}

// While a page waits on ONE payload every card of the page shows its own skeleton (tile row, chart, table).
export function PageSkeleton(props) {
  return <div className="page-scroll"><SkeletonStack {...props} /></div>
}

// A small "Loading..." line inside a card: on the new desktop layout a short table-shaped skeleton, elsewhere the caller's own markup (children).
export function LoadingLine({ rows = 3, label = 'Loading', children }) {
  if (isPhoneShell()) return <MListLoading rows={rows} label={label} />   // phone / tablet: the same lines as a flat phone list skeleton
  if (!isDesktopNL()) return children ?? null
  return <Skeleton shape="table" rows={rows} height={rows * 38 + 30} label={label} />
}

// Veil laid over a page whose cards are already on screen while a reload runs: the old content keeps its height, with a soft sweep over it.
export function ReloadVeil({ label = 'Loading' }) {
  ensureSkeletonCss()
  const still = useStillLoading(true)
  return <div className="nsk-veil" role="status" aria-live="polite" aria-label={label}>{still && <div className="nsk-still nsk-veil-note">{STILL_LOADING_TEXT}</div>}</div>
}


// ---- Phone / tablet ----------------------------------------------------------------------------------------------------------

// Phone page kinds: 'dash' = summary page (trend card with its tiles, two ranked lists), 'list' = pills + two lists,
// 'detail' = trend card + list (drill-down / full-screen page), 'table' = one long ranked list.
const M_KINDS = {
  dash: ['hero', 'list', 'list'],
  list: ['pills', 'list', 'list'],
  detail: ['hero', 'list'],
  table: ['list'],
}
// A phone page's worth of per-card skeletons while ONE payload is on its way (each card is still its own component). `error` = one error card.
export function MSkeletonStack({ kind = 'dash', error, retry, label = 'Loading', note, tiles = 6, rows = 5, errorExtra }) {
  ensureSkeletonCss()
  if (error) return <div className="nsk-m-page"><CardError m retry={retry} height={140} detail={typeof error === 'string' ? error : error?.message} />{errorExtra}</div>
  return (
    <div className="nsk-m-page" aria-busy="true" data-kind={kind}>
      {(M_KINDS[kind] || M_KINDS.dash).map((shape, i) => <CardState key={i} m loading shape={shape} label={label} tiles={tiles} rows={rows} />)}
      {note && <div className="nsk-m-still" role="status">{note}</div>}
    </div>
  )
}

// Same as MSkeletonStack inside the page scroller (phone page with no data yet).
export function MPageSkeleton(props) {
  return <div className="page-scroll"><MSkeletonStack {...props} /></div>
}

// One phone card: skeleton, then (8 s) "Still loading. Large range", or on failure only this card says "Couldn't load this card" + Try again.
export const MCardState = props => <CardState m {...props} />

// A short list-shaped skeleton for a small "Loading ..." line inside a phone card / sheet. Elsewhere returns the caller's own markup (children).
export function MLoadingLine({ rows = 3, label = 'Loading', children, force = false }) {
  if (!force && !isPhoneShell()) return children ?? null
  return <Skeleton m shape="list" rows={rows} label={label} />
}

// Phone / tablet reload veil: sweep over the page BELOW the header (its bottom edge is measured from the header, so header, tabs and
// date picker stay sharp), content keeps its height. Pointer events pass through. Same 8 s note.
export function MReloadVeil({ label = 'Loading' }) {
  ensureSkeletonCss()
  const still = useStillLoading(true)
  const ref = useRef(null)
  const [top, setTop] = useState(0)
  useEffect(() => {
    const el = ref.current; const par = el?.parentElement
    if (!par) return
    const hd = par.querySelector(':scope > .m-header, :scope > .topnav')
    const t = hd ? hd.getBoundingClientRect().bottom - par.getBoundingClientRect().top : 0
    setTop(Math.max(0, Math.round(t)))
  }, [])
  return <div ref={ref} className="nsk-mveil" role="status" aria-live="polite" aria-label={label} style={{ top }}>{still && <div className="nsk-still nsk-mveil-note">{STILL_LOADING_TEXT}</div>}</div>
}

// A list-shaped skeleton (or the failure card) INSIDE a phone card, sheet or full-screen list: no border of its own, so it never reads as a card in a card.
export function MListLoading({ rows = 4, label = 'Loading', error, retry }) {
  return <CardState m className="nsk-m-flat" loading={!error} error={error || null} retry={retry} shape="list" rows={rows} label={label} keepHeight={false} />
}
