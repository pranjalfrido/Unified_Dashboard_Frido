// Offline deps for the "why" engine (lib/why): the same calls the server makes, answered from the repo's saved files.
//   getSummary  → the P&L page bundle on a saved pnl-data payload (scripts/fixtures/pnl-offline.mjs SAVED ranges)
//   fetch       → logistics-data-forward.json (current + previous window), fixtures/logistics-forward-nov-2026.json (Nov,
//                 Oct kpis), ads-data.json (rolling 90 days), customer-data.json / return-analysis-data.json views
// A range that no saved file holds returns null (the engine then says what is missing — the test checks that too).
import './pnl-offline.mjs';
import { readFileSync } from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
const { savedPayload, PUBLIC } = await import('./pnl-offline.mjs');
const { runPnl } = await import('../../lib/pnlHeadless.js');

const here = path.dirname(fileURLToPath(import.meta.url));
const read = f => JSON.parse(readFileSync(f, 'utf8'));
const { pinnedPublic } = await import('./pin.mjs');
// the pinned commit's files (scripts/fixtures/pin.mjs); PNL_FIXTURE_PUBLIC=<dir> reads a folder instead
const pub = name => process.env.PNL_FIXTURE_PUBLIC ? read(path.join(PUBLIC, `${name}.json`)) : JSON.parse(pinnedPublic(`${name}.json`));

const summaries = new Map();
export async function getSummary(tab, start, end) {
  const key = `${tab}|${start}|${end}`;
  if (!summaries.has(key)) {
    const data = savedPayload(start, end);
    if (!data) throw new Error(`no saved P&L payload for ${start}..${end}`);
    summaries.set(key, await runPnl({ tab, start, end, data: structuredClone(data) }));
  }
  return { summary: summaries.get(key), asOf: `${end}T23:59:00Z`, source: 'saved' };
}

let logFiles = null;
function logistics(start, end) {
  logFiles ||= (() => {
    const out = [];
    for (const f of [pub('logistics-data-forward'), read(path.join(here, 'logistics-forward-nov-2026.json'))]) {
      out.push({ ...f.dateRange, data: f.current });
      if (f.previous && f.prevDateRange) out.push({ ...f.prevDateRange, data: f.previous });
    }
    return out;
  })();
  return logFiles.find(x => x.start === start && x.end === end)?.data || null;
}
const view = (file, key) => { const v = pub(file).views; return v[key] || null; };

export async function fetchSaved(endpoint, params = {}) {
  if (endpoint === 'logistics') return logistics(params.start, params.end);
  if (endpoint === 'ads-data') return pub('ads-data');
  if (endpoint === 'customer') return view('customer-data', JSON.stringify({ end: params.end, start: params.start }));
  if (endpoint === 'return-analysis') return view('return-analysis-data', JSON.stringify({ end: params.end, start: params.start, subChannel: params.subChannel || '' }));
  return null;
}

export const whyDeps = (today = '2026-12-23') => ({ getSummary, fetch: fetchSaved, today });
