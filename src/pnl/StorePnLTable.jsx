import { C, exportCSV } from '../utils.js'
import { fmtSigned as fmt } from './pnlUtils.js'
import { useSortableTable } from '../components.jsx'
import { useViewTracked } from '../viewTrack.js'

// EBO store-wise P&L drill-down, nested inside the EBO PnL tab (confirmed 2026-08-20 — a drill-
// down within the existing EBO tab, not a separate top-level tab). One row per unifiedstorename,
// Net Revenue → COGS → GM → SnD → CM1 → Marketing Spend → CM2 → Fixed Costs → EBITDA. Rows are
// pre-aggregated in PnLPage.jsx's storePnLRows memo — this component only renders them.
//
// Fixed costs (rent/employee/CAM/utilities/software/volumetric rent) come from Supabase via
// api/_store_pnl.js. A line with no sheet row shows "Not available" (was ₹0), and EBITDA is
// labelled partial — it only subtracts the lines that have data (fix/pnl-data item 4). Rent and
// utilities are pro-rated to the selected days in PnLPage.jsx. "Unmapped / Other" and "Ignored
// (UTSAV)" rows are EBO sales from POS ids that aren't mapped stores: revenue and margins only.
// A JSX element built at module scope would freeze C.t3; a getter rebuilds it per read.
const CELL = {
  get noCost(){ return <span style={{ color: C.t3 }}>—</span> },
  get notAvailable(){ return <span style={{ color: C.t3 }} title="No row in the store cost sheet for this period">Not available</span> },
}
const FIXED_KEYS = ['rent', 'utilities', 'employeeCost', 'cam', 'software', 'volumetricRent']
const MIN_REV_FOR_RATIOS = 100
const pctOf = (n, d) => d > MIN_REV_FOR_RATIOS ? (n / d * 100) : null

