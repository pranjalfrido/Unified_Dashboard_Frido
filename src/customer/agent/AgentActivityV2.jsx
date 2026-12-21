// Agent Activity (main #153), new desktop layout. Same data and numbers as src/AgentActivityPage.jsx (it owns the fetch and
// passes data / loading / error / retry in); this file only lays them out with the shared kit: per-card skeleton, "Couldn't load
// this card" + Try again, "Show all N" modal, shared Export. Never rendered below 1024 px or with the new layout off.
import { useMemo, useRef, useState } from 'react'
import { CardState, ReloadVeil } from '../../shell/Skeleton.jsx'
import ViewAllModal from '../../shell/ViewAllModal.jsx'
import { useViewAll } from '../../shell/useViewAll.js'
import ExportButton from '../../shell/ExportButton.jsx'
import { Seg } from '../../shell/Seg.jsx'
import { rangeIncludesToday } from '../../shell/partialDay.js'

export const AGENT_SHOWN = 10
const CH_COLOR = { Voice: '#1F3864', Chat: '#1E6B3C', ORM: '#7B4F00', Email: '#B8450A' }
const CH_BG = { Voice: '#E8EDF5', Chat: '#E2EFDA', ORM: '#FFF3CD', Email: '#FCE4D6' }
const fmtPct = n => (n != null ? `${n.toFixed(1)}%` : '—')
const fmt2 = n => (n != null ? n.toFixed(2) : '—')
const secToHm = s => { if (!s) return '0h 0m'; return `${Math.floor(s / 3600)}h ${Math.floor((s % 3600) / 60)}m` }
const kraColor = k => (k == null ? '#76807b' : k >= 100 ? '#1E6B3C' : k >= 90 ? '#2E86AB' : k >= 70 ? '#F4A261' : '#D62828')
const stars = r => (r == null ? '—' : '★'.repeat(r) + '☆'.repeat(5 - r))

export const AGENT_V2_CSS = `
.xa-root{padding:var(--gut,16px);display:flex;flex-direction:column;gap:16px;max-width:1180px;margin:0 auto;width:100%}
.xa-card{background:#fff;border:1px solid #e3e9e5;border-radius:18px;padding:var(--card-pad,20px 22px);box-shadow:0 1px 2px rgba(15,42,29,.03),0 8px 24px rgba(15,42,29,.04);min-width:0;position:relative}
.xa-ct{display:flex;justify-content:space-between;align-items:center;gap:12px;min-height:36px;margin-bottom:10px;flex-wrap:wrap}
.xa-ct h3{margin:0;font-size:15.5px;font-weight:700;letter-spacing:-.01em;display:inline}
.xa-ct .xa-s{color:#76807b;font-size:12px;font-weight:500;margin-left:8px}
.xa-ctl{display:flex;gap:8px;align-items:center;flex-wrap:wrap}
.xa-mu{font-size:12px;color:#5d6762;line-height:1.7}
.xa-mu b{color:#17211c}
.xa-search{height:28px;border:1px solid #d6e3db;border-radius:8px;padding:0 10px;font:500 12.5px var(--font,inherit);color:#18221d;background:#fff;width:170px}
.xa-t{width:100%;border-collapse:collapse}
.xa-t th{padding:9px 12px;font-size:11px;font-weight:700;color:#5d6762;text-transform:uppercase;letter-spacing:.06em;white-space:nowrap;border-bottom:1px solid #e3e9e5;text-align:right}
.xa-t th.l,.xa-t td.l{text-align:left}.xa-t th.c,.xa-t td.c{text-align:center}
.xa-t td{padding:9px 12px;font-size:13px;border-top:1px solid #eef2ef;white-space:nowrap;font-variant-numeric:tabular-nums;text-align:right;color:#3f4944}
.xa-t td.l{font-weight:600;color:#17211c}
.xa-t tr.xa-r:hover td{background:#fafcfb}
.xa-t tr.open td{background:#f1f7f3}
.xa-ex{border:0;background:none;padding:2px 6px;border-radius:6px;cursor:pointer;color:#76807b;font-size:11px}
.xa-chip{border-radius:4px;padding:2px 8px;font-size:11px;font-weight:700}
.xa-kra{color:#fff;border-radius:6px;padding:3px 9px;font-size:12px;font-weight:700;display:inline-block}
.xa-star{color:#E8A020;letter-spacing:1px}
.xa-det{padding:12px 14px 14px;background:#f6faf7;border-top:1px solid #e3e9e5;white-space:normal}
.xa-grp{margin-bottom:10px}.xa-grp>div:first-child{font-size:10.5px;font-weight:700;text-transform:uppercase;letter-spacing:.07em;margin-bottom:6px}
.xa-cells{display:flex;flex-wrap:wrap;gap:6px}
.xa-cell{display:flex;flex-direction:column;gap:2px;padding:7px 10px;background:#fff;border-radius:6px;min-width:88px;border:1px solid #eef2ef}
.xa-cell span:first-child{font-size:10px;color:#76807b;text-transform:uppercase;letter-spacing:.04em}.xa-cell span:last-child{font-size:13px;font-weight:600;color:#17211c}
.xa-more{margin-top:10px;font-size:12px;color:#76807b}
.xa-more button{border:0;background:none;color:#1f5a3d;font:700 12px var(--font,inherit);cursor:pointer;padding:2px 4px;border-radius:6px}
.xa-more button:hover{background:#e6f0ea}
.xa-leg{display:flex;flex-wrap:wrap;gap:6px 16px;font-size:11.5px;color:#5d6762;margin-top:12px}
.xa-leg span{display:inline-flex;align-items:center;gap:6px}.xa-leg i{width:10px;height:10px;border-radius:3px;display:inline-block}
.xa-empty{padding:24px 4px;color:#76807b;font-size:13px}
`

