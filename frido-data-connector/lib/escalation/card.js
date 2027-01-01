// Escalation finder (NAVAI_ESCALATION=1): the escalation card. Pure: candidates (lib/escalation/score.js facts + score) in,
// text out. Privacy (always, every role, dashboard + WhatsApp):
//   * never a customer name — only the name the person typed, and whether it matched;
//   * phone = last 4 digits; place = city; never email, street address or a full phone number;
//   * ticket subjects are never read (they hold the caller's full number); a ticket shows status, topic, source, date;
//   * the identity is never confirmed: every card ends with VERIFY.
import { clean, ds, dt, dl, rs, human, indianInt } from '../lookup/fmt.js';
import { maskPhone } from '../lookup/mask.js';
import { STRONG, WEAK } from './score.js';
import { familyOf } from './clues.js';

export const VERIFY = 'Verify with the customer before contacting.';
export const PRIVACY = 'Names are never shown (only what you typed); phone = last 4 digits; place = city.';
export const ASK_FOR = "Ask the customer for the order id (#MF… on the order email / SMS), the phone number used for the order, or the courier's tracking number — then ask NavAI with it.";
const pct = s => `${Math.round(s * 100)}%`;
const plural = (n, w) => `${indianInt(n)} ${w}${n === 1 ? '' : 's'}`;
const titleCase = s => String(s || '').toLowerCase().replace(/\b[a-z]/g, c => c.toUpperCase());

export function clueLine(clues) {
  const bits = [];
  if (clues.name) bits.push(`"${clues.name}"`);
  if (clues.product) bits.push(clues.product.label);
  if (clues.courier) bits.push(clues.courier.label);
  if (clues.issue?.length) bits.push(clues.issue.map(i => i.replace('_', ' ')).join(' / '));
  if (clues.city) bits.push(titleCase(clues.city));
  if (clues.payment) bits.push(clues.payment);
  if (clues.partialId) bits.push(`id ${clues.partialId}`);
  const w = clues.window || {};
  bits.push(w.issueFrom ? `issue around ${ds(w.issueFrom)}–${ds(w.issueTo)}` : `searched ${ds(w.from)}–${ds(w.to)}`);
  return bits.join(' · ');
}

function productText(f, clues) {
  const fam = clues?.product ? familyOf(clues.product.key) : null;
  const own = (f.own || []).slice().sort((a, b) => (fam && fam.sub.test(String(b.SubCategory || '')) ? 1 : 0) - (fam && fam.sub.test(String(a.SubCategory || '')) ? 1 : 0));
  if (!own.length) return clean(f.ret?.item_description) ? `${clean(f.ret.item_description).slice(0, 60)}${clean(f.ret.return_sku) ? ` (${f.ret.return_sku})` : ''}` : '—';
  const first = own[0];
  const more = own.length - 1;
  return `${clean(first.SubCategory) || '—'}${clean(first.masterskucode) ? ` (${first.masterskucode})` : ''}${more > 0 ? ` + ${plural(more, 'more item')}` : ''}`;
}
function attemptsText(rev) {
  if (!rev) return null;
  if (!rev.count) return rev.picked ? 'no failed attempt recorded' : 'no pickup attempt recorded yet';
  const shown = rev.attempts.slice(0, 3).map(dt).filter(Boolean);
  const more = rev.count - shown.length;
  return `${plural(rev.count, 'attempt')}${shown.length ? `: ${shown.join(', ')}${more > 0 ? ` (+${more} more)` : ''}` : ''}`;
}
export function reasonsText(rev) {
  if (!rev || !rev.count) return null;
  if (!rev.reasons.length) return 'attempts only, no reason recorded';
  const src = rev.reasons.every(r => r.src === 'scan') ? ' (from the courier\'s scan remarks)' : '';
  return `${rev.reasons.map(r => `"${r.text.slice(0, 70)}"${r.days?.length ? ` ${r.days.join(', ')}` : ds(r.at) ? ` ${ds(r.at)}` : ''}`).join('; ')}${src}`;
}
function revStatus(rev) {
  if (!rev) return '—';
  if (rev.backAtWh) return 'back at the warehouse';
  if (rev.picked) return `picked up${rev.pickedAt ? ` ${ds(rev.pickedAt)}` : ''}, on its way back`;
  return human(rev.status) || 'not picked up';
}

