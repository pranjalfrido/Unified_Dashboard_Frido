// Inventory → POs: "PO date" filter control (the date a PO was raised). State lives in usePoDate.js; shared by the
// desktop, phone and old layouts so they filter the same way. Default 'all' = no filter.
import { PO_DATE_PRESETS } from './incomingModel.js'
import { poRangeText } from './usePoDate.js'

const box = { height: 34, border: '1px solid #dfe7e2', borderRadius: 10, padding: '0 10px', font: '500 12.5px/1 inherit', fontFamily: 'inherit', background: '#fff', color: 'inherit' }

export default function PoDateFilter({ state, compact = false }) {
  const { preset, setPreset, custom, setCustom, range } = state
  const h = compact ? 32 : 34
  return (
    <div style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' }} title="Filters the page by the date each PO was raised">
      <select value={preset} onChange={e => setPreset(e.target.value)} aria-label="PO date" style={{ ...box, height: h }}>
        {PO_DATE_PRESETS.map(([v, l]) => <option key={v} value={v}>{v === 'all' ? 'PO date: all' : `PO date: ${l}`}</option>)}
      </select>
      {preset === 'custom' && (
        <>
          <input type="date" value={custom.from} max={custom.to || undefined} onChange={e => setCustom(c => ({ ...c, from: e.target.value }))} aria-label="PO date from" style={{ ...box, height: h }} />
          <span style={{ fontSize: 12, opacity: 0.6 }}>to</span>
          <input type="date" value={custom.to} min={custom.from || undefined} onChange={e => setCustom(c => ({ ...c, to: e.target.value }))} aria-label="PO date to" style={{ ...box, height: h }} />
        </>
      )}
      {preset !== 'all' && preset !== 'custom' && range && <span style={{ fontSize: 12, opacity: 0.65, whiteSpace: 'nowrap' }}>{poRangeText(range)}</span>}
    </div>
  )
}
