// Date-range resolver (lib/dateRange.js): every question in docs/pulse_test_set.csv, plus the other phrasings
// NavAI is asked (last 7/30 days, last week, MTD, QTD, YTD, named months, "Nov vs Oct", custom dates).
// Clock fixed at 15 Dec 2026 11:30 IST (the date the graded rows 121–182 were written).
//   node scripts/test-date-range.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { resolveDateRange, previousPeriod, periodBlock, periodInfo } from '../lib/dateRange.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const NOW = new Date('2026-12-15T06:00:00Z');
let bad = 0, n = 0;
const show = x => x ? `${x.kind} ${x.start}..${x.end}${x.compare ? ' vs ' + x.compare.start + '..' + x.compare.end : ''}` : 'null';
const check = (name, got, want) => { n++; const ok = got === want; if (!ok) { bad++; console.log(`FAIL ${name}\n     got  ${got}\n     want ${want}`); } };

function readCsv(file) {
  const csv = fs.readFileSync(file, 'utf8'); const rows = []; let cur = '', q = false, row = [];
  for (let i = 0; i < csv.length; i++) {
    const c = csv[i];
    if (q) { if (c === '"' && csv[i + 1] === '"') { cur += '"'; i++; } else if (c === '"') q = false; else cur += c; }
    else if (c === '"') q = true; else if (c === ',') { row.push(cur); cur = ''; }
    else if (c === '\n') { row.push(cur.replace(/\r$/, '')); rows.push(row); row = []; cur = ''; } else cur += c;
  }
  if (cur || row.length) { row.push(cur); rows.push(row); }
  return rows.slice(1).filter(r => r.length > 2);
}