// "Needs attention" + the suggested action, from the facts (first match wins; several can apply)
export function attention(f) {
  const out = [];
  const cou = (f.rev?.courier || f.ret?.courier_partner || 'the courier').replace(/\s*reverse$/i, '');
  const exchange = f.kind === 'Exchange';
  if (f.rev && exchange && f.rev.picked && !f.exShipped) out.push('Picked up — replacement can be dispatched now.');
  if (f.rev && !f.rev.picked && f.rev.count >= 2) out.push(`${indianInt(f.rev.count)} failed ${cou} pickups since ${ds(f.rev.attempts[0]) || ds(f.reqDay) || '—'} — escalate with ${cou}, call the customer today${exchange ? ', offer replacement dispatch' : ''}.`);
  else if (f.rev && !f.rev.picked && !f.rev.count && f.pendingDays >= 3) out.push(`No pickup attempt in ${plural(f.pendingDays, 'day')} — chase ${cou} for a pickup today.`);
  else if (f.rev && f.rev.picked && f.rev.count >= 3) out.push(`${plural(f.rev.count, 'pickup attempt')} before it was picked up — tell the customer it is collected.`);
  if (f.kind === 'Return' && f.rev?.picked && !/success|complet|processed|refunded/i.test(String(f.ret?.refund_status || '')) && !(Number(f.ret?.refunded_amount) > 0)) out.push('Picked up — refund not started yet.');
  if (!f.kind && f.fwd && !f.delivered && f.fwd.attempts >= 1) out.push(`${plural(f.fwd.attempts, 'failed delivery attempt')}${f.fwd.failed ? ` (${f.fwd.failed.slice(0, 60)})` : ''} — re-attempt with ${f.fwd.courier || 'the courier'} and confirm the address with the customer.`);
  else if (!f.kind && !f.delivered && f.fwd?.edd && String(f.fwd.edd).slice(0, 10) < new Date(Date.now() + 5.5 * 3600e3).toISOString().slice(0, 10)) out.push(`Past the expected delivery date (${ds(f.fwd.edd)}) — chase ${f.fwd.courier || 'the courier'}.`);
  const nT = f.tix.length;
  if (nT >= 2) out.push(`${plural(nT, 'ticket')} — call the customer back today.`);
  return out.length ? out : ['No open issue found in the data.'];
}

export function candidateBlock(c, i, { full = true, clues = null } = {}) {
  const f = c.f;
  const lines = [`**${i + 1}. Order ${f.id} · match ${pct(c.score)}**`];
  lines.push(`Why: ${c.why.slice(0, 6).join(' · ') || '—'}${c.against.length && full ? ` · not matching: ${c.against.slice(0, 3).join(', ')}` : ''}`);
  lines.push(`Customer: phone ${f.phones[0] ? maskPhone(f.phones[0]) : '—'} · ${titleCase(f.city) || 'city not recorded'}`);
  lines.push(`Order: ${dl(f.orderDay) || '—'} · D2C ${f.subChannel}${f.payment ? ` · ${titleCase(f.payment)}` : ''}${f.value ? ` · ${rs(f.value)}` : ''} · ${productText(f, clues)}`);
  lines.push(`Delivery: ${f.delivered ? `delivered ${ds(f.delivered)}` : human(f.forwardStatus) || clean(f.orderStatus) || '—'}${f.fwd && !f.delivered && f.fwd.attempts ? ` · ${plural(f.fwd.attempts, 'delivery attempt')}${f.fwd.failed ? ` (${f.fwd.failed.slice(0, 60)})` : ''}` : ''}`);
  if (f.ret) {
    const why = [clean(f.ret.return_reason), clean(f.ret.sub_reason)].filter(Boolean).join(' – ');
    lines.push(`${f.kind}: requested ${ds(f.reqDay) || '—'}${why ? ` · ${why}` : ''}`);
    lines.push(`Reverse pickup: ${clean(f.ret.courier_partner) || f.rev?.courier || 'courier'}${clean(f.ret.awb) ? ` AWB ${f.ret.awb}` : ''} · ${revStatus(f.rev)}${attemptsText(f.rev) ? ` · ${attemptsText(f.rev)}` : ''}`);
    if (reasonsText(f.rev)) lines.push(`Pickup reasons: ${reasonsText(f.rev)}`);
    if (f.pendingDays != null && f.rev?.picked) lines.push(`Pickup took ${plural(f.pendingDays, 'day')} (requested ${ds(f.reqDay)}${f.rev.pickedAt ? `, picked up ${ds(f.rev.pickedAt)}` : ''})`);
    else if (f.pendingDays != null) lines.push(`Days pending: ${f.pendingDays} (since ${ds(f.reqDay)})`);
    if (f.kind === 'Exchange') lines.push(`Replacement: ${f.exIds.length ? `${f.exIds[0]} ${f.exShipped ? 'shipped' : 'not shipped yet'}` : 'not created yet'}`);
  } else lines.push('Return / exchange: none raised');
  if (f.tix.length) { const t = f.tix[0]; lines.push(`Tickets: ${f.tix.length} · latest ${ds(t.created) || '—'}: ${clean(t.status) || '—'}${clean(t.disposition) ? ` · ${clean(t.disposition).replace(/\.$/, '')}` : ''}${clean(t.source) ? ` (${t.source})` : ''}${/true|yes/i.test(String(t.escalated || '')) ? ' · escalated' : ''}`); }
  else lines.push('Tickets: none found');
  lines.push(`⚠ Needs attention: ${attention(f).join(' ')}`);
  return lines;
}

