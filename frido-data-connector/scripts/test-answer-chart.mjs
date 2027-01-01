// Trend chart (lib/answerChart.js, NAVAI_CHARTS=1): which answers get a chart, its shape, and the send() hook. Offline.
import { trendChart, withChart, chartsOn } from '../lib/answerChart.js';
import { startReply } from '../lib/progress.js';
let n = 0, bad = 0;
const ok = (c, name, x = '') => { n++; if (!c) { bad++; console.log(`FAIL ${name}${x ? ` :: ${String(x).slice(0, 300)}` : ''}`); } };
const tbl = (head, rows) => [`| ${head.join(' | ')} |`, `| ${head.map(() => '---').join(' | ')} |`, ...rows.map(r => `| ${r.join(' | ')} |`)].join('\n');
const DAILY = `**₹5.0 Cr D2C gross revenue** · 26–29 Dec 2026\n\nDaily\n\n${tbl(['Date', 'Gross revenue', 'Orders', 'Change'], [['Fri 26 Dec', '₹1.2 Cr', '1,200', '▲ 2%'], ['Sat 27 Dec', '₹1.1 Cr', '1,100', '▼ 8%'], ['Sun 28 Dec', '₹1.3 Cr', '1,300', '▲ 18%'], ['Mon 29 Dec', '₹1.4 Cr', '1,350', '▲ 8%'], ['**Total**', '**₹5.0 Cr**', '**4,950**', '']])}`;
const c = trendChart(DAILY);
ok(c?.type === 'line' && c.x.join('|') === 'Fri 26 Dec|Sat 27 Dec|Sun 28 Dec|Mon 29 Dec' && c.title === 'Daily', '1a daily table → a line over the days, Total row left out', JSON.stringify(c));
ok(c?.series.length === 1 && c.series[0].name === 'Gross revenue' && c.series[0].unit === '₹' && c.series[0].values[0] === 12000000, '1b ₹ column in rupees; a column with another unit (orders) and Change left out');
const MONTHLY = tbl(['Month', 'CM2 %', 'GM %'], [['Aug 2026', '12.5%', '60.1%'], ['Sep 2026', '11.0%', '59.0%'], ['Oct 2026', '9.8%', '58.2%'], ['Nov 2026', '10.4%', '58.8%']]);
const m = trendChart(MONTHLY);
ok(m?.series.length === 2 && m.series[0].unit === '%' && m.series[0].values[0] === 12.5 && m.x[0] === 'Aug 2026', '1c monthly % → 2 series, % as 12.5', JSON.stringify(m));
const ISO = tbl(['Date', 'Units'], [['2026-12-29', '30'], ['2026-12-28', '20'], ['2026-12-27', '10'], ['2026-12-26', '5']]);
ok(trendChart(ISO)?.x[0] === '2026-12-26' && trendChart(ISO).series[0].values.join() === '5,10,20,30', '1d newest-first ISO dates drawn oldest → newest');
ok(trendChart(tbl(['Product', 'CM2 (₹)'], [['A', '₹1 L'], ['B', '₹2 L'], ['C', '₹3 L'], ['D', '₹4 L']])) === null, '2a a product list is not a trend');
ok(trendChart(tbl(['Date', 'Revenue'], [['26 Dec', '₹1 L'], ['27 Dec', '₹2 L'], ['28 Dec', '₹3 L']])) === null, '2b fewer than 4 points → no chart');
ok(trendChart('**₹1.2 Cr** yesterday') === null && trendChart(tbl(['Date', 'Note'], [['26 Dec', 'a'], ['27 Dec', 'b'], ['28 Dec', 'c'], ['29 Dec', 'd']])) === null, '2c no table / no numbers → no chart');
ok(!chartsOn({}) && withChart(200, { text: DAILY }, {}).chart === undefined, '3a switch off → no chart field');
ok(withChart(200, { text: DAILY }, { NAVAI_CHARTS: '1' }).chart?.type === 'line' && withChart(500, { text: DAILY }, { NAVAI_CHARTS: '1' }).chart === undefined && withChart(200, { text: DAILY, denied: true }, { NAVAI_CHARTS: '1' }).chart === undefined, '3b on: 200 answers only, never on a refusal');
// send() hook: the JSON reply carries the chart only when on
const sent = on => { const was = process.env.NAVAI_CHARTS; if (on) process.env.NAVAI_CHARTS = '1'; else delete process.env.NAVAI_CHARTS; let body = ''; const res = { writeHead() {}, end(b) { body = b; }, writableEnded: false }; startReply(res).send(200, { text: DAILY }); if (was === undefined) delete process.env.NAVAI_CHARTS; else process.env.NAVAI_CHARTS = was; return JSON.parse(body); };
ok(sent(false).chart === undefined && sent(true).chart?.series?.[0]?.name === 'Gross revenue', '3c progress.js send(): chart added only with NAVAI_CHARTS=1');
console.log(bad ? `\ntest-answer-chart: ${bad} of ${n} FAILED` : `\ntest-answer-chart: all ${n} checks passed`);
process.exit(bad ? 1 : 0);