// Expected range per test-set row (id → "kind start..end"). Checked by hand against the row's
// dashboard_page_and_filters column; relative rows use the 15 Dec clock.
const EXPECT = {
  1: "range 2026-10-01..2026-10-28",
  2: "range 2026-10-01..2026-10-28",
  3: "month 2026-09-01..2026-09-30",
  4: "last_week 2026-12-07..2026-12-13",
  5: "range 2026-10-01..2026-10-28",
  6: "range 2026-10-01..2026-10-28",
  7: "last_n_days 2026-11-15..2026-12-14",
  8: "compare 2026-12-01..2026-12-14 vs 2026-11-01..2026-11-14",
  9: "range 2026-10-01..2026-10-28",
  10: "month 2026-09-01..2026-09-30",
  11: "range 2026-10-01..2026-10-28",
  12: "null",
  13: "day 2026-10-27..2026-10-27",
  14: "month 2026-09-01..2026-09-30",
  15: "month 2026-09-01..2026-09-30",
  16: "null",
  17: "null",
  18: "null",
  19: "null",
  20: "null",
  21: "null",
  22: "null",
  23: "month 2026-09-01..2026-09-30",
  24: "month 2026-09-01..2026-09-30",
  25: "month 2026-09-01..2026-09-30",
  26: "month 2026-09-01..2026-09-30",
  27: "month 2026-09-01..2026-09-30",
  28: "month 2026-09-01..2026-09-30",
  29: "month 2026-09-01..2026-09-30",
  30: "mtd 2026-12-01..2026-12-14",
  31: "last_month 2026-11-01..2026-11-30",
  32: "month 2026-10-01..2026-10-31",
  33: "month 2026-10-01..2026-10-31",
  34: "mtd 2026-12-01..2026-12-14",
  35: "null",
  36: "null",
  37: "null",
  38: "today 2026-12-15..2026-12-15",
  39: "day 2023-03-01..2023-03-01",
  40: "null",
  41: "range 2026-10-01..2026-10-28",
  42: "range 2026-10-01..2026-10-28",
  43: "range 2026-10-01..2026-10-28",
  44: "range 2026-10-01..2026-10-28",
  45: "null",
  46: "yesterday 2026-12-14..2026-12-14",
  47: "month 2026-09-01..2026-09-30",
  48: "month 2026-09-01..2026-09-30",
  49: "range 2026-10-21..2026-10-27",
  50: "null",
  51: "null",
  52: "null",
  53: "null",
  54: "null",
  55: "null",
  56: "null",
  57: "month 2026-10-01..2026-10-31",
  58: "month 2026-10-01..2026-10-31",
  59: "month 2026-10-01..2026-10-31",
  60: "month 2026-09-01..2026-09-30",
  61: "month 2026-09-01..2026-09-30",
  62: "month 2026-10-01..2026-10-31",
  63: "month 2026-09-01..2026-09-30",
  64: "month 2026-09-01..2026-09-30",
  65: "month 2026-09-01..2026-09-30",
  66: "month 2026-09-01..2026-09-30",
  67: "range 2026-10-01..2026-10-31",
  68: "month 2026-09-01..2026-09-30",
  69: "null",
  70: "null",
  71: "last_month 2026-11-01..2026-11-30",
  72: "all null..null",
  73: "last_month 2026-11-01..2026-11-30",
  74: "last_month 2026-11-01..2026-11-30",
  75: "last_month 2026-11-01..2026-11-30",
  76: "range 2026-10-01..2026-10-31",
  77: "compare 2026-12-01..2026-12-14 vs 2026-11-01..2026-11-14",
  78: "mtd 2026-12-01..2026-12-14",
  79: "last_n_days 2026-11-15..2026-12-14",
  80: "mtd 2026-12-01..2026-12-14",
  81: "mtd 2026-12-01..2026-12-14",
  82: "mtd 2026-12-01..2026-12-14",
  83: "mtd 2026-12-01..2026-12-14",
  84: "null",
  85: "null",
  86: "null",
  87: "last_month 2026-11-01..2026-11-30",
  88: "null",
  89: "null",
  90: "month 2026-10-01..2026-10-31",
  91: "null",
  92: "null",
  93: "null",
  94: "month 2026-09-01..2026-09-30",
  95: "all null..null",
  96: "all null..null",
  97: "month 2026-09-01..2026-09-30",
  98: "null",
  99: "month 2026-09-01..2026-09-30",
  100: "mtd 2026-12-01..2026-12-14",
  101: "last_month 2026-11-01..2026-11-30",
  102: "mtd 2026-12-01..2026-12-14",
  103: "last_month 2026-11-01..2026-11-30",
  104: "mtd 2026-12-01..2026-12-14",
  105: "null",
  106: "null",
  107: "null",
  108: "null",
  109: "day 2026-11-01..2026-11-01",
  110: "null",
  111: "month 2026-10-01..2026-10-31",
  112: "null",
  113: "month 2026-11-01..2026-11-30",
  114: "month 2026-11-01..2026-11-30",
  115: "null",
  116: "null",
  117: "last_month 2026-11-01..2026-11-30",
  118: "last_month 2026-11-01..2026-11-30",
  119: "yesterday 2026-12-14..2026-12-14",
  120: "yesterday 2026-12-14..2026-12-14",
  121: "last_month 2026-11-01..2026-11-30",
  122: "mtd 2026-12-01..2026-12-14",
  123: "last_month 2026-11-01..2026-11-30",
  124: "mtd 2026-12-01..2026-12-14",
  125: "last_month 2026-11-01..2026-11-30",
  126: "mtd 2026-12-01..2026-12-14",
  127: "last_month 2026-11-01..2026-11-30",
  128: "mtd 2026-12-01..2026-12-14",
  129: "last_month 2026-11-01..2026-11-30",
  130: "mtd 2026-12-01..2026-12-14",
  131: "last_month 2026-11-01..2026-11-30",
  132: "mtd 2026-12-01..2026-12-14",
  133: "last_month 2026-11-01..2026-11-30",
  134: "mtd 2026-12-01..2026-12-14",
  135: "last_month 2026-11-01..2026-11-30",
  136: "mtd 2026-12-01..2026-12-14",
  137: "last_month 2026-11-01..2026-11-30",
  138: "mtd 2026-12-01..2026-12-14",
  139: "last_month 2026-11-01..2026-11-30",
  140: "mtd 2026-12-01..2026-12-14",
  141: "last_month 2026-11-01..2026-11-30",
  142: "mtd 2026-12-01..2026-12-14",
  143: "last_month 2026-11-01..2026-11-30",
  144: "mtd 2026-12-01..2026-12-14",
  145: "last_month 2026-11-01..2026-11-30",
  146: "mtd 2026-12-01..2026-12-14",
  147: "last_month 2026-11-01..2026-11-30",
  148: "mtd 2026-12-01..2026-12-14",
  149: "last_month 2026-11-01..2026-11-30",
  150: "mtd 2026-12-01..2026-12-14",
  151: "last_month 2026-11-01..2026-11-30",
  152: "mtd 2026-12-01..2026-12-14",
  153: "last_month 2026-11-01..2026-11-30",
  154: "mtd 2026-12-01..2026-12-14",
  155: "last_month 2026-11-01..2026-11-30",
  156: "mtd 2026-12-01..2026-12-14",
  157: "last_month 2026-11-01..2026-11-30",
  158: "mtd 2026-12-01..2026-12-14",
  159: "last_month 2026-11-01..2026-11-30",
  160: "mtd 2026-12-01..2026-12-14",
  161: "last_month 2026-11-01..2026-11-30",
  162: "mtd 2026-12-01..2026-12-14",
  163: "last_month 2026-11-01..2026-11-30",
  164: "mtd 2026-12-01..2026-12-14",
  165: "last_month 2026-11-01..2026-11-30",
  166: "mtd 2026-12-01..2026-12-14",
  167: "last_month 2026-11-01..2026-11-30",
  168: "mtd 2026-12-01..2026-12-14",
  169: "last_month 2026-11-01..2026-11-30",
  170: "mtd 2026-12-01..2026-12-14",
  171: "last_month 2026-11-01..2026-11-30",
  172: "mtd 2026-12-01..2026-12-14",
  173: "last_month 2026-11-01..2026-11-30",
  174: "mtd 2026-12-01..2026-12-14",
  175: "last_month 2026-11-01..2026-11-30",
  176: "mtd 2026-12-01..2026-12-14",
  177: "last_month 2026-11-01..2026-11-30",
  178: "mtd 2026-12-01..2026-12-14",
  179: "today 2026-12-15..2026-12-15",
  180: "null",
  181: "null",
  182: "null",
  // Product / SKU stock questions (item 15): no date words → no range (stock is "now").
  183: "null",
  184: "null",
  185: "null",
  186: "null",
  187: "null",
  188: "null",
  189: "null",
  // 21 Dec 2026 canary 00112 fixes
  190: "last_month 2026-11-01..2026-11-30",
  191: "last_month 2026-11-01..2026-11-30",
  192: "last_month 2026-11-01..2026-11-30",
  193: "compare 2026-12-07..2026-12-13 vs 2026-11-30..2026-12-06",
  // 21 Dec 2026 canary 00114 fixes
  194: "compare 2026-12-01..2026-12-14 vs 2026-11-01..2026-11-14",
  // Phase 2 step 3 (period_compare)
  195: "last_week 2026-12-07..2026-12-13",
  196: "compare 2026-12-14..2026-12-14 vs 2026-12-07..2026-12-07",
  // Phase 2 canary 00116 fixes (category totals)
  197: "last_month 2026-11-01..2026-11-30",
  198: "mtd 2026-12-01..2026-12-14",
  199: "compare 2026-12-07..2026-12-13 vs 2026-11-30..2026-12-06",
  200: "last_week 2026-12-07..2026-12-13",   // "drop" is not a compare word here; planCompare still runs last week vs the week before
  // 22 Dec 2026 live phone fixes (general rules): follow-ups have no range of their own (lib/intent.js keeps the earlier one)
  201: "last_month 2026-11-01..2026-11-30",
  202: "null",
  203: "null",
  204: "compare 2026-12-01..2026-12-14 vs 2026-11-01..2026-11-14",   // like for like, never full Nov vs MTD
  205: "null",
  206: "last_month 2026-11-01..2026-11-30",
  207: "last_month 2026-11-01..2026-11-30",
  208: "compare 2026-12-01..2026-12-14 vs 2026-11-01..2026-11-14",
  209: "last_n_days 2026-09-16..2026-12-14",
  210: "compare 2026-12-01..2026-12-14 vs 2026-11-01..2026-11-14",
  // 22 Dec 2026 canary fixes (sub-channel, list, the tab's own product name)
  211: "last_month 2026-11-01..2026-11-30",
  212: "last_month 2026-11-01..2026-11-30",
  213: "last_month 2026-11-01..2026-11-30",
  // 23 Dec 2026: rows 214–272 = main's test-set rows 121–179 (renumbered when main's connector changes were ported); ranges checked against the page column
  214: "range 2026-12-01..2026-12-11",
  215: "range 2026-12-01..2026-12-11",
  216: "compare 2026-12-01..2026-12-11 vs 2026-11-20..2026-11-30",   // B12: both vs-ranges kept
  217: "mtd 2026-12-01..2026-12-14",
  218: "range 2026-12-01..2026-12-11",
  219: "range 2026-12-01..2026-12-11",
  220: "range 2026-12-01..2026-12-11",
  221: "range 2026-12-01..2026-12-11",
  222: "range 2026-12-01..2026-12-11",
  223: "range 2026-12-01..2026-12-11",
  224: "range 2026-12-01..2026-12-11",
  225: "range 2026-12-01..2026-12-11",
  226: "range 2026-12-01..2026-12-11",
  227: "range 2026-12-01..2026-12-11",
  228: "range 2026-12-01..2026-12-11",
  229: "range 2026-12-01..2026-12-11",
  230: "range 2026-12-01..2026-12-11",
  231: "range 2026-12-01..2026-12-11",
  232: "range 2026-12-01..2026-12-11",
  233: "range 2026-12-01..2026-12-11",
  234: "null",
  235: "null",
  236: "range 2026-12-01..2026-12-15",
  237: "null",
  238: "range 2026-12-01..2026-12-15",
  239: "null",
  240: "null",
  241: "null",
  242: "null",
  243: "null",
  244: "null",
  245: "null",
  246: "null",
  247: "null",
  248: "null",
  249: "null",
  250: "null",
  251: "null",
  252: "null",
  253: "null",
  254: "range 2026-12-01..2026-12-19",
  255: "null",
  256: "null",
  257: "null",
  258: "null",
  259: "null",
  260: "null",
  261: "null",
  262: "null",
  263: "null",   // B12: a definition question names "today" as a thing, not a period
  264: "null",
  265: "null",
  266: "null",
  267: "null",
  268: "null",
  269: "mtd 2026-12-01..2026-12-14",
  270: "null",
  271: "null",
  272: "mtd 2026-12-01..2026-12-14",
  273: "month 2026-11-01..2026-11-30",   // 23 Dec: why-question, compare comes from lib/intent.js (implied)
  274: "month 2026-11-01..2026-11-30",   // 23 Dec navai/why rows 274–280: the why engine compares with the previous period
  275: "month 2026-11-01..2026-11-30",
  276: "month 2026-11-01..2026-11-30",
  277: "last_month 2026-11-01..2026-11-30",
  278: "last_month 2026-11-01..2026-11-30",
  279: "last_week 2026-12-07..2026-12-13",
  280: "last_week 2026-12-07..2026-12-13",
  281: "month 2026-11-01..2026-11-30",   // 24 Dec: "nov 26" = Nov 2026
  282: "last_month 2026-11-01..2026-11-30",
  283: "null",
  284: "null",
  285: "day 2026-11-26..2026-11-26",   // clock 15 Dec: the 26th is ahead → 26 Nov
  286: "fy 2025-04-01..2026-03-31",
  287: "yesterday 2026-12-14..2026-12-14",
  288: "last_month 2026-11-01..2026-11-30",   // 23 Dec: cost metrics
  289: "null",
  290: "last_month 2026-11-01..2026-11-30",
  291: "last_month 2026-11-01..2026-11-30",
  292: "null",
  293: "null",
  294: "null",
  295: "mtd 2026-12-01..2026-12-14",
  304: "last_month 2026-11-01..2026-11-30",   // 23 Dec: weighted unit cost, channel ad spend, lookup windows
  305: "last_month 2026-11-01..2026-11-30",
  306: "compare 2026-12-01..2026-12-14 vs 2026-11-01..2026-11-14",
  307: "null",
  308: "null",   // 23 Dec: AWB lookup (no date), loss lists
  309: "null",
  310: "last_month 2026-11-01..2026-11-30",
  296: "null",   // 24 Dec: record lookups (ids are never dates)
  297: "null",
  298: "null",
  299: "null",
  300: "null",
  301: "null",
  302: "null",
  303: "null",
  311: "range 2026-12-01..2026-12-11",   // merged from main (ids 121-179 there), renumbered 311-369 on navai/merge-main
  312: "range 2026-12-01..2026-12-11",
  313: "compare 2026-12-01..2026-12-11 vs 2026-11-20..2026-11-30",   // B12: gap fixed, both vs-ranges kept
  314: "mtd 2026-12-01..2026-12-14",
  315: "range 2026-12-01..2026-12-11",
  316: "range 2026-12-01..2026-12-11",
  317: "range 2026-12-01..2026-12-11",
  318: "range 2026-12-01..2026-12-11",
  319: "range 2026-12-01..2026-12-11",
  320: "range 2026-12-01..2026-12-11",
  321: "range 2026-12-01..2026-12-11",
  322: "range 2026-12-01..2026-12-11",
  323: "range 2026-12-01..2026-12-11",
  324: "range 2026-12-01..2026-12-11",
  325: "range 2026-12-01..2026-12-11",
  326: "range 2026-12-01..2026-12-11",
  327: "range 2026-12-01..2026-12-11",
  328: "range 2026-12-01..2026-12-11",
  329: "range 2026-12-01..2026-12-11",
  330: "null",
  331: "null",
  332: "null",
  333: "range 2026-12-01..2026-12-15",
  334: "null",
  335: "range 2026-12-01..2026-12-15",
  336: "null",
  337: "null",
  338: "null",
  339: "null",
  340: "null",
  341: "null",
  342: "null",
  343: "null",
  344: "null",
  345: "null",
  346: "null",
  347: "null",
  348: "null",
  349: "null",
  350: "null",
  351: "range 2026-12-01..2026-12-19",
  352: "null",
  353: "null",
  354: "null",
  355: "null",
  356: "null",
  357: "null",
  358: "null",
  359: "null",
  360: "null",   // B12: gap fixed, no period for a definition question
  361: "null",
  362: "null",
  363: "null",
  364: "null",
  365: "null",
  366: "mtd 2026-12-01..2026-12-14",
  367: "null",
  368: "null",
  369: "mtd 2026-12-01..2026-12-14",
  370: "fy 2025-04-01..2026-03-31",   // Batch A (24 Dec 2026)
  371: "null",
  372: "mtd 2026-12-01..2026-12-14",
  373: "month 2026-10-01..2026-10-31",
  374: "yesterday 2026-12-14..2026-12-14",
  375: "yesterday 2026-12-14..2026-12-14",
  376: "last_n_days 2026-09-16..2026-12-14",
  377: "null",
  378: "null",   // Batch B (24 Dec 2026): follow-ups carry the period from the earlier turn (scripts/test-batch-b.mjs)
  379: "null",
  380: "null",
  381: "last_month 2026-11-01..2026-11-30",
  382: "null",
  383: "last_month 2026-11-01..2026-11-30",
  384: "year 2019-01-01..2019-12-31",
  385: "null",
  386: "last_n_days 2026-09-16..2026-12-14",   // B11: the ads lane then uses the 90 complete days to the file's last day
  387: "last_month 2026-11-01..2026-11-30",
  388: "null",   // B12: definition question
  389: "null",   // E2: critical low stock (point in time)
  390: "yesterday 2026-12-14..2026-12-14",   // E3: kal ki sales
  391: "yesterday 2026-12-14..2026-12-14",   // F1: kal ki sales on a stale file → grid
  392: "yesterday 2026-12-14..2026-12-14",   // F1: D2C yesterday on a stale file → grid
  393: "mtd 2026-12-01..2026-12-14",   // F1: MTD on a stale file → grid
  394: "mtd 2026-12-01..2026-12-14",   // G1: logistics action line
  395: "mtd 2026-12-01..2026-12-14",   // G1: one courier worse than all
  396: "mtd 2026-12-01..2026-12-14",   // G1: delivered % MTD, no action
  397: "null",   // 25 Dec: order lookup miss (DATE params) — ids are never dates
  398: "null",   // 25 Dec: too-new order → not synced yet
  399: "null",   // 25 Dec: old order → all-time step
  400: "last_n_months 2026-09-01..2026-11-30",   // 25 Dec: purchase cost (lib/purchaseCost.js reads it as Oct–Dec MTD)
  401: "last_n_months 2026-09-01..2026-11-30",
  402: "null",
  403: "null",   // 25 Dec: order card standard
  404: "null",   // journey
  405: "null",
  406: "null",   // RTO reason
  407: "null",   // CIR reason
  408: "null",   // marketplace: reason not shared
  409: "null",
  410: "mtd 2026-12-01..2026-12-14",   // 25 Dec: entity cards
  411: "mtd 2026-12-01..2026-12-14",
  412: "mtd 2026-12-01..2026-12-14",   // (the card follow-up text names this month)
  413: "null",   // order follow-up
  414: "compare 2026-12-01..2026-12-14 vs 2026-11-01..2026-11-14",   // like-for-like days
  415: "last_month 2026-11-01..2026-11-30",   // 26 Dec: purchase cost family
  416: "mtd 2026-12-01..2026-12-14",           // 0-shipment courier
  417: "last_month 2026-11-01..2026-11-30",   // knee cpa typo
  418: "last_month 2026-11-01..2026-11-30",   // cost cap
  419: "null",   // 27 Dec: sales allocation (the page default view, no period in the question)
  420: "null",
  421: "null",
  422: "null",   // Myntra return % (no period: this month, said by the lane)
  423: "null",
  424: "months 2026-10-01..2026-11-30",   // 30 Dec: "oct nov" = both months (live miss read Oct only)
  425: "null",   // correction follow-up: keeps the earlier period
  426: "last_n_months 2026-10-01..2026-11-30",
  427: "months 2026-10-01..2026-12-14",   // Dec to date
  428: "last_n_days 2026-11-30..2026-12-14",   // 31 Dec 2026: last N days = N complete days (today excluded)
  429: "last_n_days 2026-11-30..2026-12-14",
  430: "last_n_days 2026-12-08..2026-12-14",
  431: "last_n_days 2026-11-30..2026-12-14",
  432: "last_n_days 2026-11-30..2026-12-14",
  433: "last_n_days 2026-11-30..2026-12-14",
  434: "last_n_days 2026-11-15..2026-12-14",
  435: "last_n_days 2026-11-30..2026-12-14",
  436: "mtd 2026-12-01..2026-12-14",
  437: "last_n_days 2026-11-15..2026-12-14",
  438: "last_n_days 2026-12-08..2026-12-14",
  439: "last_month 2026-11-01..2026-11-30",
  440: "last_n_days 2026-11-30..2026-12-14",
  441: "yesterday 2026-12-14..2026-12-14",
  442: "month 2026-11-01..2026-11-30",
  443: "last_week 2026-12-07..2026-12-13",
  444: "last_n_days 2026-12-08..2026-12-14",
  445: "last_n_days 2026-12-01..2026-12-14",
  446: "last_n_days 2026-11-30..2026-12-14",
  447: "last_n_days 2026-11-30..2026-12-14",
  448: "compare 2026-11-30..2026-12-14 vs 2026-11-15..2026-11-29",
  449: "last_n_days 2026-06-18..2026-12-14",   // 31 Dec 2026: product windows (lookback; the window size is not a period)
  450: "last_n_months 2026-09-01..2026-11-30",
  451: "null",
  452: "last_n_days 2026-09-16..2026-12-14",
  453: "last_n_months 2026-09-01..2026-11-30",
  454: "last_n_days 2026-10-16..2026-12-14",
  455: "last_n_days 2026-07-18..2026-12-14",
  456: "last_n_days 2026-09-22..2026-12-14",
  457: "last_n_days 2026-08-17..2026-12-14",
  458: "last_n_days 2026-11-15..2026-12-14",
  459: "last_n_days 2026-06-18..2026-12-14",
  460: "null",
  461: "null", // Devanagari: the base resolver reads no date; the understanding layer (lib/understand/time.js) reads "last month"
  462: "last_month 2026-11-01..2026-11-30",
  463: "null",
  464: "month 2026-11-01..2026-11-30",
  465: "last_quarter 2026-07-01..2026-09-30",
  466: "null",
  467: "month 2027-03-01..2027-03-31",
  468: "today 2026-12-15..2026-12-15",   // 468–484: Demand planning rows from main (feat/demand-planning), resolver result recorded
  469: "null", 470: "null", 471: "null", 472: "null", 473: "null", 474: "null", 475: "null", 476: "null",
  477: "null", 478: "null", 479: "null", 480: "null", 481: "null", 482: "null",
  483: "last_n_months 2025-12-01..2026-11-30",
  484: "null",
  485: "last_n_months 2026-06-01..2026-11-30",   // 31 Dec: ANALYST_DATA P&L trend (whole months)
  486: "last_n_days 2026-10-20..2026-12-14",
  487: "null",   // the analyst default (8 weeks)
  488: "compare 2026-12-07..2026-12-13 vs 2026-11-30..2026-12-06",
  489: "day 2026-12-25..2026-12-25",   // 31 Dec: escalation finder rows 489–494 — the finder reads its own window (lib/escalation/clues.js);
  490: "null", 491: "null", 492: "null", 493: "null", 494: "null",   // the base resolver result is only recorded here
  495: "last_n_days 2026-12-08..2026-12-14",   // 31 Dec: "current drr" = the last 7 complete days (clarify loop rows 495–501)
  496: "null", 497: "null", 498: "null", 499: "null",   // clarify replies: the original question is re-run (lib/conversation.js)
  500: "last_n_days 2026-12-08..2026-12-14",   // "abhi ka drr"
  501: "last_month 2026-11-01..2026-11-30",
  502: "last_month 2026-11-01..2026-11-30",   // 31 Dec canary: P&L small family, "both" after an answer, did-you-mean, mixed types
  503: "null", 504: "null", 505: "last_month 2026-11-01..2026-11-30",
  506: "mtd 2026-12-01..2026-12-14", 507: "null", 508: "null", 509: "null",
  510: "null", 511: "last_week 2026-12-07..2026-12-13", 512: "yesterday 2026-12-14..2026-12-14",   // 31 Dec QA run fixes (NAVAI_QA_FIXES)
  513: "null", 514: "last_week 2026-12-07..2026-12-13", 515: "null",   // 31 Dec live top-20 chat (list follow-ups re-run row 506; the follow-ups are recorded only)
  532: "mtd 2026-12-01..2026-12-14", 533: "mtd 2026-12-01..2026-12-14", 534: "compare 2026-12-01..2026-12-14 vs 2026-11-01..2026-11-14", 535: "null", 536: "null", 537: "mtd 2026-12-01..2026-12-14",   // 1 Jan 2027 agent fixes (NAVAI_AGENT_FIXES; conversations recorded by their first turn)
  538: "null", 539: "mtd 2026-12-01..2026-12-14",   // 1 Jan 2027 stock family + month start (the 1st-of-month behaviour is pinned in test-agent-fixes)
  540: "null", 541: "null", 542: "null", 543: "null", 544: "null", 545: "null", 546: "null", 547: "null",   // demand planning + product source rows (main #270, 2 Jan 2027):
  548: "null", 549: "null", 550: "null", 551: "null", 552: "null", 553: "null", 554: "null",   // page definitions, no period in the question
  555: "null", 556: "last_week 2026-12-07..2026-12-13", 557: "last_month 2026-11-01..2026-11-30", 558: "last_month 2026-11-01..2026-11-30", 559: "null", 560: "mtd 2026-12-01..2026-12-14", 561: "mtd 2026-12-01..2026-12-14",   // 2 Jan 2027 agent lift 2 + stale stock + targets rule
  562: "last_month 2026-11-01..2026-11-30", 563: "null", 564: "last_month 2026-11-01..2026-11-30", 565: "null", 566: "null", 567: "last_month 2026-11-01..2026-11-30", 568: "last_month 2026-11-01..2026-11-30",   // 2 Jan 2027 list hotfix (565 "Last months": the shared resolver gives null; the loss-list lane reads last month itself)
};

