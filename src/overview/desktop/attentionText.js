// Display text of a "Needs attention" card on the laptop layout: the same facts as attentionRules.js built, shortened to a
// one-line title and ONE fact line (laptop polish, block G). Pure; never changes a number, only drops filler words.
// Anything the patterns do not recognise is kept as is (the lines are then just joined with " · "), so a new rule can never lose a fact.
const short = t => t
  .replace(/D2C \(Shopify\)/g, 'D2C')
  .replace(/^(.+?) gross revenue is (down|up) ([\d.]+%)$/, '$1 gross $2 $3')
  .replace(/^Return % is above the limit on .+$/, 'Return % above limit')
  .replace(/^(\d[\d,]*) delivery measures? (?:are|is) below target$/, 'Delivery: $1 below target')

export function compactCard(c) {
  const lines = c.lines || []
  let fact
  const mv = /^(₹[\d.,]+ ?(?:Cr|L)?) vs (₹[\d.,]+ ?(?:Cr|L)?) in the previous period$/.exec(lines[0] || '')
  const less = /^(₹[\d.,]+ ?(?:Cr|L)?) less than before$/.exec(lines[1] || '')
  const top = /^(\d+) of your top 50 sellers are Critical, Low or Out of stock$/.exec(lines[0] || '')
  const wk = /^About (₹[\d.,]+ ?(?:Cr|L)?) of sales a week sits on them$/.exec(lines[1] || '')
  if (mv && less && lines.length === 2) fact = `${mv[1]} vs ${mv[2]} · −${less[1]}`
  else if (mv && lines.length === 1) fact = `${mv[1]} vs ${mv[2]}`
  else if (top && wk && lines.length === 2) fact = `${top[1]} of top 50 sellers · ${wk[1]}/week`
  else fact = lines.join(' · ')
  return { title: short(c.title), fact, fullTitle: c.title, fullFact: lines.join(' · ') }
}
