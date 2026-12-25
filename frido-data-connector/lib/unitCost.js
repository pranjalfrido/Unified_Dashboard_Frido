// "Actual cost of slippers", "landed cost of PCP", "unit cost FR-OPC-L1", "purchase price of insoles" (23 Dec 2026). Live, before
// this: "actual cogs of slipper" gave the same answer as "cogs of slipper" (COGS % of net revenue only), because "actual" was
// dropped as a filler word. A per-unit cost question is a different question: what one unit costs us to buy, per SKU.
//
// Source: the COGS rate card the P&L uses = product_cogs_monthly through POST /api/cogs-monthly (the same rates the Product Cost
// page syncs into the P&L). One row per SKU and month, cogs_source 'actual' (that month's own sheet) or carried forward from an
// earlier month (carried_from_month). For the asked month (default: this month), each SKU's row for that month, else its latest
// earlier row (named as such). Product and family averages are WEIGHTED BY NET UNITS SOLD (23 Dec 2026; the Product Cost page's
// rule, PULSE_METRICS 57): Σ(rate × units) ÷ Σ units over the SKUs with a rate, units = net units (not Cancelled / RTO / Return /
// CIR, no exchange lines) in the asked month, or the last 30 complete days when the asked month is this month. With no units
// (no sales, or the units source failed) it falls back to the simple average and says so.
// Access: P&L → Product Cost, the same rule as the dashboard (admins, or any 'pnl:product-cost…' key; lib/pageAccess.js).
// Pure apart from deps: { access() → {ok,text}, catalog() → buildCatalog result | null, cogsRows(body) → rows,
//   units({skus, from, to}) → [{sku, units}] (optional), today: 'YYYY-MM-DD' }.
import { formatRupees, indianInt } from './format.js';

const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const monthName = m => { const [y, mm] = String(m).split('-').map(Number); return `${MON[mm - 1]} ${y}`; };
const monthOf = d => `${String(d).slice(0, 7)}-01`;
const addMonths = (m, n) => { const [y, mm] = m.split('-').map(Number); const d = new Date(Date.UTC(y, mm - 1 + n, 1)); return d.toISOString().slice(0, 10); };
const rs = n => formatRupees(n, { perUnit: true });
const avg = xs => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);
const addDays = (iso, n) => new Date(Date.parse(iso) + n * 864e5).toISOString().slice(0, 10);
const endOfMonth = m => addDays(addMonths(m, 1), -1);
const fmtD = iso => { const [y, m, d] = iso.split('-').map(Number); return `${d} ${MON[m - 1]} ${y}`; };
// units-weighted average of the costed SKUs; null when none of them sold in the window
export function weighted(costed, units) {
  const u = costed.map(s => units.get(String(s.code).toUpperCase()) || 0);
  const tot = u.reduce((a, b) => a + b, 0);
  return tot > 0 ? { avg: costed.reduce((a, s, i) => a + s.rate.cogs * u[i], 0) / tot, units: tot } : null;
}
// the sales window the weights come from
export function unitsWindow(target, today) {
  if (target < monthOf(today)) return { from: target, to: endOfMonth(target), label: monthName(target) };
  const to = addDays(today, -1), from = addDays(today, -30);
  return { from, to, label: `the last 30 days, ${fmtD(from)} – ${fmtD(to)}` };
}
export const SKU_ROWS = 25;   // SKU table rows for several products (one product: all, up to 100); WhatsApp shows 5 + "more"
const LOOKBACK = 11;          // months before the asked one searched for a SKU's latest rate

// net units per SKU for the weights (server.js runs it read-only, ~21 MB a month: three columns, OrderDate partitions)
export const UNITS_SQL = `SELECT UPPER(TRIM(masterskucode)) AS sku, SUM(ItemQty) AS units
  FROM \`frido-429506.production.fact_all_platform_sales_report\`
  WHERE OrderDate BETWEEN @from AND @to AND UPPER(TRIM(masterskucode)) IN UNNEST(@skus)
    AND IFNULL(Order_Status, '') NOT IN ('Cancelled', 'RTO', 'Return', 'CIR') AND NOT REGEXP_CONTAINS(OrderId, r'_EX')
  GROUP BY 1`;

