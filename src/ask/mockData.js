import { trackEvent } from '../track.js'

export const MOCK_HISTORY = [];

export const CATEGORY_COLORS = {
  Logistics: { bg: '#FEF3C7', text: '#92400E' },
  Sales: { bg: '#DBEAFE', text: '#1E40AF' },
  Inventory: { bg: '#D1FAE5', text: '#065F46' },
  'P&L': { bg: '#EDE9FE', text: '#5B21B6' },
  Ads: { bg: '#FCE7F3', text: '#9D174D' },
  Customer: { bg: '#E0F2FE', text: '#0C4A6E' },
};

// onStatus (optional): called with each status line ({ id, text, state: 'start' | 'done', ms }) while NavAI works. With it the
// request asks for the NDJSON stream; a server that answers with plain JSON (old connector, streaming off) works as before.
// Suggested next questions from the connector: [{ label, q }] (label shown, q sent), or plain strings from an older connector.
export function normFollowUps(list) {
  if (!Array.isArray(list)) return null;
  const out = list.map(x => (typeof x === 'string' ? { label: x, q: x } : x && typeof x.q === 'string' ? { label: String(x.label || x.q), q: x.q } : null)).filter(x => x && x.q.trim()).slice(0, 3);
  return out.length ? out : null;
}
export const recentFollowUpsOf = msgs => {
  const last = [...(msgs || [])].reverse().find(m => m.role === 'assistant');
  return (last?.followUps || []).map(f => (typeof f === 'string' ? f : f?.q)).filter(Boolean).slice(0, 6);
};

export async function sendMessage(conversationMessages, callerToken, onStatus) {
  // Only the message being sent carries file contents (m.attachments, in memory for this request). Saved chats keep
  // just the file names (m.files), so a follow-up needs the file attached again.
  const hasFiles = conversationMessages.some(m => m.attachments?.length);
  trackEvent('action', 'navai_query', { meta: { hasFiles } });
  let res;
  try {
    res = await fetch('/api/pulse', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        callerToken,
        ...(onStatus ? { stream: true } : {}),
        // the last answer's suggested questions: NavAI never suggests the same one twice in a row
        ...(recentFollowUpsOf(conversationMessages).length ? { recentFollowUps: recentFollowUpsOf(conversationMessages) } : {}),
        messages: conversationMessages
          .filter(m => m.text && m.text.trim())
          .map(m => ({
            role: m.role,
            content: m.text,
            ...(m.attachments?.length ? { attachments: m.attachments } : {}),
          })),
      }),
    });
  } catch {
    throw new Error(sendFailureMessage(0, '', hasFiles));
  }

  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(sendFailureMessage(res.status, err.error, hasFiles));
  }

  const data = /application\/x-ndjson/.test(res.headers.get('content-type') || '') && res.body
    ? await readStream(res, onStatus, hasFiles)
    : await res.json();
  return {
    id: 'r' + Date.now(),
    role: 'assistant',
    text: data.text || 'No response received.',
    sql: data.sql || null,
    model: data.model || null,
    tableKeys: Array.isArray(data.tableKeys) ? data.tableKeys : null,
    followUps: normFollowUps(data.followUps), // suggested next questions (chips): [{ label, q }]
    files: Array.isArray(data.files) && data.files.length ? data.files : null, // made by a tool (the Excel of the liquidation analysis); not saved in history
    chart: data.chart && data.chart.type === 'line' && Array.isArray(data.chart.x) ? data.chart : null, // trend chart (connector NAVAI_CHARTS=1)
  };
}

// One plain sentence per cause (never the bare "Chat failed"). Server messages that already explain themselves
// (login, access, billing, "I ran N data requests...") are kept as they are.
export function sendFailureMessage(status, serverMsg = '', hasFiles = false) {
  if (status === 0) return 'Network problem, try again.';
  if (status === 413) return hasFiles ? 'Photo too large, try a screenshot.' : 'This message is too large. Shorten it and try again.';
  if (status === 408 || status === 504) return 'NavAI took too long, try again.';
  if (status === 401 || status === 403 || status === 429 || status === 503) return serverMsg || `Server error ${status}`;
  if (status === 400 && hasFiles && !serverMsg) return "Couldn't read this image or file. Try a screenshot.";
  if (/^chat failed/i.test(serverMsg || '') || (!serverMsg && status >= 500)) {
    return hasFiles ? "NavAI couldn't answer with this file. Try again, or try a screenshot." : "NavAI couldn't answer this time. Try again.";
  }
  return serverMsg || `Server error ${status}`;
}

// The NDJSON reply: status lines go to onStatus, pings are ignored, the one "answer" line is the result, an "error" line throws.
export async function readStream(res, onStatus, hasFiles = false) {
  const reader = res.body.getReader();
  const dec = new TextDecoder();
  let buf = '';
  let answer = null;
  const handle = line => {
    if (!line.trim()) return;
    let ev;
    try { ev = JSON.parse(line); } catch { return; }
    if (ev.type === 'status') { if (onStatus) onStatus(ev); }
    else if (ev.type === 'answer') answer = ev;
    else if (ev.type === 'error') throw new Error(sendFailureMessage(ev.status || 500, ev.error, hasFiles));
  };
  for (;;) {
    let chunk;
    try { chunk = await reader.read(); } catch { throw new Error(sendFailureMessage(0, '', hasFiles)); }
    if (chunk.done) break;
    buf += dec.decode(chunk.value, { stream: true });
    let i;
    while ((i = buf.indexOf('\n')) >= 0) { handle(buf.slice(0, i)); buf = buf.slice(i + 1); }
  }
  handle(buf);
  if (!answer) throw new Error(sendFailureMessage(502, '', hasFiles));
  return answer;
}

// 👍 / 👎 on one answer → api/pulse.js (action 'feedback') → the connector's /feedback log. Resolves true when saved.
export async function sendRating({ rating, question, answer, callerToken, path = 'ask', fetchImpl = fetch }) {
  if (!callerToken || (rating !== 'up' && rating !== 'down') || !String(question || '').trim()) return false;
  try {
    const res = await fetchImpl('/api/pulse', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'feedback', callerToken, rating, question: String(question).slice(0, 500), answer: String(answer || '').slice(0, 4000), path }),
    });
    return !!res.ok;
  } catch {
    return false;
  }
}
