// Rule explanation sheet (phone): title, from → to · warehouse · High / Medium / Low, Today vs Suggested, 2×2 effects, Why, the ClickPost rule,
// Copy pincodes / Copy rule. Read-only: the rules are set in ClickPost.
import { useState } from 'react'
import BottomSheet from '../../responsive/BottomSheet.jsx'
import { copyText } from '../allocData.js'
import { ourTake, ruleCopyText, ruleStatus } from '../allocInsightRules.js'
import { ruleTitle, ruleFromTo, ruleCompare, ruleEffects, ruleLines, sureText, sureToneOf, plain, phoneText } from '../allocMobileModel.js'
import { Note } from './Parts.jsx'
import { M } from './ctx.js'

const tile = (hi, k, v, s) => (
  <div style={{ minWidth: 0, borderRadius: 12, padding: '9px 11px', background: hi ? '#e7f0ea' : M.soft, border: hi ? '1px solid rgba(31,90,61,.22)' : '1px solid transparent', height: 104, boxSizing: 'border-box', overflow: 'hidden' }}>
    <div style={{ fontSize: 12, fontWeight: 600, textTransform: 'uppercase', color: M.muted, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{k}</div>
    <div style={{ fontSize: 14.5, fontWeight: 700, marginTop: 3, lineHeight: '18px', display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>{v}</div>
    <div style={{ fontSize: 12, color: M.muted, marginTop: 2, lineHeight: '15px', display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>{s}</div>
  </div>
)

export default function RuleSheet({ r, meta, onClose }) {
  const [done, setDone] = useState(null)
  const cmp = ruleCompare(r, meta), eff = ruleEffects(r), st = ruleStatus(r, meta)
  const take = ourTake(r, meta)
  const pins = r.drop_pincodes || []
  const can = pins.length > 0
  const copy = async (what, text) => { const ok = await copyText(text); setDone(ok ? what : 'fail'); setTimeout(() => setDone(null), 1800) }
  const lines = can ? ruleLines(r) : []
  return (
    <BottomSheet open onClose={onClose} title={ruleTitle(r, meta)} subtitle={<>{ruleFromTo(r, meta)} · {r.warehouse} warehouse · <b style={{ color: sureToneOf(r.sure) === 'good' ? M.up : M.muted }}>{sureText(r)}</b> · {st.t}</>}>
      <div style={{ fontSize: 12, fontWeight: 700, letterSpacing: '.05em', textTransform: 'uppercase', color: M.muted, margin: '0 0 6px' }}>Change per parcel moved</div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2,minmax(0,1fr))', gap: 8 }}>
        {tile(false, 'Today', cmp.today.name, cmp.today.sub)}
        {tile(true, 'Suggested', cmp.next.name, cmp.next.sub)}
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2,minmax(0,1fr))', gap: 8, marginTop: 8 }}>
        {eff.map(([k, v, good]) => (
          <div key={k} style={{ background: M.soft, borderRadius: 12, padding: '9px 11px', height: 66, boxSizing: 'border-box' }}>
            <div style={{ fontSize: 12, fontWeight: 600, textTransform: 'uppercase', color: M.muted }}>{k}</div>
            <div style={{ fontSize: 16, fontWeight: 700, marginTop: 3, color: good ? M.up : M.ink, fontVariantNumeric: 'tabular-nums' }}>{v}</div>
          </div>
        ))}
      </div>
      <p style={{ fontSize: 13, lineHeight: 1.5, margin: '12px 0 0', color: M.ink }}><b>Why:</b> {phoneText(plain(take.text))}{take.today ? ` ${take.today}` : ''}</p>
      {can && <>
        <div style={{ fontSize: 12, fontWeight: 700, letterSpacing: '.05em', textTransform: 'uppercase', color: M.muted, margin: '14px 0 6px' }}>ClickPost rule</div>
        <div style={{ fontFamily: 'ui-monospace,Menlo,Consolas,monospace', fontSize: 12, lineHeight: '17px', background: M.soft, borderRadius: 10, padding: 10, color: '#2d3a33', whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{lines.join('\n')}</div>
        {(r.guards || []).length > 0 && <Note>Add the guard rule first, above this one: it keeps the lighter parcels on today's couriers. {(r.guards || []).map(g => (
          <button key={g.rule_name} type="button" onClick={() => copy(`g${g.rule_name}`, ruleCopyText({ ...g, channel_exclusions: r.channel_exclusions }, g.rule_name))}
            style={{ border: 'none', background: 'none', padding: 0, marginLeft: 4, color: M.green, fontWeight: 700, fontSize: 12, textDecoration: 'underline', fontFamily: 'var(--font)', cursor: 'pointer' }}>{done === `g${g.rule_name}` ? 'Copied' : 'Copy guard rule'}</button>
        ))}</Note>}
      </>}
      {!can && <Note>The full ClickPost rule loads with the rule list. Open it from Rules to copy it.</Note>}
      <div style={{ display: 'flex', gap: 8, marginTop: 12 }}>
        <button type="button" disabled={!can} onClick={() => copy('pins', pins.join(','))}
          style={{ flex: 1, minHeight: 44, borderRadius: 12, border: `1px solid ${M.line}`, background: '#fff', color: M.green, fontSize: 13.5, fontWeight: 700, fontFamily: 'var(--font)', cursor: can ? 'pointer' : 'default', opacity: can ? 1 : 0.5 }}>{done === 'pins' ? 'Copied' : 'Copy pincodes'}</button>
        <button type="button" disabled={!can} onClick={() => copy('rule', ruleCopyText(r))}
          style={{ flex: 1, minHeight: 44, borderRadius: 12, border: `1px solid ${M.green}`, background: M.green, color: '#fff', fontSize: 13.5, fontWeight: 700, fontFamily: 'var(--font)', cursor: can ? 'pointer' : 'default', opacity: can ? 1 : 0.5 }}>{done === 'rule' ? 'Copied' : 'Copy rule'}</button>
      </div>
      <div role="status" style={{ minHeight: 0, fontSize: 12, color: M.muted }}>{done === 'fail' ? 'Copy failed' : ''}</div>
      <Note>Read-only on phone. Rules are set in ClickPost; this page only proposes them.</Note>
    </BottomSheet>
  )
}