export const wantsUnitCost = intent => !!intent?.metrics?.includes('unit_cost') && ['product', 'category', 'sku'].includes(intent?.entity?.level);

// One SKU's rate for the month: its row for that month, else its latest earlier row. basis: what the reader is told.
export function rateFor(rows, target) {
  const ok = rows.filter(r => r.cogs > 0 && monthOf(r.month) <= target).sort((a, b) => (a.month < b.month ? 1 : -1));
  const r = ok[0];
  if (!r) return null;
  const month = monthOf(r.month);
  const from = r.carriedFromMonth ? monthOf(r.carriedFromMonth) : null;
  const carried = r.cogsSource && r.cogsSource !== 'actual';
  const sheet = carried && from ? from : month;   // the month whose cost sheet the rate came from
  const basis = carried ? `carried forward from ${monthName(sheet)}` : `actual (${monthName(month)} sheet)`;
  return { cogs: r.cogs, month, sheet, carried, basis, older: month < target };
}

// The products (sub-categories) and their SKUs the question is about.
function scopeOf(entity, catalog) {
  const prods = catalog?.products || [];
  if (entity.level === 'sku') {
    const code = String(entity.name).toUpperCase();
    const p = prods.find(x => x.skus.some(s => s.code.toUpperCase() === code));
    return [{ sub: p?.sub || null, skus: [code], known: !!p }];
  }
  if (entity.level === 'category') {
    const c = String(entity.name).toLowerCase();
    return prods.filter(p => String(p.category).toLowerCase() === c).map(p => ({ sub: p.sub, skus: p.skus.map(s => s.code), known: true }));
  }
  return (entity.names || [entity.name]).map(n => {
    const p = prods.find(x => x.sub.toLowerCase() === String(n).toLowerCase());
    return { sub: p?.sub || n, skus: p ? p.skus.map(s => s.code) : [], known: !!p };
  });
}

