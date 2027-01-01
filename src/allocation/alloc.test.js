import { describe, it, expect } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'
import {
  changeText, ruleStatus, betterParts, watchText, ourTake, ruleCopyText, clickpostRows, overviewLines, overviewAlerts, pincodeLines, standardsLines, accountLines, rateCause,
} from './allocInsightRules.js'
import { short, rs, rsSigned, int, accountLabel, codesToNames } from './allocData.js'

const dir = path.resolve(globalThis.process.cwd(), 'public/alloc')
const j = f => JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8'))
const have = fs.existsSync(path.join(dir, 'meta.json'))
const meta = have ? j('meta.json') : null
const ov = have ? j('overview.json') : null
const rf = have ? j('rules_fwd.json') : null

describe('formatters', () => {
  it('Indian short numbers and rupees', () => {
    expect(short(220230)).toBe('2.20 L')
    expect(short(8101)).toBe('8.1k')
    expect(rs(-145701)).toBe('₹1.46 L')
    expect(rsSigned(-5362.3)).toBe('−₹5.4k')
    expect(rsSigned(10)).toBe('₹0')
    expect(int(295177)).toBe('2,95,177')
  })
})

describe('change sentences (writing rule: warehouse → area → weight → courier)', () => {
  const m = { display_names: { test: 'Shadowfax (forward)', Bluedart_b2c: 'Bluedart B2C', 'Delhivery NDD': 'Delhivery NDD (express)', 'Elasticrun_sdd&ndd': 'ElasticRun SDD/NDD', Bludart_Air: 'Bluedart Air' }, couriers: { test: 'Shadowfax', 'Delhivery NDD': 'Delhivery' }, zone_names: { A: 'same city', B: 'same region', C: 'metro cities', D: 'rest of India', E: 'North-East & J&K' } }
  it('zone, same account, set and fallback', () => {
    expect(changeText({ kind: 'zone', warehouse: 'Delhi', zones: 'D', weight_label: 'up to 2 kg', new_account: 'test', new_name: 'Shadowfax (forward)', from_account: 'test', from_share: 0.65 }, m))
      .toBe('Delhi → rest of India, up to 2 kg: make **Shadowfax (forward)** first for all (it carries 65% today)')
    expect(changeText({ kind: 'zone', warehouse: 'Pune', zones: 'B', weight_label: 'up to 2 kg', new_account: 'Delhivery NDD', new_name: 'Delhivery NDD (express)', from_account: 'Elasticrun_sdd&ndd' }, m))
      .toBe('Pune → same region, up to 2 kg: **Delhivery NDD** instead of ElasticRun SDD/NDD')
    expect(changeText({ kind: 'set', warehouse: 'Pune', pincode_count: 31, new_account: 'Delhivery NDD', new_name: 'Delhivery NDD (express)', from_account: 'Bludart_Air' }, m))
      .toBe('**31 problem pincodes** from Pune: **Delhivery NDD** instead of Bluedart Air')
    expect(changeText({ kind: 'fallback', warehouse: 'Pune', zones: 'A', weight_label: '5–10 kg', new_account: 'test', new_name: 'Shadowfax (forward)', P: [{ p: 1, code: 'Elasticrun_sdd&ndd', name: 'ElasticRun SDD/NDD' }, { p: 2, code: 'test' }] }, m))
      .toBe('Pune → same city, 5–10 kg: keep ElasticRun SDD/NDD first, make **Shadowfax (forward)** the backup')
    expect(changeText({ kind: 'zone', warehouse: 'Bengaluru', zones: 'CD', weight_label: 'up to 2 kg', new_account: 'Delhivery NDD', from_account: 'Bluedart_b2c' }, m)).toContain('metro cities + rest of India')
  })
  it('statuses', () => {
    expect(ruleStatus({ list: 'a', week: 'week 1' }, m).t).toBe('Do this week')
    expect(ruleStatus({ list: 'a', week: 'later' }, m).t).toBe('Ready')
    expect(ruleStatus({ list: 'c', new_account: 'Delhivery NDD' }, m).t).toBe('Ask Delhivery')
    expect(ruleStatus({ list: 'b' }, m).t).toBe('Later: new pickup')
  })
  it('better / watch / our take never say RTO', () => {
    const r = { rto_pm: -13.5, days_per_parcel: -1.18, cost_pm: -5362, worse_metrics: 'lost/damaged worse by up to 0.4 pt; RTO worse by up to 11.1 pt', peak_flag: 'PEAK: x', sure: 'Medium', new_name: 'Shadowfax (forward)', today: [{ name: 'Shadowfax (forward)', share: 0.65 }] }
    expect(betterParts(r)).toEqual(['14 fewer returns', '1.2 days sooner', '₹5.4k cheaper'])
    expect(watchText(r)).toBe('lost/damaged up 0.4 pts; returns up 11.1 pts; pause on sale days')
    const t = ourTake(r, m)
    expect(t.text).toContain('about **14 fewer returns** a month')
    expect(t.text).toContain('Fairly confident')
    expect(t.text).not.toMatch(/RTO/)
    expect(t.today).toBe('Today these parcels go mostly with Shadowfax (forward) (65%).')
  })
})

