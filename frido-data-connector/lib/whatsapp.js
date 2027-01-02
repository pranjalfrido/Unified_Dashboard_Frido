// NavAI on WhatsApp (Meta WhatsApp Cloud API), v1. Same answers as NavAI in the dashboard: every question goes through the
// connector's own /chat pipeline in-process (server.js handleChat: P&L lane, fast lane, intent parse, metric registry, tools,
// number checks), as the person the phone number belongs to, with that person's dashboard page access. Only the layout of
// the reply changes (lib/waFormat.js). No separate model, prompt or data.
//
//   GET  /whatsapp/webhook   Meta's verify call: hub.verify_token must equal WA_VERIFY_TOKEN → echo hub.challenge.
//   POST /whatsapp/webhook   X-Hub-Signature-256 checked against WA_APP_SECRET over the raw body; 200 at once, then the
//                            messages are handled in the background (duplicates by message id and status callbacks ignored).
//
// Secrets (Secret Manager, mounted as env vars by the deploy; never logged): WA_ACCESS_TOKEN, WA_APP_SECRET,
// WA_VERIFY_TOKEN, WA_PHONE_NUMBER_ID. Optional: WA_GRAPH_VERSION (default v21.0), WA_RATE_PER_HOUR (30),
// WA_CHECKING_MS (1200: "⏳ Checking…" goes out when the answer is not ready by then), NAVIGATOR_URL (deep links).
// Logs: masked number, question, timing, lane, status — never the answer text or any token.
import { ratingOf, feedbackEntry } from './feedback.js';
import { createHmac, timingSafeEqual } from 'crypto';
import { toWhatsApp, menuMessage, QUICK, fullMessages, moreMessage, bigTable, bigSummary } from './waFormat.js';
import { hotfixOn } from './hotfix.js';
import { onboardOn, welcomeText, noQuestion, withTip } from './waOnboard.js';
import { labelsOn, LABEL_LINE } from './answerLabel.js';
import { auditOn, auditEntry } from './auditLog.js';
import { toE164, maskPhone, personFrom, asksPnl, hasPnl, NOT_AUTHORISED, NO_PNL } from './waAccess.js';
import { createStore } from './waState.js';
import { nextLine, pickFollowUp } from './conversation.js';
import { excelOn, EXCEL_RE, workbookFromMarkdown, EXCEL_LINK_REPLY, EXCEL_NO_TABLE } from './excelLink.js';

export const CHECKING = '⏳ Checking…';
export const NON_TEXT = 'Please send your question as text.';
export const FEEDBACK_DOWN = 'Thanks — this answer is flagged for review.';
export const FAILED = "NavAI couldn't answer that right now. Please try again in a minute.";
export const LOOKUP_DOWN = "NavAI can't check your access right now. Please try again in a few minutes.";
export const RESET_DONE = 'Started a new chat. Ask your question.';
const GREETING = /^\s*(?:hi+|hello|hey|menu|help|start|options|\/start)\s*[!.]*\s*$/i;
const RESET = /^\s*(?:reset|new chat|new|clear|start over)\s*[!.]*\s*$/i;
// layout replies about the LAST answer (no new question): "more" = the next rows of its capped list, "full" / "details" = the
// whole answer uncut (≤ 4 messages), "excel" = the page link (no attachments in v1)
const LAYOUT = /^\s*(?:show\s+|send\s+)?(more|full|details|excel)(?:\s+(?:table|list|rows|details|file|sheet))?\s*(?:please|pls)?\s*[!.?]*\s*$/i;
export const NOTHING_YET = 'Ask a question first — then reply "more", "full" or "excel" for that answer.';
export const EXCEL_REPLY = link => `Excel isn't sent on WhatsApp yet. Open the full table in Navigator (download from the page): ${link}`;
const STALE_MS = 15 * 60 * 1000;   // a message older than this (Meta re-delivering after downtime) is not answered
const MAX_BODY = 1024 * 1024;

