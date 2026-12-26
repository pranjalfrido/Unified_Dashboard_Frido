// Per-question timing for /chat, OFF unless NAVAI_TIMING=1 on the service. When off, startTiming() returns a no-op object and
// wrap() returns the Anthropic client unchanged, so the live connector behaves exactly as before.
// What it records (no question text, no tool output, no file content):
//   phases  : auth, flow, product_match, knowledge, loop, checks (ms since the request started, and each phase's own ms)
//   models  : every messages.create call: label (loop / final / names_fix / format_fix / number_fix / number_fix_opus /
//             promise_nudge / flow), model, input tokens uncached / cache read / cache write, output tokens, ms, stop reason
//   tools   : every tool call: name, short key (endpoint or first 120 chars of SQL), ms, result chars, ok, reused
//   counters: loop turns, retries, number check / promise check / names check / format check fired, numbers replaced
//   total_ms and first_byte_ms (= total_ms unless the reply was streamed: then the first status line, from lib/progress.js)
// The record is written as one log line (target "chat_timing") and, when the request body has debugTiming:true, returned
// in the response as `timing`.

const NOOP = {
  enabled: false,
  wrap: client => client,
  mark() {}, label() {}, tool() {}, count() {}, set() {},
  finish: () => null,
};

export const timingOn = () => process.env.NAVAI_TIMING === '1';

export function startTiming(now = Date.now()) {
  if (!timingOn()) return NOOP;
  const t0 = now;
  let lastMark = t0;
  let nextLabel = 'loop';
  const rec = { phases: [], models: [], tools: [], counters: {}, meta: {} };
  const api = {
    enabled: true,
    // Phase boundary: records the time since the previous mark and since the start.
    mark(name) { const t = Date.now(); rec.phases.push({ name, ms: t - lastMark, at_ms: t - t0 }); lastMark = t; },
    // The label for the next model call(s) until changed (loop calls are "loop").
    label(name) { nextLabel = name || 'loop'; },
    tool(name, key, ms, result, reused = false) {
      rec.tools.push({ name, key: String(key || '').slice(0, 120), ms, chars: typeof result?.text === 'string' ? result.text.length : 0, ok: !!result?.ok, reused: !!reused });
    },
    count(name, n = 1) { rec.counters[name] = (rec.counters[name] || 0) + n; },
    set(k, v) { rec.meta[k] = v; },
    wrap(client) {
      const create = client.messages.create.bind(client.messages);
      const messages = new Proxy(client.messages, {
        get(target, prop) {
          // streamed loop calls (lib/progress.js modelCall): the same record, written when the final message arrives
          if (prop === 'stream') {
            return params => {
              const s = Date.now();
              const label = nextLabel;
              const st = target.stream(params);
              st.finalMessage().then(r => {
                const u = r?.usage || {};
                rec.models.push({ label, model: params?.model, ms: Date.now() - s, in: u.input_tokens || 0, cache_read: u.cache_read_input_tokens || 0, cache_write: u.cache_creation_input_tokens || 0, out: u.output_tokens || 0, stop: r?.stop_reason || null, streamed: true });
              }, e => { rec.models.push({ label, model: params?.model, ms: Date.now() - s, error: String(e?.status || e?.message || e).slice(0, 60), streamed: true }); });
              return st;
            };
          }
          if (prop !== 'create') return Reflect.get(target, prop);
          return async params => {
            const s = Date.now();
            const label = nextLabel;
            try {
              const r = await create(params);
              const u = r?.usage || {};
              rec.models.push({ label, model: params?.model, ms: Date.now() - s, in: u.input_tokens || 0, cache_read: u.cache_read_input_tokens || 0, cache_write: u.cache_creation_input_tokens || 0, out: u.output_tokens || 0, stop: r?.stop_reason || null });
              return r;
            } catch (e) {
              rec.models.push({ label, model: params?.model, ms: Date.now() - s, error: String(e?.status || e?.message || e).slice(0, 60) });
              throw e;
            }
          };
        },
      });
      return new Proxy(client, { get: (target, prop) => (prop === 'messages' ? messages : Reflect.get(target, prop)) });
    },
    finish(extra = {}) {
      const total = Date.now() - t0;
      const m = rec.models;
      const sum = f => m.reduce((a, x) => a + (x[f] || 0), 0);
      const prompt = sum('in') + sum('cache_read') + sum('cache_write');
      return {
        total_ms: total,
        first_byte_ms: total, // a streamed reply overrides this (extra.first_byte_ms: its first status line)
        model_ms: sum('ms'),
        tool_ms: rec.tools.reduce((a, x) => a + (x.ms || 0), 0),
        model_calls: m.length,
        tool_calls: rec.tools.length,
        prompt_tokens: prompt,
        cache_hit: prompt ? +(sum('cache_read') / prompt).toFixed(3) : null,
        out_tokens: sum('out'),
        ...rec,
        ...extra,
      };
    },
  };
  return api;
}