describe.runIf(have)('page config on the committed fixture', () => {
  it('What stands out is even and within the limit on every tab', () => {
    const cost = j('cost.json'); const ovx = { ...ov, _tiers: cost.tiers.contract_tiers }
    const ps = j('pincodes_summary.json'); const st = j('standards.json')
    const acc = j(`accounts/${ov.account_files['Delhivery NDD']}.json`)
    for (const [lines, max] of [[overviewLines(ovx, meta), 6], [pincodeLines(ps), 4], [standardsLines(st, ovx), 4], [accountLines(acc, ovx, rf.rules), 4]]) {
      expect(lines.length % 2).toBe(0); expect(lines.length).toBeGreaterThan(0); expect(lines.length).toBeLessThanOrEqual(max)
      expect(new Set(lines.map(l => l.key)).size).toBe(lines.length)
    }
  })
  it('What stands out adds a spare point instead of dropping one (every account page stays even)', () => {
    const cost = j('cost.json'); const ovx = { ...ov, _tiers: cost.tiers.contract_tiers }
    for (const f of Object.values(ov.account_files)) {
      const acc = j(`accounts/${f}.json`)
      const lines = accountLines(acc, ovx, rf.rules)
      expect(lines.length % 2).toBe(0); expect(lines.length).toBeGreaterThanOrEqual(2); expect(lines.length).toBeLessThanOrEqual(4)
    }
  })
  it('a line hides when its data is missing', () => {
    expect(overviewLines(null, meta)).toEqual([])
    const bare = { ...ov, levers: {}, lead: [], kpi: {}, sdp: [], week12: [], contracts: [], rate_flags: [] }
    const ids = overviewLines(bare, meta).map(l => l.id)
    expect(ids).not.toContain('rule5'); expect(ids).not.toContain('local'); expect(ids).not.toContain('w12')
  })
  it('alerts: sale dates missing is always shown while peak_dates is empty', () => {
    const a = overviewAlerts(ov, meta, rf.rules)
    expect(a.some(x => x.key === 'peak')).toBe(meta.peak_dates.length === 0)
    expect(a.map(x => x.sev)).toEqual([...a.map(x => x.sev)].sort((p, q) => 'rwn'.indexOf(p) - 'rwn'.indexOf(q)))
  })
  it('Copy rule text equals the ClickPost CSV text; guards come first', () => {
    const wk = rf.rules.filter(r => r.week === 'week 1')
    const rows = clickpostRows(wk)
    expect(rows.length).toBe(wk.length + wk.reduce((t, r) => t + (r.guards || []).length, 0))
    const r0 = wk[0]; const row = rows.find(x => x.rule_name === r0.id)
    expect(row.copy_rule_text).toBe(ruleCopyText(r0))
    expect(row.drop_pincodes.split(',').length).toBe(r0.pincode_count)
    const g = rf.rules.find(r => (r.guards || []).length)
    const gr = clickpostRows([g])
    expect(gr[0].rule_name).toBe(g.guards[0].rule_name); expect(gr[gr.length - 1].rule_name).toBe(g.id)
  })
  it('the week 1+2 total and the tiles agree (public/alloc is regenerated nightly, so no pinned numbers)', () => {
    const w12 = ov.lead.find(l => l.key === 'week12')
    const w1 = ov.tiles.week1
    expect(Number.isInteger(w12.rules) && w12.rules >= w1.rules && w1.rules >= 1).toBe(true)
    expect(w12.moved_pm).toBeGreaterThan(0) // rules move volume to the cheaper account
    expect(w12.cost_pm).toBeLessThan(0) // and the monthly cost change is a saving (negative)
    expect(w12.rto_pm).toBeLessThanOrEqual(0)
    // week 1 is a subset of weeks 1+2
    expect(w12.moved_pm).toBeGreaterThanOrEqual(w1.moved_pm)
    expect(w12.cost_pm).toBeLessThanOrEqual(w1.cost_pm)
  })
  it('rate cause wording', () => {
    expect(rateCause({ gap_pct: 0.099, causes: [{ cause: 'matches the card BEFORE the volume discount (discount not in the invoice line)', n: 9 }], courier: 'Shadowfax', last_month: 12000 }, { Shadowfax: { discountPct: [[10000, 5], [15000, 10]] } }))
      .toBe('Invoice is at the full rate; the 5% volume discount is not on it: check for credit notes, else send to invoice audit')
    // anything more than 5% above the card gets the invoice-audit wording (Delhivery Heavy +11.4%)
    expect(rateCause({ gap_pct: 0.114, causes: [{ cause: 'freight matches; surcharge / COD / add-on differs', n: 40 }] })).toBe('Billed above the card: send to invoice audit')
    expect(rateCause({ gap_pct: 0.046, causes: [{ cause: 'freight matches; surcharge / COD / add-on differs', n: 40 }] })).toBe('Surcharges billed above the card')
    expect(rateCause({ gap_pct: -0.004, not_priced_n: 21000, not_priced_zones: ['D'], causes: [] })).toBe('Zone D is billed but has no rate on the card')
  })
})

describe('account display names', () => {
  const m = { display_names: { test: 'Shadowfax (forward)', Bluedart_RVP: 'Bluedart Reverse' } }
  it('uses the display name and falls back to the raw code', () => {
    expect(accountLabel(m, 'test')).toBe('Shadowfax (forward)')
    expect(accountLabel(m, 'Unknown_Acc')).toBe('Unknown_Acc')
    expect(accountLabel(m, null)).toBe('')
    expect(accountLabel(null, 'test')).toBe('test')
  })
  it('replaces whole-word codes inside sentences only', () => {
    expect(codesToNames(m, 'P1: Shadowfax - test becomes P1')).toBe('P1: Shadowfax - Shadowfax (forward) becomes P1')
    expect(codesToNames(m, 'latest testing')).toBe('latest testing')
    expect(codesToNames(m, 'P1: Delhivery - X becomes P1')).toBe('P1: Delhivery - X becomes P1')
    expect(codesToNames(m, 'to Bluedart_RVP now')).toBe('to Bluedart Reverse now')
  })
})
