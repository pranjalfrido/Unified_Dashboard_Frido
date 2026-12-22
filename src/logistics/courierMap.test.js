import { describe, it, expect } from 'vitest'
import { brandOf, classify, serviceTypeOf, accountInfo, accountLabel, serviceMatcher, KNOWN_ACCOUNTS, SDD_NDD, STANDARD } from './courierMap.js'

describe('brandOf merges spelling variants', () => {
  it.each([
    ['Bluedart', 'Bluedart'], ['BLUEDART', 'Bluedart'], ['Blue Dart', 'Bluedart'], ['Bludart_Air', 'Bluedart'], ['Bluedart Reverse', 'Bluedart'],
    ['Delhivery', 'Delhivery'], ['DELHIVERY', 'Delhivery'], ['Delhivery NDD', 'Delhivery'], ['DELHIVERY SURFACE TIER 2', 'Delhivery'], ['Delhivery_HLD', 'Delhivery'],
    ['Urban Bolt', 'Urban Bolt'], ['Urbanbolt', 'Urban Bolt'], ['Urbane Bolt', 'Urban Bolt'], ['URBANBOLT', 'Urban Bolt'],
    ['Skye Air', 'Skye Air'], ['SkyAir', 'Skye Air'], ['SKYE Air', 'Skye Air'], ['Sky Air', 'Skye Air'],
    ['Shadowfax', 'Shadowfax'], ['Shadofax_NDD_Large', 'Shadowfax'], ['Shadofax Reverse Prime Small', 'Shadowfax'], ['test', 'Shadowfax'],
    ['ElasticRun', 'ElasticRun'], ['Elasticrun_sdd&ndd', 'ElasticRun'], ['Blitz', 'Blitz'], ['Blitz (Formerly Grow Simplee)', 'Blitz'], ['Grow Simplee', 'Blitz'], ['Blitz Logistics', 'Blitz'],
    ['Safexpress', 'Safexpress'], ['Safeexpress_heavy', 'Safexpress'], ['GoSwift Forward', 'Swift'], ['shiproket_RVP', 'Shiprocket'],
  ])('%s -> %s', (n, b) => expect(brandOf(n)).toBe(b))
  it('unknown names keep a readable brand', () => expect(brandOf('Acme_courier')).toBe('Acme courier'))
})

describe('serviceTypeOf: owner rules', () => {
  it('name words', () => {
    expect(serviceTypeOf('Bludart_Air')).toBe(SDD_NDD)
    expect(serviceTypeOf('Bludart__Air_Etail_COD')).toBe(SDD_NDD)
    expect(serviceTypeOf('Delhivery NDD')).toBe(SDD_NDD)
    expect(serviceTypeOf('DELHIVERY EXPRESS TIER 2')).toBe(SDD_NDD)
    expect(serviceTypeOf('Elasticrun_sdd&ndd')).toBe(SDD_NDD)
    expect(serviceTypeOf('Swift_NDD')).toBe(SDD_NDD)
    expect(serviceTypeOf('Acme Same day')).toBe(SDD_NDD)
    expect(serviceTypeOf('Acme NextDay')).toBe(SDD_NDD)
    expect(serviceTypeOf('Acme Hyperlocal')).toBe(SDD_NDD)
    expect(serviceTypeOf('acme express')).toBe(SDD_NDD)
    expect(serviceTypeOf('Acme AIR')).toBe(SDD_NDD)
  })
  it('named couriers', () => {
    for (const n of ['ElasticRun', 'Elasticrun', 'Urban Bolt', 'Urbanbolt', 'Urbane Bolt', 'Skye Air', 'SkyAir', 'Blitz', 'Blitz (Formerly Grow Simplee)']) expect(serviceTypeOf(n)).toBe(SDD_NDD)
  })
  it('everything else is Standard', () => {
    for (const n of ['Bluedart_b2c', 'Delhivery', 'Delhivery_heavy', 'DELHIVERY SURFACE TIER 2', 'Ekart_SPS', 'test', 'Zippee', 'Bluedart Reverse', 'Self Reverse', 'Hair care']) expect(serviceTypeOf(n)).toBe(STANDARD)
  })
  it('display name counts too (Delhivery_HLD is Delhivery Hyperlocal)', () => expect(serviceTypeOf('Delhivery_HLD')).toBe(SDD_NDD))
  it('Safexpress is not matched by the letters "express" inside the brand, and is flagged', () => {
    const c = classify('Safeexpress_heavy')
    expect(c.serviceType).toBe(STANDARD); expect(c.doubtful).toBe(true)
  })
  it('every known account has a verdict, a brand and a rule text', () => {
    for (const code of Object.keys(KNOWN_ACCOUNTS)) { const a = accountInfo(code); expect([STANDARD, SDD_NDD]).toContain(a.serviceType); expect(a.brand).toBeTruthy(); expect(a.rule).toBeTruthy() }
  })
  it('labels', () => { expect(accountLabel('Bludart_Air')).toBe('Bluedart Air'); expect(accountLabel('Odd_Code')).toBe('Odd Code') })
  it('serviceMatcher', () => {
    expect(['Bluedart_b2c', 'Bludart_Air'].filter(serviceMatcher('SDD/NDD'))).toEqual(['Bludart_Air'])
    expect(['Bluedart_b2c', 'Bludart_Air'].filter(serviceMatcher('Standard'))).toEqual(['Bluedart_b2c'])
    expect(['Bluedart_b2c', 'Bludart_Air'].filter(serviceMatcher('Regular'))).toEqual(['Bluedart_b2c', 'Bludart_Air'].filter(serviceMatcher('Standard')))
    expect(['a', 'b'].filter(serviceMatcher('all'))).toEqual(['a', 'b'])
  })
})