// The store column stays in place while the table scrolls sideways, in the header, every row and the Total row alike
// (explicit here: the shared data-stk rule in index.css pinned only the body cells, so they covered the next columns and
// the header / Total row slid out of line). stickyFirst (mobile full-screen view) only narrows that column to 150 px.
export default function StorePnLTable({ rows = [], stickyFirst = false }) {
  const stick = z => ({ position: 'sticky', left: 0, zIndex: z, background: C.card, boxShadow: `1px 0 0 ${C.border}` })
  const { sort, sortRows, Th } = useSortableTable('gross')

  const getters = {
    storeName: r => r.storeName, gross: r => r.gross, excRev: r => r.excRev, units: r => r.units,
    netRev: r => r.netRev, cogs: r => r.cogs ?? -Infinity, gmPct: r => pctOf(r.gm, r.netRev) ?? -Infinity,
    sndPct: r => pctOf(r.snd, r.netRev) ?? -Infinity, cm1Pct: r => pctOf(r.cm1, r.netRev) ?? -Infinity,
    spendPct: r => pctOf(r.spend, r.netRev) ?? -Infinity, cm2: r => r.cm2 ?? -Infinity, cm2Pct: r => pctOf(r.cm2, r.netRev) ?? -Infinity,
    rent: r => r.fixedCosts.rent, utilities: r => r.fixedCosts.utilities, employeeCost: r => r.fixedCosts.employeeCost,
    cam: r => r.fixedCosts.cam, software: r => r.fixedCosts.software, volumetricRent: r => r.fixedCosts.volumetricRent,
    totalFixedCosts: r => r.totalFixedCosts, ebitda: r => r.ebitda ?? -Infinity,
    ebitdaPct: r => (r.ebitda != null ? pctOf(r.ebitda, r.netRev) : null) ?? -Infinity,
  }
  const sorted = sortRows(rows, getters)

  const tot = rows.reduce((s, r) => ({
    gross: s.gross + r.gross, excRev: s.excRev + r.excRev, netRev: s.netRev + r.netRev, units: s.units + r.units,
    cogs: s.cogs + (r.cogs || 0), anyCogs: s.anyCogs || r.cogs != null,
    gm: s.gm + (r.gm || 0), anyGm: s.anyGm || r.gm != null,
    snd: s.snd + (r.snd || 0), anySnd: s.anySnd || r.snd != null,
    cm1: s.cm1 + (r.cm1 || 0), anyCm1: s.anyCm1 || r.cm1 != null,
    spend: s.spend + r.spend,
    cm2: s.cm2 + (r.cm2 || 0), anyCm2: s.anyCm2 || r.cm2 != null,
    ...Object.fromEntries(FIXED_KEYS.map(k => [k, r.fixedCosts[k] == null ? s[k] : (s[k] || 0) + r.fixedCosts[k]])),
    totalFixedCosts: r.totalFixedCosts == null ? s.totalFixedCosts : (s.totalFixedCosts || 0) + r.totalFixedCosts,
    ebitda: s.ebitda + (r.ebitda || 0), anyEbitda: s.anyEbitda || r.ebitda != null,
    ebitdaNet: s.ebitdaNet + (r.ebitda != null ? r.netRev : 0), // EBITDA % on the stores that have one
  }), { gross: 0, excRev: 0, netRev: 0, units: 0, cogs: 0, anyCogs: false, gm: 0, anyGm: false, snd: 0, anySnd: false, cm1: 0, anyCm1: false, spend: 0, cm2: 0, anyCm2: false, rent: null, utilities: null, employeeCost: null, cam: null, software: null, volumetricRent: null, totalFixedCosts: null, ebitda: 0, anyEbitda: false, ebitdaNet: 0 })
  const proRated = rows.some(r => r.rentProRated)

  const handleExport = () => {
    const ri = v => v != null ? Math.round(v) : ''
    const p1 = (n, d) => { const v = pctOf(n, d); return v != null ? +v.toFixed(1) : '' }
    const p2 = (n, d) => { const v = pctOf(n, d); return v != null ? +v.toFixed(2) : '' }
    const csvRows = rows.map(r => ({
      Store: r.storeName,
      'Gross Rev (Inc GST)': ri(r.gross), 'Gross Rev (Ex GST)': ri(r.excRev),
      Units: r.units, 'Net Revenue': ri(r.netRev),
      COGS: r.cogs != null ? ri(r.cogs) : '',
      'Gross Margin': r.gm != null ? ri(r.gm) : '', 'GM %': p1(r.gm, r.netRev),
      'SnD Cost': r.snd != null ? ri(r.snd) : '', 'SnD %': p1(r.snd, r.netRev),
      CM1: r.cm1 != null ? ri(r.cm1) : '', 'CM1 %': p1(r.cm1, r.netRev),
      'Mktg (allocated 1.5% of Net)': ri(r.spend), 'Mktg % (allocated)': p2(r.spend, r.netRev),
      CM2: r.cm2 != null ? ri(r.cm2) : '', 'CM2 %': p1(r.cm2, r.netRev),
      [proRated ? 'Rent (pro-rated)' : 'Rent']: ri(r.fixedCosts.rent), 'Employee Cost': ri(r.fixedCosts.employeeCost),
      CAM: ri(r.fixedCosts.cam), [proRated ? 'Utilities (pro-rated)' : 'Utilities']: ri(r.fixedCosts.utilities),
      Software: ri(r.fixedCosts.software), 'Volumetric Rent': ri(r.fixedCosts.volumetricRent),
      'Total Fixed Costs': ri(r.totalFixedCosts),
      'EBITDA (partial)': r.ebitda != null ? ri(r.ebitda) : '', 'EBITDA % (partial)': r.ebitda != null ? p1(r.ebitda, r.netRev) : '',
    }))
    exportCSV(csvRows, 'store_pnl_ebo.csv')
  }

  const thStyle = { fontSize: 12, fontWeight: 600, color: C.t1, letterSpacing: 0.2, padding: '6px 7px', textAlign: 'right', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', borderBottom: `1px solid ${C.border}` }
  const thStyleL = { ...thStyle, textAlign: 'left' }
  const tdStyle = { fontSize: 11, padding: '4px 7px', textAlign: 'right', color: C.t1, borderBottom: `1px solid ${C.border}`, fontFamily: 'var(--mono)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }
  const tdStyleL = { ...tdStyle, textAlign: 'left', fontFamily: 'inherit' }
  const totalTdStyle = { ...tdStyle, padding: '6px 7px', fontWeight: 700, color: C.t1, borderBottom: 'none', position: 'sticky', bottom: 0, background: C.bg, borderTop: `1.5px solid ${C.border}`, zIndex: 3 }

  const viewPnlStoreTable = useViewTracked('view_pnl_store_table')
  return (
    <div ref={viewPnlStoreTable} className="kpi-card" style={{ padding: '14px 16px', display: 'flex', flexDirection: 'column', marginTop: 16, minWidth: 0 }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 }}>
        <div style={{ minWidth: 0 }}>
          <div style={{ fontWeight: 700, fontSize: 13, color: C.t1 }}>Store-wise P&amp;L · EBO</div>
          <div style={{ fontSize: 11.5, color: C.t3, marginTop: 2 }}>EBITDA is partial (rent + utilities only){proRated ? '; rent and utilities pro-rated to the selected days' : ''}. Employee cost, CAM, software and volumetric rent: not available yet.</div>
        </div>
        <button onClick={handleExport} style={{ fontSize: 10, color: C.t2, background: C.card, border: `1px solid ${C.border}`, borderRadius: 6, padding: '3px 8px', cursor: 'pointer' }}>⭳ Export</button>
      </div>
      <div style={{ overflowX: 'auto', overflowY: 'auto', maxHeight: 560, maxWidth: '100%' }}>
        <table style={{ width: '100%', borderCollapse: 'collapse', tableLayout: 'fixed', minWidth: 2280 }}>
          <colgroup>
            <col style={{ width: stickyFirst ? 150 : '10%' }} />
            {/* 19 value columns: gross … CM2 % (10), 6 fixed costs, fixed total, EBITDA, EBITDA % */}
            {Array.from({ length: 19 }).map((_, i) => <col key={i} style={{ width: `${90 / 19}%` }} />)}
          </colgroup>
          <thead className="tbl-head">
            <tr>
              <Th label="Store" sortKey="storeName" style={{ ...thStyleL, position: 'sticky', top: 0, background: C.ach, left: 0, zIndex: 5, boxShadow: `1px 0 0 ${C.border}` }} align="left" />
              <Th label="Gross (Inc GST)" sortKey="gross" style={{ ...thStyle, position: 'sticky', top: 0, background: C.ach, zIndex: 3 }} />
              <Th label="Units" sortKey="units" style={{ ...thStyle, position: 'sticky', top: 0, background: C.ach, zIndex: 3 }} />
              <Th label="Net Rev" sortKey="netRev" style={{ ...thStyle, position: 'sticky', top: 0, background: C.ach, zIndex: 3 }} />
              <Th label="COGS" sortKey="cogs" style={{ ...thStyle, position: 'sticky', top: 0, background: C.ach, zIndex: 3 }} />
              <Th label="GM %" sortKey="gmPct" style={{ ...thStyle, position: 'sticky', top: 0, background: C.ach, zIndex: 3 }} />
              <Th label="SnD %" sortKey="sndPct" style={{ ...thStyle, position: 'sticky', top: 0, background: C.ach, zIndex: 3 }} />
              <Th label="CM1 %" sortKey="cm1Pct" style={{ ...thStyle, position: 'sticky', top: 0, background: C.ach, zIndex: 3 }} />
              <Th label="Mktg % (allocated)" sortKey="spendPct" style={{ ...thStyle, position: 'sticky', top: 0, background: C.ach, zIndex: 3 }} />
              <Th label="CM2" sortKey="cm2" style={{ ...thStyle, position: 'sticky', top: 0, background: C.ach, zIndex: 3 }} />
              <Th label="CM2 %" sortKey="cm2Pct" style={{ ...thStyle, position: 'sticky', top: 0, background: C.ach, zIndex: 3 }} />
              <Th label={proRated ? 'Rent (pro-rated)' : 'Rent'} sortKey="rent" style={{ ...thStyle, position: 'sticky', top: 0, background: C.ach, zIndex: 3 }} />
              <Th label={proRated ? 'Utilities (pro-rated)' : 'Utilities'} sortKey="utilities" style={{ ...thStyle, position: 'sticky', top: 0, background: C.ach, zIndex: 3 }} />
              <Th label="Employee Cost" sortKey="employeeCost" style={{ ...thStyle, position: 'sticky', top: 0, background: C.ach, zIndex: 3 }} />
              <Th label="CAM" sortKey="cam" style={{ ...thStyle, position: 'sticky', top: 0, background: C.ach, zIndex: 3 }} />
              <Th label="Software" sortKey="software" style={{ ...thStyle, position: 'sticky', top: 0, background: C.ach, zIndex: 3 }} />
              <Th label="Volumetric Rent" sortKey="volumetricRent" style={{ ...thStyle, position: 'sticky', top: 0, background: C.ach, zIndex: 3 }} />
              <Th label="Fixed Costs" sortKey="totalFixedCosts" style={{ ...thStyle, position: 'sticky', top: 0, background: C.ach, zIndex: 3 }} />
              <Th label="EBITDA (partial)" sortKey="ebitda" style={{ ...thStyle, position: 'sticky', top: 0, background: C.ach, zIndex: 3 }} />
              <Th label="EBITDA % (partial)" sortKey="ebitdaPct" style={{ ...thStyle, position: 'sticky', top: 0, background: C.ach, zIndex: 3 }} />
            </tr>
          </thead>
          <tbody>
            {sorted.map(r => {
              const gmPct = pctOf(r.gm, r.netRev)
              const sndPct = pctOf(r.snd, r.netRev)
              const cm1Pct = pctOf(r.cm1, r.netRev)
              const spendPct = pctOf(r.spend, r.netRev)
              const cm2Pct = pctOf(r.cm2, r.netRev)
              const ebitdaPct = r.ebitda != null ? pctOf(r.ebitda, r.netRev) : null
              return (
                <tr key={r.storeName} className="tbl-row" style={{ cursor: 'default' }}>
                  <td style={{ ...tdStyleL, fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', ...(r.isBucket ? { fontStyle: 'italic', color: C.t2 } : {}), ...stick(2) }} title={r.isBucket ? `${r.storeName}: EBO sales from POS ids not mapped to a store` : r.storeName}>{r.storeName}</td>
                  <td style={tdStyle}>{fmt(r.gross)}</td>
                  <td style={tdStyle}>{r.units.toLocaleString('en-IN')}</td>
                  <td style={tdStyle}>{fmt(r.netRev)}</td>
                  <td style={tdStyle}>{r.cogs != null ? fmt(r.cogs) : CELL.noCost}</td>
                  <td style={tdStyle}>{gmPct != null ? `${gmPct.toFixed(1)}%` : CELL.noCost}</td>
                  <td style={tdStyle}>{sndPct != null ? `${sndPct.toFixed(1)}%` : CELL.noCost}</td>
                  <td style={tdStyle}>{cm1Pct != null ? `${cm1Pct.toFixed(1)}%` : CELL.noCost}</td>
                  <td style={tdStyle}>{spendPct != null ? `${spendPct.toFixed(2)}%` : CELL.noCost}</td>
                  <td style={tdStyle}>{r.cm2 != null ? fmt(r.cm2) : CELL.noCost}</td>
                  <td style={tdStyle}>{cm2Pct != null ? `${cm2Pct.toFixed(1)}%` : CELL.noCost}</td>
                  {FIXED_KEYS.map(k => <td key={k} style={tdStyle}>{r.isBucket ? CELL.noCost : r.fixedCosts[k] != null ? fmt(r.fixedCosts[k]) : CELL.notAvailable}</td>)}
                  <td style={tdStyle}>{r.isBucket ? CELL.noCost : r.totalFixedCosts != null ? fmt(r.totalFixedCosts) : CELL.notAvailable}</td>
                  <td style={{ ...tdStyle, fontWeight: 700 }}>
                    {r.ebitda != null ? fmt(r.ebitda) : CELL.noCost}
                  </td>
                  <td style={tdStyle}>{ebitdaPct != null ? `${ebitdaPct.toFixed(1)}%` : CELL.noCost}</td>
                </tr>
              )
            })}
          </tbody>
          <tfoot className="tbl-foot">
            <tr>
              <td style={{ ...totalTdStyle, textAlign: 'left', left: 0, zIndex: 6, boxShadow: `1px 0 0 ${C.border}` }}>Total</td>
              <td style={totalTdStyle}>{fmt(tot.gross)}</td>
              <td style={totalTdStyle}>{tot.units.toLocaleString('en-IN')}</td>
              <td style={totalTdStyle}>{fmt(tot.netRev)}</td>
              <td style={totalTdStyle}>{tot.anyCogs ? fmt(tot.cogs) : CELL.noCost}</td>
              <td style={totalTdStyle}>{tot.anyGm ? `${pctOf(tot.gm, tot.netRev)?.toFixed(1) ?? '0.0'}%` : CELL.noCost}</td>
              <td style={totalTdStyle}>{tot.anySnd ? `${pctOf(tot.snd, tot.netRev)?.toFixed(1) ?? '0.0'}%` : CELL.noCost}</td>
              <td style={totalTdStyle}>{tot.anyCm1 ? `${pctOf(tot.cm1, tot.netRev)?.toFixed(1) ?? '0.0'}%` : CELL.noCost}</td>
              <td style={totalTdStyle}>{`${pctOf(tot.spend, tot.netRev)?.toFixed(2) ?? '0.00'}%`}</td>
              <td style={totalTdStyle}>{tot.anyCm2 ? fmt(tot.cm2) : CELL.noCost}</td>
              <td style={totalTdStyle}>{tot.anyCm2 ? `${pctOf(tot.cm2, tot.netRev)?.toFixed(1) ?? '0.0'}%` : CELL.noCost}</td>
              {FIXED_KEYS.map(k => <td key={k} style={totalTdStyle}>{tot[k] != null ? fmt(tot[k]) : CELL.notAvailable}</td>)}
              <td style={totalTdStyle}>{tot.totalFixedCosts != null ? fmt(tot.totalFixedCosts) : CELL.notAvailable}</td>
              <td style={{ ...totalTdStyle, fontWeight: 700 }}>{tot.anyEbitda ? fmt(tot.ebitda) : CELL.noCost}</td>
              <td style={totalTdStyle}>{tot.anyEbitda ? `${pctOf(tot.ebitda, tot.ebitdaNet)?.toFixed(1) ?? '0.0'}%` : CELL.noCost}</td>
            </tr>
          </tfoot>
        </table>
      </div>
    </div>
  )
}
