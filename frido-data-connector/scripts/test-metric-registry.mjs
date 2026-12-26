// Registry-generated coverage test (22 Dec 2026). For every lib/metricRegistry.js row × period type a question is generated
// in the words people use, parsed in code (lib/intent.js), routed the way server.js routes it, and — where the answer comes
// from data saved in the repo — compared with the dashboard's own number for that input:
//   code:pnl_*  → the P&L lane on the P&L page bundle run offline on saved pnl-data files (Financial View row / Total row / KPIs)
//   fast        → the fast lane on the snapshot built from the saved dashboard files (lib/snapshot.js = the page formulas)
//   tool:* / prerun:* / code:product_metric → answered from live data at question time: the parse, the route and the
//                 source rules (lib/metricRegistry.js checkToolSource) are checked, not the value ("routing only")
// Prints the COVERAGE MATRIX: metric × level × period → V covered & passing (value checked) · R covered & passing (routing
// only) · F covered & failing · · not covered.     node scripts/test-metric-registry.mjs [--show]
import './fixtures/pnl-offline.mjs';
import { mkdtempSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
process.env.NAVAI_SNAPSHOT_DIR = mkdtempSync(join(tmpdir(), 'navai-reg-test-'));
process.env.PULSE_NOW = '2026-12-19T15:00:00Z';   // the saved files' day: MTD = 1–18 Dec, last month = Nov
const { savedPayload } = await import('./fixtures/pnl-offline.mjs');
const { runPnl } = await import('../lib/pnlHeadless.js');
const { REGISTRY, LEVELS, PERIOD_TYPES, METRICS, periodType, checkToolSource, coverage } = await import('../lib/metricRegistry.js');
const { parseIntent } = await import('../lib/intent.js');
const { wantsLane, pnlLaneAnswer } = await import('../lib/pnlLane.js');
const { METRIC_LINES } = await import('../lib/pnlProduct.js');
const { formatRupees, indianInt } = await import('../lib/format.js');
const { fastAnswer, fmtValue } = await import('../lib/fastLane.js');
const { buildSnapshot, METRICS: SNAP_METRICS } = await import('../lib/snapshot.js');
const { readFiles } = await import('./build-navai-snapshot.mjs');
const { planCompare } = await import('../lib/periodCompare.js');
const { resolveDateRange, previousPeriod } = await import('../lib/dateRange.js');

const SHOW = process.argv.includes('--show');
const now = new Date(process.env.PULSE_NOW);
const summaries = new Map();
const getSummary = (tab, start, end) => {
  const k = `${tab}|${start}|${end}`;
  if (!summaries.has(k)) {
    const data = savedPayload(start, end);
    if (!data) return Promise.reject(Object.assign(new Error(`no saved payload ${start}..${end}`), { skip: true }));
    summaries.set(k, runPnl({ tab, start, end, data }).then(summary => ({ summary, asOf: data.asOf, source: 'saved' })));
  }
  return summaries.get(k);
};
const deps = { getSummary, access: () => ({ ok: true }), status: () => () => {} };
const nov = (await getSummary('shopify', '2026-11-01', '2026-11-30')).summary;
const names = { products: nov.fvRows.filter(r => r.sc).map(r => ({ sub: r.sc, category: r.cat })), categories: [...new Set(nov.fvRows.map(r => r.cat).filter(Boolean))] };
const snap = buildSnapshot(readFiles({ rev: (await import('./fixtures/pin.mjs')).PIN }), { builtAt: now.toISOString() });

// the words people use for each metric, and what each level / period sounds like
const WORD = { gross_revenue: 'gross revenue', gross_revenue_ex_gst: 'gross revenue ex GST', net_revenue: 'net revenue', orders: 'orders', units: 'units', aov: 'AOV', asp: 'ASP', drr: 'DRR', pnl: 'P&L', breakeven_roas: 'breakeven ROAS', roas: 'ROAS', ad_spend: 'ad spend', cm2: 'CM2', cm1: 'CM1', gross_margin: 'gross margin', cogs: 'COGS', unit_cost: 'actual cost', purchase_cost: 'purchase cost', snd: 'SnD', returns_pct: 'returns %', cac: 'CAC', new_customers: 'new customers', repeat_rate: 'repeat rate', ltv_cac: 'LTV:CAC', cir_pct: 'CIR %', rto_pct: 'RTO %', delivered_pct: 'delivery %', ndr_pct: 'NDR %', fasr_pct: 'FASR', s2d_days: 'S2D', shipments: 'shipments', doi: 'DOI', stock: 'stock', inward: 'inward' };
const PERIOD = { closed_month: 'last month', mtd: 'this month', range: '1 Dec to 18 Dec', compare: 'this month vs last month', now: '', last_90_days: 'last 90 days' };
const PRODUCT = 'Orthotics Posture Corrector Pro', CATEGORY = 'Footwear';
function question(row, pt) {
  const w = WORD[row.metric], p = PERIOD[pt];
  const src = row.source;
  const ch = (row.metric === 'asp' && src.startsWith('snapshot')) ? 'D2C' : src.startsWith('snapshot:customer') || src.startsWith('snapshot:return') || src === 'pnl.summary' || src.startsWith('pnl.row') ? 'D2C' : 'Amazon';
  const who = { company: '', channel: ch, sub_channel: 'MyFrido', category: CATEGORY, product: PRODUCT, sku: 'FR-ORTH-PCP-M', warehouse: 'in BLR', courier: 'Delhivery' }[row.level];
  // a product / category P&L line names the channel (the P&L is per channel); all-channel sales by product does not
  const chan = (row.level === 'product' || row.level === 'category') && src.startsWith('pnl.') ? ' D2C' : '';
  return `${row.level === 'warehouse' ? `${w} ${who}` : `${who} ${w}`}${chan} ${p}`.replace(/\s+/g, ' ').trim();
}

// the page's own value for one headline line (independent of lib/pnlProduct.js: raw row fields / the Total-row sums / KPIs)
const MIN = 100;
function pageValue(summary, level, key) {
  if (level === 'channel') { const k = summary.kpi || {}; return { cm2Pct: k.cm2Pct ?? summary.cm2Pct, cm1Pct: k.cm1Pct ?? summary.cm1Pct, gmPct: k.gmPct ?? summary.gmPct, cogsPct: k.cogsPct ?? summary.cogsPct, sndPct: k.sndPct ?? summary.sndPct, net: summary.net, cogs: summary.cogs, snd: summary.snd, spend: summary.spend, returnRev: summary.returnRev }[key]; }
  const rows = summary.fvRows.filter(r => (level === 'product' ? r.sc === PRODUCT : r.cat === CATEGORY));
  if (!rows.length) return undefined;
  if (rows.length === 1) { const r = rows[0]; return key === 'beRoas' ? (r.cm1 > 0 ? r.excRev / r.cm1 : null) : key === 'returnRev' ? r.totalReturnRev : r[key]; }
  const S = (f, cond = () => true) => rows.reduce((a, r) => a + (cond(r) ? (r[f] || 0) : 0), 0);
  const netC = S('netCovered', r => r.anyCosted), cm1 = S('cm1', r => r.cm1Covered), cm1Net = S('netCovered', r => r.cm1Covered), spend = S('spend');
  return {
    cogs: S('cogs', r => r.anyCosted), snd: S('snd', r => r.anySnd), returnRev: S('totalReturnRev'),
    units: S('units'), asp: S('gross') / S('units'), gross: S('gross'), net: S('net'), returnPct: S('totalReturnRev') / S('gross') * 100,
    cogsPct: netC > MIN ? S('cogs', r => r.anyCosted) / netC * 100 : null, gmPct: netC > MIN ? (netC - S('cogs', r => r.anyCosted)) / netC * 100 : null,
    sndPct: S('sndNetCovered', r => r.anySnd) > MIN ? S('snd', r => r.anySnd) / S('sndNetCovered', r => r.anySnd) * 100 : null,
    cm1Pct: cm1Net > MIN ? cm1 / cm1Net * 100 : null, spend, roas: spend > 0 ? S('excRev') / spend : null, beRoas: cm1 > 0 ? S('excRev') / cm1 : null, cm2Pct: cm1Net > MIN ? (cm1 - spend) / cm1Net * 100 : null,
  }[key];
}
const FMT = { units: indianInt, orders: indianInt, asp: n => formatRupees(n, { perUnit: true }), gross: n => formatRupees(n), net: n => formatRupees(n), spend: n => formatRupees(n), cogs: n => formatRupees(n), snd: n => formatRupees(n), returnRev: n => formatRupees(n), roas: n => `${n.toFixed(2)}x`, beRoas: n => `${n.toFixed(2)}x` };
const fmt = (key, n) => (n == null || !Number.isFinite(n) ? 'n/a' : (FMT[key] || (v => `${v.toFixed(1)}%`))(n));
const RANGES = { closed_month: [['2026-11-01', '2026-11-30']], mtd: [['2026-12-01', '2026-12-18']], range: [['2026-12-01', '2026-12-18']], compare: [['2026-12-01', '2026-12-18'], ['2026-11-01', '2026-11-18']] };
const FAST_METRIC = { gross_revenue: 'gross_revenue', gross_revenue_ex_gst: 'gross_revenue_ex_gst', net_revenue: 'net_revenue', orders: 'orders', units: 'units', aov: 'aov', asp: 'asp', drr: 'drr', ad_spend: 'total_ad_spend', roas: 'roas_d2c', cac: 'cac_d2c', new_customers: 'new_customers_d2c', repeat_rate: 'repeat_rate_d2c', ltv_cac: 'ltv_cac_d2c', returns_pct: 'return_pct_d2c', cir_pct: 'cir_pct_d2c', rto_pct: 'rto_pct', delivered_pct: 'delivered_pct', ndr_pct: 'ndr_pct', fasr_pct: 'fasr_pct', s2d_days: 's2d_days', shipments: 'shipments', doi: 'doi' };

const results = [];   // { metric, level, period, status: V|R|F, q, why }
for (const row of REGISTRY) for (const pt of row.periods) {
  const q = question(row, pt);
  const intent = parseIntent(q, { now, names });
  const why = [];
  // 1. the parse: metric, level, period type
  if (!intent.metrics.includes(row.metric)) why.push(`metric ${JSON.stringify(intent.metrics)}`);
  const lvl = intent.level;
  if (lvl !== row.level) why.push(`level ${lvl}`);
  if (periodType(intent) !== pt) why.push(`period ${periodType(intent)}`);
  let status = 'R';
  if (!why.length) {
    const lane = wantsLane(intent, q);
    if (row.path.startsWith('code:pnl')) {
      // 2a. the P&L lane, value = the page's own
      if (!lane) why.push('not taken by the P&L lane');
      else {
        try {
          const r = await pnlLaneAnswer(intent, q, deps);
          const head = r.text.split('\n')[0];
          // the headline value(s): the asked line; a whole P&L states net revenue and CM2 % (either may lead)
          const keys = row.metric === 'pnl' ? ['net', 'cm2Pct'] : [(METRIC_LINES[row.metric] || [])[0]];
          for (const key of keys) {
            const vals = [];
            for (const [s, e] of RANGES[pt]) vals.push(pageValue((await getSummary('shopify', s, e)).summary, row.level, key));
            const want = vals.map(v => fmt(key, v));
            const ok = pt === 'compare' ? (head.includes(`${want[0]}** (1–18 Dec 2026) vs ${want[1]} (1–18 Nov 2026)`) || (keys.length > 1 && head.includes(want[0])))
              : keys.length > 1 ? head.includes(want[0]) : head.includes(`${want[0]}**`);
            if (!ok) why.push(`value ${key}: want ${want.join(' vs ')}, headline "${head}"`);
          }
          // the compare table's rows hold both periods of every line the page shows
          if (pt === 'compare' && !/\| Metric \| 1–18 Dec 2026 \| 1–18 Nov 2026 \| Change \|/.test(r.text)) why.push('compare table');
          if (!why.length) status = 'V';
          if (SHOW) console.log(`\n### ${q}\n${head}`);
        } catch (e) { if (e.skip) why.push(`skipped: ${e.message}`); else throw e; }
      }
    } else if (row.path === 'fast') {
      // 2b. the fast lane on the saved files' snapshot, value = the snapshot entry (page formula)
      if (lane) why.push(`taken by the P&L lane (${lane.kind}) instead of ${row.source}`);
      else if (/^inventory\.products/.test(row.source)) status = 'R';   // product / SKU / warehouse stock: lib/inventoryProducts.js (own test)
      else {
        const a = fastAnswer(snap, q, { now });
        if (!a.ok) why.push(`fast lane: ${a.reason}`);
        else if (FAST_METRIC[row.metric] && a.metric !== FAST_METRIC[row.metric] && !(row.metric === 'returns_pct' && a.metric === 'sales_total_return_pct')) why.push(`fast metric ${a.metric}`);
        else if (a.entry.value != null && !a.text.split('\n')[0].includes(fmtValue(a.entry.value, SNAP_METRICS[a.metric].unit, SNAP_METRICS[a.metric].perUnit))) why.push(`value: want ${fmtValue(a.entry.value, SNAP_METRICS[a.metric].unit, SNAP_METRICS[a.metric].perUnit)}, headline "${a.text.split('\n')[0]}"`);
        else status = 'V';
        if (SHOW && a.ok) console.log(`\n### ${q}\n${a.text.split('\n')[0]}`);
      }
    } else {
      // 2c. live at question time: not hijacked by a lane built for another source, and the source rules hold
      if (lane && !row.source.startsWith('pnl')) why.push(`taken by the P&L lane (${lane.kind}) instead of ${row.source}`);
      // a sub-channel keeps its scope: period_compare runs for MyFrido, not D2C; nothing falls back to a D2C lane
      if (row.level === 'sub_channel') {
        if (intent.subChannel !== 'myfrido') why.push(`sub-channel ${intent.subChannel}`);
        if (row.path === 'prerun:period_compare' && planCompare(q, x => resolveDateRange(x, now), previousPeriod)?.scope !== 'myfrido') why.push('period_compare scope is not myfrido');
        if (fastAnswer(snap, q, { now }).ok) why.push('the fast lane would answer it for the whole channel');
      }
      if (row.metric === 'ad_spend' || row.metric === 'roas') {
        const blocked = checkToolSource(intent, 'dashboard_api', { endpoint: 'ads-data' }, { question: q })?.block;
        if (pt === 'last_90_days' ? blocked : !blocked) why.push(`ads-data ${blocked ? 'blocked' : 'allowed'} for ${pt}`);
      }
    }
  }
  results.push({ metric: row.metric, level: row.level, period: pt, status: why.length ? 'F' : status, q, why: why.join('; '), source: row.source });
}

// ── the matrix ──
const P_ALL = [...PERIOD_TYPES, 'last_90_days'];
const cellOf = (m, l, p) => { const rs = results.filter(r => r.metric === m && r.level === l && r.period === p); return !rs.length ? '·' : rs.some(r => r.status === 'F') ? 'F' : rs.some(r => r.status === 'V') ? 'V' : 'R'; };
const SHORT = { closed_month: 'month', mtd: 'mtd', range: 'range', compare: 'cmp', now: 'now', last_90_days: '90d' };
const lines = ['COVERAGE MATRIX  (V covered & passing, value = dashboard number from saved files · R covered & passing, routing only (live data) · F covered & failing · · not covered)', ''];
const levelsUsed = LEVELS.filter(l => results.some(r => r.level === l));
lines.push(`${'metric'.padEnd(22)}${levelsUsed.map(l => l.padEnd(P_ALL.length + 6)).join('')}`);
lines.push(`${''.padEnd(22)}${levelsUsed.map(() => `${P_ALL.map(p => SHORT[p][0]).join('')}      `).join('')}   (periods: ${P_ALL.map(p => `${SHORT[p][0]}=${SHORT[p]}`).join(' ')})`);
for (const m of Object.keys(METRICS)) lines.push(`${m.padEnd(22)}${levelsUsed.map(l => `${P_ALL.map(p => cellOf(m, l, p)).join('')}      `).join('')}`);
const count = s => results.filter(r => r.status === s).length;
const cells = coverage();
const cellStatus = cells.map(c => cellOf(c.metric, c.level, c.period));
lines.push('', `registry cells: ${cells.length} — V ${cellStatus.filter(s => s === 'V').length} · R ${cellStatus.filter(s => s === 'R').length} · F ${cellStatus.filter(s => s === 'F').length}  (questions: ${results.length}; V ${count('V')} · R ${count('R')} · F ${count('F')})`);
console.log(lines.join('\n'));
const failed = results.filter(r => r.status === 'F');
if (failed.length) { console.log(`\n${failed.map(r => `FAIL ${r.metric}/${r.level}/${r.period} (${r.source}): "${r.q}" → ${r.why}`).join('\n')}`); process.exit(1); }
console.log(`\ntest-metric-registry: ${results.length} generated questions passed`);
process.exit(0);