const Cell = ({ label, value }) => <div className="xa-cell"><span>{label}</span><span>{value}</span></div>
const Grp = ({ label, color, children }) => <div className="xa-grp"><div style={{ color }}>{label}</div><div className="xa-cells">{children}</div></div>

function Detail({ row }) {
  const voice = row.channel === 'Voice'
  return (
    <div className="xa-det">
      <Grp label={`QA — Weight ${row.qa.weight}%`} color="#1E6B3C"><Cell label="Avg Score" value={fmtPct(row.qa.avg)} /><Cell label="KRA Score" value={fmtPct(row.qa.kra)} /><Cell label="Contribution" value={fmt2(row.qa.contribution)} /></Grp>
      <Grp label={`Schedule — Weight ${row.sch.weight}%`} color="#4B1E6B">
        {voice ? <><Cell label="Busy" value={secToHm(row.sch.busySec)} /><Cell label="Idle" value={secToHm(row.sch.idleSec)} /><Cell label="Wrapup" value={secToHm(row.sch.wrapupSec)} /><Cell label="Login" value={secToHm(row.sch.loginSec)} /></>
          : <><Cell label="Available" value={secToHm(row.sch.availSec)} /><Cell label="Approved N/A" value={secToHm(row.sch.apprSec)} /></>}
        <Cell label="Productive" value={secToHm(row.sch.prodSec)} /><Cell label="Adherence" value={fmtPct(row.sch.adherence)} /><Cell label="KRA Score" value={fmtPct(row.sch.kra)} /><Cell label="Contribution" value={fmt2(row.sch.contribution)} />
      </Grp>
      <Grp label={`AHT — Weight ${row.aht.weight}%`} color="#1F4E79">
        {voice ? <><Cell label="Total Calls" value={row.aht.totalCalls} /><Cell label="Answered" value={row.aht.answered} /><Cell label="Avg AHT" value={row.aht.avgHms || '—'} /></>
          : <><Cell label="Tickets" value={row.totalTickets} /><Cell label="Met ≤300s" value={row.aht.met} /><Cell label="Adherence" value={fmtPct(row.aht.adherence)} /></>}
        <Cell label="KRA Score" value={fmtPct(row.aht.kra)} /><Cell label="Contribution" value={fmt2(row.aht.contribution)} />
      </Grp>
      {!voice && <Grp label={`FRT — Weight ${row.frt.weight}%`} color="#B8450A"><Cell label="Replied" value={row.frt.replied} /><Cell label="Met Target" value={row.frt.met} /><Cell label="Adherence" value={fmtPct(row.frt.adherence)} /><Cell label="KRA Score" value={fmtPct(row.frt.kra)} /><Cell label="Contribution" value={fmt2(row.frt.contribution)} /></Grp>}
    </div>
  )
}