const same = (a, b) => {
  const x = Buffer.from(String(a || '')), y = Buffer.from(String(b || ''));
  return x.length > 0 && x.length === y.length && timingSafeEqual(x, y);
};
export function signatureOk(raw, header, appSecret) {
  if (!appSecret || !header || !/^sha256=[0-9a-f]{64}$/i.test(header)) return false;
  const want = `sha256=${createHmac('sha256', appSecret).update(raw).digest('hex')}`;
  return same(want, header.toLowerCase());
}
function readRaw(req) {
  return new Promise((resolve) => {
    const chunks = []; let n = 0; let over = false;
    req.on('data', c => { n += c.length; if (n > MAX_BODY) over = true; else chunks.push(c); });
    req.on('end', () => resolve(over ? null : Buffer.concat(chunks)));
    req.on('error', () => resolve(null));
  });
}

// Reply buttons were sent with answers on 00158 (Batch B). Answers are plain text now (hotfix 24 Dec 2026), but a tap on a
// button still in someone's chat ("fu:" + the question) is still read as typing that question.
export const FU_PREFIX = 'fu:';

// One inbound message → { id, from, text, kind } or null (status callbacks, other phone numbers).
export function inboundMessages(payload, phoneNumberId) {
  const out = [];
  for (const e of payload?.entry || []) for (const ch of e?.changes || []) {
    const v = ch?.value || {};
    if (ch?.field && ch.field !== 'messages') continue;
    if (phoneNumberId && v.metadata?.phone_number_id && String(v.metadata.phone_number_id).trim() !== String(phoneNumberId).trim()) continue;
    for (const m of v.messages || []) {
      let text = null, kind = m.type;
      if (m.type === 'text') text = m.text?.body ?? null;
      else if (m.type === 'interactive') { const id = m.interactive?.list_reply?.id || m.interactive?.button_reply?.id; if (String(id || '').startsWith(FU_PREFIX)) { out.push({ id: m.id, from: m.from, ts: Number(m.timestamp) * 1000 || null, text: String(id).slice(FU_PREFIX.length, 2000), kind: 'followup' }); continue; } text = QUICK[id]?.question || m.interactive?.list_reply?.title || m.interactive?.button_reply?.title || null; kind = QUICK[id] ? `quick:${id}` : 'interactive'; }
      else if (m.type === 'reaction') { out.push({ id: m.id, from: m.from, ts: Number(m.timestamp) * 1000 || null, text: null, kind: 'reaction', reaction: { to: m.reaction?.message_id || null, emoji: m.reaction?.emoji || '' } }); continue; }
      else if (m.type === 'button') { const p = m.button?.payload; text = QUICK[p]?.question || m.button?.text || null; kind = QUICK[p] ? `quick:${p}` : 'button'; }
      out.push({ id: m.id, from: m.from, ts: Number(m.timestamp) * 1000 || null, text: text == null ? null : String(text).slice(0, 2000), kind });
    }
  }
  return out;
}

// Meta Graph API client. fetchImpl is injected in tests; the token is only ever put in the Authorization header.
export function metaClient({ env = process.env, fetchImpl = globalThis.fetch } = {}) {
  const ver = env.WA_GRAPH_VERSION || 'v21.0';
  const send = async (to, message) => {
    if (!env.WA_ACCESS_TOKEN || !env.WA_PHONE_NUMBER_ID) return { ok: false, status: 0, error: 'not_configured' };
    try {
      const r = await fetchImpl(`https://graph.facebook.com/${ver}/${encodeURIComponent(env.WA_PHONE_NUMBER_ID)}/messages`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${env.WA_ACCESS_TOKEN}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ messaging_product: 'whatsapp', recipient_type: 'individual', to, ...message }),
        signal: AbortSignal.timeout(15000),
      });
      // the sent message's id (wamid): a reaction to it later names it (analyst framework D5, feedback)
      if (r.ok) { let id = null; try { id = (await r.json())?.messages?.[0]?.id ?? null; } catch { /* no body */ } return { ok: true, status: r.status, ...(id ? { id } : {}) }; }
      let code = null; try { code = (await r.json())?.error?.code ?? null; } catch { /* body not needed */ }
      return { ok: false, status: r.status, code };
    } catch (e) { return { ok: false, status: 0, error: String(e?.name || 'error') }; }
  };
  return {
    text: (to, body) => send(to, { type: 'text', text: { body, preview_url: false } }),
    interactive: (to, interactive) => send(to, { type: 'interactive', interactive }),
  };
}

