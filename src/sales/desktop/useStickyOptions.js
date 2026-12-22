import { useState } from 'react'

// Option lists for the Sales filter panel that come from the loaded data (regions, tiers, states, cities). While a new
// request is loading those rows are briefly empty; the control used to disappear with them (and could not be clicked
// mid-load). This keeps the last non-empty list for the same scope (`scope` = the open tab) until new options arrive.
export function useStickyOptions(options, scope) {
  const [kept, setKept] = useState({ scope, options: [] })
  const same = kept.options.length === options.length && kept.options.every((o, i) => o === options[i])
  if (options.length && (!same || kept.scope !== scope)) setKept({ scope, options })
  else if (!options.length && kept.scope !== scope && kept.options.length) setKept({ scope, options: [] })
  return options.length ? options : (kept.scope === scope ? kept.options : [])
}