// Columns shared by the table, the Show-all modal and the export. Values are the page's own numbers, unchanged.
export const agentColumns = voice => [
  { key: 'name', label: 'Agent' }, { key: 'channel', label: 'Ch' },
  { key: 'qa', label: 'QA %', num: true, value: r => r.qa?.avg, render: r => fmtPct(r.qa?.avg), text: r => fmtPct(r.qa?.avg) },
  { key: 'sch', label: 'Sch %', num: true, value: r => r.sch?.adherence, render: r => fmtPct(r.sch?.adherence), text: r => fmtPct(r.sch?.adherence) },
  voice ? { key: 'aht', label: 'Avg AHT', value: r => r.aht?.avgHms || '', render: r => r.aht?.avgHms || '—', text: r => r.aht?.avgHms || '' }
    : { key: 'aht', label: 'AHT %', num: true, value: r => r.aht?.adherence, render: r => fmtPct(r.aht?.adherence), text: r => fmtPct(r.aht?.adherence) },
  ...(voice ? [] : [{ key: 'frt', label: 'FRT %', num: true, value: r => r.frt?.adherence, render: r => fmtPct(r.frt?.adherence), text: r => fmtPct(r.frt?.adherence) }]),
  { key: 'kra', label: 'KRA score', num: true, value: r => r.kraScore, render: r => fmtPct(r.kraScore), text: r => fmtPct(r.kraScore) },
  { key: 'rating', label: 'Rating', num: true, value: r => r.kraRating, render: r => stars(r.kraRating), text: r => (r.kraRating == null ? '' : String(r.kraRating)) },
]

