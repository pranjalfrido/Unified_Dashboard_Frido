// Month burn-up chart (actual, today's-pace path, needed path, target line, shaded gap). OWNER: laptop agent. `compact` = phone size.
export default function BurnUpChart({ plan, compact }) {
  return <div data-stub="burnup" style={{ height: compact ? 160 : 260 }}>{plan ? 'burn-up chart' : ''}</div>
}
