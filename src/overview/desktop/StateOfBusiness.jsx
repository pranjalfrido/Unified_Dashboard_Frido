import { fmtN } from './money.js'
import { CT2_CSS } from './ChannelsTable.jsx'
import { inventoryTiles } from './inventoryData.js'
import Info, { INFO_CSS } from './InfoTip.jsx'
import SectionHeading from '../../shell/SectionHeading.jsx'
import { CardState } from '../../shell/Skeleton.jsx'

const CSS = `
.sb2{margin:0 0 16px}
.sb2 .tl{display:grid;grid-template-columns:repeat(5,minmax(0,1fr));gap:8px 0;margin:2px 0 0}
@media (max-width:1180px){.sb2 .tl{grid-template-columns:repeat(3,minmax(0,1fr))}.sb2 .t:nth-child(5n+1){border-left:1px solid #e6ebe8;padding-left:14px}.sb2 .t:nth-child(3n+1){border-left:0;padding-left:0}}
.sb2 .t{border:0;border-left:1px solid #e6ebe8;border-radius:0;background:none;padding:2px 8px 6px 14px;min-width:0}.sb2 .t:nth-child(5n+1){border-left:0;padding-left:0}
.sb2 .t .k{font-size:10.5px;font-weight:700;letter-spacing:.05em;text-transform:uppercase;color:#76807b;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.sb2 .t .v{font-size:20px;font-weight:700;color:#18221d;margin:3px 0 2px;white-space:nowrap}.sb2 .t.bad .v{color:#c0392b}.sb2 .t.warn .v{color:#9a6a12}
.sb2 .t .s{font-size:11.5px;color:#76807b}
.sb2 .snap{font-size:12px;font-weight:400;color:#76807b;margin-left:10px}
`
const Tile = ({ k, v, s, status, info }) => <div className={`t ${status || ''}`}><div className="k">{k}{info && <> <Info text={info} label={`What is ${k}?`} /></>}</div><div className="v">{v}</div><div className="s">{s}</div></div>

export default function StateOfBusiness({ inv, skuRows, error, onRetry }) {
  const t = inventoryTiles({ inv, skuRows })
  // The stock snapshot's own time (latest warehouse update in the file), not when the file was built or the page loaded.
  const asOf = inv?.lastSnapshotUpdated ? new Date(inv.lastSnapshotUpdated).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', hour12: true, timeZone: 'Asia/Kolkata' }) : null
  const dash = '—'
  return (
    <>
      <style>{CT2_CSS}{INFO_CSS}{CSS}</style>
      <SectionHeading title="Stock position" className="nl-sh-b" />
      <section className="ct2 sb2" aria-label="Inventory">
        <div className="ct2-h"><h3>Inventory<span>all facilities combined{asOf ? ` · snapshot ${asOf}` : ''}</span></h3></div>
        {!t ? <CardState loading={!error} error={error} retry={onRetry} shape="tiles" tiles={5} height={80} label="Loading inventory snapshot" keepHeight={false} /> : <div className="tl">
          <Tile k="Stockout-risk SKUs" v={t ? fmtN(t.risk.value) : dash} s="Critical + Low stock status" status={t?.risk.status} />
          <Tile k="Dead stock" v={t ? `${fmtN(t.dead.units)} units` : dash} s={t ? <>{`${fmtN(t.dead.skus)} SKUs, no sale in 90d`}{t.dead.nfsUnits > 0 && <><br />{`Not for sale: ${fmtN(t.dead.nfsUnits)} units`}</>}</> : 'Loading inventory snapshot…'} />
          <Tile k="Total inventory" v={t ? `${fmtN(t.total.units)} units` : dash} s={t ? `Across ${fmtN(t.total.skus)} SKUs` : ''} />
          <Tile k="Days of inventory" v={t?.doi ? `${t.doi.value}d` : dash} s={t?.doi ? t.doi.band : dash} info="Units in stock ÷ average daily sales, across all SKUs. Bands: up to 2 days Critical, up to 15 Low, up to 45 Sufficient, above 45 Excess." />
          <Tile k="DOI, top 20 SKUs" v={t?.top20 ? `${t.top20.doi}d` : dash} s={t?.top20 ? `Weighted by units, ${t.top20.matched} of 20 matched` : t ? 'No match' : 'Loading…'} status={t?.top20?.status} info="Days of inventory for the 20 SKUs with the most revenue in the range, weighted by units in stock. A stock-out on a best-seller costs more than on a long-tail SKU." />
        </div>}
      </section>
    </>
  )
}
