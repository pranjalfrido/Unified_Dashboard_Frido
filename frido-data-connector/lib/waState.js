// Per-number state for NavAI on WhatsApp (v1, in memory on the connector instance):
//   - seen(id)        a message id already handled (Meta retries a webhook it thinks failed) → ignore it; kept 24 h, 5,000 ids;
//   - take(phone)     rate limit: 30 questions per rolling hour per number (WA_RATE_PER_HOUR);
//   - history(phone)  the number's own chat (last 12 turns, cleared after 60 min idle or "reset"), so follow-ups work;
//   - serial(phone,f) one question at a time per number, in arrival order (a follow-up waits for the answer it follows).
// In memory means: a new instance starts with no context and no duplicate list. The canary runs one warm instance
// (deploy notes in docs/NAVAI_WHATSAPP.md); a shared store is a later step if WhatsApp moves to several instances.

export function createStore({ now = () => Date.now(), perHour = 30, historyTurns = 12, idleMs = 60 * 60 * 1000, seenTtlMs = 24 * 3600 * 1000, seenMax = 5000 } = {}) {
  const seenIds = new Map();
  const hits = new Map();
  const chats = new Map();
  const chains = new Map();
  const known = new Set(); const knownMax = 50000;
  return {
    seen(id) {
      if (!id) return false;
      const t = now();
      if (seenIds.has(id) && t - seenIds.get(id) < seenTtlMs) return true;
      seenIds.set(id, t);
      if (seenIds.size > seenMax) for (const [k, v] of seenIds) { if (seenIds.size <= seenMax && t - v < seenTtlMs) break; seenIds.delete(k); }
      return false;
    },
    take(phone) {
      const t = now();
      const list = (hits.get(phone) || []).filter(x => t - x < 3600 * 1000);
      if (list.length >= perHour) { hits.set(phone, list); return { ok: false, retryMin: Math.max(1, Math.ceil((list[0] + 3600 * 1000 - t) / 60000)) }; }
      list.push(t); hits.set(phone, list);
      return { ok: true, left: perHour - list.length };
    },
    history(phone) {
      const c = chats.get(phone);
      if (!c || now() - c.at > idleMs) { chats.delete(phone); return []; }
      return c.messages.slice();
    },
    push(phone, ...messages) {
      const c = chats.get(phone);
      const prev = c && now() - c.at <= idleMs ? c.messages : [];
      chats.set(phone, { at: now(), messages: [...prev, ...messages].slice(-historyTurns * 2) });
    },
    reset(phone) { chats.delete(phone); },
    // onboarding (lib/waOnboard.js, NAVAI_ONBOARD=1 only): true the first time this instance sees a number, then false
    firstContact(phone) {
      if (!phone || known.has(phone)) return false;
      known.add(phone);
      if (known.size > knownMax) known.delete(known.values().next().value);
      return true;
    },
    serial(phone, fn) {
      const prev = chains.get(phone) || Promise.resolve();
      const next = prev.then(fn, fn);
      const tail = next.catch(() => {});
      chains.set(phone, tail);
      tail.then(() => { if (chains.get(phone) === tail) chains.delete(phone); });
      return next;
    },
  };
}