const rows = readCsv(path.join(here, '..', '..', 'docs', 'pulse_test_set.csv'));
for (const r of rows) {
  if (!(r[0] in EXPECT)) { bad++; console.log(`FAIL row ${r[0]} has no expectation (new test-set row?)`); continue; }
  check(`row ${r[0]}: ${r[2].slice(0, 60)}`, show(resolveDateRange(r[2], NOW)), EXPECT[r[0]]);
}
console.log(`test set: ${rows.length} rows (${Object.values(EXPECT).filter(v => v !== 'null').length} with a range)`);

// Other phrasings (same clock: Tue 15 Dec 2026).
const EXTRA = [
  ['D2C revenue yesterday', 'yesterday 2026-12-14..2026-12-14'],
  ['revenue day before yesterday', 'day 2026-12-13..2026-12-13'],
  ['orders last 7 days', 'last_n_days 2026-12-08..2026-12-14'],   // last N days = N complete days, today excluded (31 Dec 2026)
  ['RTO in the past 30 days', 'last_n_days 2026-11-15..2026-12-14'],
  ['last 15 days sales', 'last_n_days 2026-11-30..2026-12-14'],
  ['sales last week', 'last_week 2026-12-07..2026-12-13'],
  ['sales this week', 'wtd 2026-12-14..2026-12-14'],   // Monday till yesterday (complete days, like MTD)
  // Item 17 (20 Dec): weeks are whole Mon–Sun weeks; "this week" compares the same weekdays of last week.
  ['Why did D2C revenue drop last week compared with the week before?', 'compare 2026-12-07..2026-12-13 vs 2026-11-30..2026-12-06'],
  ['revenue last week vs previous week', 'compare 2026-12-07..2026-12-13 vs 2026-11-30..2026-12-06'],
  ['orders week on week', 'compare 2026-12-07..2026-12-13 vs 2026-11-30..2026-12-06'],
  ['this week vs last week revenue', 'compare 2026-12-14..2026-12-14 vs 2026-12-07..2026-12-07'],
  ['RTO % this week compared to last week', 'compare 2026-12-14..2026-12-14 vs 2026-12-07..2026-12-07'],
  ['was revenue lower last week than the week before', 'compare 2026-12-07..2026-12-13 vs 2026-11-30..2026-12-06'],
  ['MTD revenue', 'mtd 2026-12-01..2026-12-14'],
  ['month to date ad spend', 'mtd 2026-12-01..2026-12-14'],
  ['QTD revenue', 'qtd 2026-10-01..2026-12-14'],
  ['revenue this quarter', 'qtd 2026-10-01..2026-12-14'],
  ['last quarter revenue', 'last_quarter 2026-07-01..2026-09-30'],
  ['YTD revenue', 'ytd 2026-04-01..2026-12-15'],
  ['revenue this financial year', 'ytd 2026-04-01..2026-12-15'],
  ['revenue last FY', 'last_fy 2025-04-01..2026-03-31'],
  ['Q2 revenue', 'quarter 2026-07-01..2026-09-30'],
  ['Q4 revenue', 'quarter 2026-01-01..2026-03-31'],
  ['Q3 revenue', 'qtd 2026-10-01..2026-12-14'],
  ['Q1 FY27 revenue', 'quarter 2026-04-01..2026-06-30'],
  ['revenue in October', 'month 2026-10-01..2026-10-31'],
  ['revenue in Oct\'26', 'month 2026-10-01..2026-10-31'],
  ['revenue in March', 'month 2026-03-01..2026-03-31'],
  ['revenue in December', 'mtd 2026-12-01..2026-12-14'],
  ['RTO % Nov vs Oct', 'compare 2026-11-01..2026-11-30 vs 2026-10-01..2026-10-31'],
  ['November vs October 2026 revenue', 'compare 2026-11-01..2026-11-30 vs 2026-10-01..2026-10-31'],
  ['Jan vs Dec revenue', 'compare 2026-01-01..2026-01-31 vs 2025-12-01..2025-12-31'],
  ['Dec vs Nov revenue', 'compare 2026-12-01..2026-12-14 vs 2026-11-01..2026-11-14'],
  ['this month vs last month revenue', 'compare 2026-12-01..2026-12-14 vs 2026-11-01..2026-11-14'],
  ['last 7 days vs previous period', 'compare 2026-12-08..2026-12-14 vs 2026-12-01..2026-12-07'],
  ['revenue from 25 Nov to 3 Dec', 'range 2026-11-25..2026-12-03'],
  ['revenue from 25 Dec to 3 Jan', 'range 2025-12-25..2026-01-03'],
  ['revenue 2026-11-01 to 2026-11-15', 'range 2026-11-01..2026-11-15'],
  ['revenue on Nov 27', 'day 2026-11-27..2026-11-27'],
  ['revenue on 27th November 2026', 'day 2026-11-27..2026-11-27'],
  ['what was revenue in 2025', 'year 2025-01-01..2025-12-31'],
  ['we may need more stock', 'null'],
  ['sales in may', 'month 2026-05-01..2026-05-31'],
  ['decide which courier to keep', 'null'],
  ['separately for Delhivery', 'null'],
  ['Compare Delhivery vs Bluedart delivery rate', 'null'],
  ['31 Nov revenue', 'null'],
];
for (const [q, want] of EXTRA) check(`"${q}"`, show(resolveDateRange(q, NOW)), want);

