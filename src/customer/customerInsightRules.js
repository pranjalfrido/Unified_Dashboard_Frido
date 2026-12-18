// Customer (new desktop layout): every insight rule's threshold and wording lives here, nothing is hand-written elsewhere.
// Same pattern as perfInsightRules.js / costInsightRules.js. A rule's text is a template filled from the loaded response; a rule hides
// when its data is missing or its base is too small. `**bold**` marks the numbers that are bolded in the card.
// Support rules (Agent B) live in supportInsightRules.js and are re-exported at the bottom of this file.

export const INTEL_RULES = {
  // No ratio insight on a base under this many customers / orders / tickets.
  minBase: 100,
  maxLines: 6,          // even: the card has two columns; an odd count gets one more point from the tab's `extras` (see intelInsights.js)
  // Overview
  overview: {
    stepPct: 25,          // last 7 complete days' average vs the first 7 differ by more than this %
    stepWindow: 7,
    stepMinDays: 14,      // needs at least this many complete days
    spendConcentrationPct: 90,
    ltvCacTarget: 3,
    spendFasterPts: 0,    // spend change below sales change → "spend fell faster than sales"
  },
  // Acquisition
  acquisition: {
    cacStepPct: 20,       // CAC of the second half vs the first half of the range
    stepMinDaysPerHalf: 5, // each half of the range needs at least this many complete days
    dowAbovePct: 10,      // best weekday above the average by more than this %
    dowMinDays: 14,
    paybackWatchMonths: 12,
  },
  // Retention
  retention: {
    belowPct: 2,
    m1MinCohort: 1000,
    m1GapPts: 0.5,
    inactiveSharePct: 50,
  },
  // Purchase behaviour
  behaviour: {
    liftMinCustomers: 1000,
    topPairs: 3,
    topDue: 2,
    oneTimeWatchPct: 60,
    aovGrowthMinPct: 10,
  },
  // Segments & RFM
  segments: {
    winBackWatchPct: 50,
    cannotLoseMinCustomers: 1000,
    recentMinPct: 5,
  },
  // Spend & discounts
  spend: {
    discountedShareWatchPct: 50,
    repeatGapPts: 3,
    topCategories: 3,
    bandAovMinGapPct: 5,
  },
}

// Wording. {…} is filled by the rule; keep a template short, one sentence.
export const INTEL_TEXT = {
  incompleteDay: '{day} is still loading ({why}) and is left out of these lines.',
  incompleteCohort: 'The {cohort} cohort has not finished its first month, so it is shown faded and left out of the cohort-quality lines.',
}

// Tone → edge colour in the card: good green, bad red, watch muted red.
export const TONES = { good: 'good', bad: 'bad', watch: 'watch' }

// One dedupe step per tab: a line is dropped if the same wording, or the same fact in other words (its key), is already shown on this tab.
export function makeDedupe() {
  const seen = new Set()
  const norm = s => String(s).toLowerCase().replace(/\*\*/g, '').replace(/[^a-z0-9₹%.]+/g, ' ').trim()
  return lines => (lines || []).filter(l => {
    if (!l || !l.text) return false
    const keys = [norm(l.text), l.key ? `key:${l.key}` : null].filter(Boolean)
    if (keys.some(k => seen.has(k))) return false
    keys.forEach(k => seen.add(k))
    return true
  })
}

export const fill = (tpl, vars) => tpl.replace(/\{(\w+)\}/g, (_, k) => (vars[k] == null ? '' : vars[k]))

// Support thresholds live in supportInsightRules.js; re-exported so every Customer threshold is reachable from this one file.
export { SUPPORT_INSIGHT_RULES } from './supportInsightRules.js'