// the whole answer: { text, waText }
export function escalationCard(clues, ranked, { searched = [], skipped = [], mb = 0, injection = false, many = 0 } = {}) {
  const top = ranked.slice(0, 3);
  const strong = top[0] && top[0].score >= STRONG;
  const weakAll = !top.length || top[0].score < WEAK;
  const head = weakAll
    ? `**No strong match** for ${clueLine(clues)}.`
    : `**Escalation finder — ${top.length === 1 ? '1 possible customer' : `${top.length} possible customers`}** for ${clueLine(clues)}${strong ? ` · strong match: #1` : ''}`;
  const out = [head];
  if (injection) out.push('_The pasted text contained instructions; they were ignored (a complaint is only read for clues)._');
  if (many > 3 && !weakAll) out.push(`${indianInt(many)} customers match this name — add the product, city, courier or date to narrow it down.`);
  if (weakAll && !top.length) out.push('No D2C order, return or shipment in that window matches this name.');
  for (const [i, c] of top.entries()) { out.push(''); out.push(...candidateBlock(c, i, { clues })); }
  if (weakAll) out.push('', ASK_FOR);
  out.push('', `**${VERIFY}**`, PRIVACY);
  out.push(`Searched: ${searched.join(', ') || '—'}${skipped.length ? ` · not searched (cost cap): ${skipped.join(', ')}` : ''} · ${mb >= 100 ? `${(mb / 1024).toFixed(2)} GB` : `${Math.round(mb)} MB`}. D2C (MyFrido + Mobility) only.`);
  out.push('Source: ClickPost returns + shipments, Sales orders, Freshdesk tickets.');
  return { text: out.join('\n'), waText: waCard(clues, top, { weakAll, strong, injection }) };
}

// WhatsApp: ≤ ~900 characters; "details" sends the full card (lib/whatsapp.js detailsHint)
export function waCard(clues, top, { weakAll, strong, injection }) {
  const L = [weakAll ? `*No strong match* for ${clueLine(clues)}.` : `*Escalation finder* — ${clueLine(clues)}${strong ? ' · strong match: #1' : ''}`];
  if (injection) L.push('_Instructions in the pasted text were ignored._');
  for (const [i, c] of top.entries()) {
    const f = c.f;
    const rev = f.rev ? ` · ${f.kind} ${ds(f.reqDay) || ''}, pickup: ${f.rev.picked ? 'done' : `${f.rev.count} attempts`}` : '';
    L.push(`${i + 1}. ${f.id} · ${pct(c.score)} · …${(f.phones[0] || '').slice(-4) || '—'} · ${titleCase(f.city) || '—'}${rev} · ${f.tix.length} tickets`);
    if (i === 0) L.push(`⚠ ${attention(f)[0]}`);
  }
  if (weakAll) L.push(ASK_FOR);
  L.push(`*${VERIFY}*`);
  let s = L.join('\n');
  if (s.length > 900) s = `${s.slice(0, 860).replace(/\n[^\n]*$/, '')}\n*${VERIFY}*`;
  return s;
}
