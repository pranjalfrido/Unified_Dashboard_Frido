import { withChart } from './answerChart.js';
// Streaming status lines for /chat (Phase 2 step 1, D7/D9, plan P2.9).
//
// A request with `stream: true` (and NAVAI_STREAM=1 on the connector) gets NDJSON — one JSON object per line,
// content type application/x-ndjson — instead of one JSON body:
//   {"type":"status","id":"t1","text":"Reading the Sales page data (14–20 Dec)","state":"start"}
//   {"type":"status","id":"t1","text":"…","state":"done","ms":1840}
//   {"type":"ping"}                                   every 10 s, so proxies and phones keep the connection
//   {"type":"answer", ...the same JSON as today}      once, last
//   {"type":"error","status":502,"error":"…"}         instead of an HTTP error status (the stream has already started)
// Without stream:true nothing changes: send() writes the same status code and JSON body as before.
// Only status lines are streamed, never the draft answer: the checks may still change or drop its numbers.
//
//   startReply(res, { stream })  → { stream, status(text, id?) → done(), send(httpStatus, obj), closed }
//   toolLabel(name, input)       a plain label for a tool call ("Computing the P&L for D2C, Nov 2026").
//   modelCall(client, params, {stream, onWriting})  a loop model call; streamed replies say "Writing the answer" when it starts.
// Pure apart from the res it writes to; unit-tested in scripts/test-progress.mjs with a fake res.

const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export function streamWanted(body, env = process.env) {
  return body?.stream === true && env.NAVAI_STREAM === '1';
}

export function startReply(res, { stream = false, heartbeatMs = 10000, t0 = Date.now() } = {}) {
  let ended = false;
  let n = 0;
  let timer = null;
  // what reached the socket, for the chat_timing log line: status lines written and when the first one went out
  const sent = { lines: 0, firstMs: null };
  const write = obj => {
    if (ended || res.writableEnded) return;
    res.write(`${JSON.stringify(obj)}\n`);
    if (obj.type === 'status') { sent.lines++; if (sent.firstMs == null) sent.firstMs = Date.now() - t0; }
  };
  const stop = () => { ended = true; if (timer) clearInterval(timer); timer = null; };
  if (stream) {
    res.writeHead(200, { 'Content-Type': 'application/x-ndjson; charset=utf-8', 'Cache-Control': 'no-store', 'X-Accel-Buffering': 'no' });
    if (typeof res.flushHeaders === 'function') res.flushHeaders();
    timer = setInterval(() => write({ type: 'ping' }), heartbeatMs);
    if (typeof timer.unref === 'function') timer.unref();
    if (typeof res.on === 'function') res.on('close', stop);
  }
  return {
    stream,
    get closed() { return ended; },
    // fields for T.finish(): with streaming, the first byte the user sees is the first status line, not the answer
    timingExtra() { return stream ? { stream: true, status_lines: sent.lines, first_byte_ms: sent.firstMs } : { stream: false }; },
    // a status line now; the returned function marks it done (with the seconds it took)
    status(text, id) {
      if (!stream) return () => {};
      const sid = id || `s${++n}`;
      const t0 = Date.now();
      write({ type: 'status', id: sid, text, state: 'start' });
      let doneOnce = false;
      return (doneText) => { if (doneOnce) return; doneOnce = true; write({ type: 'status', id: sid, text: doneText || text, state: 'done', ms: Date.now() - t0 }); };
    },
    send(httpStatus, obj) {
      if (ended || res.writableEnded) return;
      obj = withChart(httpStatus, obj);   // NAVAI_CHARTS=1 only (lib/answerChart.js): a trend chart for the Ask page
      if (stream) {
        write(httpStatus >= 200 && httpStatus < 300 ? { type: 'answer', ...obj } : { type: 'error', status: httpStatus, error: obj?.error || 'Chat failed. Please try again.' });
        stop();
        res.end();
        return;
      }
      stop();
      res.writeHead(httpStatus, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(obj));
    },
  };
}

