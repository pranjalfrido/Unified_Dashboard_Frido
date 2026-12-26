// Coverage of the "why" engine per page and metric, from the registry (lib/why/tree.js): covered / partial / not covered,
// with what is missing. Prints markdown; `node scripts/why-coverage.mjs --doc <file.md>` replaces the <!-- COVERAGE --> block.
import { readFileSync, writeFileSync } from 'fs';
import { NODES, PLAYBOOKS } from '../lib/why/tree.js';

const status = n => (n.engine && n.status === 'ok' ? 'covered' : n.engine ? 'partial' : 'not covered');
const ENGINE = { pnl: 'P&L page code, both periods', sales: 'period_compare (Sales daily data)', logistics: '/api/logistics, both periods', ads: 'Ads daily file (rolling 90 days)', customers: '/api/customer, both periods', returns: '/api/return-analysis, both periods' };
const rows = Object.entries(NODES).filter(([id]) => !/_mix$|cod_share|unit_cost|snd_per_unit/.test(id));
const pages = [...new Set(rows.map(([, n]) => n.page))];
const out = ['| page | metric | status | computed from | checks | missing / limits |', '|---|---|---|---|---|---|'];
for (const p of pages) for (const [id, n] of rows.filter(([, x]) => x.page === p)) {
  out.push(`| ${p} | ${n.label} | **${status(n)}** | ${n.engine ? ENGINE[n.engine] : '—'} | ${(PLAYBOOKS[id] || []).length || (n.engine === 'sales' ? 'volume / price / mix' : '—')} | ${n.missing || ''} |`);
}
const count = s => rows.filter(([, n]) => status(n) === s).length;
const md = `${out.join('\n')}\n\n**${count('covered')} covered · ${count('partial')} partial · ${count('not covered')} not covered** (of ${rows.length} metrics).`;
const i = process.argv.indexOf('--doc');
if (i > 0) {
  const f = process.argv[i + 1];
  const doc = readFileSync(f, 'utf8');
  const re = /<!-- COVERAGE -->[\s\S]*?(?:<!-- \/COVERAGE -->|$)/;
  writeFileSync(f, doc.replace(re, `<!-- COVERAGE -->\n${md}\n<!-- /COVERAGE -->\n`));
  console.log(`coverage written to ${f}`);
} else console.log(md);
