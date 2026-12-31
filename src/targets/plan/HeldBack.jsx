import { Wrap } from './ui.jsx'
import ChannelBars from './ChannelBars.jsx'
import ProductsDown from './ProductsDown.jsx'

// Closed month: "What held it back" (channels short of target, products that fell) instead of levers and bridge.
export default function HeldBack({ plan, compact, onAll }) {
  const hb = plan?.heldBack
  if (!hb) return null
  const short = hb.channels.length
  return (
    <Wrap compact={compact}>
      <div style={{ display: 'grid', gap: 16, gridTemplateColumns: compact ? '1fr' : '1.1fr 1fr' }}>
        <div className={`tp-card ${compact ? 'cp' : ''}`}>
          <div className="tp-h"><h3>What held it back</h3><span className="tp-muted">{short ? `${short} channel${short > 1 ? 's' : ''} short of target` : 'every channel met its target'}</span></div>
          {short ? <ChannelBars plan={{ ...plan, channels: hb.channels }} compact={compact} bare /> : <div className="tp-muted">No channel finished below its target share.</div>}
        </div>
        {hb.products.length ? <ProductsDown plan={{ products: hb.products }} compact={compact} limit={6} onAll={onAll} title="Products that fell vs the month before" /> : <div className="tp-card"><div className="tp-h"><h3>Products</h3></div><div className="tp-muted">No product fell noticeably against the month before.</div></div>}
      </div>
    </Wrap>
  )
}