// One tool-loop model call. A plain (non-streamed) reply: messages.create, exactly as before. A streamed reply: the SDK's
// messages.stream, only to see WHEN the model starts writing answer text, so the status can switch from "Understanding the
// question" / "Reading the results" to "Writing the answer" (live 00121, 21 Dec 2026: 16 s of "Understanding the question"
// while the model wrote). onWriting fires once, after minChars of text and before any tool call in that reply (a one-line
// "Let me check…" before a tool call does not count). The text itself is still sent once, checked, at the end.
//   → { promise (the final Message, same shape as create's), abort() (stops a call that ran out of time) }
// trace (optional, lib/draftShadow.js step 0): { t0 } is filled with text (the current text block), lines ([{ at, ms }]: index
// of each '\n' and when it arrived, ms since t0) and endMs (when the reply finished). Times and text stay in memory only.
export function modelCall(client, params, { stream = false, onWriting, minChars = 80, trace = null } = {}) {
  if (!stream || (!onWriting && !trace) || typeof client?.messages?.stream !== 'function') return { promise: client.messages.create(params), abort() {} };
  const s = client.messages.stream(params);
  let chars = 0, toolSeen = false, fired = false;
  if (trace) { trace.text = ''; trace.lines = []; trace.endMs = null; }
  const t0 = trace?.t0 ?? Date.now();
  s.on('streamEvent', ev => {
    if (trace) {
      if (ev?.type === 'content_block_start' && ev.content_block?.type === 'text') { trace.text = ''; trace.lines = []; }
      if (ev?.type === 'content_block_delta' && ev.delta?.type === 'text_delta') {
        const piece = String(ev.delta.text || ''), ms = Date.now() - t0;
        for (let i = piece.indexOf('\n'); i !== -1; i = piece.indexOf('\n', i + 1)) trace.lines.push({ at: trace.text.length + i, ms });
        trace.text += piece;
      }
    }
    if (!onWriting || fired || toolSeen) return;
    if (ev?.type === 'content_block_start' && ev.content_block?.type === 'tool_use') { toolSeen = true; return; }
    if (ev?.type === 'content_block_delta' && ev.delta?.type === 'text_delta') {
      chars += String(ev.delta.text || '').length;
      if (chars >= minChars) { fired = true; try { onWriting(); } catch { /* a status line never breaks the call */ } }
    }
  });
  const promise = s.finalMessage();
  if (trace) promise.then(() => { trace.endMs = Date.now() - t0; }, () => {});
  return { promise, abort: () => { try { s.abort(); } catch { /* already finished */ } } };
}

const ENDPOINT_PAGE = { bq: 'Sales', logistics: 'Logistics', returns: 'Returns', customer: 'Customer', inventory: 'Inventory', 'sales-allocation': 'Sales allocation', inward: 'Inward', ads: 'Ads' };
const dayLabel = (a, b) => {
  const da = new Date(`${a}T00:00:00Z`), db = new Date(`${b || a}T00:00:00Z`);
  if (Number.isNaN(da) || Number.isNaN(db)) return '';
  if (a === b || !b) return `${da.getUTCDate()} ${MON[da.getUTCMonth()]}`;
  return da.getUTCMonth() === db.getUTCMonth() ? `${da.getUTCDate()}–${db.getUTCDate()} ${MON[db.getUTCMonth()]}` : `${da.getUTCDate()} ${MON[da.getUTCMonth()]} – ${db.getUTCDate()} ${MON[db.getUTCMonth()]}`;
};
const monthLabel = m => { const x = /^(\d{4})-(\d{2})$/.exec(String(m || '')); return x ? `${MON[Number(x[2]) - 1]} ${x[1]}` : ''; };

export function toolLabel(name, input = {}) {
  const p = input?.params || {};
  switch (name) {
    case 'dashboard_api': {
      const page = ENDPOINT_PAGE[input?.endpoint] || input?.endpoint || 'dashboard';
      const d = p.start ? dayLabel(p.start, p.end) : '';
      return `Reading the ${page} page data${d ? ` (${d})` : ''}`;
    }
    case 'pnl': {
      const ch = String(input?.channel || input?.channels || 'all channels').replace(/^d2c$/i, 'D2C').replace(/^amazon$/i, 'Amazon');
      const per = input?.month ? monthLabel(input.month) : input?.start ? dayLabel(input.start, input.end) : '';
      return `Computing the P&L for ${ch}${per ? `, ${per}` : ''}`;
    }
    case 'period_compare': return 'Comparing the two periods';
    case 'inventory_products': return 'Reading Inventory Health';
    case 'inventory_opportunity': return 'Working out the stock plan';
    case 'inventory_cost': return 'Reading inventory cost';
    case 'oos_loss': return 'Computing the out-of-stock loss';
    case 'cn_received': return 'Reading credit notes';
    case 'find_product': return 'Matching the product';
    case 'load_knowledge': return 'Reading the metric definitions';
    case 'run_command': return input?.target === 'bigquery' ? 'Running a BigQuery query' : 'Reading the data';
    default: return 'Reading the data';
  }
}