// Clock edge cases.
const on1st = new Date('2026-12-01T06:00:00Z');
const r1 = resolveDateRange('revenue this month', on1st);
check('on the 1st, "this month" is empty (the dashboard disables MTD)', `${r1.empty} ${r1.label}`, 'true no completed days yet');
check('in January, "last month" is December of last year', show(resolveDateRange('last month revenue', new Date('2027-01-10T06:00:00Z'))), 'last_month 2026-12-01..2026-12-31');
check('IST: 19:00 UTC on 14 Dec is already 15 Dec in India', show(resolveDateRange('yesterday', new Date('2026-12-14T19:00:00Z'))), 'yesterday 2026-12-14..2026-12-14');
check('in March, MTD vs same days of Feb clamps to 28 Feb', show(previousPeriod(resolveDateRange('MTD', new Date('2027-03-31T06:00:00Z')))), 'range 2027-02-01..2027-02-28');
check('label of a whole month', resolveDateRange('Sep 2026', NOW).label, 'Sep 2026 (1–30)');
check('label of MTD', resolveDateRange('this month', NOW).label, '1–14 Dec 2026');

// Items 16/17: the period note put in front of the question for the model (weekday names from code).
const THU = new Date('2026-12-17T06:00:00Z');
const wk = periodBlock('Why did D2C revenue drop last week compared with the week before?', THU);
check('period note: last week vs the week before, Mon–Sun with weekdays', /7–13 Dec 2026 \(Monday–Sunday; start=2026-12-07 end=2026-12-13\) compared with 30 Nov – 6 Dec 2026 \(Monday–Sunday; start=2026-11-30 end=2026-12-06\)/.test(wk) && /same number of days/.test(wk) ? 'ok' : wk, 'ok');
const tw = periodBlock('this week vs last week revenue', THU);
check('period note: this week (Mon–Wed) vs the same weekdays last week', /14–16 Dec 2026 \(Monday–Wednesday;.*compared with 7–9 Dec 2026 \(Monday–Wednesday;/.test(tw) ? 'ok' : tw, 'ok');
check('period note: 7 Dec 2026 is a Monday (item 16: never "Sunday (7 Dec)")', /\(Monday; start=2026-12-07/.test(periodBlock('revenue on 7 Dec 2026', THU)) ? 'ok' : periodBlock('revenue on 7 Dec 2026', THU), 'ok');
check('period note: months show no weekdays, no "same days" claim for 30 vs 31', (b => !/day;|Monday|same number/.test(b) && /start=2026-11-01 end=2026-11-30\) compared with Oct 2026/.test(b) ? 'ok' : b)(periodBlock('Nov vs Oct revenue', THU)), 'ok');
check('period note: this week on a Monday → no completed days, no partial-vs-full compare', /no completed days yet/.test(periodBlock('this week vs last week', new Date('2026-12-14T06:00:00Z'))) ? 'ok' : periodBlock('this week vs last week', new Date('2026-12-14T06:00:00Z')), 'ok');
check('period note: no period named → empty', periodBlock('what is our DOI?', THU), '');

// Item 20: outcome comparisons whose current period ended < 15 days ago are "not comparable yet".
const u1 = periodInfo('Why did RTO % change this month compared with last month?', THU);
check('unsettled: RTO % this month vs last month (ended 1 day ago)', JSON.stringify(u1.unsettled) + (/Not comparable yet/.test(u1.note) ? ' noted' : ''), '{"label":"1–16 Dec 2026","ago":1} noted');
check('unsettled: delivery % last week vs the week before', JSON.stringify(periodInfo('delivery % last week vs the week before', THU).unsettled), '{"label":"7–13 Dec 2026","ago":4}');
check('settled: D2C return % Oct vs Sep (ended 47 days ago)', periodInfo('D2C return % Oct vs Sep', THU).unsettled, null);
check('not an outcome metric: gross revenue last week vs the week before', periodInfo('gross revenue last week vs the week before', THU).unsettled, null);
check('no comparison: RTO last week alone is not flagged', periodInfo('RTO % last week', THU).unsettled, null);

console.log(bad ? `\n${bad} of ${n} failed` : `\nAll ${n} checks passed`);
process.exit(bad ? 1 : 0);
