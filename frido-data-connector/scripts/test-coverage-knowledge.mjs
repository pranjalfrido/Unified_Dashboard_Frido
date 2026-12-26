// Offline knowledge check: for each metric test row, is the term + its read path in the knowledge NavAI gets for that question?
import { readFileSync } from 'fs';
import { pathToFileURL } from 'url';
import { fileURLToPath } from 'url';
const here = fileURLToPath(new URL('..', import.meta.url)).replace(/[\\/]$/, '');
// usage: node scripts/test-coverage-knowledge.mjs [connectorRoot] [csv]  (defaults: this connector, docs/pulse_test_set.csv)
const root = process.argv[2] || here, csv = process.argv[3] || here + '/../docs/pulse_test_set.csv';
const { buildKnowledge } = await import(pathToFileURL(root + '/lib/knowledgeSections.js'));
const rd = f => readFileSync(root + '/knowledge/' + f, 'utf8');
const files = { claude: rd('CLAUDE.md'), map: rd('ENDPOINT_MAP.md'), playbook: rd('PULSE_PLAYBOOK.md'), metrics: rd('PULSE_METRICS.md') };
// question pattern -> strings that must all be in the knowledge sent (term + path)
const need = [
  [/fasr|first attempt success/i, ['FASR', 'fasr_pct']], [/rasr|re-attempt/i, ['RASR', 'rasr_pct']], [/z-rto|zero-attempt/i, ['Z-RTO', 'z_rto']],
  [/ndr|non-delivery/i, ['NDR', 'ndr_pct']], [/rto tat|rto mark/i, ['avg_rto_tat']], [/rto %|return to origin rate/i, ['rto_pct']],
  [/delivery %|delivered share/i, ['delivery_pct']], [/cancel %|cancelled shipment/i, ['cancel_pct']], [/edd|promised date/i, ['EDD', 'edd_breach_pct']],
  [/s2d|shipped to delivered/i, ['S2D', 'avg_intransit']], [/o2d|order to delivered/i, ['O2D', 'avg_fulfilment']],
  [/processing/i, ['avg_processing']], [/pickup/i, ['avg_pickup']], [/multi-attempt|more than one attempt/i, ['delivered_multi']],
  [/tat buckets/i, ['bucket_']], [/bluedart fasr/i, ['fasr_pct', 'courier_group']],
  [/gross revenue|total sales including/i, ['totalRev']], [/net revenue|sales after cancellations/i, ['netRevenueCalc']],
  [/aov|average order value/i, ['AOV']], [/asp|average selling price/i, ['ASP']], [/cir value|customer initiated return value/i, ['CIR', 'cirRev']],
  [/ad spend|advertising spend/i, ['additionalSpend']], [/d2c roas|d2c return on ad spend/i, ['ROAS']], [/cac|acquisition cost/i, ['CAC']],
  [/repeat revenue|from returning/i, ['repeatRevenueRate']], [/repeat rate|bought before/i, ['repeat']], [/ltv/i, ['LTV']],
  [/return %|overall return rate/i, ['returnPct']], [/rto % by value|rto share of revenue/i, ['rtoPct']], [/cir %|customer initiated return rate/i, ['cirPct']],
  [/doi|days of inventory/i, ['DOI', 'summary.doi']], [/critically low/i, ['criticalLowCount']], [/dead stock/i, ['deadStockUnits']], [/\b(?:inventory|stock)\b/i, ['inventory_products', 'Sub-category slicer']],
];
const rows = readFileSync(csv, 'utf8').replace(/\r/g, '').split('\n').filter(l => /^(1[2-8]\d),/.test(l) && +l.split(',')[0] >= 121);
let pass = 0; const fails = [];
for (const l of rows) {
  const [id, , q] = l.split(',');
  const n = need.find(([re]) => re.test(q));
  const k = buildKnowledge(files, [q]); const txt = k.always + k.selected;
  const ok = n && n[1].every(s => txt.includes(s));
  if (ok) pass++; else fails.push(`${id} ${q}${n ? ' missing ' + n[1].filter(s => !txt.includes(s)).join('/') : ' (no rule)'} [${k.topics.join(',')}]`);
}
console.log(fails.join('\n')); console.log(`${pass}/${rows.length} rows have term + path in the knowledge sent`); process.exit(pass === rows.length ? 0 : 1);
