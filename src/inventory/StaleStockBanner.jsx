// "Inventory data is stale since <time>" banner for the Inventory pages. Reads the stock data's own latest
// load time (lastSnapshotUpdated, kept current by data-status.json), never the file's write time.
import { useState } from 'react'
import { staleStockMessage } from './stockFreshness.js'

export default function StaleStockBanner({ lastLoad, now }) {
  const [openedAt] = useState(() => Date.now())   // the page reloads its data hourly; the mount time is close enough
  const msg = staleStockMessage(lastLoad, now ?? openedAt)
  if (!msg) return null
  return (
    <div role="alert" data-testid="stale-stock-banner" style={{
      margin: '0 16px 10px', padding: '10px 14px', borderRadius: 10, fontSize: 12.5, lineHeight: 1.45,
      background: 'rgba(230,160,30,0.14)', border: '1px solid rgba(230,160,30,0.45)', color: '#f0b429',
    }}>
      ⚠ {msg}
    </div>
  )
}
