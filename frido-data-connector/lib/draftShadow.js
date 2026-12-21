// Step 0 of line-checked answer streaming (21 Dec 2026): a SHADOW measurement. Nothing extra is sent to the client.
//
// While a streamed loop call writes the answer, lib/progress.js modelCall notes when each line of its text was complete.
// After the checks, shadowDraft() works out what a line-checked stream WOULD have shown and how much of it survived into
// the final answer. Only counts and times go to the log (chat_timing field `draft_shadow`), never any text.
//
// The gate (what line-checked streaming would do):
//   - text is released in blocks: paragraphs separated by a blank line (a table or a list is one block), each released when
//     the blank line after it arrives (the last block when the call ends);
//   - a block is released only if every number in it checks out (the answer's own check: unverified → underivable against
//     the tool numbers); ₹ / count formats are fixed first (fixFormats), as the final answer's are;
//   - the first block that fails stops the draft: nothing after it would be shown.
// Measured (all numbers):
//   blocks / released      blocks in the model's text / blocks the gate would have shown
//   stop                   'none' | 'number' (the first block with an unchecked number)
//   prefix                 1 if the released draft is exactly the start of the final answer (whitespace ignored), else 0;
//                          null when nothing was released. 1 = the swap at the end only adds text, nothing shown changes.
//   kept                   released blocks that appear unchanged somewhere in the final answer
//   same                   1 if the final answer is the model's text unchanged (after the format fix)
//   first_ms / end_ms      when the first block would have gone out / when the model finished (ms since the request started)
//   sent_ms                when the checked answer was actually sent
//   *_chars                lengths only

const norm = s => String(s || '').replace(/\s+/g, ' ').trim();

// [{ text, end }] — end = index in raw where the block's separator (blank line) starts, or raw.length for the last block
export function splitBlocks(raw) {
  const out = [];
  const re = /\n[ \t]*\n\s*/g;
  let start = 0, m;
  while ((m = re.exec(raw))) {
    const text = raw.slice(start, m.index);
    if (text.trim()) out.push({ text, end: m.index, closed: true });
    start = m.index + m[0].length;
  }
  const tail = raw.slice(start);
  if (tail.trim()) out.push({ text: tail, end: raw.length, closed: false });
  return out;
}

// lineTimes: [{ at, ms }] — at = index of a '\n' in raw, ms = when it arrived. A closed block is released when the newline
// that starts its separator arrived (the blank line follows within the same token or the next one; this is the earliest
// moment the block is known to be complete). The last block is released when the call ended (endMs).
function releaseMs(block, lineTimes, endMs) {
  if (!block.closed) return endMs;
  const hit = lineTimes.find(l => l.at >= block.end);
  return hit ? hit.ms : endMs;
}

export function shadowDraft({ raw, lineTimes = [], endMs = null, final, check, format = x => x, sentMs = null }) {
  const blocks = splitBlocks(String(raw || ''));
  const released = [];
  let stop = 'none';
  let firstMs = null;
  for (const b of blocks) {
    const shown = format(b.text);
    let ok = false;
    try { ok = !!check(shown); } catch { ok = false; }
    if (!ok) { stop = 'number'; break; }
    released.push(shown);
    if (firstMs == null) firstMs = releaseMs(b, lineTimes, endMs);
  }
  const nf = norm(final);
  const draft = norm(released.join('\n\n'));
  return {
    eligible: true,
    blocks: blocks.length,
    released: released.length,
    stop,
    prefix: released.length ? (nf.startsWith(draft) ? 1 : 0) : null,
    kept: released.filter(t => nf.includes(norm(t))).length,
    same: norm(format(String(raw || ''))) === nf ? 1 : 0,
    first_ms: firstMs,
    end_ms: endMs,
    sent_ms: sentMs,
    raw_chars: String(raw || '').length,
    draft_chars: draft.length,
    final_chars: String(final || '').length,
  };
}
