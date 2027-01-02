// Laptop "Notes" column (Order planner, Critical & watch). The flags that used to sit as chips inside the product cell become short grey words with a small dot
// in one column at the right. Pure: buildNotes(rows, ctx) -> { list, shown, more, moreTitle }.
//   tone: 'red' (only an expedite), 'amber' (PO check), 'grey' (everything else). Max NOTE_MAX notes are shown, the rest become "+N" (hover lists them).
//   Priority: Expedite, Old Best peak (r30), PO check, PO ETA passed, Check, Investigate, Backlog, Low sales, Custom rate, Draft PO, Not in stock table, Marketing push.
//   No cost / margin wording anywhere.
import { productExpedite, shortAction } from './product.js'
import { poNotes } from './poNote.js'
import { bestWarningNote } from './bestWarning.js'
import { investigateChipFor } from './investigate.js'
import { checkChip, draftOf, draftNote, notInStock, NOT_IN_STOCK_TAG } from './ui/checkFlags.js'

export const NOTE_MAX = 2
export const NOTE_FILTERS = [['po', 'PO check'], ['investigate', 'Investigate'], ['expedite', 'Expedite'], ['check', 'Check']]
const sellableOf = rows => { const l = (rows || []).filter(r => !r.notForSale); return l.length ? l : (rows || []) }
const WHY_WORD = { supply: 'supply-limited', demand: 'demand-limited', both: 'supply- and demand-limited' }

// rows = plan rows of the product (or [one SKU row]). ctx = { idx: Map sku->payload sku, summary, admin, showInvestigate, why, overrides, productOverrides, key, single, fmt }
export function buildNotes(rows, ctx = {}) {
  const { idx, summary, admin = false, showInvestigate = true, why = null, overrides = {}, productOverrides = {}, key = null, single = false, fmt } = ctx
  const rs = rows || []
  const live = sellableOf(rs)
  const list = []
  const ex = productExpedite(rs, fmt || (s => s))
  if (ex) list.push({ id: 'expedite', label: shortAction(ex.actions) || 'Expedite', tone: 'red', title: ex.actions.join('\n') })
  const left = poNotes(rs)
  const bw = bestWarningNote(rs)   // r30: only while planning at Best; it qualifies every order figure on the row, so it comes right after an Expedite
  if (bw) list.push({ id: 'best', label: 'Old Best peak', tone: 'grey', testid: 'best-warning', title: bw.title })
  const suspect = live.filter(r => r.poSuspect)
  if (live.some(r => r.poChip) || suspect.length) {
    const lines = []
    if (live.some(r => r.poChip)) lines.push(left.leftText || 'A PO line was left out because its quantity is unclear - see buyer export')
    if (suspect.length) lines.push(`PO quantity looks wrong on ${suspect.length === 1 ? suspect[0].sku : `${suspect.length} SKUs`}: left out of stock until corrected`)
    list.push({ id: 'po', label: 'PO check', tone: 'amber', action: 'product', testid: 'po-assumed', title: `PO check - ${lines.join('. ')}. Click to open the product's PO lines.` })
  }
  if (left.etaN > 0) list.push({ id: 'etapassed', label: 'PO ETA passed', tone: 'amber', testid: 'po-eta-passed', title: left.etaText })
  const ck = checkChip(summary, rs, admin)
  if (ck) list.push({ id: 'check', label: 'Check', tone: 'grey', testid: 'check-chip', title: ck.title })
  const inv = investigateChipFor(idx, rs, showInvestigate)
  if (inv) list.push({ id: 'investigate', label: 'Investigate', tone: 'grey', testid: 'investigate-chip', title: inv.title })
  const bl = live.reduce((a, r) => Math.max(a, r.backlogDays || 0), 0)
  if (bl > 0) list.push({ id: 'backlog', label: 'Backlog', tone: 'grey', title: `Orders waiting to ship: about ${Math.round(bl)} days of sales` })
  if (why) list.push({ id: 'low', label: 'Low sales', tone: 'grey', title: `Low sales here are ${WHY_WORD[why] || `${why}-limited`}.` })
  const ov = single ? (overrides[rs[0]?.sku] || productOverrides[key]) : productOverrides[key]
  if (ov && (ov.method !== undefined || ov.customTotal != null || ov.customRate != null)) {
    const m = ov.method || (ov.customTotal != null || ov.customRate != null ? 'custom' : '')
    list.push({ id: 'custom', label: m === 'custom' ? 'Custom rate' : 'Rate override', tone: 'grey', testid: 'rate-override', title: `Overridden for this ${single ? 'SKU' : 'product'}${m ? ` (${m})` : ''}; change it in the product drawer` })
  }
  const dr = draftOf(idx, rs)
  if (dr > 0) list.push({ id: 'draft', label: 'Draft PO', tone: 'grey', testid: 'draft-po-note', title: draftNote(dr) })
  if (single && rs.some(r => notInStock(idx, r))) list.push({ id: 'nostock', label: 'Not in stock table', tone: 'grey', testid: 'not-in-stock-tag', title: NOT_IN_STOCK_TAG })
  if (rs.some(r => r.marketingPush)) list.push({ id: 'push', label: 'Marketing push', tone: 'grey', title: 'In the marketing plan: planned at a push uplift for the plan month' })
  const shown = list.slice(0, NOTE_MAX), rest = list.slice(NOTE_MAX)
  return { list, shown, more: rest.length, moreTitle: rest.map(n => n.label).join(', ') }
}
export const hasNote = (rows, id, ctx) => !id || buildNotes(rows, ctx).list.some(n => n.id === id)
