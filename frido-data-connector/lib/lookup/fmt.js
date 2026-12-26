// Small formatters shared by the record lookups (index.js), the order / AWB card (card.js), return and RTO reasons
// (reasons.js) and the order journey (journey.js). Pure.
import { formatRupees, indianInt } from '../format.js';

export const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
// "2026-12-18 14:22:11", "2026-12-18T08:52:11Z", "18-12-2026 14:22" → { iso: '2026-12-18', label: '18 Dec 2026', short: '18 Dec' }
export function day(v) {
  const s = String(v ?? '').trim();
  if (!s || /^(?:null|none|nan|undefined|-|false|true)$/i.test(s) || /^1970-01-01/.test(s)) return null;
  let m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s);
  if (!m) { const x = /^(\d{1,2})[-/](\d{1,2})[-/](\d{4})/.exec(s); if (x) m = [null, x[3], x[2].padStart(2, '0'), x[1].padStart(2, '0')]; }
  if (!m) return null;
  return { iso: `${m[1]}-${m[2]}-${m[3]}`, label: `${Number(m[3])} ${MON[Number(m[2]) - 1]} ${m[1]}`, short: `${Number(m[3])} ${MON[Number(m[2]) - 1]}` };
}
export const dl = v => day(v)?.label || null;
export const ds = v => day(v)?.short || null;
// a time of day when the value has one (not 00:00:00, which a date-only column gets): "22 Dec 08:32"
export const hm = v => { const m = /[ T](\d{2}):(\d{2})/.exec(String(v ?? '')); return m && !(m[1] === '00' && m[2] === '00') ? `${m[1]}:${m[2]}` : null; };
export const dt = v => (ds(v) ? `${ds(v)}${hm(v) ? ` ${hm(v)}` : ''}` : null);
// a sortable key "YYYY-MM-DD HH:MM" (date-only values sort at 00:00)
export const tkey = v => { const d = day(v); if (!d || d.iso < '2015-01-01') return null; const t = hm(v); return `${d.iso} ${t || '00:00'}`; };
export const daysBetween = (a, b) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 864e5);
// fractional days between two "YYYY-MM-DD HH:MM" keys
export const daysF = (a, b) => (a && b ? (Date.parse(`${b.replace(' ', 'T')}:00Z`) - Date.parse(`${a.replace(' ', 'T')}:00Z`)) / 864e5 : null);
export const rs = n => (n == null || !Number.isFinite(Number(n)) ? '—' : formatRupees(Number(n), { perUnit: Math.abs(Number(n)) < 1e5 }));
export const num = v => (v == null || v === '' || typeof v === 'boolean' ? null : (Number.isFinite(Number(v)) ? Number(v) : null));
export const last4 = s => `…${String(s).slice(-4)}`;
// a cell with no value: null, '', 'None', 'nan', '-', and raw booleans (a boolean is never shown as text: "Refund: false")
export const clean = v => (v == null || typeof v === 'boolean' || /^(?:null|none|nan|-|false|true)?$/i.test(String(v).trim()) ? null : String(v).trim());
export const isTrue = v => v === true || /^(?:true|yes|1)$/i.test(String(v ?? '').trim());
export const CHANNEL_LABEL = { Shopify: 'D2C', Retail: 'EBO', offline_sales: 'Offline' };
export const chName = c => CHANNEL_LABEL[c] || c || '—';
export const STATUS = { InTransit: 'In transit', OutForDelivery: 'Out for delivery', FailedDelivery: 'Delivery failed (NDR)', PickedUp: 'Picked up', PickupPending: 'Pickup pending', OutForPickup: 'Out for pickup', OrderPlaced: 'AWB created, not picked up', OriginCityOut: 'In transit', DestinationCityIn: 'At destination city', 'RTO-InTransit': 'RTO in transit', 'RTO-Delivered': 'RTO delivered back', 'RTO-Marked': 'RTO marked', 'RTO-Requested': 'RTO requested', 'RTO-OutForDelivery': 'RTO out for delivery', Delivered: 'Delivered', Lost: 'Lost', Damaged: 'Damaged', Cancelled: 'Cancelled' };
export const human = s => STATUS[String(s || '').replace(/\s+/g, '')] || clean(s) || null;
export const plural = (n, w) => `${indianInt(n)} ${w}${n === 1 ? '' : 's'}`;
export { indianInt };
// ClickPost shipment_weight is in GRAMS for every courier (25 Dec 2026: median 420 per courier; a knee cap = 161 with a
// 10×4×18 cm box, volumetric 0.14 kg). Implausible values (under 5 g, over 200 kg) are left out rather than shown wrong.
export function weightLabel(g) {
  const w = num(g);
  if (w == null || w < 5 || w > 200000) return null;
  return w < 1000 ? `${Math.round(w)} g` : `${(w / 1000).toFixed(w < 10000 ? 2 : 1).replace(/\.?0+$/, '')} kg`;
}
// a Tally / Amazon style code as words: "CR-DAMAGED_BY_FC" → "Damaged by FC", "UNDELIVERABLE_REFUSED" → "Undeliverable refused"
export function codeWords(v) {
  const s = clean(v);
  if (!s) return null;
  if (/^[A-Z][a-z]+(?:[A-Z][a-z]+)+$/.test(s)) { const w = s.replace(/([a-z])([A-Z])/g, '$1 $2').toLowerCase(); return w.charAt(0).toUpperCase() + w.slice(1); }   // StandardRefund
  if (!/^[A-Z0-9_\- ]+$/.test(s)) return s;
  const w = s.replace(/^CR-/, '').replace(/[_-]+/g, ' ').trim().toLowerCase();
  return w.charAt(0).toUpperCase() + w.slice(1).replace(/\bfc\b/g, 'FC').replace(/\bcod\b/g, 'COD');
}
