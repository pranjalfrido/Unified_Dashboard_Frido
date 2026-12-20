// The one loading kit for the desktop / new layout (Round 5, item 5).
//
//   <Skeleton shape="tiles" | "chart" | "table" />   three shapes, fixed height, soft shimmer (none under prefers-reduced-motion)
//   <CardState loading error retry shape height>     one card: skeleton -> "Still loading" after 8 s -> error + Try again -> children
//   <CardError retry />                              "Couldn't load this card" + Try again, only for the card that failed
//   <PageSkeleton />                                 a whole page of per-card skeletons (tile row, chart, table) while ONE payload is on its way
//   useStillLoading(active)                          true once a card has been loading for 8 s
//
// Desktop only: callers gate on isDesktopNL() (or live in desktop-only components). Phone / tablet keep their own loaders.
import { useEffect, useState } from 'react'
import { ensureSkeletonCss } from './skeletonCss.js'

export const STILL_LOADING_MS = 8000
export const STILL_LOADING_TEXT = 'Still loading. Large range'
export const ERROR_TEXT = "Couldn't load this card"
// Default heights per shape. A card keeps this height after its data arrives (min-height), so the page never jumps.
export const SK_HEIGHT = { tiles: 96, chart: 260, table: 262 }

export function useStillLoading(active, ms = STILL_LOADING_MS) {
  const [still, setStill] = useState(false)
  useEffect(() => {
    if (!active) { setStill(false); return undefined }   // eslint-disable-line react-hooks/set-state-in-effect
    const t = setTimeout(() => setStill(true), ms)
    return () => clearTimeout(t)
  }, [active, ms])
  return active && still
}

const Bar = ({ w = '100%', h = 12, style }) => <span className="nsk-b" style={{ width: w, height: h, ...style }} />

export function Skeleton({ shape = 'chart', height, rows = 5, tiles = 4, label = 'Loading', className = '' }) {
  ensureSkeletonCss()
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
      </div>
    )
  }
  if (shape === 'table') {
    return (
      <div className={`nsk nsk-table ${className}`.trim()} {...common} style={{ minHeight: h }}>
        <Bar w="100%" h={14} style={{ opacity: .8 }} />
        {Array.from({ length: rows }, (_, i) => <Bar key={i} w="100%" h={28} />)}
      </div>
    )
  }
  const bars = [46, 62, 38, 74, 55, 82, 49, 68, 58, 90, 64, 52]
  return (
    <div className={`nsk nsk-chart ${className}`.trim()} {...common} style={{ minHeight: h }}>
      <Bar w="30%" h={12} />
      <div className="nsk-bars" aria-hidden="true">{bars.map((p, i) => <span key={i} className="nsk-b" style={{ height: `${p}%` }} />)}</div>
    </div>
  )
}

export function CardError({ retry, height, detail, className = '' }) {
  ensureSkeletonCss()
  return (
    <div className={`nsk-err ${className}`.trim()} role="alert" style={height ? { minHeight: Math.min(height, 140) } : undefined} title={detail ? String(detail).slice(0, 200) : undefined}>
      <b>{ERROR_TEXT}</b>
      {retry && <button type="button" onClick={retry}>Try again</button>}
    </div>
  )
}

export function CardState({ loading, error, retry, shape = 'chart', height, rows, tiles, label, keepHeight = true, children, className = '' }) {
  const h = height ?? SK_HEIGHT[shape] ?? SK_HEIGHT.chart
  const still = useStillLoading(!!loading && !error)
  if (error && !loading) return <CardError retry={retry} height={h} detail={typeof error === 'string' ? error : error?.message} className={className} />
  if (loading) {
    return (
      <div className={className || undefined} aria-busy="true">
        <Skeleton shape={shape} height={h} rows={rows} tiles={tiles} label={label} />
        {still && <div className="nsk-still" role="status">{STILL_LOADING_TEXT}</div>}
      </div>
    )
  }
  return keepHeight ? <div className={`nsk-keep ${className}`.trim()} style={{ minHeight: h }}>{children}</div> : (children ?? null)
}

// While a page waits on ONE payload every card of the page shows its own skeleton (tile row, chart, table).
export function PageSkeleton({ error, retry, label = 'Loading' }) {
  ensureSkeletonCss()
  if (error) return <div className="page-scroll"><div className="nsk-page"><CardError retry={retry} height={140} detail={typeof error === 'string' ? error : error?.message} /></div></div>
  return (
    <div className="page-scroll" aria-busy="true">
      <div className="nsk-page">
        <CardState loading shape="tiles" label={label} />
        <CardState loading shape="chart" label={label} />
        <CardState loading shape="table" label={label} />
      </div>
    </div>
  )
}

// Veil laid over a page whose cards are already on screen while a reload runs: the old content keeps its height, with a soft sweep over it.
export function ReloadVeil({ label = 'Loading' }) {
  ensureSkeletonCss()
  return <div className="nsk-veil" role="status" aria-live="polite" aria-label={label} />
}