export async function unitCostAnswer(intent, question, deps) {
  if (!wantsUnitCost(intent)) return null;
  const acc = deps.access();
  if (!acc.ok) return { denied: true, text: acc.text, meta: { kind: 'unit_cost_denied' } };
  const today = deps.today;
  const target = monthOf(intent.period?.end || today);
  const notes = [];
  if (!intent.period) notes.push(`No month named: showing the rates for ${monthName(target)} (this month). Ask for a month ("Oct 2026") for another one.`);
  const entity = intent.entity;
  const catalog = await deps.catalog();
  const scope = scopeOf(entity, catalog);
  if (!scope.length) return null;
  const allSkus = [...new Set(scope.flatMap(p => p.skus))];
  const unknown = scope.filter(p => !p.skus.length);   // a name with no SKU in the SKU master: read its rows by sub-category
  const body = { startMonth: addMonths(target, -LOOKBACK), endMonth: target, ...(unknown.length || !allSkus.length ? {} : { skus: allSkus }) };
  // units for the weights run alongside the rate card (only the SKU-master SKUs; names without SKUs get none)
  const win = unitsWindow(target, today);
  const unitSkus = [...new Set(allSkus.map(x => String(x).toUpperCase()))];
  const unitsP = deps.units && unitSkus.length ? Promise.resolve().then(() => deps.units({ skus: unitSkus, from: win.from, to: win.to })).then(r => ({ ok: true, rows: r || [] }), () => ({ ok: false, rows: [] })) : Promise.resolve({ ok: !!deps.units, rows: [] });
  const rows = (await deps.cogsRows(body)) || [];
  const bySku = new Map();
  for (const r of rows) { const k = String(r.sku).toUpperCase(); if (!bySku.has(k)) bySku.set(k, []); bySku.get(k).push(r); }
  for (const p of unknown) {
    const subs = new Set(rows.filter(r => String(r.subCategory || '').toLowerCase() === String(p.sub).toLowerCase()).map(r => String(r.sku).toUpperCase()));
    p.skus = [...subs];
  }

  const got = await unitsP;
  const units = new Map(), unitsOk = got.ok;
  for (const r of got.rows) units.set(String(r.sku).toUpperCase(), (units.get(String(r.sku).toUpperCase()) || 0) + Number(r.units || 0));
  const products = [];
  const noRate = [];
  for (const p of scope) {
    const skus = p.skus.map(code => ({ code, rate: rateFor(bySku.get(String(code).toUpperCase()) || [], target) }));
    const costed = skus.filter(s => s.rate);
    skus.filter(s => !s.rate).forEach(s => noRate.push({ code: s.code, sub: p.sub }));
    const w = weighted(costed, units);
    products.push({ sub: p.sub, skus, costed, w, units: w?.units || 0, avg: w ? w.avg : avg(costed.map(s => s.rate.cogs)), min: costed.length ? Math.min(...costed.map(s => s.rate.cogs)) : null, max: costed.length ? Math.max(...costed.map(s => s.rate.cogs)) : null });
  }
  const withCost = products.filter(p => p.costed.length);
  const without = products.filter(p => !p.costed.length);
  const allCosted = withCost.flatMap(p => p.costed);
  const what = entity.level === 'sku' ? entity.name : entity.level === 'category' ? `${entity.name} (category)` : entity.several ? `"${entity.text || entity.name}"` : entity.name;
  // 25 Dec 2026: "cost per unit" can mean the COGS rate or the price paid — say which one this is, in one line
  const src = `Source: P&L → Product Cost · COGS rate card used by the P&L (product_cogs_monthly), per SKU for ${monthName(target)}. This is COGS per unit (purchase rate + packaging + direct expenses); for what each vendor charged, ask "purchase cost of <product> by vendor".`;
  if (!allCosted.length) {
    const text = [`**No cost per unit for ${what} in ${monthName(target)}** — the COGS rate card has no rate for ${scope.reduce((a, p) => a + p.skus.length, 0) ? 'any of its SKUs' : 'it (no SKU in the SKU master)'} up to that month.`,
      ...notes, without.length > 1 ? `Products checked: ${without.map(p => p.sub).join(', ')}.` : '', '', 'Add the SKUs to the COGS sheet (P&L → Product Cost) to get a rate.', '', src].filter((l, i, a) => !(l === '' && a[i - 1] === '')).join('\n');
    return { text, tableKeys: [], meta: { kind: 'unit_cost_none' } };
  }

  const famW = weighted(allCosted, units);
  const famAvg = famW ? famW.avg : avg(allCosted.map(s => s.rate.cogs));
  const simple = withCost.filter(p => !p.w);   // products averaged without weights (no units in the window)
  // the months the rates come from, one clause each ("Nov 2026: 9 SKUs actual · 3 carried forward from Sep 2026")
  const bases = new Map();
  for (const s of allCosted) bases.set(s.rate.basis, (bases.get(s.rate.basis) || 0) + 1);
  const basisLine = [...bases].sort((a, b) => b[1] - a[1]).map(([b, n]) => `${indianInt(n)} SKU${n === 1 ? '' : 's'} ${b}`).join(' · ');
  const older = allCosted.filter(s => s.rate.older);
  const lines = [];
  if (entity.level === 'sku' && allCosted.length === 1) {
    const s = allCosted[0];
    lines.push(`**${s.code} costs ${rs(s.rate.cogs)} per unit** · ${products[0].sub || 'product not in the SKU master'} · ${monthName(target)} rate, ${s.rate.basis}.`);
  } else {
    lines.push(`**${famW ? 'Weighted average' : 'Average'} cost per unit ${rs(famAvg)}** · ${what}: ${withCost.length} product${withCost.length === 1 ? '' : 's'}, ${indianInt(allCosted.length)} SKU${allCosted.length === 1 ? '' : 's'} with a rate · ${monthName(target)} rates.`);
  }
  lines.push(`Cost month: ${basisLine}.`);
  if (older.length) lines.push(`${indianInt(older.length)} SKU${older.length === 1 ? ' has' : 's have'} no ${monthName(target)} row yet: shown at the latest earlier month.`);
  lines.push(...notes);
  if (!(entity.level === 'sku' && allCosted.length === 1)) {
    const monthsOf = p => { const m = new Map(); for (const s of p.costed) m.set(s.rate.basis, (m.get(s.rate.basis) || 0) + 1); return [...m].sort((a, b) => b[1] - a[1]).map(([b]) => b).join('; '); };
    const sorted = [...withCost].sort((a, b) => b.costed.length - a.costed.length || a.sub.localeCompare(b.sub));
    lines.push('', '| Product | Avg cost per unit | Range | SKUs | Units sold | Cost month |', '| --- | ---: | ---: | ---: | ---: | --- |',
      ...sorted.map(p => `| ${p.sub} | ${rs(p.avg)}${p.w || !famW ? '' : ' *'} | ${p.min === p.max ? rs(p.min) : `${rs(p.min)}–${rs(p.max)}`} | ${p.costed.length}${p.skus.length > p.costed.length ? ` of ${p.skus.length}` : ''} | ${unitsOk ? indianInt(p.units) : '—'} | ${monthsOf(p)} |`));
    if (withCost.length > 1) lines.push(`| **Total (all matching products)** | **${rs(famAvg)}** | ${rs(Math.min(...allCosted.map(s => s.rate.cogs)))}–${rs(Math.max(...allCosted.map(s => s.rate.cogs)))} | **${allCosted.length}** | ${unitsOk ? `**${indianInt(famW?.units || 0)}**` : '—'} | |`);
    const uOf = x => units.get(String(x.code).toUpperCase()) || 0;
    const skuRows = sorted.flatMap(p => [...p.costed].sort((a, b) => (famW ? uOf(b) - uOf(a) : 0) || b.rate.cogs - a.rate.cogs || a.code.localeCompare(b.code)).map(s => ({ ...s, sub: p.sub })));
    const cap = withCost.length === 1 ? 100 : SKU_ROWS;
    lines.push('', '| SKU | Product | Cost per unit | Units sold | Cost month |', '| --- | --- | ---: | ---: | --- |',
      ...skuRows.slice(0, cap).map(s => `| ${s.code} | ${s.sub} | ${rs(s.rate.cogs)} | ${unitsOk ? indianInt(uOf(s)) : '—'} | ${s.rate.basis} |`));
    if (skuRows.length > cap) lines.push('', `SKU table: the first ${cap} of ${skuRows.length} SKUs${withCost.length > 1 ? '; ask for one product by name for all of its SKUs' : ''}.`);
  }
  // every matched product is accounted for: with a rate, or named here with the reason
  if (without.length) lines.push('', `Not costed: ${without.map(p => `${p.sub} (${p.skus.length ? `${p.skus.length} SKU${p.skus.length === 1 ? '' : 's'}, none in the COGS rate card` : 'no SKU in the SKU master or the rate card'})`).join(', ')}.`);
  const partial = noRate.filter(x => withCost.some(p => p.sub === x.sub));
  if (partial.length) lines.push(`${without.length ? '' : '\n'}No rate for ${partial.length} SKU${partial.length === 1 ? '' : 's'}: ${partial.slice(0, 8).map(x => x.code).join(', ')}${partial.length > 8 ? ` and ${partial.length - 8} more` : ''} (not in the COGS sheet; the P&L values them at the product average).`);
  const how = !unitsOk ? `Average = simple average of the SKUs' per-unit rates: units sold could not be read, so it is not weighted by sales.`
    : !famW ? `Average = simple average of the SKUs' per-unit rates: none of them sold in ${win.label}, so there is nothing to weight by.`
    : `Average = weighted by net units sold in ${win.label} (Σ rate × units ÷ Σ units; cancelled, RTO, returned and exchange lines excluded)${simple.length ? `; * = no units sold in that window, simple average of its SKUs` : ''}. SKUs with a rate but no sales carry no weight.`;
  lines.push('', `${how} For COGS in ₹ and % of net revenue for a period, ask "COGS of ${withCost[0].sub} last month".`, '', src);
  const text = lines.join('\n').replace(/\n{3,}/g, '\n\n');
  return { text, tableKeys: ['Avg cost per unit', 'Cost per unit'], meta: { kind: `unit_cost_${entity.level}`, skus: allCosted.length } };
}
