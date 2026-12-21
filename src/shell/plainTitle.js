// Plain wording for headings that arrive from shared (phone + desktop) components: no "&", no "?", sentence case
// (words that are already capitals or hold a digit, such as FTL/PTL, B2C, 3PL, SLA, stay as they are).
export function plainTitle(t) {
  return String(t ?? '').replace(/\s*&\s*/g, ' and ').replace(/\?/g, '').split(' ')
    .map((w, i) => (/^[A-Z0-9/]{2,}$/.test(w) || /\d/.test(w) ? w : (i ? w.toLowerCase() : w.charAt(0).toUpperCase() + w.slice(1).toLowerCase()))).join(' ').trim()
}
