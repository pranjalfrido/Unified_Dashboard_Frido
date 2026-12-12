import { deltaView } from '../../overview/desktop/delta.js'
import Info, { INFO_CSS } from '../../overview/desktop/InfoTip.jsx'
import Spark from '../../overview/desktop/Spark.jsx'

const CSS = `
.sk2{display:grid;grid-template-columns:minmax(200px,230px) minmax(0,1fr);gap:12px;margin:0 0 16px}
.sk2 .hero{background:#fff;border:1px solid #e1e8e4;border-radius:14px;padding:16px 18px;display:flex;flex-direction:column;gap:6px;min-width:0}
.sk2 .hero .k{font-size:10.5px;font-weight:700;letter-spacing:.06em;text-transform:uppercase;color:#76807b}
.sk2 .hero .v{font-size:30px;font-weight:700;color:#18221d;letter-spacing:-.01em;white-space:nowrap}
.sk2 .hero .s{font-size:12.5px;color:#5d6762}
.sk2 .hero .cmp{display:flex;gap:6px;flex-wrap:wrap;margin-top:2px}
.sk2 .hero .sp{margin-top:auto;padding-top:6px}
.sk2 .grid{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:10px}
.sk2 .t{background:#fff;border:1px solid #e1e8e4;border-radius:12px;padding:11px 12px 10px;min-width:0;display:flex;flex-direction:column;gap:3px;border-left:3px solid #d5ddd8}
.sk2 .t.good{border-left-color:#1f8a4c}.sk2 .t.warn{border-left-color:#d99a1c}.sk2 .t.bad{border-left-color:#c0392b}
.sk2 .t .k{font-size:10.5px;font-weight:700;letter-spacing:.05em;text-transform:uppercase;color:#76807b;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.sk2 .t .v{font-size:19px;font-weight:700;color:#18221d;white-space:nowrap}.sk2 .t.bad .v{color:#c0392b}.sk2 .t.warn .v{color:#9a6a12}
.sk2 .t .f{display:flex;align-items:center;justify-content:space-between;gap:6px;min-height:20px}
.sk2 .t .s{font-size:11.5px;color:#76807b;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;min-width:0}
.sk2 .d{font-size:11px;font-weight:700;white-space:nowrap;border-radius:999px;padding:1px 7px;line-height:17px}.sk2 .d.up{background:#e3f3ea;color:#1f8a4c}.sk2 .d.dn{background:#fbe5e2;color:#c0392b}.sk2 .d.zero{background:#eef1ef;color:#76807b;font-weight:600}
@media (max-width:1180px){.sk2{grid-template-columns:minmax(0,1fr)}}
`
function D({ delta, lowerIsBetter, unit, label }) {
  const v = deltaView(delta, { lowerIsBetter, unit })
  if (!v) return null
  return <span className={`d ${v.zero ? 'zero' : v.good ? 'up' : 'dn'}`}>{label ? `${label} ` : ''}{v.arrow && `${v.arrow} `}{v.text}</span>
}

// Sales > Overall top: hero Gross + 8 tiles in the Overview tile style. tiles = overallTilesV2(...)
export default function SalesKpiV2({ tiles, spark }) {
  const { hero, tiles: list } = tiles
  return (
    <section className="sk2" aria-label="Sales summary">
      <style>{INFO_CSS}{CSS}</style>
      <div className="hero">
        <div className="k">Gross revenue incl. GST</div>
        <div className="v">{hero.value}</div>
        <div className="s">{hero.sub}</div>
        <div className="cmp">{hero.compare.map(c => <D key={c.label} delta={c.delta} label={c.label} />)}</div>
        <div className="sp"><Spark values={spark} color="#1f5a3d" width={180} height={34} /></div>
      </div>
      <div className="grid">
        {list.map(t => (
          <div key={t.key} className={`t ${t.status || ''}`}>
            <div className="k">{t.label}{t.info && <> <Info text={t.info} label={`What is ${t.label}?`} /></>}</div>
            <div className="v">{t.value}</div>
            <div className="f"><span className="s" title={t.sub}>{t.sub}</span><D delta={t.delta} lowerIsBetter={t.lowerIsBetter} unit={t.unit} /></div>
          </div>
        ))}
      </div>
    </section>
  )
}
