// Unit test of lib/draftShadow.js (step 0 of line-checked streaming: shadow measurement, counts only) and of modelCall's
// trace (line times). No network. Usage: node scripts/test-draft-shadow.mjs
import { EventEmitter } from 'events';
import { shadowDraft, splitBlocks } from '../lib/draftShadow.js';
import { modelCall } from '../lib/progress.js';
import { knownNumbers, unverified, underivable } from '../lib/numberCheck.js';
import { fixFormats } from '../lib/answerFix.js';

let bad = 0;
const check = (n, c, extra = '') => { console.log(`${c ? 'OK  ' : 'FAIL'} ${n}${c ? '' : ` ${extra}`}`); if (!c) bad++; };

// --- splitBlocks
{
  const b = splitBlocks('Headline line.\n\n| a | b |\n|---|---|\n| 1 | 2 |\n\n- one\n- two');
  check('splitBlocks: paragraph, table, list = 3 blocks', b.length === 3 && /^\| a/.test(b[1].text) && b[2].closed === false, JSON.stringify(b));
  check('splitBlocks: blank lines with spaces separate blocks', splitBlocks('a\n  \nb').length === 2);
  check('splitBlocks: empty text → no blocks', splitBlocks('').length === 0 && splitBlocks('\n\n').length === 0);
}

// --- shadowDraft with the real number check
const tool = 'gross\t₹1.47 Cr\nprevious\t₹2.34 Cr\nchange_pct\t-37.1%\norders\t5,210';
const known = knownNumbers([tool]);
const numCheck = t => { const u = unverified(t, known); return !(u.length ? underivable(t, known, u, []) : u).length; };
const raw = 'D2C gross was ₹1.47 Cr, down 37.1% from ₹2.34 Cr.\n\nOrders: 5,210.\n\nThe weekend was weak.';
const times = []; for (let i = raw.indexOf('\n'), k = 1; i !== -1; i = raw.indexOf('\n', i + 1), k++) times.push({ at: i, ms: 1000 * k });
{
  const r = shadowDraft({ raw, lineTimes: times, endMs: 9000, final: raw, check: numCheck, format: fixFormats, sentMs: 9500 });
  check('unchanged answer: all blocks released, prefix 1, same 1', r.blocks === 3 && r.released === 3 && r.stop === 'none' && r.prefix === 1 && r.same === 1 && r.kept === 3, JSON.stringify(r));
  check('first block released when its blank line arrived (1 s), not at the end', r.first_ms === 1000 && r.end_ms === 9000 && r.sent_ms === 9500, JSON.stringify(r));
}
{
  const withOdd = raw.replace('Orders: 5,210.', 'Orders: 5,999.');
  const final = withOdd.replace('Orders: 5,999.', 'Orders: 5,210.');
  const r = shadowDraft({ raw: withOdd, lineTimes: times, endMs: 9000, final, check: numCheck, format: fixFormats });
  check('a block with an unchecked number stops the draft there', r.released === 1 && r.stop === 'number' && r.prefix === 1 && r.same === 0, JSON.stringify(r));
}
{
  const final = 'Gross fell 37.1% to ₹1.47 Cr.\n\nOrders: 5,210.'; // the checks reordered the headline and trimmed the tail
  const r = shadowDraft({ raw, lineTimes: times, endMs: 9000, final, check: numCheck, format: fixFormats });
  check('final answer rewritten by the checks: prefix 0, kept counts surviving blocks', r.released === 3 && r.prefix === 0 && r.kept === 1 && r.same === 0, JSON.stringify(r));
}
{
  const r = shadowDraft({ raw: 'Gross was ₹9.99 Cr.', lineTimes: [], endMs: 4000, final: 'x', check: numCheck });
  check('nothing released → prefix null, first_ms null', r.released === 0 && r.prefix === null && r.first_ms === null && r.stop === 'number', JSON.stringify(r));
}
{
  const r = shadowDraft({ raw, lineTimes: times, endMs: 9000, final: raw, check: () => { throw new Error('x'); } });
  check('a check that throws counts as a failed block (never crashes)', r.released === 0 && r.stop === 'number');
}
{
  const r = shadowDraft({ raw, lineTimes: times, endMs: 9000, final: raw, check: numCheck, format: fixFormats });
  const s = JSON.stringify(r);
  check('the record holds numbers and short codes only, no answer text', !/D2C|Orders|weekend|Cr/.test(s) && Object.values(r).every(v => v === null || typeof v === 'number' || typeof v === 'boolean' || ['none', 'number'].includes(v)), s);
}

// --- modelCall trace: line times from a fake SDK stream
{
  class FakeStream extends EventEmitter {
    constructor(events, msg) { super(); this.p = new Promise(res => setTimeout(() => { for (const e of events) this.emit('streamEvent', e); res(msg); }, 5)); }
    finalMessage() { return this.p; }
    abort() {}
  }
  const txt = 'Line one\n\nLine two is longer\nend';
  const events = [
    { type: 'content_block_start', index: 0, content_block: { type: 'text', text: '' } },
    { type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text: 'Line one\n' } },
    { type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text: '\nLine two is longer\nend' } },
  ];
  const client = { messages: { stream: () => new FakeStream(events, { content: [{ type: 'text', text: txt }], stop_reason: 'end_turn' }), create: () => { throw new Error('create must not be used'); } } };
  const trace = { t0: Date.now() };
  const call = modelCall(client, {}, { stream: true, trace });
  await call.promise;
  check('trace: text equals the final text block', trace.text === txt, JSON.stringify(trace.text));
  check('trace: one entry per newline, at the right index', JSON.stringify(trace.lines.map(l => l.at)) === JSON.stringify([8, 9, 28]), JSON.stringify(trace.lines));
  check('trace: endMs set when the reply finished', Number.isFinite(trace.endMs));
  let created = false;
  const plain = { messages: { create: () => { created = true; return Promise.resolve({}); }, stream: () => { throw new Error('no'); } } };
  modelCall(plain, {}, { stream: false, trace: { t0: 0 } });
  check('not a streamed request → messages.create as before', created);
}

console.log(bad ? `\n${bad} failed` : '\nAll checks passed');
process.exit(bad ? 1 : 0);
