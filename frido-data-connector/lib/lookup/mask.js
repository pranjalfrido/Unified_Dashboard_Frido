// Customer details in lookup answers are ALWAYS masked (24 Dec 2026). No dashboard page shows a customer's phone, email, name or
// address to any role (Customer Support only counts callers), so NavAI shows them masked to everyone, admins included, and
// on WhatsApp always. Names and street addresses are never even read (lib/lookup/queries.js selects city + pincode only).
//   phone   → last 4 digits:            "…3210"
//   email   → first letter + domain:   "r…@gmail.com"
//   key     → a support ticket's customer_key (a phone, an email or a name): masked by what it is; a name → its first letter
export const maskPhone = p => { const d = String(p || '').replace(/\D/g, ''); return d.length >= 4 ? `…${d.slice(-4)}` : '…'; };
export const maskEmail = e => { const m = /^([^@\s])[^@\s]*@([^@\s]+)$/.exec(String(e || '').trim()); return m ? `${m[1].toLowerCase()}…@${m[2].toLowerCase()}` : '…'; };
export function maskKey(k) {
  const s = String(k || '').trim();
  if (!s) return '—';
  if (s.includes('@')) return maskEmail(s);
  if (/^\+?\d[\d\s-]{6,}$/.test(s)) return maskPhone(s);
  return `${s[0].toUpperCase()}.`;
}
// A support ticket's customer_key for a phone / email (the CS table keys a customer by 10-digit phone or lower-case email).
export const phoneKey = p => { const d = String(p || '').replace(/\D/g, ''); return d.length >= 10 ? d.slice(-10) : null; };
export const emailKey = e => (String(e || '').includes('@') ? String(e).trim().toLowerCase() : null);

// Free text that may hold PII → safe to log (missed-questions list): emails, phone numbers and long ids replaced.
export function scrub(text) {
  return String(text || '')
    .replace(/[a-z0-9._%+-]+@[a-z0-9-]+(?:\.[a-z0-9-]+)+/gi, '[email]')
    .replace(/(?:\+?91[\s-]?)?\b[6-9]\d{4}[\s-]?\d{5}\b/g, '[phone]')
    .replace(/#?\b[A-Z]{0,6}\d[\dA-Z/_-]{4,}\b/gi, m => (/^\d{1,4}$/.test(m) || /^\d{4}-\d{1,2}-\d{1,2}$|^\d{1,2}[/-]\d{1,2}[/-]\d{2,4}$/.test(m) ? m : '[id]'))
    .slice(0, 300);
}
