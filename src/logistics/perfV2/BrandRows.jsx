import { Fragment } from 'react'
import { COURIER_LOGOS, COURIER_COLORS } from '../../utils.js'
import { expandable } from '../courierGroup.js'
import { enrichRow } from './brandTable.js'

// Courier-wise breakdown, Courier view: one bold brand row (all its accounts added up) that opens into its accounts (indented, regular weight).
// Cells are the same 13 the flat table draws; every % comes from the summed counts (see courierGroup.js), never from an average of rates.
const logoOf = brand => COURIER_LOGOS[brand] || (brand === 'Urban Bolt' ? COURIER_LOGOS['Urbane Bolt'] : null)

export default function BrandRows({ groups, rowOf, expanded, setExpanded, avgRtoPct, DP, C, n, d, badge = true, sdd = false, drillOf = null }) {
  const pc = v => (v != null ? v.toFixed(DP) + '%' : '—')
  return groups.brands.map((b, bi) => {
    const r = rowOf(b.row)
    const many = drillOf ? true : expandable(b.accounts, b.brand)
    const kids = drillOf && expanded[b.brand] ? drillOf(b).map(z => ({ ...enrichRow(z, b.row.total), _label: z._label })) : null
    const open = many && !!expanded[b.brand]
    const logo = logoOf(b.brand), color = COURIER_COLORS[b.brand] || C.t3
    const rowBg = bi % 2 === 1 ? C.hov : 'transparent', stickyBg = bi % 2 === 1 ? C.hov : C.card
    const cells = (x, pad, sz) => (
      <>
        <td style={{ padding: pad, textAlign: 'center', color: C.t1, fontSize: 11 }}>{x._volPct.toFixed(DP)}%</td>
        <td style={{ padding: pad, textAlign: 'center', color: C.t1, fontSize: sz }}>{n(x.total)}</td>
        <td style={{ padding: pad, textAlign: 'center', color: C.t1, fontSize: 11 }}>{x._delPct.toFixed(DP)}%</td>
        <td style={{ padding: pad, textAlign: 'center', color: x._rtoPct > avgRtoPct ? C.red.tx : C.t1, fontSize: 11 }}>{x._rtoPct.toFixed(DP)}%</td>
        <td style={{ padding: pad, textAlign: 'center', color: C.t1, fontSize: 11 }}>{x._cancPct.toFixed(DP)}%</td>
        <td style={{ padding: pad, textAlign: 'center', color: C.t1, fontSize: 11 }}>{pc(x._fasrPct)}</td>
        <td style={{ padding: pad, textAlign: 'center', color: C.t1, fontSize: 11 }}>{pc(x._rasrPct)}</td>
        <td style={{ padding: pad, textAlign: 'center', color: C.t1, fontSize: 11 }}>{pc(x._eddBreachPct)}</td>
        {sdd && <><td style={{ padding: pad, textAlign: 'center', color: C.t1, fontSize: 11 }}>{pc(x._sameDayPct)}</td><td style={{ padding: pad, textAlign: 'center', color: C.t1, fontSize: 11 }}>{pc(x._nextDayPct)}</td></>}
        {['avg_processing_days', 'avg_pickup_days', 'avg_intransit_days', 'avg_fulfilment_days', 'avg_rto_tat_days'].map(k => <td key={k} style={{ padding: pad, textAlign: 'center', color: C.t1, fontSize: 11 }}>{d(x[k])}</td>)}
      </>
    )
    return (
      <Fragment key={b.brand}>
        <tr data-level="brand" style={{ borderBottom: open ? 'none' : `1px solid ${C.border}`, background: rowBg }}>
          <td data-sticky style={{ padding: '7px 10px', position: 'sticky', left: 0, background: stickyBg, zIndex: 1, overflow: 'hidden' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
              {many
                ? <button type="button" aria-expanded={open} aria-label={`${open ? 'Collapse' : 'Expand'} ${b.brand} accounts`} onClick={() => setExpanded(e => ({ ...e, [b.brand]: !e[b.brand] }))}
                    style={{ border: 'none', background: 'none', padding: 0, width: 14, fontSize: 9, color: C.t3, cursor: 'pointer', transform: open ? 'rotate(90deg)' : 'none', transition: 'transform .15s', flexShrink: 0 }}>▶</button>
                : <span style={{ width: 14, flexShrink: 0 }} />}
              {logo
                ? <img src={logo} alt="" style={{ width: 24, height: 24, objectFit: 'contain', borderRadius: 4, flexShrink: 0, background: '#fff', border: `1px solid ${C.border}` }} onError={e => { e.currentTarget.style.display = 'none' }} />
                : badge && <span style={{ width: 24, height: 24, borderRadius: 4, background: color, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 10, fontWeight: 800, color: '#fff', flexShrink: 0 }}>{b.brand.charAt(0)}</span>}
              <span style={{ color: C.t1, fontWeight: 700, fontSize: 11 }}>{b.brand}</span>
              {many && !drillOf && b.accounts.length > 1 && <span style={{ color: C.t3, fontSize: 10, fontWeight: 500 }}>{b.accounts.length}</span>}
            </div>
          </td>
          {cells(r, '7px 7px', 12)}
        </tr>
        {open && kids && kids.map(z => (
          <tr key={'d|' + z._k} data-level="account" style={{ borderBottom: `1px solid ${C.border}`, background: '#FAFAF8' }}>
            <td data-sticky style={{ padding: '4px 7px 4px 46px', color: C.t2, fontSize: 11, whiteSpace: 'nowrap', position: 'sticky', left: 0, background: '#FAFAF8', zIndex: 1 }}>{z._label}</td>
            {cells(z, '4px 7px', 11)}
          </tr>
        ))}
        {open && !drillOf && b.accounts.map(a => {
          const x = rowOf(a)
          return (
            <tr key={a.account + '|' + a.courier_group} data-level="account" style={{ borderBottom: `1px solid ${C.border}`, background: '#FAFAF8' }}>
              <td data-sticky style={{ padding: '4px 7px 4px 46px', color: C.t2, fontSize: 11, whiteSpace: 'nowrap', position: 'sticky', left: 0, background: '#FAFAF8', zIndex: 1 }}>{a._label}</td>
              {cells(x, '4px 7px', 11)}
            </tr>
          )
        })}
      </Fragment>
    )
  })
}