export default function AgentActivityV2({ end, data, loading, error, retry, channels, activeTab, setActiveTab, search, setSearch }) {
  const [open, setOpen] = useState(null)
  const va = useViewAll()
  const tableRef = useRef(null)
  const voice = activeTab === 'Voice'
  const counts = data ? Object.fromEntries(channels.map(c => [c, data[c.toLowerCase()]?.length || 0])) : {}
  const all = data ? (data[activeTab.toLowerCase()] || []) : []
  const q = search.trim().toLowerCase()
  const rows = q ? all.filter(r => r.name.toLowerCase().includes(q)) : all
  const shown = rows.slice(0, AGENT_SHOWN)
  const cols = useMemo(() => agentColumns(voice), [voice])
  const reloading = loading && !!data

  return (
    <div className="xa-root">
      <style>{AGENT_V2_CSS}</style>
      <div className="xa-card">
        <div className="xa-mu">
          {data?.period && <div>Period: <b>{data.period.start}</b> → <b>{data.period.end}</b></div>}
          {rangeIncludesToday(end) && <div>The range includes today (a partial day): today's tickets and calls are still arriving, so scores can still move.</div>}
          <div><b>KRA weights —</b> Voice: QA 35% · Schedule 30% · AHT 35% · Chat/Email: QA 35% · FRT 10% · Schedule 25% · AHT 30% · ORM: QA 30% · FRT 20% · Schedule 25% · AHT 25%</div>
        </div>
      </div>
      <div className="xa-card">
        <div className="xa-ct">
          <div>
            <h3>{activeTab} channel — KRA scorecard</h3>{data && <span className="xa-s">Sorted by KRA score</span>}
          </div>
          <div className="xa-ctl">
            <Seg label="Channel" options={channels.map(ch => [ch, ch, counts[ch] != null ? { count: counts[ch] } : undefined])} value={activeTab} onChange={ch => { setActiveTab(ch); setSearch(''); setOpen(null) }} />
            <input className="xa-search" type="search" placeholder="Search agent…" aria-label="Search agent" value={search} onChange={e => setSearch(e.target.value)} />
            <ExportButton disabled={!rows.length} fileName="agent_activity" sheet={activeTab} get={() => ({ headers: cols.map(c => c.label), rows: rows.map(r => cols.map(c => (c.text ? c.text(r) : r[c.key]) ?? '')) })} />
          </div>
        </div>
        <CardState loading={loading && !data} error={error && !loading ? error : null} retry={retry} shape="table" rows={8} label="Loading agent scorecard">
          {data && (
            rows.length === 0 ? <div className="xa-empty">{q ? `No agent matches “${search.trim()}”.` : `No data for ${activeTab} in this period.`}</div> : (
              <div ref={tableRef} style={{ overflowX: 'auto' }}>
                <table className="xa-t">
                  <thead><tr>
                    <th className="l" style={{ minWidth: 160 }}>Agent</th><th className="c">Ch</th><th>QA %</th><th>Sch %</th><th>{voice ? 'Avg AHT' : 'AHT %'}</th>{!voice && <th>FRT %</th>}<th className="c">KRA score</th><th className="c">Rating</th><th className="c" style={{ width: 32 }}><span style={{ position: 'absolute', left: -9999 }}>Details</span></th>
                  </tr></thead>
                  <tbody>
                    {shown.map((r, i) => {
                      const on = open === r.name + i
                      return [
                        <tr key={`r${i}`} className={`xa-r${on ? ' open' : ''}`} onClick={() => setOpen(on ? null : r.name + i)} style={{ cursor: 'pointer' }}>
                          <td className="l"><span style={{ display: 'inline-block', width: 22, color: '#76807b', fontWeight: 500, fontSize: 11 }}>{i + 1}</span>{r.name}</td>
                          <td className="c"><span className="xa-chip" style={{ background: CH_BG[r.channel], color: CH_COLOR[r.channel] }}>{r.channel}</span></td>
                          <td>{fmtPct(r.qa?.avg)}</td><td>{fmtPct(r.sch?.adherence)}</td>
                          <td>{voice ? (r.aht?.avgHms || '—') : fmtPct(r.aht?.adherence)}</td>{!voice && <td>{fmtPct(r.frt?.adherence)}</td>}
                          <td className="c">{r.kraScore == null ? '—' : <span className="xa-kra" style={{ background: kraColor(r.kraScore) }}>{r.kraScore.toFixed(1)}%</span>}</td>
                          <td className="c"><span className="xa-star">{r.kraRating == null ? '—' : stars(r.kraRating)}</span></td>
                          <td className="c"><button type="button" className="xa-ex" aria-expanded={on} aria-label={`${on ? 'Hide' : 'Show'} breakdown for ${r.name}`} onClick={e => { e.stopPropagation(); setOpen(on ? null : r.name + i) }}>{on ? '▲' : '▼'}</button></td>
                        </tr>,
                        on && <tr key={`d${i}`}><td colSpan={voice ? 8 : 9} style={{ padding: 0 }}><Detail row={r} /></td></tr>,
                      ]
                    })}
                  </tbody>
                </table>
              </div>
            )
          )}
        </CardState>
        {rows.length > AGENT_SHOWN && !loading && <div className="xa-more">{`+ ${rows.length - AGENT_SHOWN} more agents · `}<button type="button" onClick={va.show}>{`Show all ${rows.length}`}</button></div>}
        {va.open && <ViewAllModal title={`${activeTab} agents`} sub={data?.period ? `${data.period.start} to ${data.period.end}` : undefined} noun="agents" rows={rows} columns={cols} rowKey={(r, i) => r.name + i}
          defaultSort={{ key: 'kra', dir: -1 }} fileName="agent_activity" sheet={activeTab} onClose={va.close} />}
        {data && !error && rows.length > 0 && <div className="xa-more">Click a row to expand the full breakdown: QA · Schedule · AHT{voice ? '' : ' · FRT'}.</div>}
        {reloading && <ReloadVeil label="Loading agent scorecard" />}
      </div>
      <div className="xa-leg">
        {[['#1E6B3C', '≥ 100% (Rating 4–5)'], ['#2E86AB', '90–99% (Rating 3)'], ['#F4A261', '70–89% (Rating 2)'], ['#D62828', '< 70% (Rating 1)']].map(([c, l]) => <span key={c}><i style={{ background: c }} />{l}</span>)}
      </div>
    </div>
  )
}