// WA_* settings (and the link base) with surrounding whitespace removed: a secret saved with a trailing newline or space
// would otherwise fail every comparison (phone number id, verify token, app secret) without a sign. Other keys untouched.
export function waConfig(env = process.env) {
  const out = { ...env };
  for (const k of Object.keys(env)) if (/^WA_/.test(k) || k === 'NAVIGATOR_URL' || k === 'DASHBOARD_URL') out[k] = typeof env[k] === 'string' ? env[k].trim() : env[k];
  return out;
}
const last4 = s => { const d = String(s || '').replace(/\D/g, ''); return d ? `…${d.slice(-4)}` : '…none'; };
const errCode = e => String(e?.code || e?.name || 'error').replace(/[^\w.-]/g, '').slice(0, 40) || 'error';
const PERSON_REASON = { unknown: 'unknown_number' }; // personFrom reasons: unknown / disabled / inactive_user / no_navai

// deps: { env, lookup(e164) → row, answer({ user, access, messages }) → { text, fast, model, error }, meta, store, log, now }
export function createWhatsApp(deps = {}) {
  const env = waConfig(deps.env || process.env);
  const store = deps.store || createStore({ perHour: Number(env.WA_RATE_PER_HOUR) || 30, now: deps.now });
  const meta = deps.meta || metaClient({ env });
  const log = deps.log || (() => {});
  const now = deps.now || (() => Date.now());
  const baseUrl = env.NAVIGATOR_URL || env.DASHBOARD_URL || 'https://frido-navigator.vercel.app';
  const checkingMs = Number(env.WA_CHECKING_MS) || 1200;
  const waNext = env.NAVAI_WA_NEXT === '1';
  const onboard = onboardOn(env);
  const labels = labelsOn(env);
  const lastAns = new Map();   // number → { markdown, rest, link, q } of its last answer (for more / full / excel)
  const sentAns = new Map();   // sent message id (wamid) → { q, markdown, lane, ms }: what a 👍 / 👎 reaction refers to

  // m has already passed triage (below): known number, enabled user with NavAI access → who.
  // hotfix 2 Jan 2027 (NAVAI_HOTFIX_LISTS=1): a table over 25 rows or 6 columns → a short summary (headline, top 5 rows, the
  // insight and action lines) + a 24 h Excel link to every row (the same signed links as "excel"; access checked on download).
  // No link store / NAVAI_PUBLIC_URL → the summary points at the Navigator page instead. The dashboard keeps the full table.
  async function bigReply({ md, full, file, q, e164, email, who }) {
    const pub = String(env.NAVAI_PUBLIC_URL || '').replace(/\/$/, '');
    const big = bigTable(md) || bigTable(full);
    let line = 'All rows: open the Navigator page below (download from there).';
    if (deps.links && pub) {
      const f = file || await workbookFromMarkdown(full || md, { title: q || 'NavAI answer' }).catch(() => null);
      if (f) { const ln = deps.links.put({ owner: e164, email, access: who.access, file: f }); const rows = f.rows || big?.rows; line = `Excel with ${rows ? `all ${rows} rows` : 'every row'} — valid 24 hours, only for you:\n${pub}/x/${ln.token}`; }
    }
    return bigSummary(md, { baseUrl, question: q, fileLine: line }).text;
  }

  async function handleOne(m, e164, who) {
    const t0 = now();
    const masked = maskPhone(e164 || m.from);
    const L = extra => log({ user: extra.email || 'whatsapp', role: 'whatsapp', target: 'whatsapp', allowed: !!extra.allowed, phone: masked, kind: m.kind, ms: now() - t0, ...extra });
    const email = who.user.email;
    // 👍 / 👎 reaction on an answer → one navai_feedback line (lib/feedback.js); 👎 gets a one-line acknowledgement, 👍 nothing.
    // The answer = the one the reaction names (its wamid), else the number's last answer.
    if (m.kind === 'reaction') {
      const rating = ratingOf(m.reaction?.emoji);
      if (!rating) return L({ email, allowed: true, status: 'reaction_ignored' });
      const ans = (m.reaction?.to && sentAns.get(m.reaction.to)) || lastAns.get(e164) || null;
      const entry = feedbackEntry({ rating, question: ans?.q || '', answer: ans?.markdown || '', channel: 'whatsapp', role: who.user?.role || null, path: ans?.lane || null, ms: ans?.ms });
      if (entry && ans) log(entry);
      if (rating === 'down') await meta.text(m.from, FEEDBACK_DOWN);
      return L({ email, allowed: true, status: ans ? `feedback_${rating}` : 'feedback_no_answer' });
    }
    if (m.text == null || !String(m.text).trim()) { await meta.text(m.from, NON_TEXT); return L({ email, allowed: true, status: 'non_text' }); }
    let q = String(m.text).trim();
    if (RESET.test(q)) { store.reset(e164); await meta.text(m.from, RESET_DONE); return L({ email, allowed: true, status: 'reset' }); }
    // onboarding (NAVAI_ONBOARD=1 only, lib/waOnboard.js): "help" / "hi" / "menu", or a first message with no question in it,
    // get the welcome + 5 examples from the person's own tabs instead of the quick-question menu. A first message that IS a
    // question is answered first; the answer ends with one line "Tip: type help for examples". Off: unchanged.
    let tipAfter = false;
    if (onboard) {
      const first = store.firstContact(e164);
      if (GREETING.test(q) || (first && noQuestion(q))) { await meta.text(m.from, welcomeText({ name: who.user?.name, access: who.access, first })); return L({ email, allowed: true, status: first ? 'welcome' : 'help' }); }
      tipAfter = first;
    }
    if (GREETING.test(q)) { await meta.interactive(m.from, menuMessage({ pnl: hasPnl(who.access) })); return L({ email, allowed: true, status: 'menu' }); }
    // Excel (#31, NAVAI_EXCEL=1 only, lib/excelLink.js): "excel" / "excel bhejo" / "download" → a 24 h signed link to an .xlsx of
    // the last answer's tables (deps.links + NAVAI_PUBLIC_URL); without them the old "open the page" reply
    if (excelOn(env) && EXCEL_RE.test(q)) {
      const last = lastAns.get(e164);
      if (!last) { await meta.text(m.from, NOTHING_YET); return L({ email, allowed: true, status: 'layout_nothing' }); }
      const pub = String(env.NAVAI_PUBLIC_URL || '').replace(/\/$/, '');
      if (!deps.links || !pub) { await meta.text(m.from, EXCEL_REPLY(last.link)); return L({ email, allowed: true, status: 'layout_excel' }); }
      const file = last.file || await workbookFromMarkdown(last.markdown, { title: last.q || 'NavAI answer' }).catch(() => null);
      if (!file) { await meta.text(m.from, EXCEL_NO_TABLE); return L({ email, allowed: true, status: 'excel_no_table' }); }
      const ln = deps.links.put({ owner: e164, email, access: who.access, file });
      await meta.text(m.from, EXCEL_LINK_REPLY(`${pub}/x/${ln.token}`, file.rows));
      return L({ email, allowed: true, status: 'excel_link', link: ln.id });
    }
    const lay = LAYOUT.exec(q);
    // "more" after a list sent in full (explicit count, no rows held back): the next page comes from the list lane (server.js list
    // follow-up), so it goes on as a question (31 Dec 2026)
    const listMore = lay && lay[1].toLowerCase() === 'more' && lastAns.get(e164)?.listMore && !lastAns.get(e164)?.rest?.length;
    if (lay && !listMore) {
      const c = lay[1].toLowerCase(), last = lastAns.get(e164);
      if (!last) { await meta.text(m.from, NOTHING_YET); return L({ email, allowed: true, status: 'layout_nothing' }); }
      if (c === 'more') { const mm = moreMessage(last.rest, last.link); last.rest = mm.rest; await meta.text(m.from, mm.text); }
      else if (c === 'excel') await meta.text(m.from, EXCEL_REPLY(last.link));
      else if (hotfixOn(env) && bigTable(last.markdown)) await meta.text(m.from, await bigReply({ md: last.markdown, full: last.markdown, file: last.file, q: last.q, e164, email, who }));
      else for (const part of fullMessages(last.markdown, { baseUrl, question: last.q })) await meta.text(m.from, part);
      return L({ email, allowed: true, status: `layout_${c}` });
    }
    const rate = store.take(e164);
    if (!rate.ok) { await meta.text(m.from, `You've reached ${deps.rateLimitText || Number(env.WA_RATE_PER_HOUR) || 30} questions this hour. Try again in ${rate.retryMin} min.`); return L({ email, allowed: true, status: 'rate_limited', question: q.slice(0, 300) }); }
    // suggested next steps (NAVAI_WA_NEXT=1 only; off by default): "1" / "2" or the suggestion's words ask its question —
    // never right after a clarification, where "2" is the pick (lib/conversation.js resolveClarifyReply)
    const lastFu = lastAns.get(e164);
    if (waNext && lastFu?.followUps?.length && !/which one/i.test(lastFu.markdown || '')) q = pickFollowUp(q, lastFu.followUps) || q;
    const prior = store.history(e164);
    const priorUser = prior.filter(x => x.role === 'user').map(x => x.content);
    // the refused question is kept in the chat, so a short follow-up ("and last month?") is refused the same way (permission audit 26 Dec 2026)
    if (!hasPnl(who.access) && asksPnl(q, priorUser)) {
      await meta.text(m.from, NO_PNL); store.push(e164, { role: 'user', content: q }, { role: 'assistant', content: NO_PNL });
      // this refusal never reaches /chat, so its audit line is written here (NAVAI_AUDIT=1 only, lib/auditLog.js)
      if (auditOn(env) || auditOn()) log(auditEntry({ email, role: who.user?.role || null, channel: 'whatsapp', mode: 'wa_no_pnl', areas: ['pnl'], status: 200, denied: true, ms: now() - t0 }));
      return L({ email, allowed: false, status: 'no_pnl', question: q.slice(0, 300) });
    }
    // "⏳ Checking…" only when the answer is not back quickly (the fast lane and the P&L lane answer within it)
    let checkingSent = false;
    const timer = setTimeout(() => { checkingSent = true; meta.text(m.from, CHECKING).catch(() => {}); }, checkingMs);
    let r;
    try { r = await deps.answer({ user: who.user, access: who.access, messages: [...prior, { role: 'user', content: q }], recentFollowUps: (lastFu?.followUps || []).map(f => f.q) }); } catch { r = { error: 'exception' }; }
    clearTimeout(timer);
    const lane = r?.fast ? (r.model ? 'fast_lane_router' : 'lane') : r?.error ? 'error' : 'agent';
    if (!r?.text) { await meta.text(m.from, r?.error && /budget|limit/i.test(String(r.error)) ? String(r.error).slice(0, 300) : FAILED); return L({ email, allowed: true, status: 'failed', lane, next: fus.length || undefined, question: q.slice(0, 300), checking: checkingSent }); }
    // an answer with a WhatsApp short form (waText: order / AWB card sections 1–4, purchase-cost summary) sends that; "details" sends r.text
    const wa = toWhatsApp(r.waText || r.text, { baseUrl, question: q, detailsHint: !!r.waText });
    // an explicit count ("top 20", "all 20", "full list") on a list lane: every row, split into 2–3 messages, never "reply more"
    // hotfix (NAVAI_HOTFIX_LISTS=1): a big table → summary + Excel link (bigReply); a list of ≤ 25 rows and ≤ 6 columns that the
    // short form would cap at 5 rows → every row, split into 2–3 messages (no "reply more")
    const hf = hotfixOn(env), big = hf && !!bigTable(r.waText || r.text);
    if (r.waAll || big || (hf && wa.more.length > 0)) {
      const parts = big ? [await bigReply({ md: r.waText || r.text, full: r.text, file: r.files?.[0], q, e164, email, who })] : fullMessages(r.waText || r.text, { baseUrl, question: q });
      lastAns.set(e164, { markdown: r.text, rest: [], link: wa.link, q, followUps: [], listMore: !!r.waAll || !hf, lane, ms: now() - t0, ...(r.files?.[0] ? { file: r.files[0] } : {}) });
      let ok = true, chars = 0;
      for (const part of parts) { const sent = await meta.text(m.from, part); ok = ok && !!sent?.ok; chars += part.length; if (sent?.id) sentAns.set(sent.id, { q, markdown: r.text, lane, ms: now() - t0 }); }
      store.push(e164, { role: 'user', content: q }, { role: 'assistant', content: r.text });
      return L({ email, allowed: true, status: ok ? 'answered' : 'send_failed', lane, question: q.slice(0, 300), checking: checkingSent, chars, table: true, parts: parts.length, ...(big ? { big: true } : {}) });
    }
    // the answer's label line (NAVAI_LABELS=1 only, lib/answerLabel.js) is kept in the short form, just before the Navigator link
    if (labels) { const lab = LABEL_LINE.exec(r.waText || r.text)?.[0]; if (lab && !wa.text.includes(lab)) wa.text = /\n\nView in Navigator: /.test(wa.text) ? wa.text.replace(/\n\nView in Navigator: /, `\n\n${lab}\n\nView in Navigator: `) : `${wa.text}\n\n${lab}`; }
    // every answer is plain, full-width text (hotfix 24 Dec 2026): interactive reply buttons squeezed tables into a narrow
    // bubble, so no buttons, no separate "Ask next:" message and no suggested follow-ups on WhatsApp
    // NAVAI_WA_NEXT=1: at most 2 clearly useful next steps as ONE short italic line at the end ("_Next: why CM2 fell · vs last month_")
    const fus = waNext && Array.isArray(r.followUps) ? r.followUps.filter(f => f && f.q && f.label).slice(0, 2) : [];
    lastAns.set(e164, { markdown: r.text, rest: wa.more, link: wa.link, q, followUps: fus, ...(r.files?.[0] ? { file: r.files[0] } : {}) });
    if (lastAns.size > 2000) lastAns.delete(lastAns.keys().next().value);
    const body = fus.length ? `${wa.text}\n\n${nextLine(fus)}` : wa.text;
    const sent = await meta.text(m.from, tipAfter ? withTip(body) : body);
    if (sent?.id) { sentAns.set(sent.id, { q, markdown: r.text, lane, ms: now() - t0 }); if (sentAns.size > 4000) sentAns.delete(sentAns.keys().next().value); }
    { const la = lastAns.get(e164); if (la) { la.lane = lane; la.ms = now() - t0; } }
    store.push(e164, { role: 'user', content: q }, { role: 'assistant', content: r.text });
    return L({ email, allowed: true, status: sent.ok ? 'answered' : 'send_failed', send_status: sent.ok ? undefined : sent.status, lane, next: fus.length || undefined, question: q.slice(0, 300), checking: checkingSent, chars: wa.text.length, table: wa.hadTable });
  }

  // One log line per webhook POST (target "wa_webhook"): a reason code and counts only — no message text, no phone digits
  // (the business phone-number id shows its last 4 only on a mismatch), no tokens.
  const webhookLog = (status, extra = {}) => log({ user: 'whatsapp', role: 'whatsapp', target: 'wa_webhook', allowed: status === 'accepted', status,
    reason: status === 'accepted' ? 'accepted' : `wa_ignored: ${extra.detail || status}`, ...extra, detail: undefined });

  // Sort a verified payload: which messages are answered, and why every other part is not. Runs the number lookup, so the
  // POST's log line can say "unknown_number" / "disabled" / "lookup_error: <code>". Replies for refused numbers go out here.
  async function triage(payload) {
    let statuses = 0, otherField = 0; const otherIds = [];
    for (const e of payload?.entry || []) for (const ch of e?.changes || []) {
      const v = ch?.value || {};
      if (ch?.field && ch.field !== 'messages') { otherField++; continue; }
      statuses += (v.statuses || []).length;
      const pid = v.metadata?.phone_number_id;
      if (env.WA_PHONE_NUMBER_ID && pid && String(pid).trim() !== env.WA_PHONE_NUMBER_ID && (v.messages || []).length) otherIds.push(String(pid));
    }
    const msgs = inboundMessages(payload, env.WA_PHONE_NUMBER_ID);
    const accepted = [], ignored = [];
    for (const m of msgs) {
      if (!m.id || store.seen(m.id)) { ignored.push('duplicate'); continue; }
      if (m.ts && now() - m.ts > STALE_MS) { ignored.push('stale'); continue; }
      const e164 = toE164(m.from);
      if (!e164) { ignored.push('bad_number'); continue; }
      let row;
      try { row = await deps.lookup(e164); } catch (e) { ignored.push(`lookup_error: ${errCode(e)}`); await meta.text(m.from, LOOKUP_DOWN).catch(() => {}); continue; }
      const who = personFrom(row);
      if (!who.ok) { ignored.push(PERSON_REASON[who.reason] || who.reason); await meta.text(m.from, who.reply).catch(() => {}); continue; }
      accepted.push({ m, e164, who });
    }
    const counts = { messages: msgs.length, accepted: accepted.length, ignored: ignored.length ? ignored : undefined, statuses: statuses || undefined };
    if (accepted.length) webhookLog('accepted', counts);
    else if (ignored.length) { const code = ignored[0]; webhookLog(code.split(':')[0], { ...counts, detail: code }); }
    else if (otherIds.length) webhookLog('other_phone_id', { ...counts, detail: `other_phone_id (got ${last4(otherIds[0])} vs expected ${last4(env.WA_PHONE_NUMBER_ID)})` });
    else if (statuses) webhookLog('status_callback', counts);
    else if (otherField) webhookLog('other_field', counts);
    else webhookLog('no_messages', counts);
    return accepted;
  }

  // POST body already verified → triage, then answer each accepted message, one at a time per number. Returns when all are
  // done (tests await it).
  async function processPayload(payload) {
    const accepted = await triage(payload);
    await Promise.all(accepted.map(({ m, e164, who }) => store.serial(e164, () => handleOne(m, e164, who).catch(() => {}))));
    return accepted.length;
  }

  // HTTP entry. Returns { status, work } — work = the background promise (undefined when nothing is processed).
  async function handle(req, res) {
    const url = new URL(req.url, 'http://local');
    if (req.method === 'GET') {
      const mode = url.searchParams.get('hub.mode'), token = url.searchParams.get('hub.verify_token'), challenge = url.searchParams.get('hub.challenge') || '';
      if (mode === 'subscribe' && env.WA_VERIFY_TOKEN && same(token, env.WA_VERIFY_TOKEN) && /^[\w-]{1,200}$/.test(challenge)) {
        res.writeHead(200, { 'Content-Type': 'text/plain' }); res.end(challenge); return { status: 200 };
      }
      res.writeHead(403); res.end(); return { status: 403 };
    }
    if (req.method !== 'POST') { res.writeHead(405); res.end(); return { status: 405 }; }
    if (!env.WA_APP_SECRET) { webhookLog('disabled', { detail: 'disabled (WA_APP_SECRET not set)' }); res.writeHead(503); res.end(); return { status: 503 }; }
    const raw = await readRaw(req);
    if (!raw || !signatureOk(raw, req.headers['x-hub-signature-256'], env.WA_APP_SECRET)) {
      webhookLog(raw ? 'bad_signature' : 'body_too_large');
      res.writeHead(401); res.end(); return { status: 401 };
    }
    let payload = null;
    try { payload = JSON.parse(raw.toString('utf8')); } catch { /* acknowledged anyway: Meta would only retry it */ }
    res.writeHead(200, { 'Content-Type': 'text/plain' }); res.end('EVENT_RECEIVED');
    if (!payload) webhookLog('bad_json');
    const work = payload ? processPayload(payload).catch(e => { webhookLog('error', { detail: `error: ${errCode(e)}` }); return 0; }) : undefined;
    return { status: 200, work };
  }

  // Admin preview (POST /whatsapp/preview, server.js; never reached from Meta): what WhatsApp would send for { phone, text },
  // through the same triage → handleOne → /chat pipeline, with a capturing Meta client (nothing is sent) and its own chat
  // history per number (follow-ups work; real chats are untouched). Returns { ok, messages: [{ type, text }], answer, status }.
  let pv = null;
  async function preview({ phone, text } = {}) {
    const e164 = toE164(phone);
    if (!e164) return { ok: false, error: 'bad_phone' };
    if (!text || !String(text).trim()) return { ok: false, error: 'no_text' };
    const cur = { sent: [], answer: null, logs: [] };
    if (!pv) {
      const holder = { cur };
      pv = { holder, wa: createWhatsApp({
        ...deps, env: { ...env, WA_CHECKING_MS: '3600000', WA_PHONE_NUMBER_ID: env.WA_PHONE_NUMBER_ID || 'preview' },
        // admin preview / scorecard: WA_PREVIEW_PER_HOUR (default 2000; a nightly scorecard asks ≈ 940 questions)
        store: createStore({ perHour: Number(env.WA_PREVIEW_PER_HOUR) || 2000, now: deps.now }),
        rateLimitText: Number(env.WA_PREVIEW_PER_HOUR) || 2000,
        meta: {
          text: async (to, body) => { holder.cur.sent.push({ type: 'text', text: body }); return { ok: true, status: 200 }; },
          interactive: async (to, i) => { holder.cur.sent.push({ type: 'interactive', text: `${i?.body?.text || ''}\n[${i?.action?.button || 'list'}] ${(i?.action?.sections?.[0]?.rows || []).map(r => r.title).join(' | ')}`, interactive: i }); return { ok: true, status: 200 }; },
        },
        answer: async a => { const r = await deps.answer(a); holder.cur.answer = r; return r; },
        log: l => { holder.cur.logs.push(l); log({ ...l, target: l.target === 'wa_webhook' ? 'wa_preview' : l.target, preview: true }); },
      }) };
    }
    pv.holder.cur = cur;
    const t0 = now();
    const payload = { entry: [{ changes: [{ field: 'messages', value: { metadata: { phone_number_id: env.WA_PHONE_NUMBER_ID || 'preview' },
      messages: [{ from: e164.slice(1), id: `preview.${t0}.${Math.random().toString(36).slice(2, 8)}`, timestamp: String(Math.floor(t0 / 1000)), type: 'text', text: { body: String(text).slice(0, 2000) } }] } }] }] };
    await pv.wa.processPayload(payload);
    const hook = cur.logs.find(l => l.target === 'wa_webhook') || {};
    const last = cur.logs.filter(l => l.target === 'whatsapp').at(-1) || {};
    return { ok: true, status: last.status || hook.status || null, reason: hook.reason || null, lane: last.lane || null, ms: now() - t0,
      messages: cur.sent.map(x => ({ type: x.type, text: x.text, chars: x.text.length })), answer: cur.answer?.text ?? null,
      ...(cur.answer?.usage ? { usage: cur.answer.usage } : {}) };
  }

  return { handle, processPayload, store, preview };
}

// The /chat pipeline in-process: a minimal res that collects what handleChat writes (a non-streamed JSON body).
export function captureRes() {
  let status = 200, body = '';
  let done; const finished = new Promise(r => { done = r; });
  const res = {
    headersSent: false, writableEnded: false,
    setHeader() {}, getHeader() {}, flushHeaders() {}, on() {}, once() {},
    writeHead(s) { status = s; this.headersSent = true; return this; },
    write(c) { body += String(c); return true; },
    end(c) { if (c != null) body += String(c); this.writableEnded = true; done(); },
  };
  return { res, finished, result: () => { let j = null; try { j = JSON.parse(body); } catch { /* not JSON */ } return { status, json: j }; } };
}
