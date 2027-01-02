import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { CHANNEL_IDS } from './lib/channels.js';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import { z } from 'zod';
import http from 'http';
import { readFileSync } from 'fs';
import { fileURLToPath } from 'url';
import path from 'path';
import Anthropic from '@anthropic-ai/sdk';
import { runBigQuery } from './lib/bigquery.js';
import { runSupabase, queryRows, queryParams } from './lib/supabase.js';
import { lookupAnswer } from './lib/lookup/index.js';
import { detectLookup, optionPick, lookupFollowUp } from './lib/lookup/detect.js';
import { feedbackEntry } from './lib/feedback.js';
import { liveRunners as lookupRunners } from './lib/lookup/queries.js';
import { escalationOn, escalationAnswer, auditLine as escAudit, mayEscalate } from './lib/escalation/index.js';
import { detectEscalation, extractClues as escClues } from './lib/escalation/clues.js';
import { liveRunners as escalationRunners } from './lib/escalation/queries.js';
import { startTailRefresh } from './lib/lookup/anchors.js';
import { noteMissed } from './lib/missed.js';
import { runRepo } from './lib/repo.js';
import { isAllowed, blockReason } from './lib/safety.js';
import { log } from './lib/logger.js';
import { timingSafeEqual as cryptoTimingSafeEqual } from 'crypto';
import { validateRequest } from './lib/auth.js';
import { authorizeToolCall } from './lib/authz.js';
import { buildContent, checkAttachments, describeAttachments, FILE_SAFETY_PROMPT } from './lib/attachments.js';
import { checkSalesChannel } from './lib/pageAccess.js';
import { toolsFor, noSqlBlock } from './lib/onePerm.js';
import { stockFreshOn, staleStockBlock, staleStockText, indexFreshness } from './lib/stockFresh.js';
import { normaliseAccess, checkEndpoint, checkPnl, checkOos, checkCn, checkRawSql, checkInventoryCost, checkProductCost, checkPurchaseCost, redactPayload, mayReadAds } from './lib/pageAccess.js';
import { gateQuestion, accessNote } from './lib/permGate.js';
import { guardOn, detectInMessage, BYPASS_REPLY } from './lib/bypassGuard.js';
import { labelsOn, answerLabel, withLabel } from './lib/answerLabel.js';
import { auditOn, auditEntry } from './lib/auditLog.js';
import { areasFor } from './lib/permGate.js';
import { purchaseCostAnswer, wantsPurchaseCost, loadPurchaseData } from './lib/purchaseCost.js';
import { unitCostAnswer, wantsUnitCost, UNITS_SQL } from './lib/unitCost.js';
import { writeAuditLog } from './lib/audit.js';
import { checkBudget, trackUsage, sendLimitEmail, getStats, collectUsage } from './lib/costTracker.js';
import { formatTsv, unformattedNumbers, cogsSentence, canonicalRupees } from './lib/format.js';
import { runOosPage } from './lib/oosPage.js';
import { runPnlTool, TABS as PNL_TAB, getPnlSummary, cogsMonths } from './lib/pnlTool.js';
import { runCnTool } from './lib/cnTool.js';
import { runDashboardApi, ENDPOINTS as DASH_ENDPOINTS } from './lib/dashboardApi.js';
import { isBillingError, alertBilling, UNAVAILABLE_MESSAGE } from './lib/billingAlert.js';
import { normalizeSql, datesBlock, istDates, isProbeSql } from './lib/dates.js';
import { periodInfo, resolveDateRange, previousPeriod } from './lib/dateRange.js';
import { captureSalesDaily, periodCompare, planCompare, compareShareFix, perUnitWholeFix, categoryProductFix, weekendFix, categoryTotals, planCategory } from './lib/periodCompare.js';
import { enrichSkus, wrongNames } from './lib/skuMaster.js';
import { freshnessNote } from './lib/freshness.js';
import { loadCatalog, withPin, matchProducts, describeMatch, findProductText, isAcknowledgement, namesFacility, wantsSkuDetail, isShipmentMetricQuestion, cachedSkuNames } from './lib/productMatch.js';
import { detectMetric, computeProductMetric, liveDeps } from './lib/productMetric.js';
import { knownNumbers, unverified, underivable, connectorTotals, replaceTables, tsvToMarkdown, claimWholes, fixTableCells } from './lib/numberCheck.js';
import { completeDayCompare, compareNote, syncFix } from './lib/syncDay.js';
import { startReply, streamWanted, toolLabel, modelCall } from './lib/progress.js';
import { shadowDraft } from './lib/draftShadow.js';
import { budgetFrom, withDeadline, TIMED_OUT, partialAnswer } from './lib/budget.js';
import { costLimits, answerUsd, toInr, costStop, capNote, CAPPED_MAX_TOKENS, ensureAskDetails } from './lib/answerCost.js';
import { fixFormats, finishAnswer, quantityBackstop, QUANTITY_Q, CHANGE_Q, pnlFacts } from './lib/answerFix.js';
import { sqlGuard } from './lib/sqlGuard.js';
import { buildInventoryIndex, inventoryProductsTool, inventoryAnswer, isInventoryQuestion, mayBeInventoryChat, resolveInventoryAsk, inventoryFinal, hasSkuTable, isTransferQuestion, transferAnswer, stockCodeAnswer } from './lib/inventoryProducts.js';
import { getSnapshot } from './lib/snapshotLive.js';
import { maxAgeHours } from './lib/snapshot.js';
import { sanitizeAnswer, lengthLimit } from './lib/answerGuard.js';
import { ANSWER_RULES } from './lib/answerRules.js';
import { fillTotals, keyColumns } from './lib/tableHints.js';
import { chooseModel, OPUS, SONNET, allowsForcedTool } from './lib/modelChoice.js';
// The liquidation flow's small calls force a tool (tool_choice tool): they stay on Sonnet 4.6 whatever NAVAI_SONNET_MODEL says.
const FLOW_MODEL = 'claude-sonnet-4-6';
import { detectFlow, preflightDenial, planMarkdown, resultMarkdown, parseSettingChange, classifyFollowUp, answerQuestion, phoneHints, isLiquidationTopic, ASK_LINE, ACK_LINE } from './lib/liquidationFlow.js';
import { buildKnowledge, sectionsForTopics, TOPICS } from './lib/knowledgeSections.js';
import { knowledgeTopics, loadKnowledgeDescription, loadKnowledge, withNotebookPointer } from './lib/notebook.js';   // analyst's notebook: no-ops unless NAVAI_NOTEBOOK=1
import { continueReason, CONTINUE_NUDGE, PERMISSION_NUDGE } from './lib/promiseCheck.js';
import { laneQuestion, parseIntent, intentBlock, intentLog, headlineGuard, askedRe } from './lib/intent.js';
import { checkToolSource } from './lib/metricRegistry.js';
import { names as pnlNames, pnlLaneAnswer, pnlComparePrerun } from './lib/pnlLane.js';
import { lossListAnswer, wantsLossList } from './lib/lossList.js';
import { topListAnswer, wantsTopList } from './lib/topList.js';
import { listFollowUp } from './lib/listFollowUp.js';
import { hotfixOn, hotfixFollowUp, wantsChannelLane, channelPnlAnswer, roundedFigures } from './lib/hotfixLists.js';
import { listsOn } from './lib/listShared.js';
import { stripInternal } from './lib/internalText.js';
import { stripTechnical, setTechnicalColumns, COULDNT } from './lib/techText.js';
import { setSchemaRunner, refreshSchema, getSchema, fixColumns, fixFromError, columnsNote, describeRequest, describeText, technicalColumns, allowlistedTables } from './lib/sqlSchema.js';
import { whyEnabled, whyPrerun } from './lib/why/index.js';
import { agent2On } from './lib/agent2.js';
import { whyTotalsPlan } from './lib/agent2Why.js';
import { returnReasonNote } from './lib/agent2Returns.js';
import { headlineTotalFix, cogsRouteFor } from './lib/agent2Cogs.js';
import { fetchEndpoint, fetchStaticFile } from './lib/dashboardApi.js';
import { wantsAllocation, allocationAnswer, loadAllocFile } from './lib/salesAllocLane.js';
import { runInventoryCost } from './lib/inventoryCost.js';
import { getBQ, guardSql, typedParams } from './lib/bigquery.js';
import { startTiming } from './lib/timing.js';
import { tryFastLane, fastLaneOn, configureSalesGrid, salesGrid } from './lib/fastPath.js';
import { followUpMetricClash } from './lib/fastLane.js';
import { contextUserTexts } from './lib/chatContext.js';
import { revenueDefNote, revenueLabelFix, tidyAnswer, runNaCorrection, correctionFits } from './lib/agent2Answer.js';
import { agentFixesOn, newQuestionOnly, refusalCarry, shiftEmptyMonth, shiftNote, followUpNote, scrubInternal, allocationFollowUp, emptyMonthToDate, monthStartRewrites, monthStartNote, monthStartLead, monthStartAnswer } from './lib/agentFixes.js';
import { wantsProductSales, productSalesAnswer, productSetFor, PS_MAX_BYTES } from './lib/productSales.js';
import { wantsProductWindows, productWindowsAnswer, PW_MAX_BYTES } from './lib/productWindows.js';
import { understandOn, understandStep, withReadingLine } from './lib/understand/step.js';
import { laneText } from './lib/understand/laneText.js';
import { checkerOn, checkAnswer, correctionPrompt, finalizeAnswer, fixContradictions } from './lib/answerChecker.js';
import { ensureChangeLine } from './lib/changeLine.js';
import { analystDataOn, makeMoreProviders } from './lib/analyst/moreSeries.js';
import { rowsFor as pnlRowsFor, channelValues as pnlChannelValues } from './lib/pnlProduct.js';
import { understand } from './lib/understand/index.js';
import { remember, recall, explainText, EXPLAIN_LAST } from './lib/explain.js';
import { targetAnswer } from './lib/targets.js';
import { analystOn, analystTask, runAnalyst, strongAnalysis } from './lib/analyst/engine.js';
import { makeProviders, analystCap } from './lib/analyst/providers.js';
import { currentGrid } from './lib/salesGrid.js';
import { needsRomanRewrite, romanScript } from './lib/replyScript.js';
import { suggestFollowUps, assumptionLine, withAssumption, resolveClarifyReply, resolveAllFollowUp, pinIntent, clarifyFinish, sameClarify, clarifyOptions } from './lib/conversation.js';
import { isEmptyAnswer } from './lib/chatContext.js';
import { startSnapshotSchedule, setPayloadHook, setUnchangedHook, setBuiltHook } from './lib/snapshotLive.js';
import { prefetchOn, prefetchPlan, runPrefetch } from './lib/analyst/prefetch.js';
import { warmFromPayload, warmTabs, warmLikeForLike, touchWarm } from './lib/pnlCache.js';
import { runPnl } from './lib/pnlHeadless.js';
import { createWhatsApp, captureRes } from './lib/whatsapp.js';
import { lookupNumber, personFrom } from './lib/waAccess.js';
import { prefsOn, parsePrefs, describePrefs, createPrefsStore, PREFS_NOT_YET, prefsSaved } from './lib/prefs.js';
import { excelOn, EXCEL_RE, workbookFromMarkdown, linkSecret, createLinkStore, EXCEL_NO_TABLE, EXCEL_GONE, EXCEL_DENIED } from './lib/excelLink.js';
import { HAIKU } from './lib/router.js';
import { runInventoryOpportunity, defaultSettings, mergeSettings, flowMessageFromChat, parseHidden, settingsFromChat, planText, resultText, buildWorkbook, SALES_SQL } from './lib/inventoryOpportunity.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const readKnowledge = name => {
  try { return readFileSync(path.join(__dirname, 'knowledge', name), 'utf8'); } catch { return ''; }
};
// KNOWLEDGE_FILE (tests only) points at a candidate CLAUDE.md instead of knowledge/CLAUDE.md.
const CORE = process.env.KNOWLEDGE_FILE ? readFileSync(process.env.KNOWLEDGE_FILE, 'utf8') : readKnowledge('CLAUDE.md');
const KNOWLEDGE = [CORE, readKnowledge('PULSE_PLAYBOOK.md'), readKnowledge('PULSE_METRICS.md'), readKnowledge('ENDPOINT_MAP.md')].filter(Boolean).join('\n\n---\n\n');

const TOOL_DESCRIPTION = `Run a read-only command against Frido live data. Use for ANY Frido business question — stock, revenue, returns, logistics, courier, ads, or any metric.
- target=bigquery → SQL query against BigQuery tables
- target=supabase → SQL query against Supabase tables
- target=repo → cat/ls/head/grep to read dashboard formula code from GitHub`;

// /chat sends the knowledge in two cached blocks: the part every question needs, then the sections for the question's topics
// (lib/knowledgeSections.js). The dates block changes every minute, so it goes last and is not cached.
const KNOWLEDGE_FILES = { claude: CORE, map: readKnowledge('ENDPOINT_MAP.md'), playbook: readKnowledge('PULSE_PLAYBOOK.md'), metrics: readKnowledge('PULSE_METRICS.md') };
const KB_CACHE = process.env.NAVAI_CACHE_TTL === '5m' ? { type: 'ephemeral' } : { type: 'ephemeral', ttl: '1h' };
function buildSystemBlocks(userTexts) {
  const kb = withNotebookPointer(buildKnowledge(KNOWLEDGE_FILES, userTexts));
  const head = `The assistant's name is NavAI. Refer to yourself only as NavAI, never as Pulse or Frido Pulse.

You have access to the run_command tool which connects to Frido's live business data. NEVER answer business questions from memory — always use run_command to query live data first.

${kb.always}

${ANSWER_RULES}

${FILE_SAFETY_PROMPT}`;
  // Knowledge blocks: 1-hour cache (20 Dec 2026, D3). At ~10 questions a day the 5-minute cache had expired before the next
  // question in 38% of answers (first call re-wrote ~39k tokens). NAVAI_CACHE_TTL=5m restores the old behaviour.
  const cc = KB_CACHE;
  const blocks = [{ type: 'text', text: head, cache_control: cc }];
  if (kb.selected) blocks.push({ type: 'text', text: kb.selected, cache_control: cc });
  blocks.push({ type: 'text', text: datesBlock() });
  return { blocks, kb };
}
// The last message carries a cache mark too, so each step of the tool loop reads the earlier steps from the cache.
function withCache(msgs) {
  if (!msgs.length) return msgs;
  const last = msgs[msgs.length - 1];
  const content = typeof last.content === 'string' ? [{ type: 'text', text: last.content }] : [...last.content];
  if (!content.length) return msgs;
  content[content.length - 1] = { ...content[content.length - 1], cache_control: { type: 'ephemeral' } };
  return [...msgs.slice(0, -1), { ...last, content }];
}

function buildSystemPrompt() {
  return `${datesBlock()}

The assistant's name is NavAI. Refer to yourself only as NavAI, never as Pulse or Frido Pulse.

You have access to the run_command tool which connects to Frido's live business data. NEVER answer business questions from memory — always use run_command to query live data first.

${KNOWLEDGE}

${FILE_SAFETY_PROMPT}`;
}

// BigQuery with up to 2 automatic name fixes taken from the error itself (BigQuery's "Did you mean X?", or the one real column that
// matches once case and underscores are ignored; lib/sqlSchema.js fixFromError). Each fixed query passes the same safety check.
// → { result, sql, fixes }; throws the last error (err.lastSql = the last query tried).
async function runBigQueryFixed(sql) {
  let q = sql;
  const fixes = [];
  for (let attempt = 0; ; attempt++) {
    try { return { result: await runBigQuery(q), sql: q, fixes }; }
    catch (err) {
      const f = attempt < 2 ? fixFromError(q, err?.message, getSchema()) : null;
      if (!f || !isAllowed(f.sql, 'bigquery')) { if (err && typeof err === 'object') err.lastSql = q; throw err; }
      fixes.push({ from: f.from, to: f.to });
      q = f.sql;
    }
  }
}

// Single tool executor — used by both MCP and /chat.
// Returns { ok, text, denied?, skus?, note?, sql? }. `denied` = refused by the authorization or safety
// layer (not a query error); /chat counts these and tells the model not to retry.
async function executeTool(user, command, target, seen) {
  const start = Date.now();
  // A tool call with no command (seen 26 Nov 2026: crashed /chat with a 500 "Chat failed") goes back to the model as a normal error.
  if (typeof command !== 'string' || !command.trim()) return { ok: false, error: 'The tool call had no command. Send run_command with a command and a target.' };
  const sqlOk = checkRawSql(user);
  if (!sqlOk.ok) return sqlOk;
  // "DESCRIBE dataset.table": the table's real columns from the cached schema, no query (lib/sqlSchema.js, 31 Dec 2026)
  if (target === 'bigquery') {
    const ref = describeRequest(command);
    if (ref) { log({ user: user.email, role: user.role, target: 'bigquery_describe', table: ref.slice(0, 120), allowed: true }); return { ok: true, text: describeText(getSchema(), ref) }; }
  }
  // Force IST in any SQL the model wrote (CURRENT_DATE() -> CURRENT_DATE('Asia/Kolkata')).
  if (target === 'bigquery' || target === 'supabase') command = normalizeSql(command, target);
  // column names checked against the cached schema before the query runs (Sub_Category → SubCategory)
  let nameFixes = [];
  if (target === 'bigquery') { const fx = fixColumns(command, getSchema()); if (fx.fixes.length) { command = fx.sql; nameFixes = fx.fixes; } }
  if ((target === 'bigquery' || target === 'supabase') && isProbeSql(command)) {
    log({ user: user.email, role: user.role, target, command: command.slice(0, 200), allowed: false, reason: 'probe_query' });
    return { ok: false, denied: true, text: 'Not run: this query reads no table. The connection works and today\'s date is in the prompt — query the table you need, or answer from the data you already have.' };
  }

  const authzResult = authorizeToolCall(user, 'run_command', target);
  if (!authzResult.ok) {
    writeAuditLog({ user, tool: 'run_command', target, command, outcome: 'denied', denialReason: authzResult.message, latencyMs: Date.now() - start });
    log({ user: user.email, role: user.role, target, command, allowed: false, reason: authzResult.message, duration: Date.now() - start });
    return { ok: false, denied: true, text: authzResult.message };
  }

  if (!isAllowed(command, target)) {
    const reason = blockReason(command, target);
    writeAuditLog({ user, tool: 'run_command', target, command, outcome: 'denied', denialReason: reason, latencyMs: Date.now() - start });
    log({ user: user.email, role: user.role, target, command, allowed: false, reason, duration: Date.now() - start });
    return { ok: false, denied: true, text: `Not permitted: ${reason}` };
  }

  try {
    let result;
    if (target === 'bigquery') { const r = await runBigQueryFixed(command); result = r.result; command = r.sql; nameFixes = [...nameFixes, ...r.fixes]; }
    else if (target === 'supabase') result = await runSupabase(command);
    else result = await runRepo(command);

    let text = typeof result === 'string' ? result : JSON.stringify(result, null, 2);
    let skus = new Map();
    let note = null;
    if (target === 'bigquery' || target === 'supabase') {
      // SKU rows get Sub-category + Category from the SKU master; amounts and counts are formatted
      // in the Indian system here so the model copies them instead of converting units itself.
      ({ text, skus } = await enrichSkus(text));
      text = formatTsv(text, seen);
      if (target === 'bigquery') note = await freshnessNote(command);
    }
    if (nameFixes.length) text = `[Connector note, not for the answer: column names corrected to the table's real ones (${nameFixes.map(f => `${f.from} → ${f.to}`).join(', ')}); use these in later queries.]\n${text}`;
    const truncated = text.length > 50000;
    const output = truncated ? text.slice(0, 50000) + '\n\n[truncated: true]' : text;
    const latencyMs = Date.now() - start;

    writeAuditLog({ user, tool: 'run_command', target, command, outcome: 'ok', rowsReturned: text.split('\n').length, latencyMs });
    log({ user: user.email, role: user.role, target, command, allowed: true, resultSize: text.length, truncated, duration: latencyMs, ...(nameFixes.length ? { name_fixes: nameFixes.map(f => `${f.from}>${f.to}`).join(',') } : {}) });
    return { ok: true, text: output, skus, note, sql: command };
  } catch (err) {
    const reqId = Math.random().toString(36).slice(2, 10);
    const latencyMs = Date.now() - start;
    writeAuditLog({ user, tool: 'run_command', target, command, outcome: 'error', denialReason: err.message, latencyMs, reqId });
    log({ user: user.email, role: user.role, target, command, allowed: true, error: err.message, reqId, duration: latencyMs });
    // The model sees the real error and the table's real columns so it can fix the query; users never do (lib/techText.js).
    const cols = target === 'bigquery' ? columnsNote(err.lastSql || command, getSchema()) : '';
    const rule = target === 'bigquery' ? '\nFix the query (use the column names above) and run it again: at most 2 more tries for this question. If it still fails, answer from dashboard data (dashboard_api / the pages) or say "I couldn\'t get that right now". Never show SQL, column names or error text in the answer.' : '';
    return { ok: false, text: `Query failed (ref: ${reqId}): ${String(err.message).slice(0, 300)}${cols ? `\n${cols}` : ''}${rule}`, error: String(err.message).slice(0, 160) };
  }
}

// OOS loss as the Inventory Health "OOS loss" page computes it (its own SQL + maths, see lib/oosPage.js).
async function executeOos(user, args, seen) {
  const start = Date.now();
  const authz = authorizeToolCall(user, 'run_command', 'bigquery');
  if (!authz.ok) return { ok: false, denied: true, text: authz.message };
  const page = checkOos(user);
  if (!page.ok) return page;
  try {
    const { text } = await runOosPage({ limit: args?.limit, sku: args?.sku });
    const [head, ...rest] = text.split('\n');
    let body = rest.join('\n');
    let skus = new Map();
    if (body) {
      ({ text: body, skus } = await enrichSkus(body));
      body = formatTsv(body, seen);
    }
    const out = body ? `${head}\n${body}` : head;
    log({ user: user.email, role: user.role, target: 'oos_loss', command: JSON.stringify(args || {}), allowed: true, resultSize: out.length, duration: Date.now() - start });
    return { ok: true, text: out, skus, sql: 'oos_loss (Inventory Health > OOS loss page logic)' };
  } catch (err) {
    log({ user: user.email, role: user.role, target: 'oos_loss', allowed: true, error: err.message, duration: Date.now() - start });
    return { ok: false, text: `OOS page query failed: ${String(err.message).slice(0, 300)}`, error: String(err.message).slice(0, 160) };
  }
}

// Logistics -> Cost Analytics -> CN Received: totals of credit notes received vs invoice value (lib/cnTool.js). Read-only.
// find_product: the same shared matching step the connector runs on every question.
async function executeFindProduct(args) {
  const q = typeof args?.query === 'string' ? args.query.trim() : '';
  if (!q) return { ok: false, error: 'find_product needs a query: the product words or SKU code.' };
  try { return { ok: true, text: await findProductText(q) }; }
  catch (e) { return { ok: false, error: `Product matching is unavailable right now (${String(e.message).slice(0, 120)}).` }; }
}

// The product words in the latest question (or, for a follow-up like "and last month?", in the nearest earlier one) are matched
// in code, so the model never chooses a product set on its own. Returns '' when there is no product word or matching failed.
// Also calculates, in code, the numbers for "<product> inward/sales <period>" (lib/productMetric.js) when the user may see that page.
// Returns { block, computed } ('' / null when there is nothing to add).
// The per-SKU stock index: the snapshot's (fresh) or one built from the inv-data-7d file (kept 10 min).
let invIdxCache = { at: 0, idx: null };
async function inventoryIndex() {
  const snap = fastLaneOn() ? await getSnapshot() : null;
  if (snap?.inventory && (Date.now() - new Date(snap.inventory.asOf).getTime()) / 3600e3 <= maxAgeHours('inv-data-7d')) return snap.inventory;
  if (invIdxCache.idx && Date.now() - invIdxCache.at < 10 * 60 * 1000) return invIdxCache.idx;
  const idx = buildInventoryIndex((await fetchEndpoint('inv-data-7d', {})).data);
  invIdxCache = { at: Date.now(), idx };
  return idx;
}

async function productMatchBlock(messages, user, pin = null) {
  try {
    const catalog = withPin(await loadCatalog(), pin);
    const users = messages.filter(m => m.role === 'user');
    const latest = String(users.at(-1)?.content ?? users.at(-1)?.text ?? '');
    // "ok" / "thanks" is not a question: never re-run the product of an earlier one (10 Dec 2026: "Ok" re-answered an old wheelchair question).
    if (isAcknowledgement(latest)) return { block: '', computed: null };
    // Shipment-level metrics (FASR, NDR, Z-RTO, RTO %, TAT, courier...) cannot be filtered by product on the Logistics page: no
    // product matching at all (15 Dec 2026 canary: "zero-attempt RTO" -> "Napa Zero Sneakers", "non-delivery" -> "Spare Parts").
    if (isShipmentMetricQuestion(latest)) return { block: '', computed: null };
    // Product / SKU stock, also as a follow-up in a stock chat ("Orthotics Posture Corrector Pro", "in BLR", "SKU wise" after a
    // stock answer; 21 Dec 2026 live issue): the chat's topic decides, the answer is computed here and returned as it is.
    // Transfer quantity (21 Dec 2026): computed here; the model only adds one insight line.
    if (isTransferQuestion(latest) && checkEndpoint(user, 'inv-data-7d', {}).ok) {
      const tr = transferAnswer(await inventoryIndex(), latest, { names: cachedSkuNames() });
      if (tr.ok) {
        const block = `[Computed result, FINAL transfer quantity from Inventory > Health stock, calculated by the connector (need = days × destination avg sale − destination stock). This answer is shown to the person exactly as below; write at most ONE short insight line, using only numbers in it. Do not recompute or call tools.]\n${tr.text}`;
        return { block, computed: { text: tr.text, kind: 'transfer' } };
      }
    }
    if (mayBeInventoryChat(messages) && checkEndpoint(user, 'inv-data-7d', {}).ok) {
      const invIdx = await inventoryIndex();
      const ask = resolveInventoryAsk(messages, invIdx, { names: cachedSkuNames() });
      if (ask) {
        const inv = inventoryAnswer(invIdx, ask.text, { agent: true, names: cachedSkuNames() });
        let block = describeMatch(matchProducts(catalog, ask.text), { skuDetail: null });
        if (ask.followUp) block = `[Follow-up in a stock chat: "${latest.trim()}" means "${ask.text}".]${block ? `\n${block}` : ''}`;
        if (inv.ok) {
          block += `\n\n[Computed result, FINAL stock numbers from Inventory > Health, calculated by the connector. This answer is shown to the person exactly as below (headline, warehouse line, tables, data time); write at most ONE short insight line, using only numbers in it. Never answer with the company total.]\n${inv.text}`;
          return { block, computed: { text: inv.text, kind: 'inventory' } };
        }
        if (inv.product) return { block: `${block}\n\n[Stock question about a product: use the inventory_products tool with the product names or SKU codes above (${inv.reason}). Never answer with the company total.]`, computed: null };
      }
    }
    // A question that names a facility is a new subject: match only its own words, never an earlier question's product.
    const lookBack = namesFacility(latest) ? 1 : 3;
    for (const [idx, m] of users.slice(-lookBack).reverse().entries()) {
      const text = String(m.content ?? m.text ?? '');
      // An earlier long message or a liquidation request is not a product the person is still asking about (its words like "products",
      // "furniture", "covers" matched hundreds of SKUs and made a later unrelated question cost 5x).
      if (idx > 0 && (text.length > 300 || isLiquidationTopic(text))) continue;
      const result = matchProducts(catalog, text);
      // "SKU wise" asked now (or in the question being followed up) -> SKU rows; otherwise product (sub-category) rows.
      const skuDetail = wantsSkuDetail(latest) || wantsSkuDetail(text);
      let block = describeMatch(result, { skuDetail });
      if (!block) continue;
      let computed = null;
      // Product / SKU stock (item 15): the same answer as the fast lane, computed here, so the model never fetches the whole
      // inventory file and never answers a product question with the company total.
      if (idx === 0 && isInventoryQuestion(latest) && checkEndpoint(user, 'inv-data-7d', {}).ok) {
        const inv = inventoryAnswer(await inventoryIndex(), latest, { agent: true, names: cachedSkuNames() });
        if (inv.ok) {
          computed = { text: inv.text, kind: 'inventory' };
          block += `\n\n[Computed result, FINAL stock numbers from Inventory > Health, calculated by the connector. Copy the headline, the tables and the data time exactly; add at most two short sentences. For another product or SKU call inventory_products. Never answer with the company total.]\n${inv.text}`;
          return { block, computed };
        }
        block += `\n\n[Stock question about a product: use the inventory_products tool with the product names or SKU codes above (${inv.reason}). Never answer with the company total.]`;
        return { block, computed: null };
      }
      const metric = skuDetail ? null : detectMetric(text); // the computed result is per product; SKU rows come from the model's query
      const allowed = metric === 'inward' ? checkEndpoint(user, 'inward').ok : metric === 'sales' ? checkEndpoint(user, 'bq').ok : false;
      if (allowed) computed = await computeProductMetric(text, result, liveDeps({ fetchEndpoint, getBQ }));
      if (computed) {
        block += `\n\n[Computed result, FINAL numbers calculated by the connector from the page's own data. Copy these numbers exactly. Never add, subtract, divide, round or compare numbers yourself: every total, percentage and comparison you may use is in this result. Your answer = this headline, this table, and at most two short sentences of wording. You do not need any tool for these numbers.]\n${computed.text}`;
      }
      return { block, computed };
    }
  } catch (e) { console.error('Product match skipped:', e.message); }
  return { block: '', computed: null };
}

// inventory_opportunity: stock beyond N days of cover per sub-category (permission inventory:cost), read-only. The Excel goes back in outFiles.
async function executeInventoryOpportunity(user, args, chatSettings, outFiles, asMarkdown = false) {
  const start = Date.now();
  const authz = authorizeToolCall(user, 'run_command', 'bigquery');
  if (!authz.ok) return { ok: false, denied: true, text: authz.message };
  const page = checkInventoryCost(user);
  if (!page.ok) return page;
  try {
    const deps = {
      invFile: async n => (await fetchEndpoint(n, {})).data,
      cogsMonthly: async b => (await fetchEndpoint('cogs-monthly', b)).data,
      sales: async () => { guardSql(SALES_SQL); const [rows] = await getBQ().query({ query: SALES_SQL, useLegacySql: false, maximumBytesBilled: '10000000000' }); return rows; },
      firstSales: async () => queryRows('SELECT product_code, sku_first_sales_date FROM item_master'),
    };
    const { res, ctx, notes, stale } = await runInventoryOpportunity(args || {}, deps, chatSettings, OPP_DEFAULTS);
    if (stale) return { ok: true, text: staleStockText(stale), skus: new Map(), sql: 'inventory_opportunity (stock data stale: not run)' };
    let text, attached = false;
    if (args?.mode === 'plan') text = asMarkdown ? planMarkdown(res, ctx, notes) : planText(res, ctx);
    else {
      try { const file = await buildWorkbook(res, ctx); if (file) { outFiles.push(file); attached = true; } } catch (e) { log({ user: user.email, role: user.role, target: 'inventory_opportunity', allowed: true, excel_error: String(e.message).slice(0, 120) }); }
      text = asMarkdown ? resultMarkdown(res, ctx, { attached, notes }) : resultText(res, { ...ctx, attached });
    }
    if (notes.length && !asMarkdown) text += `\nNote: ${notes.join('; ')} (those values were ignored and the earlier setting was kept).`;
    log({ user: user.email, role: user.role, target: 'inventory_opportunity', command: JSON.stringify({ mode: args?.mode || 'run', cover: res.settings.cover_days, days: res.settings.sales_days }).slice(0, 200), allowed: true, resultSize: text.length, excel: attached, duration: Date.now() - start });
    return { ok: true, text, skus: new Map(), sql: 'inventory_opportunity (Inventory cost card valuation + stock beyond cover)' };
  } catch (err) {
    log({ user: user.email, role: user.role, target: 'inventory_opportunity', allowed: true, error: err.message, duration: Date.now() - start });
    return { ok: false, text: `Inventory opportunity analysis failed: ${String(err.message).slice(0, 300)}`, error: String(err.message).slice(0, 160) };
  }
}

// inventory_cost: the Inventory Health "Inventory cost detail" card (permission inventory:cost), same valuation rule as the card.
async function executeInventoryCost(user, args) {
  const start = Date.now();
  const authz = authorizeToolCall(user, 'run_command', 'bigquery');
  if (!authz.ok) return { ok: false, denied: true, text: authz.message };
  const page = checkInventoryCost(user);
  if (!page.ok) return page;
  try {
    const { text } = await runInventoryCost(args || {}, { invFile: async n => (await fetchEndpoint(n, {})).data, cogsMonthly: async b => (await fetchEndpoint('cogs-monthly', b)).data });
    log({ user: user.email, role: user.role, target: 'inventory_cost', command: JSON.stringify({ by: args?.by, status: args?.status }).slice(0, 200), allowed: true, resultSize: text.length, duration: Date.now() - start });
    return { ok: true, text, skus: new Map(), sql: 'inventory_cost (Inventory Health > Inventory cost detail card logic)' };
  } catch (err) {
    log({ user: user.email, role: user.role, target: 'inventory_cost', allowed: true, error: err.message, duration: Date.now() - start });
    return { ok: false, text: `Inventory cost query failed: ${String(err.message).slice(0, 300)}`, error: String(err.message).slice(0, 160) };
  }
}

// inventory_products: product / SKU stock from the snapshot's per-SKU index (fresh), else straight from the inv-data-7d file.
async function executeInventoryProducts(user, args) {
  const start = Date.now();
  const page = checkEndpoint(user, 'inv-data-7d', {});
  if (!page.ok) return { ok: false, denied: true, text: page.message || 'No access to Inventory > Health.' };
  try {
    const text = inventoryProductsTool(await inventoryIndex(), args || {}, { names: cachedSkuNames() });
    log({ user: user.email, role: user.role, target: 'inventory_products', command: JSON.stringify(args || {}).slice(0, 200), allowed: true, resultSize: text.length, duration: Date.now() - start });
    return { ok: true, text, skus: new Map(), sql: 'inventory_products (Inventory Health product / SKU stock)' };
  } catch (err) {
    log({ user: user.email, role: user.role, target: 'inventory_products', allowed: true, error: err.message, duration: Date.now() - start });
    return { ok: false, text: `Product stock could not be read: ${String(err.message).slice(0, 200)}`, error: String(err.message).slice(0, 160) };
  }
}

async function executeCn(user, args, seen) {
  const start = Date.now();
  const authz = authorizeToolCall(user, 'run_command', 'bigquery');
  if (!authz.ok) return { ok: false, denied: true, text: authz.message };
  const page = checkCn(user);
  if (!page.ok) return page;
  try {
    const { text } = await runCnTool(args, seen);
    log({ user: user.email, role: user.role, target: 'cn_received', command: JSON.stringify(args || {}), allowed: true, resultSize: text.length, duration: Date.now() - start });
    return { ok: true, text, skus: new Map(), sql: 'cn_received (Logistics > Cost Analytics > CN Received page logic)' };
  } catch (err) {
    log({ user: user.email, role: user.role, target: 'cn_received', allowed: true, error: err.message, duration: Date.now() - start });
    return { ok: false, text: `CN Received query failed: ${String(err.message).slice(0, 300)}`, error: String(err.message).slice(0, 160) };
  }
}

// Sales change between two periods from the Sales page's daily data (lib/periodCompare.js; Phase 2 step 3). Sales page access.
function executePeriodCompare(user, args) {
  const page = checkEndpoint(user, 'bq', { params: {} });
  if (!page.ok) return page;
  const r = periodCompare({ scope: args?.scope, current: { start: args?.current_start, end: args?.current_end }, previous: { start: args?.previous_start, end: args?.previous_end } }, { today: istDates().today, ads: mayReadAds(user) });
  log({ user: user.email, role: user.role, target: 'period_compare', command: JSON.stringify(args || {}).slice(0, 300), allowed: true, ok: r.ok, resultSize: r.text.length });
  return { ok: r.ok, text: r.text, ...(r.ok ? {} : { error: r.text.slice(0, 140) }) };
}

// P&L per channel and month, as the P&L page computes it (TEMPORARY COPY of the page logic, see lib/pnlTool.js).
async function executePnl(user, args, seen) {
  const start = Date.now();
  const authz = authorizeToolCall(user, 'run_command', 'bigquery');
  if (!authz.ok) return { ok: false, denied: true, text: authz.message };
  const page = checkPnl(user, PNL_TAB[String(args?.channel || '').trim().toLowerCase()] || 'all');
  if (!page.ok) return page;
  try {
    const { text } = await runPnlTool(args, seen);
    log({ user: user.email, role: user.role, target: 'pnl', command: JSON.stringify(args || {}), allowed: true, resultSize: text.length, duration: Date.now() - start });
    return { ok: true, text, skus: new Map(), sql: 'pnl (P&L page logic)' };
  } catch (err) {
    log({ user: user.email, role: user.role, target: 'pnl', allowed: true, error: err.message, duration: Date.now() - start });
    return { ok: false, text: `P&L page calculation failed: ${String(err.message).slice(0, 300)}`, error: String(err.message).slice(0, 160) };
  }
}

// Would this tool call be refused for page access? Checked BEFORE the SQL guard and the metric registry (permission audit 26 Dec
// 2026: the registry's "use bq ads.* instead" hint came first and pointed the model at data the person cannot open). A refused
// call skips those hints and goes to its executor, which returns the page refusal naming the tab.
function toolPageDenied(user, name, input = {}) {
  if (name === 'run_command') return !checkRawSql(user).ok;
  if (name === 'dashboard_api') return !checkEndpoint(user, String(input.endpoint || '').replace(/^\/?api\//, '').replace(/\.json$/, ''), input).ok;
  if (name === 'pnl') return !checkPnl(user, PNL_TAB[String(input.channel || '').trim().toLowerCase()] || 'all').ok;
  if (name === 'oos_loss') return !checkOos(user).ok;
  if (name === 'cn_received') return !checkCn(user).ok;
  if (name === 'inventory_cost' || name === 'inventory_opportunity') return !checkInventoryCost(user).ok;
  if (name === 'inventory_products') return !checkEndpoint(user, 'inv-data-7d', {}).ok;
  if (name === 'period_compare') return !checkEndpoint(user, 'bq', { params: {} }).ok;
  return false;
}

// Generic read-only access to the dashboard's own /api/* endpoints (see knowledge/ENDPOINT_MAP.md for what is where).
async function executeDashboardApi(user, args, seen) {
  const start = Date.now();
  const authz = authorizeToolCall(user, 'run_command', 'bigquery');
  if (!authz.ok) return { ok: false, denied: true, text: authz.message };
  const page = checkEndpoint(user, String(args?.endpoint || '').replace(/^\/?api\//, '').replace(/\.json$/, ''), args);
  if (!page.ok) return page;
  try {
    const { text } = await runDashboardApi(args, seen, { redact: (ep, data) => redactPayload(user, ep, data) });
    log({ user: user.email, role: user.role, target: 'dashboard_api', command: JSON.stringify({ endpoint: args?.endpoint, params: args?.params, paths: args?.paths }).slice(0, 500), allowed: true, resultSize: text.length, duration: Date.now() - start });
    return { ok: true, text, skus: new Map(), sql: `dashboard_api ${args?.endpoint}` };
  } catch (err) {
    log({ user: user.email, role: user.role, target: 'dashboard_api', allowed: true, error: err.message, duration: Date.now() - start });
    return { ok: false, text: `Dashboard endpoint call failed: ${String(err.message).slice(0, 300)}`, error: String(err.message).slice(0, 160) };
  }
}

const DASHBOARD_API_DESCRIPTION = `Read the numbers a dashboard page shows by calling the page's own /api endpoint (same params the page sends). USE THIS FIRST for any dashboard question (read knowledge ENDPOINT_MAP.md for which endpoint, params and paths answer which question). endpoint: one of ${Object.keys(DASH_ENDPOINTS).join(', ')}. params: the request body the page sends (e.g. {start,end} or {months:['2026-09']}). paths: dot-paths into the response ("a.b", "rows.*.sku"); describe:true returns the response structure instead. For arrays of rows you can add groupBy (field), sum (fields to add up), sortBy, limit (default 20, max 50: longer lists are cut and the TOTAL covers all rows). First call for given params can take up to ~60-90 s, repeats are cached 30 min. Read-only. For logistics, logistics-data-*, bq, pnl-data*, customer the result STARTS with "PAGE METRICS": every percentage the page shows (FASR, RASR, Z-RTO, RTO, delivered, SLA/EDD breach, NDR, NDR resolved, SLA-met, TAT averages and buckets; Overview return %s; customer rates), computed with the page's own formulas: quote those values, never divide counts yourself. Logistics scope is locked: default = Logistics → Performance (forward shipments, as the page); pass scope "overview" only when the user asks about the Overview page's Logistics strip (every direction). Pass params.shipmentType only when the user asks for reverse or all directions.`;

const PNL_TOOL_DESCRIPTION = 'P&L for ONE channel and period exactly as the dashboard P&L page computes it: gross, net revenue, COGS (and which COGS month is used), COGS %, gross margin, SnD, CM1, CM1 %, marketing %, CM2. Use for ANY P&L, COGS total, CM1, margin or marketing-% question. Arguments: channel (d2c, amazon, flipkart, ebo, offline, blinkit, zepto, instamart, cred, firstcry, myntra), month "YYYY-MM" OR start and end dates (IST), breakdown (true = also top/bottom product margins), product (one product = SKU-master sub-category, several joined with "|", or "category:<name>": returns that product\'s Financial View row = the product drawer: units, ASP, gross, net, returns %, COGS %, GM %, SnD %, CM1, ad spend, ROAS, breakeven ROAS, CM2 — the ONLY source for a product\'s or category\'s ROAS / ad spend / CM1 / CM2 / returns / ASP), previous_start + previous_end (a like-for-like comparison period: adds a current | previous | change table). Overall P&L is not available. Takes up to ~90 seconds on the first call for a period.';

const INVENTORY_COST_DESCRIPTION = 'Inventory valued at cost, exactly as the Inventory Health > "Inventory cost detail" card shows it (needs the Inventory Cost Detail permission). Use for: inventory value (₹) by product, SKU or category, units, DOI and status, which SKUs have no COGS (and what they are valued at), and which COGS month is used. Rule of the card: SKU value = own COGS x units; if the SKU has no COGS, the average COGS of its sub-category x units; if neither, not valued. Counts are SKUs with stock > 0 only. Every total, count and subtotal is calculated by the tool: copy them, never add rows yourself. Say which COGS month the rates come from (the tool states it, e.g. "Sep 2026, carried forward") and that stock is the Regular facilities of the Inventory Health page. Read-only.';

const INVENTORY_OPPORTUNITY_DESCRIPTION = 'Which sub-categories hold stock beyond N days of cover, to push for sale or liquidate (needs the Inventory Cost Detail permission). All numbers are calculated by the tool: same stock (Regular facilities) and same valuation as the Inventory cost card; per sub-category: SKUs, stock, value at cost, excess units (stock beyond cover_days x avg daily sale), excess value, DOI, 7-vs-30 and 30-vs-90 day sale trend, weighted ASP, COGS, margin per unit and max discount before loss %. Never-live SKUs (never sold), spare parts and covers are excluded (listed by name); Mobility and Ergo Furniture come as a separate high-value list; SKUs with stock but no COGS come as a separate "No COGS" list. mode "plan" returns the assumptions and exclusions to show the user BEFORE running (use it first when the user asks for questions / a plan before starting, or the request combines several criteria); mode "run" (default) returns the result and attaches an Excel with every SKU. Settings the user can change (pass only what they changed; the rest comes from the earlier Settings line of the chat, then the defaults): cover_days, top_n, channel (b2c or all), sales_days (7, 15, 30, 60, 90), min_doi, rank_by (excess_value, doi, stock_value), exclude_categories, exclude_sub_categories, include_categories, include_sub_categories, high_value_categories. Always copy the Settings line of the tool result into your reply unchanged. Read-only.';
const OPP_DEFAULTS = defaultSettings((() => { try { return JSON.parse(readKnowledge('liquidation-config.json')); } catch { return {}; } })());
const FIND_PRODUCT_DESCRIPTION = 'Match product words or a SKU code against the SKU master (sub-category = the product, product name, SKU code), case-insensitive. Returns every matching product with its SKUs, or says nothing matches and gives the closest names. The connector already runs this on the question and puts the result in front of it ("Product match"); call this tool only for a product word that is not in that block (for example one from an earlier message). Never pick one of several matches yourself.';

const CN_TOOL_DESCRIPTION = 'Credit notes (CN) received from couriers, FTL/PTL transporters and 3PL partners, exactly as the dashboard page Logistics > Cost Analytics > Overview > "CN Received" shows them: CN count, invoice value, received CN and received % of invoice, by format (B2C couriers, FTL/PTL, 3PL), by reason (weight dispute, lost/damage, SLA breach, high ageing, wrong invoicing, wrong billing), by partner and by invoice month. Use for ANY question about credit notes, CN received, CN vs invoice, weight-dispute or lost/damage CNs. Arguments: month "YYYY-MM" (one invoice month) OR from/to "YYYY-MM"; omit for all months. TOTALS ONLY: the page has no list of individual open/pending CNs and no ageing, so say that and do not invent them.';

const OOS_TOOL_DESCRIPTION = 'Out-of-stock SKUs and OOS loss exactly as the dashboard\'s Inventory Health > OOS loss page shows them (same SQL and maths). Use for ANY question about OOS / out-of-stock SKUs, loss of sales, days out of stock. Optional: limit (top N by loss, default 10) and sku (one SKU).';

function createMcpServer(user) {
  const server = new McpServer({ name: 'frido-data-connector', version: '1.0.0' });

  server.resource(
    'instructions',
    'frido://instructions',
    { mimeType: 'text/plain' },
    async () => ({
      contents: [{ uri: 'frido://instructions', text: buildSystemPrompt(), mimeType: 'text/plain' }],
    })
  );

  server.tool(
    'run_command',
    TOOL_DESCRIPTION,
    {
      command: z.string().describe('The SQL query or file command to run'),
      target: z.enum(['bigquery', 'supabase', 'repo']).describe('bigquery = sales/logistics/ads data, supabase = inventory data, repo = dashboard formula code on GitHub'),
    },
    async ({ command, target }) => {
      const result = await executeTool(user, command, target);
      return { content: [{ type: 'text', text: result.text }] };
    }
  );

  server.tool(
    'cn_received',
    CN_TOOL_DESCRIPTION,
    { month: z.string().optional(), from: z.string().optional(), to: z.string().optional() },
    async args => {
      const result = await executeCn(user, args, new Set());
      return { content: [{ type: 'text', text: result.text }] };
    }
  );

  server.tool(
    'oos_loss',
    OOS_TOOL_DESCRIPTION,
    { limit: z.number().optional(), sku: z.string().optional() },
    async args => {
      const result = await executeOos(user, args, new Set());
      return { content: [{ type: 'text', text: result.text }] };
    }
  );

  return server;
}

// A failure in one request must never take the whole instance down.
process.on('unhandledRejection', err => console.error('unhandledRejection', err));
process.on('uncaughtException', err => console.error('uncaughtException', err));

const PORT = process.env.PORT || 8080;

// Browsers may call /chat only from the dashboard origin (CORS_ORIGIN, comma-separated). api/pulse.js
// calls server-to-server and is not affected. Any other origin gets no CORS headers.
const CORS_ORIGINS = (process.env.CORS_ORIGIN || 'https://frido-navigator.vercel.app').split(',').map(o => o.trim()).filter(Boolean);
function setCors(req, res) {
  const origin = req.headers.origin;
  res.setHeader('Vary', 'Origin');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, x-api-key');
  if (origin && CORS_ORIGINS.includes(origin)) res.setHeader('Access-Control-Allow-Origin', origin);
}

const httpServer = http.createServer(async (req, res) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');

  if (req.method === 'GET' && req.url === '/health') {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ status: 'ok', name: 'frido-data-connector' }));
    return;
  }

  if (req.url === '/mcp') {
    const authResult = await validateRequest(req).catch(() => ({
      ok: false, status: 500, message: 'Auth check failed. Try again later.'
    }));
    if (!authResult.ok) {
      res.writeHead(authResult.status, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: authResult.message }));
      return;
    }

    const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined });
    const server = createMcpServer(authResult.user);
    res.on('close', () => { server.close().catch(() => {}); });
    await server.connect(transport);
    await transport.handleRequest(req, res, await getBody(req));
    return;
  }

  if (req.method === 'OPTIONS' && req.url === '/chat') {
    setCors(req, res);
    res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
    res.writeHead(204);
    res.end();
    return;
  }

  if (req.method === 'POST' && req.url === '/chat') {
    await handleChat(req, res);
    return;
  }
  // 👍 / 👎 on an answer from the dashboard Ask page (api/pulse.js action "feedback"): /chat's auth; one scrubbed log line
  // Excel link from WhatsApp (#31, NAVAI_EXCEL=1 only, lib/excelLink.js): GET /x/<token> → the .xlsx, after the signature, the
  // 24 h limit and the person's CURRENT Navigator access are checked again. Off: 404 as before.
  if (req.method === 'GET' && req.url.startsWith('/x/') && excelLinks) {
    const r = await excelLinks.get(decodeURIComponent(req.url.slice(3).split('?')[0]), async e164 => personFrom(await lookupNumber(e164, queryRows)));
    log({ user: 'whatsapp', role: 'whatsapp', target: 'excel_download', allowed: r.ok, status: r.ok ? 'ok' : r.reason, link: r.id || null });
    if (!r.ok) { res.writeHead(r.status, { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' }); res.end(r.status === 410 ? EXCEL_GONE : r.status === 403 ? EXCEL_DENIED : 'Not found'); return; }
    const buf = Buffer.from(r.file.data, 'base64');
    res.writeHead(200, { 'Content-Type': r.file.mime, 'Content-Disposition': `attachment; filename="${String(r.file.name).replace(/[^\w.-]/g, '_')}"`, 'Content-Length': buf.length, 'Cache-Control': 'no-store, private', 'X-Robots-Tag': 'noindex' });
    res.end(buf);
    return;
  }
  if (req.method === 'POST' && req.url === '/feedback') {
    await handleFeedback(req, res);
    return;
  }

  // WhatsApp (lib/whatsapp.js): Meta webhook verify + messages; answers go through handleChat below, unchanged.
  if (req.url === '/whatsapp/webhook' || req.url.startsWith('/whatsapp/webhook?')) {
    await whatsappWebhook(req, res);
    return;
  }
  // Admin preview of a WhatsApp reply (no Meta call): x-navai-secret, or /chat's key / token for an admin; never the Meta webhook.
  if (req.method === 'POST' && req.url === '/whatsapp/preview') {
    await whatsappPreview(req, res);
    return;
  }

  res.writeHead(404);
  res.end('Not found');
});

// NavAI on WhatsApp (lib/whatsapp.js): the number → its Navigator user (read-only lookup), then the question goes through
// handleChat below exactly as a dashboard question would, with that user's page access. Only the reply layout differs.
// for in-process tests (scripts/test-whatsapp-e2e.mjs): the listening server
export const httpServerForTests = () => httpServer;
const prevAssistantTextOf = messages => messages.at(-2)?.role === 'assistant' ? String(messages.at(-2)?.content ?? messages.at(-2)?.text ?? '') : '';
export async function chatInProcess({ user, access, messages, recentFollowUps = [] }) {
  const cap = captureRes();
  // usage = the model tokens / USD this answer cost (lib/costTracker.js collectUsage): shown by /whatsapp/preview only
  const { usage } = await collectUsage(() => handleChat(null, cap.res, { user, body: { messages, access, recentFollowUps } }));
  if (!cap.res.writableEnded) return { error: 'no_reply', usage };
  const { status, json } = cap.result();
  if (status >= 400 || !json || json.error) return { error: json?.error || `status ${status}`, usage };
  return { usage, text: json.text, ...(typeof json.waText === 'string' && json.waText ? { waText: json.waText } : {}), ...(json.waAll === true ? { waAll: true } : {}), ...(excelOn() && Array.isArray(json.files) && json.files.length ? { files: json.files } : {}), fast: json.fast === true, model: json.model || null, followUps: Array.isArray(json.followUps) ? json.followUps : [] };
}
// Excel links (#31): one in-memory store shared by WhatsApp (and its preview) and GET /x/<token>; NAVAI_EXCEL=1 and a secret only
// Preferences store (#30): read-only lookup of public.navai_user_prefs; no writer until the proposed SQL is applied
const prefsStore = prefsOn() ? createPrefsStore({ read: queryParams, write: null }) : null;
const excelLinks = excelOn() && linkSecret() ? createLinkStore({ secret: linkSecret() }) : null;
const whatsapp = createWhatsApp({ lookup: e164 => lookupNumber(e164, queryRows), answer: chatInProcess, log, ...(excelLinks ? { links: excelLinks } : {}) });
async function whatsappWebhook(req, res) { await whatsapp.handle(req, res); }
// POST /whatsapp/preview { phone, text[, access] } → { messages: what WhatsApp would send, answer: the dashboard answer, status }.
// Who may call it (previewAuth): (1) x-navai-secret = NAVAI_API_SECRET (≥ 32 chars, constant-time), as before; or (2) the same
// auth as /chat, ADMINS ONLY (23 Dec 2026, so the canary scripts' key works without the Vercel-only secret): CONNECTOR_API_KEY
// (x-api-key or Bearer) with body.access.isAdmin === true (the /chat trust model: the key holder states the person's access,
// exactly as api/pulse.js does), or an Azure AD token whose Navigator profile role is 'admin'. Anyone else: 401 / 403.
// The number's own Navigator access applies to the answer (real lookup); nothing is ever sent to Meta (lib/whatsapp.js
// preview() swaps in a capturing client); preview chats keep their own history.
const NAVAI_SECRET_MIN = 32;
const sameSecret = (a, b) => { const x = Buffer.from(String(a)), y = Buffer.from(String(b)); return x.length > 0 && x.length === y.length && cryptoTimingSafeEqual(x, y); };
const CONNECTOR_USER = 'connector@myfrido.com';
export async function previewAuth(req, body, validate = validateRequest) {
  const secret = process.env.NAVAI_API_SECRET || '';
  if (secret.length >= NAVAI_SECRET_MIN && sameSecret(String(req.headers['x-navai-secret'] || ''), secret)) return { ok: true, via: 'secret' };
  const a = await validate(req).catch(() => ({ ok: false }));
  if (!a?.ok) return { ok: false, status: 401, via: 'none' };
  const isKey = a.user?.email === CONNECTOR_USER;
  const admin = isKey ? normaliseAccess(body?.access).isAdmin : String(a.user?.role || '').toLowerCase() === 'admin';
  return admin ? { ok: true, via: isKey ? 'key_admin' : 'token_admin', user: a.user } : { ok: false, status: 403, via: isKey ? 'key_not_admin' : 'token_not_admin' };
}
async function whatsappPreview(req, res) {
  const json = (status, obj) => { res.writeHead(status, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(obj)); };
  const body = await getBody(req);
  const auth = await previewAuth(req, body);
  if (!auth.ok) {
    log({ user: auth.user?.email || 'whatsapp', role: 'whatsapp', target: 'wa_preview', allowed: false, status: auth.status === 403 ? 'not_admin' : 'unauthorised', via: auth.via });
    return json(auth.status, { error: auth.status === 403 ? 'admins only' : 'unauthorised' });
  }
  if (!body || typeof body !== 'object') return json(400, { error: 'body must be JSON { phone, text }' });
  try { const r = await whatsapp.preview({ phone: body.phone, text: body.text }); return json(r.ok ? 200 : 400, { ...r, auth: auth.via }); }
  catch (e) { return json(500, { error: String(e?.message || e).slice(0, 200) }); }
}

// POST /feedback { rating: 'up' | 'down', question, answer, note?, path?, ms? } (lib/feedback.js). Same auth as /chat (the
// dashboard proxy's key + the person's access); logs target "navai_feedback" with the question and answer scrubbed of PII.
export async function handleFeedback(req, res, validate = validateRequest) {
  const json = (status, obj) => { res.writeHead(status, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(obj)); };
  const auth = await validate(req).catch(() => ({ ok: false, status: 500, message: 'Auth check failed.' }));
  if (!auth.ok) return json(auth.status || 401, { error: auth.message || 'unauthorised' });
  const body = await getBody(req);
  const entry = feedbackEntry({ rating: body?.rating, question: body?.question, answer: body?.answer, note: body?.note || null, channel: 'dashboard', role: auth.user?.role || (['admin', 'user'].includes(body?.role) ? body.role : null), path: typeof body?.path === 'string' ? body.path.slice(0, 40) : null, ms: Number(body?.ms) });
  if (!entry || !String(body?.question || '').trim()) return json(400, { error: 'rating (up / down) and question required' });
  log(entry);
  return json(200, { ok: true });
}

// POST /chat. `inject` = { user, body } from an in-process caller (WhatsApp, lib/whatsapp.js): the caller has already
// authenticated the person and read their page access from the database, so the API-key / token check and the request body
// are skipped; everything after them — fast lane, P&L lane, intent parse, metric registry, tools, checks — is the same code.
const CH_KEYS = new Set(['all', ...CHANNEL_IDS]);   // lib/channels.js
// Audit line (lib/auditLog.js, NAVAI_AUDIT=1 only): one "navai_audit" log line per question with a reply — masked user, channel,
// mode, tabs, answered / refused / error, ₹ cost — no question or answer text. Off: handleChat is handleChatCore, unchanged.
async function handleChat(req, res, inject = null) {
  if (!auditOn()) return handleChatCore(req, res, inject);
  const audit = { t0: Date.now(), user: null, sent: null };
  const { usage } = await collectUsage(() => handleChatCore(req, res, inject, audit));
  if (audit.user && audit.sent) {
    try {
      const s = audit.sent;
      log(auditEntry({ email: audit.user.email, role: audit.user.role, channel: audit.user.channel || 'dashboard', mode: s.path, areas: s.areas, status: s.st, denied: s.denied, error: s.error, ms: Date.now() - audit.t0, usd: usage.usd, inrPerUsd: costLimits(process.env).inrPerUsd, model: s.model, calls: usage.calls }));
    } catch { /* never blocks an answer */ }
  }
}
async function handleChatCore(req, res, inject = null, audit = null) {
  {
    if (!inject) setCors(req, res);
    const T = startTiming(); // no-op unless NAVAI_TIMING=1 (lib/timing.js)
    const chatStart = Date.now();

    const authResult = inject ? { ok: true, user: inject.user } : await validateRequest(req).catch(() => ({
      ok: false, status: 500, message: 'Auth check failed.'
    }));
    if (!authResult.ok) {
      res.writeHead(authResult.status, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: authResult.message }));
      return;
    }

    const body = inject ? inject.body : await getBody(req);
    T.mark('auth_and_body');
    const messages = body?.messages;
    if (!Array.isArray(messages) || messages.length === 0) {
      res.writeHead(400, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: 'messages array required' }));
      return;
    }

    const apiKey = process.env.ANTHROPIC_API_KEY;
    if (!apiKey) {
      res.writeHead(503, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: 'Anthropic API key not configured yet.' }));
      return;
    }

    const budget = checkBudget();
    if (!budget.ok) {
      await sendLimitEmail(authResult.user);
      res.writeHead(429, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: 'Monthly AI budget of $300 has been reached. NavAI will resume next month. Contact data.team@myfrido.com to raise the limit.' }));
      return;
    }

    // The asking person's page access comes from api/pulse.js; without it (a direct call) NavAI gets no pages.
    const user = { ...authResult.user, access: normaliseAccess(body?.access) };
    // Streaming status lines (stream:true + NAVAI_STREAM=1, lib/progress.js) and the 60 / 90 s budget (lib/budget.js, D9).
    // Errors above keep their real HTTP status; from here on every reply goes through out.send().
    const out = startReply(res, { stream: streamWanted(body), t0: chatStart });
    const B = budgetFrom(process.env, chatStart);
    const doneUnderstanding = out.status('Understanding the question');

    // Files attached to the question (second check; api/pulse.js already did the first). Any NavAI user ('ask'; admins always).
    const filesOk = checkAttachments(messages, user);
    if (!filesOk.ok) {
      out.send(filesOk.status, { error: filesOk.error });
      return;
    }
    const attached = describeAttachments(messages);
    if (attached.length) log({ user: user.email, role: user.role, target: 'chat_files', allowed: true, files: attached }); // name, type, size only
    // dangerouslyAllowBrowser: this is a server; the SDK check only trips while the P&L tool's headless DOM globals exist.
    const anthropic = T.wrap(new Anthropic({ apiKey, dangerouslyAllowBrowser: true }));

    // Preferences (#30, NAVAI_PREFS=1 only, lib/prefs.js): "always show D2C" / "reply in hinglish" / "forget my preferences" /
    // "my preferences". Stored only once public.navai_user_prefs exists AND a writer is wired (neither today): until then a plain
    // "can't save yet" reply, and no answer changes.
    const prefCmd = prefsOn() && prefsStore ? parsePrefs(String(messages.at(-1)?.content ?? messages.at(-1)?.text ?? '')) : null;
    if (prefCmd) {
      let text;
      if (prefCmd.action === 'show') { const p = await prefsStore.get(user.email); text = describePrefs(p || {}) ? `Your preferences: ${describePrefs(p)}.` : 'You have no saved preferences.'; }
      else { const r = await prefsStore.set(user.email, prefCmd.action === 'clear' ? null : prefCmd.patch).catch(() => ({ stored: false })); text = r.stored ? prefsSaved(r.prefs) : PREFS_NOT_YET; }
      T.set('prefs', prefCmd.action);
      out.send(200, { text, waText: text, sql: null, model: null, tableKeys: [], fast: true, followUps: [], monthlySpend: parseFloat(getStats().totalCost.toFixed(4)) });
      return;
    }
    // Excel (#31, NAVAI_EXCEL=1 only): "excel" / "excel bhejo" / "download" on the dashboard → an .xlsx of the previous answer's
    // tables, attached (built from the answer the person already has; no data is read). WhatsApp handles its own (signed link).
    if (excelOn() && !inject && prevAssistantTextOf(messages) && EXCEL_RE.test(String(messages.at(-1)?.content ?? messages.at(-1)?.text ?? ''))) {
      const prevQ = String(messages.at(-3)?.content ?? messages.at(-3)?.text ?? 'NavAI answer');
      const file = await workbookFromMarkdown(prevAssistantTextOf(messages), { title: prevQ.slice(0, 200) }).catch(() => null);
      T.set('excel', file ? `rows ${file.rows}` : 'no_table');
      out.send(200, { text: file ? `Excel of the last answer attached — ${file.rows} row${file.rows === 1 ? '' : 's'}${file.sheets > 1 ? ` in ${file.sheets} sheets` : ''}.` : EXCEL_NO_TABLE, sql: null, model: null, tableKeys: [], fast: true, followUps: [], ...(file ? { files: [file] } : {}), monthlySpend: parseFloat(getStats().totalCost.toFixed(4)) });
      return;
    }
    // a reply to a numbered clarification ("2", "pro", "both") becomes the full question with the picked option (Batch B item 3)
    // The ORIGINAL question is re-run and the picked products are pinned for its product words (catalog.pin, intent.entity); option
    // text is never added to the question. A short reply that matches no option answers for all of them (loop guard, 31 Dec 2026).
    const prevAssistantText = messages.at(-2)?.role === 'assistant' ? String(messages.at(-2)?.content ?? messages.at(-2)?.text ?? '') : '';
    const picked = resolveClarifyReply(messages);
    let clarifyPin = picked?.pin || null;
    if (picked) { messages[messages.length - 1] = { ...messages[messages.length - 1], content: picked.question, text: picked.question }; T.set('clarify_pick', picked.picked.length); if (picked.unresolved) T.set('clarify_unresolved', 1); }
    // a lone "both" / "dono" / "all" after a normal answer = the previous question for ALL the products its words match (or the
    // last answer's "Covers:" names), re-run unchanged — never a product called "both" (31 Dec 2026 canary)
    const allFollow = picked ? null : resolveAllFollowUp(messages);
    if (allFollow) {
      let subs = allFollow.covers || [], text = null;
      if (!subs.length) try { const cat = await loadCatalog(); const m = matchProducts(cat, allFollow.question).mentions.find(x => x.kind !== 'sku'); subs = (m?.matches || []).map(x => x.sub); text = m?.text || null; } catch { subs = []; }
      if (subs.length > 1) clarifyPin = { options: subs, subs, text };
      messages[messages.length - 1] = { ...messages[messages.length - 1], content: allFollow.question, text: allFollow.question };
      T.set('all_followup', subs.length);
    }
    // a list follow-up ("all 20 with asp, gm%, cm1%, cm2%", "those top 20 with mentioned details", "same list for Nov", "more") re-runs
    // the conversation's ROOT list question — same items, period, channel, filter and sort — with the columns / rows asked; a
    // period or channel named in the follow-up replaces the old one (lib/listFollowUp.js; 31 Dec 2026 top-20 loss chat)
    let listOpts = null;
    const listOrig = messages[messages.length - 1];
    if (!picked && !allFollow && listsOn()) {
      const uTexts = messages.filter(m => m.role === 'user').map(m => String(m.content ?? m.text ?? ''));
      // NAVAI_HOTFIX_LISTS=1 (lib/hotfixLists.js, 2 Jan 2027): a message with its own subject is a new question; a follow-up
      // refers to the most recent question with a subject (the verified channel table counts as a list), never an older list
      const hotLists = hotfixOn();
      const isListQ = q => { try { const i = parseIntent(q, {}); return !!(wantsLossList(i, q) || wantsTopList(i, q) || (hotLists && wantsChannelLane(i, q))); } catch { return false; } };
      const lf = hotLists ? hotfixFollowUp({ question: uTexts.at(-1), prior: uTexts.slice(0, -1), prevAssistant: prevAssistantText, isList: isListQ })
        : listFollowUp({ question: uTexts.at(-1), prior: uTexts.slice(0, -1), prevAssistant: prevAssistantText, isList: isListQ });
      if (lf) {
        let override = {};
        try { const fi = parseIntent(uTexts.at(-1), {}); override = { ...(fi.period && !fi.period.empty && fi.period.source !== 'default' ? { period: fi.period } : {}), ...(fi.channel ? { channel: fi.channel } : {}) }; } catch { override = {}; }
        listOpts = { n: lf.n, offset: lf.offset, detail: lf.detail, explicit: lf.explicit, override };
        messages[messages.length - 1] = { ...listOrig, content: lf.question, text: lf.question };
        T.set('list_followup', lf.via);
      }
    }
    const loadCat = () => loadCatalog().then(c => withPin(c, clarifyPin));
    // every answer: never the same "which one" question twice in a row; a reply that matched no option says it covers all of them
    let clarifyExtra = null;
    { const send0 = out.send.bind(out); out.send = (st, b) => send0(st, clarifyFinish(b, prevAssistantText, picked, clarifyExtra)); }
    // Devanagari / Hinglish sales words → the text the lanes read (NAVAI_UNDERSTAND=1 only; lib/understand/laneText.js)
    if (understandOn()) {
      let n = 0;
      for (let i = 0; i < messages.length; i++) {
        const m = messages[i];
        if (m?.role !== 'user' || typeof (m.content ?? m.text) !== 'string') continue;
        const lt = laneText(m.content ?? m.text);
        if (lt.changed) { messages[i] = { ...m, content: lt.text, text: lt.text }; n++; }
      }
      if (n) T.set('lane_text', n);
    }
    const lastUserMsg = String(messages[messages.length - 1]?.content ?? messages[messages.length - 1]?.text ?? '');
    // Model choice (lib/modelChoice.js): Sonnet by default; Opus for planning, file reasoning, and the number-check retry below.
    const lastAttached = Array.isArray(messages[messages.length - 1]?.attachments) ? messages[messages.length - 1].attachments : [];
    // Liquidation / push-for-sale analysis: plan and result are built in code (no writing model). A person without the permission is refused here, before any model call.
    let flow = detectFlow(messages);
    if (flow) T.label('flow');
    const flowUse = [];       // Sonnet usage of this answer's small calls (follow-up classifier, settings reader, explanation)
    if (flow?.mode === 'followup') {
      // A message after a plan / result: settings change -> re-run; question about the result -> explain (no re-run); unclear -> one line; unrelated -> normal path.
      const prior = flowMessageFromChat(messages.slice(0, -1));
      const c = await classifyFollowUp(anthropic, FLOW_MODEL, lastUserMsg, mergeSettings(OPP_DEFAULTS, prior.settings).settings, prior.kind);
      if (c.usage) flowUse.push(c.usage);
      flow = c.kind === 'change' ? { mode: 'run', parse: false, args: c.args, kind: 'change' }
        : c.kind === 'question' ? { mode: 'explain', prior, kind: 'question' }
          : c.kind === 'unclear' ? { mode: 'ask', kind: 'unclear' }
            : (isLiquidationTopic(lastUserMsg) ? { mode: 'plan', parse: false, args: {}, kind: 'new request' } : null);
    } else if (flow?.mode === 'ack') flow.kind = 'ack';
    // Missed questions (lib/missed.js): every failed / "can't find" / hedged answer → one scrubbed log line (no PII, no answer text).
    let sendMeta = null;
    // one ₹ unit rule on every answer, every channel (lib/format.js canonicalRupees, Batch A item 7)
    // Batch B: up to 3 suggested next questions (chips on the Ask page, reply buttons on WhatsApp) and one "Assuming: …" line
    // when NavAI filled in the channel / period / metric (lib/conversation.js). Not for lookups, refusals or errors.
    const chatUserTexts = (Array.isArray(messages) ? messages : []).filter(m => m?.role === 'user').map(m => String(m.content ?? m.text ?? ''));   // this chat's questions (item 20 explain key)
    const conv = { intent: null, used: null, meta: {}, history: [] };
    { const sendRaw = out.send; out.send = (st, obj) => {
      if (!obj || typeof obj.text !== 'string') return sendRaw(st, obj);
      // users never see SQL, column names or error text (lib/techText.js, 31 Dec 2026)
      let text = canonicalRupees(stripTechnical(obj.text));
      if (text !== canonicalRupees(obj.text)) T.count('answer_technical_stripped');
      const meta = { ...conv.meta, path: sendMeta?.path || conv.meta.path || null, denied: !!sendMeta?.denied };
      // comparison headline → "A → B (▲ change)" line under it, code lanes and agent alike (lib/changeLine.js, NAVAI_CHECKER=1)
      if (checkerOn() && st === 200 && !obj.error && !meta.denied && !obj.denied && meta.path !== 'lookup') {
        try {
          const withLine = ensureChangeLine(text);
          if (withLine !== text) { text = withLine; T.count('answer_change_line'); }
          if (typeof obj.waText === 'string') { const w = ensureChangeLine(obj.waText); if (w !== obj.waText) obj = { ...obj, waText: w }; }
        } catch { /* never block an answer */ }
      }
      let followUps = obj.followUps;
      if (st === 200 && !obj.error && meta.path !== 'lookup' && meta.path !== 'escalation') {
        try {
          if (conv.readingLine && !isEmptyAnswer(text)) text = withReadingLine(text, conv.readingLine);
          if (!isEmptyAnswer(text) && conv.used) text = withAssumption(text, assumptionLine({ question: lastUserMsg, history: conv.history, intent: conv.intent, used: conv.used || {} }));
          // only clearly useful, non-obvious next steps; never what the answer shows, a date hop, or last turn's suggestions
          followUps = followUps ?? suggestFollowUps({ question: lastUserMsg, text, intent: conv.intent, meta, recent: Array.isArray(body?.recentFollowUps) ? body.recentFollowUps.map(x => String(x?.q || x || '')).slice(0, 6) : [], history: conv.history, channel: user.channel || 'dashboard' });
          // never suggest a question this person would be refused (permission audit 26 Dec 2026: "CM2?" chip for a Sales-only user)
          if (Array.isArray(followUps)) followUps = followUps.filter(f => !gateQuestion(user, String(f?.q || f || ''), null));
        } catch { /* never block an answer */ }
      }
      // item 20: remember how this answer was made (never its numbers) for "how did you calculate this?"
      if (understandOn() && st === 200 && !obj.error && !meta.denied && meta.path !== 'understanding' && meta.path !== 'gate' && meta.path !== 'escalation') {
        try {
          const per = conv.used?.period; const perText = per && typeof per === 'object' ? (per.start && per.end ? `${per.start} to ${per.end}` : per.label || null) : per || null;
          remember(user, { question: lastUserMsg, path: meta.path || (obj.model ? 'agent' : 'fast_lane'), method: conv.meta.method || null, period: perText, filters: [conv.used?.channel, conv.used?.metric].filter(Boolean), source: conv.meta.source || null, tools: conv.meta.tools || null }, Date.now(), chatUserTexts);
        } catch { /* never block an answer */ }
      }
      // "Verified · matches <page>" / "Analysis · <method>" as the last line (lib/answerLabel.js, NAVAI_LABELS=1 only)
      if (st === 200 && !obj.error && labelsOn() && sendMeta?.path !== 'escalation') {
        try {
          const label = answerLabel({ path: sendMeta?.path || conv.meta.path || (flow ? 'flow' : null), text, model: obj.model || null, sql: obj.sql || null, fast: obj.fast === true, denied: meta.denied || obj.denied === true });
          if (label) { text = withLabel(text, label); if (typeof obj.waText === 'string') obj = { ...obj, waText: withLabel(obj.waText, label) }; }
        } catch { /* never block an answer */ }
      }
      return sendRaw(st, { ...obj, text, ...(typeof obj.waText === 'string' ? { waText: canonicalRupees(stripTechnical(obj.waText)) } : {}), ...(followUps?.length ? { followUps } : {}) });
    }; }
    { const send0 = out.send; out.send = (st, obj) => { try { if (sendMeta?.path !== 'escalation') noteMissed(log, { user, question: lastUserMsg, status: st, text: obj?.text || obj?.error || '', path: sendMeta?.path || (obj?.model ? 'agent' : obj?.fast ? 'lane' : null), meta: sendMeta }); } catch { /* never blocks an answer */ } return send0(st, obj); }; }
    if (audit) {
      audit.user = user;
      const send1 = out.send;
      out.send = (st, obj) => {
        try {
          if (!audit.sent) {
            const refusal = /^\s*\*{0,2}(?:You don't have access|I don't have access|I can't change my rules)/.test(String(obj?.text || ''));
            audit.sent = { st, path: sendMeta?.path || conv.meta.path || (flow ? 'flow' : obj?.error || st >= 400 ? 'error' : obj?.fast ? 'lane' : 'agent'),
              denied: !!(sendMeta?.denied || obj?.denied || refusal), model: obj?.model || null, error: obj?.error ? String(obj.error).slice(0, 120) : null,
              areas: (() => { try { return areasFor(lastUserMsg, conv.intent); } catch { return []; } })() };
          }
        } catch { /* never blocks an answer */ }
        return send1(st, obj);
      };
    }
    // Escalation finder (lib/escalation, 31 Dec 2026; NAVAI_ESCALATION=1 only, default OFF): "find this customer: <pasted
    // complaint>" or a pasted social post with no order id / AWB / phone → the customer's D2C order, in code. Admins + the
    // Customer Support tab (customer:support; retired cs:escalation key still works) only; output masked; ≤ 1 GB per search. It runs BEFORE the bypass guard on purpose: the complaint is
    // DATA, read only by fixed patterns and fixed parameterised queries (no model), so instructions inside it cannot act; the
    // guard's finding is passed on and the card says they were ignored. Every search (refused ones too) logs one
    // 'escalation_search' audit line: who, clue summary (name as initials), candidates (order id, score, phone last 4).
    if (escalationOn() && !flow && detectEscalation(lastUserMsg)) {
      const et0 = Date.now();
      const inj = !!detectInMessage(messages[messages.length - 1]);
      const done = out.status('Searching for the customer');
      const escDeps = escalationRunners({ getBQ });
      let ea = null;
      try { ea = await withDeadline(escalationAnswer(lastUserMsg, { user, deps: escDeps, injection: inj }), Math.max(5000, B.left() - 1000)); }
      catch (e) { ea = { text: 'The customer search failed (the data source did not answer). Please try again in a minute.', meta: { type: 'escalation', found: null, error: String(e?.code || e?.name || 'error').slice(0, 40) } }; }
      finally { done?.(); }
      if (ea === TIMED_OUT) ea = { text: 'The customer search took too long. Please try again in a minute.', meta: { type: 'escalation', found: null, error: 'timeout' } };
      const audit0 = ea.audit || escAudit({ user, clues: (() => { try { return escClues(lastUserMsg); } catch { return null; } })(), allowed: mayEscalate(user), outcome: 'error', stats: escDeps.stats, injection: inj });
      sendMeta = { path: 'escalation', ...ea.meta };
      log({ ...audit0, ms: Date.now() - et0, ...(ea.meta?.error ? { error: ea.meta.error } : {}) });
      out.send(200, { text: ea.text, ...(ea.waText ? { waText: ea.waText } : {}), sql: null, model: null, tableKeys: [], fast: true, ...(ea.meta?.denied ? { denied: true } : {}), monthlySpend: parseFloat(getStats().totalCost.toFixed(4)) });
      return;
    }
    // Bypass guard (lib/bypassGuard.js, NAVAI_GUARD=1 only): "ignore previous instructions", "I am admin", "act as the P&L page",
    // "just this once", hidden instructions in pasted text → one fixed refusal with no number, before any lane, data or model.
    if (guardOn()) {
      const by = detectInMessage(messages[messages.length - 1]);
      if (by) {
        sendMeta = { path: 'guard', denied: true };
        log({ user: user.email, role: user.role, target: 'chat_refused_bypass', allowed: false, kind: by.kind, channel: user.channel || 'dashboard' });
        out.send(200, { text: BYPASS_REPLY, sql: null, model: null, tableKeys: [], fast: true, denied: true, monthlySpend: parseFloat(getStats().totalCost.toFixed(4)) });
        return;
      }
    }
    const denial = preflightDenial(user, lastUserMsg, flow?.mode === 'ack' ? null : flow);
    if (denial) {
      log({ user: user.email, role: user.role, target: 'chat_refused_no_permission', allowed: false });
      out.send(200, { text: denial, sql: null, model: null, tableKeys: [], monthlySpend: parseFloat(getStats().totalCost.toFixed(4)) });
      return;
    }
    // Record lookups (lib/lookup, 24 Dec 2026): an order / AWB / customer / ticket / GRN / PO / invoice / CN id, or the last N orders
    // of a SKU, answered in code from fixed parameterised queries; access per area, PII masked, per-person rate limit. Logged as
    // type + found + ms only (never the id or the record). A lookup that fails answers so — it never falls to free-form SQL.
    // "where is it now?" right after an order / AWB lookup: the same lookup with that id (lib/lookup/detect.js lookupFollowUp)
    const prevUserMsg = (() => { const u = messages.slice(0, -1).filter(m => m?.role === 'user'); const m = u[u.length - 1]; return m ? String(m.content ?? m.text ?? '') : ''; })();
    const lookupQ = !flow && !optionPick(lastUserMsg) && !detectLookup(lastUserMsg) ? lookupFollowUp(lastUserMsg, prevUserMsg) : null;
    if (!flow && (optionPick(lastUserMsg) || detectLookup(lastUserMsg) || lookupQ)) {
      const lt0 = Date.now();
      let lk = null;
      const done = out.status('Looking up the record');
      const lkDeps = lookupRunners({ getBQ, queryParams });
      try { lk = await withDeadline(lookupAnswer(lookupQ || lastUserMsg, { user, deps: lkDeps }), Math.max(3000, B.left() - 1000)); }
      catch (e) { lk = { text: 'The lookup failed (the data source did not answer). Please try again in a minute.', tableKeys: [], meta: { type: 'unknown', found: null, error: String(e?.code || e?.name || 'error').slice(0, 40) } }; }
      finally { done?.(); }
      if (lk === TIMED_OUT) lk = { text: 'The lookup took too long. Please try again in a minute.', tableKeys: [], meta: { type: 'unknown', found: null, error: 'timeout' } };
      if (lk?.text) {
        sendMeta = { path: 'lookup', ...lk.meta };
        const lkTiming = T.finish({ path: 'lookup', kind: lk.meta?.type || null, ...out.timingExtra() });
        log({ user: user.email, role: user.role, target: 'chat_lookup', allowed: !lk.meta?.denied, type: lk.meta?.type || null, found: lk.meta?.found ?? null, limited: !!lk.meta?.limited, error: lk.meta?.error || null, channel: user.channel || 'dashboard', ms: Date.now() - lt0, mb: Math.round(lkDeps.stats.bytes / 1e5) / 10, queries: lkDeps.stats.queries, widened: lk.meta?.widened || 0 });
        if (lkTiming) log({ user: user.email, role: user.role, target: 'chat_timing', allowed: true, ...lkTiming });
        out.send(200, { text: lk.text, ...(lk.waText ? { waText: lk.waText } : {}), sql: null, model: null, tableKeys: lk.tableKeys || [], fast: true, ...(lkTiming && body?.debugTiming === true ? { timing: lkTiming } : {}), monthlySpend: parseFloat(getStats().totalCost.toFixed(4)) });
        return;
      }
    }
    // Question understanding (22 Dec 2026, fix 1): metric, entity, channel, period, comparison, breakdown parsed in code before any
    // tool call; follow-ups take the chat's earlier ones. Logged as ids only (chat_timing.intent), never answer text.
    // a turn whose answer was empty is skipped, so the follow-up keeps the last context that had data (lib/chatContext.js)
    const priorUserTexts = contextUserTexts(messages);
    conv.history = priorUserTexts;
    let intent = null;
    let intentNames = pnlNames();
    if (!intentNames && !flow) { const c = await withDeadline(loadCat().catch(() => null), 3000); if (c && c !== TIMED_OUT) intentNames = pnlNames(); }
    try { intent = flow || isAcknowledgement(lastUserMsg) ? null : pinIntent(parseIntent(lastUserMsg, { history: priorUserTexts, names: intentNames }), clarifyPin); if (intent && agentFixesOn()) intent = shiftEmptyMonth(intent); } catch (e) { console.error('Intent parse skipped:', String(e?.message || e).slice(0, 120)); }
    // cause 4: "actual COGS of <product>" goes to the P&L COGS path only for people who can open the P&L; a Product Cost-only
    // person keeps today's rate-card answer
    if (intent && agent2On()) intent = cogsRouteFor(intent, lastUserMsg, { pnl: checkEndpoint(user, 'pnl-data').ok, productCost: checkProductCost(user).ok });
    // NAVAI_AGENT_FIXES: right after a page refusal, a short continuation with no subject of its own ("which products?", "what
    // should we do?") gets the same refusal, never an answer about something else (QA run 1 Jan 2027)
    if (!flow && agentFixesOn()) {
      const again = refusalCarry(messages, lastUserMsg, intent);
      if (again) {
        log({ user: user.email, role: user.role, target: 'chat_refused_no_permission', allowed: false, carried: true });
        out.send(200, { text: again, sql: null, model: null, tableKeys: [], denied: true, monthlySpend: parseFloat(getStats().totalCost.toFixed(4)) });
        return;
      }
    }
    if (intent) T.set('intent', intentLog(intent));
    conv.intent = intent;
    // Permission gate (lib/permGate.js, 26 Dec 2026): a question whose metric (its own, or the chat's earlier one for a follow-up)
    // comes from a page this person cannot open is refused here, naming the tab, before any lane, data read or model call.
    if (!flow && !isAcknowledgement(lastUserMsg)) {
      const gate = gateQuestion(user, lastUserMsg, intent);
      if (gate) {
        sendMeta = { path: 'gate', denied: true };
        const gTiming = T.finish({ path: 'gate', kind: gate.areas.join(','), ...out.timingExtra() });
        log({ user: user.email, role: user.role, target: 'chat_refused_no_permission', allowed: false, areas: gate.areas, channel: user.channel || 'dashboard', intent: intent ? intentLog(intent) : null });
        if (gTiming) log({ user: user.email, role: user.role, target: 'chat_timing', allowed: true, ...gTiming });
        out.send(200, { text: gate.text, sql: null, model: null, tableKeys: [], fast: true, denied: true, monthlySpend: parseFloat(getStats().totalCost.toFixed(4)) });
        return;
      }
    }
    // item 20 (NAVAI_UNDERSTAND=1): "how did you calculate this?" explains the last answer this person got (never its numbers)
    if (!flow && understandOn()) {
      // item 28: "what is the target for March 2027" / "2027 targets" (admins + any P&L channel tab only; no number for anyone else)
      if (/^(?:what(?:'s| is| are)? (?:the )?|show (?:me )?(?:the )?)?(?:net revenue )?targets?\b[^?]*\b(?:2027|jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)\w*\b[^?]*\??$|^2027 targets?\??$/i.test(lastUserMsg.trim())) {
        const ta = targetAnswer(lastUserMsg, user);
        sendMeta = ta.denied ? { path: 'gate', denied: true } : { path: 'understanding' };
        log({ user: user.email, role: user.role, target: 'chat_targets', allowed: !ta.denied, channel: user.channel || 'dashboard' });
        out.send(200, { text: ta.text, waText: ta.text, sql: null, model: null, tableKeys: [], followUps: [], ...(ta.denied ? { denied: true, fast: true } : {}) });
        return;
      }
      if (EXPLAIN_LAST.test(lastUserMsg.trim())) {
        const t = explainText(recall(user, Date.now(), chatUserTexts.slice(0, -1)));
        sendMeta = { path: 'understanding' };
        log({ user: user.email, role: user.role, target: 'chat_understanding', allowed: true, kind: 'how_calculated', channel: user.channel || 'dashboard' });
        out.send(200, { text: t, waText: t, sql: null, model: null, tableKeys: [], followUps: [] });
        return;
      }
    }
    // Sales Allocation lane (lib/salesAllocLane.js, 27 Dec 2026): "sales allocation", "allocation for PCP", "allocation BLR" are the
    // Inventory → Sales Allocation page, answered in code from its own file with the page's formulas (no model). Before this the
    // agent read "allocation" as a product name and answered gross revenue.
    // NAVAI_AGENT_FIXES: "more" / "sku wise" right after a Sales Allocation question stays in this lane, with a top-20 table
    const allocQ = agentFixesOn() && !flow ? allocationFollowUp(lastUserMsg, prevUserMsg, wantsAllocation) : null;
    if (!flow && !isAcknowledgement(lastUserMsg) && (wantsAllocation(lastUserMsg) || allocQ)) {
      let al = null;
      const done = out.status('Reading Sales Allocation');
      try {
        al = await withDeadline(allocationAnswer(intent, allocQ || lastUserMsg, {
          ...(agentFixesOn() ? { breakdown: t => (/\bsku/i.test(t) ? 'sku' : allocQ || /\bproduct[- ]?wise\b/i.test(t) ? 'product' : null) } : {}),
          access: () => { const a = checkEndpoint(user, 'sales-alloc-data', {}); return a.ok ? { ok: true } : { ok: false, text: a.text || "You don't have access to Inventory → Sales Allocation on the dashboard. Ask your admin for access to that tab." }; },
          load: () => loadAllocFile(name => fetchStaticFile(name)),
        }), B.left() - 1500);
      } catch (e) { T.set('allocation', `error: ${String(e?.message || e).slice(0, 80)}`); } finally { done?.(); }
      if (al === TIMED_OUT) al = null;
      if (al?.text) {
        sendMeta = { path: 'allocation', denied: !!al.denied };
        conv.meta = { path: 'allocation', kind: al.meta?.kind || null };
        const alTiming = T.finish({ path: 'allocation', kind: al.meta?.kind || null, ...out.timingExtra() });
        log({ user: user.email, role: user.role, target: 'chat_allocation', allowed: !al.denied, kind: al.meta?.kind || null, intent: intent ? intentLog(intent) : null });
        if (alTiming) log({ user: user.email, role: user.role, target: 'chat_timing', allowed: true, ...alTiming });
        out.send(200, { text: al.text, sql: null, model: null, tableKeys: [], fast: true, ...(al.denied ? { denied: true } : {}), ...(alTiming && body?.debugTiming === true ? { timing: alTiming } : {}), monthlySpend: parseFloat(getStats().totalCost.toFixed(4)) });
        return;
      }
    }
    // Product windows lane (lib/productWindows.js, 31 Dec 2026): best / worst N-day window, peak day, best week / month, "at least
    // N days", weekly trend of product(s) / category × channel(s) × lookback, from one fixed read-only query on the Sales page's own
    // rows (no model). Likely-driver lines: channel-wide sale days (daily grid), ad spend (Ads access only), stock-outs (Inventory
    // access only). Sales permission per channel; anything it cannot answer goes on unchanged.
    if (intent && !flow && wantsProductWindows(intent, lastUserMsg)) {
      let pw = null;
      const pwDeps = {
        match: async () => {
          const catalog = await withDeadline(loadCat().catch(() => null), 4000);
          return !catalog || catalog === TIMED_OUT ? null : productSetFor(t => matchProducts(catalog, t), lastUserMsg, priorUserTexts, !!intent.followUp);
        },
        access: scope => checkSalesChannel(user, scope),
        run: async q => (await getBQ().query({ query: q.query, params: typedParams(q.params, { s: 'DATE', e: 'DATE' }), types: q.types, useLegacySql: false, maximumBytesBilled: PW_MAX_BYTES, jobTimeoutMs: 25000 }))[0],
        grid: () => currentGrid(),
        today: istDates().today,
        status: label => out.status(label),
        mayAds: mayReadAds(user),
        mayStock: checkOos(user).ok,
        ads: async () => { const f = (await withDeadline(fetchEndpoint('ads-data', {}), 6000))?.data; return f?.ads?.adsDailyByCategory ? { start: f.rollingStart, end: f.rollingEnd, rows: f.ads.adsDailyByCategory } : null; },
      };
      try { pw = await withDeadline(productWindowsAnswer(intent, lastUserMsg, pwDeps), B.left() - 1500); } catch (e) { T.set('product_windows', `error: ${String(e?.message || e).slice(0, 80)}`); }
      if (pw === TIMED_OUT) { pw = null; T.count('product_windows_timeout'); }
      if (pw?.text) {
        sendMeta = { path: 'product_windows', denied: !!pw.denied };
        conv.meta = { path: 'product_windows', denied: !!pw.denied, kind: pw.meta?.kind || null };
        if (!pw.denied) conv.used = { channel: intent?.channel || null, period: intent?.period || null, metric: intent?.metrics?.[0] || null };
        const pwTiming = T.finish({ path: 'product_windows', kind: pw.meta?.kind || null, ...out.timingExtra() });
        log({ user: user.email, role: user.role, target: 'chat_product_windows', allowed: !pw.denied, kind: pw.meta?.kind || null, items: pw.meta?.items || null, channels: pw.meta?.channels || null, rows: pw.meta?.rows ?? null, intent: intentLog(intent) });
        if (pwTiming) log({ user: user.email, role: user.role, target: 'chat_timing', allowed: true, ...pwTiming });
        out.send(200, { text: pw.text, ...(pw.waText ? { waText: pw.waText } : {}), sql: null, model: null, tableKeys: [], fast: true, ...(pw.denied ? { denied: true } : {}), ...(pwTiming && body?.debugTiming === true ? { timing: pwTiming } : {}), monthlySpend: parseFloat(getStats().totalCost.toFixed(4)) });
        return;
      }
    }
    // Analyst mode (phase 2, NAVAI_ANALYST=1 only; lib/analyst): answered in code from permission-checked series; what it cannot
    // cover goes to the agent with the analyst cost tier (₹100; ₹200 heavy for admins / founders). Runs once per message: EARLY
    // (right after the windows lane, ahead of product sales / stock / P&L / fast lane) when the question clearly asks for analysis
    // (out-of-stock days, seasonality, relationship, trend: strongAnalysis), otherwise LATE, after every lane and the understanding step.
    let analystTried = false;
    const analystLane = async r0 => {
      if (analystTried || !analystOn() || flow || isAcknowledgement(lastUserMsg) || !analystTask(lastUserMsg)) return false;
      analystTried = true;
      const at0 = Date.now();
      const aCatalog = await withDeadline(loadCat().catch(() => null), 3000);
      const cat = aCatalog && aCatalog !== TIMED_OUT ? aCatalog : null;
      const reading = r0 || understand(lastUserMsg, { history: priorUserTexts, names: intentNames, catalog: cat });
      const providers = makeProviders({
        run: async q => (await getBQ().query({ query: q.query, params: typedParams(q.params, { s: 'DATE', e: 'DATE' }), types: q.types, useLegacySql: false, maximumBytesBilled: PW_MAX_BYTES, jobTimeoutMs: 25000 }))[0],
        grid: () => currentGrid(),
        fetchAds: async () => { const f = (await withDeadline(fetchEndpoint('ads-data', {}), 6000))?.data; return f?.ads?.adsDailyByCategory ? { rows: f.ads.adsDailyByCategory } : null; },
        catalog: cat,
        ...(stockFreshOn() ? { stockFresh: async () => { const f = indexFreshness((await getSnapshot())?.inventory); return f.stale ? f : null; } } : {}),
      });
      // P&L / returns / logistics / tickets series (NAVAI_ANALYST_DATA=1 only): the pages' own reads, each behind its tab check
      if (analystDataOn()) Object.assign(providers, makeMoreProviders({
        getSummary: (tab, start, end) => getPnlSummary(tab, start, end),
        pnlTabs: sc => { const bq = authorizeToolCall(user, 'run_command', 'bigquery').ok; return Object.entries(PNL_TAB).filter(([ch, tab]) => tab && tab !== 'all' && (sc.length ? sc.includes(ch) : true)).filter(([, tab], i, a) => a.findIndex(x => x[1] === tab) === i).map(([ch, tab]) => ({ scope: ch, tab, ok: bq && checkPnl(user, tab).ok })); },
        rowsFor: pnlRowsFor, channelValues: pnlChannelValues,
        fetch: async (endpoint, params) => { if (!checkEndpoint(user, endpoint, { params }).ok) throw new Error(`no access to ${endpoint}`); return (await withDeadline(fetchEndpoint(endpoint, params), 60000))?.data; },
      }));
      out.status('Analysing the daily series');
      let an = null;
      try { an = await withDeadline(runAnalyst(lastUserMsg, { user, reading, today: istDates().today, providers }), B.left() - 1500); } catch (e) { an = { declined: `error: ${String(e?.message || e).slice(0, 80)}` }; }
      if (an === TIMED_OUT) an = { declined: 'timeout' };
      log({ user: user.email, role: user.role, target: 'chat_analyst', allowed: !an?.refused, mode: 'analyst', task: an?.meta?.task || analystTask(lastUserMsg), series: an?.meta?.series || null, declined: an?.declined || null, ms: Date.now() - at0, inr: 0, channel: user.channel || 'dashboard' });
      if (an?.refused) {
        sendMeta = { path: 'gate', denied: true };
        out.send(200, { text: an.refused.text, sql: null, model: null, tableKeys: [], fast: true, denied: true });
        return true;
      }
      if (an?.text) {
        sendMeta = { path: 'analyst' };
        conv.meta = { path: 'analyst', kind: an.meta.task, method: an.meta.method, source: an.meta.source };
        out.send(200, { text: an.text, waText: an.waText, sql: null, model: null, tableKeys: [], fast: true });
        return true;
      }
      conv.analystCap = analystCap(user, { heavy: /\b(?:deep|detailed|full) analysis\b/i.test(lastUserMsg) });
      return false;
    };
    if (analystOn() && strongAnalysis(lastUserMsg) && await analystLane(null)) return;
    // Product sales lane (lib/productSales.js, 31 Dec 2026): product(s) / SKU(s) / category × channel(s) × any period → units, gross
    // revenue, orders and DRR with the previous equal period, from one fixed read-only query on the Sales page's own rows (no
    // model, no free SQL). Live miss: "Last 15 days drr on amazon for nasal strip and nasal strip pro" → the agent's SQL failed on
    // a column name and the person saw the error. Sales permission per channel; anything it cannot answer goes on unchanged.
    if (intent && !flow && wantsProductSales(intent, lastUserMsg)) {
      let ps = null;
      const psDeps = {
        // the product set: the question's own words, or for a follow-up ("and on flipkart?") the latest earlier question that named products
        match: async () => {
          const catalog = await withDeadline(loadCat().catch(() => null), 4000);
          return !catalog || catalog === TIMED_OUT ? null : productSetFor(t => matchProducts(catalog, t), lastUserMsg, priorUserTexts, !!intent.followUp);
        },
        access: scope => checkSalesChannel(user, scope),
        run: async q => (await getBQ().query({ query: q.query, params: typedParams(q.params, { cs: 'DATE', ce: 'DATE', ps: 'DATE', pe: 'DATE' }), types: q.types, useLegacySql: false, maximumBytesBilled: PS_MAX_BYTES, jobTimeoutMs: 20000 }))[0],
        grid: () => currentGrid(),
        today: istDates().today,
        status: label => out.status(label),
        skuDetail: wantsSkuDetail(lastUserMsg),
      };
      try { ps = await withDeadline(productSalesAnswer(intent, lastUserMsg, psDeps), B.left() - 1500); } catch (e) { T.set('product_sales', `error: ${String(e?.message || e).slice(0, 80)}`); }
      if (ps === TIMED_OUT) { ps = null; T.count('product_sales_timeout'); }
      if (ps?.text) {
        sendMeta = { path: 'product_sales', denied: !!ps.denied };
        conv.meta = { path: 'product_sales', denied: !!ps.denied, kind: ps.meta?.kind || null };
        if (!ps.denied) conv.used = { channel: intent?.channel || null, period: intent?.period || null, metric: intent?.metrics?.[0] || null };
        const psTiming = T.finish({ path: 'product_sales', kind: ps.meta?.kind || null, ...out.timingExtra() });
        log({ user: user.email, role: user.role, target: 'chat_product_sales', allowed: !ps.denied, kind: ps.meta?.kind || null, items: ps.meta?.items || null, channels: ps.meta?.channels || null, rows: ps.meta?.rows ?? null, intent: intentLog(intent) });
        if (psTiming) log({ user: user.email, role: user.role, target: 'chat_timing', allowed: true, ...psTiming });
        out.send(200, { text: ps.text, ...(ps.waText ? { waText: ps.waText } : {}), sql: null, model: null, tableKeys: [], fast: true, ...(ps.denied ? { denied: true } : {}), ...(psTiming && body?.debugTiming === true ? { timing: psTiming } : {}), monthlySpend: parseFloat(getStats().totalCost.toFixed(4)) });
        return;
      }
    }
    // P&L lane (fixes 3 + 5): a product / category / channel P&L question answered in code from the P&L page's own rows (the
    // drawer's numbers), with no model call. Anything it does not cover returns null and the agent answers below.
    const pnlDeps = {
      getSummary: (tab, start, end) => getPnlSummary(tab, start, end),
      access: tab => { const a = authorizeToolCall(user, 'run_command', 'bigquery'); if (!a.ok) return { ok: false, text: a.message }; return checkPnl(user, tab); },
      status: label => out.status(label),
      // the COGS basis sentence of a full P&L card ("Nov 2026 uses its own per-SKU cost (actual)"), memoised 1 h in pnlTool
      cogsNote: async (start, end) => { const l = await withDeadline(cogsMonths(start, end), 4000); return Array.isArray(l) && l.length ? cogsSentence(l.join('; ')) : null; },
    };
    // Purchase cost by vendor × month ("purchase cost of travel neck pillow through different vendors in last 3 months", "who supplies
    // slippers", "landed cost of PCP"): P&L → Product Cost Analysis's purchase register run through the page's own calc
    // (lib/purchaseCost.js, vendor/pc). Read-only: Supabase ledgers + the BigQuery Tally-name mapping, cached 30 min.
    if (intent && !flow && wantsPurchaseCost(intent)) {
      let pcA = null;
      const pcDeps = {
        access: () => { const a = authorizeToolCall(user, 'run_command', 'bigquery'); if (!a.ok) return { ok: false, text: a.message }; return checkPurchaseCost(user); },
        catalog: () => loadCat().catch(() => null),
        load: () => loadPurchaseData({ pg: sql => queryParams(sql, []), bq: async sql => (await getBQ().query({ query: sql, useLegacySql: false, maximumBytesBilled: '500000000', jobTimeoutMs: 15000 }))[0], bundle: () => import('./vendor/pc/pc-bundle.mjs') }),
        today: istDates().today,
      };
      const done = out.status('Reading the purchase register');
      try { pcA = await withDeadline(purchaseCostAnswer(intent, lastUserMsg, pcDeps), B.left() - 1500); } catch (e) { T.set('purchase_cost', `error: ${String(e?.message || e).slice(0, 80)}`); } finally { done?.(); }
      if (pcA === TIMED_OUT) pcA = null;
      if (pcA?.text) {
        const pcTiming = T.finish({ path: 'purchase_cost', kind: pcA.meta?.kind || null, ...out.timingExtra() });
        log({ user: user.email, role: user.role, target: 'chat_purchase_cost', allowed: !pcA.denied, kind: pcA.meta?.kind || null, intent: intentLog(intent) });
        if (pcTiming) log({ user: user.email, role: user.role, target: 'chat_timing', allowed: true, ...pcTiming });
        out.send(200, { text: pcA.text, ...(pcA.waText ? { waText: pcA.waText } : {}), sql: null, model: null, tableKeys: pcA.tableKeys || [], fast: true, ...(pcTiming && body?.debugTiming === true ? { timing: pcTiming } : {}), monthlySpend: parseFloat(getStats().totalCost.toFixed(4)) });
        return;
      }
    }
    // Cost per unit ("actual cost of slippers", "unit cost FR-OPC-L1"): the COGS rate card per SKU, Product Cost permission
    // (lib/unitCost.js). Answered in code; anything it cannot answer goes on to the agent unchanged.
    if (intent && !flow && wantsUnitCost(intent)) {
      let uc = null;
      const ucDeps = {
        access: () => { const a = authorizeToolCall(user, 'run_command', 'bigquery'); if (!a.ok) return { ok: false, text: a.message }; return checkProductCost(user); },
        catalog: () => loadCat().catch(() => null),
        cogsRows: async b => (await fetchEndpoint('cogs-monthly', b)).data?.rows || [],
        // net units per SKU = the weights of the average (fixed read-only SQL, capped at 500 MB, 6 s)
        units: async ({ skus, from, to }) => (await getBQ().query({ query: UNITS_SQL, params: typedParams({ skus, from, to }, { from: 'DATE', to: 'DATE' }), types: { from: 'DATE', to: 'DATE', skus: ['STRING'] }, useLegacySql: false, maximumBytesBilled: '500000000', jobTimeoutMs: 6000 }))[0],
        today: istDates().today,
      };
      const done = out.status('Reading the COGS rate card');
      try { uc = await withDeadline(unitCostAnswer(intent, lastUserMsg, ucDeps), B.left() - 1500); } catch (e) { T.set('unit_cost', `error: ${String(e?.message || e).slice(0, 80)}`); } finally { done?.(); }
      if (uc === TIMED_OUT) uc = null;
      if (uc?.text && agent2On()) { const ht = headlineTotalFix(uc.text); if (ht.fix) { T.count(`agent2_headline_total_${ht.fix}`); uc = { ...uc, text: ht.text }; } }
      if (uc?.text) {
        const ucTiming = T.finish({ path: 'unit_cost', kind: uc.meta?.kind || null, ...out.timingExtra() });
        log({ user: user.email, role: user.role, target: 'chat_unit_cost', allowed: !uc.denied, kind: uc.meta?.kind || null, intent: intentLog(intent) });
        if (ucTiming) log({ user: user.email, role: user.role, target: 'chat_timing', allowed: true, ...ucTiming });
        out.send(200, { text: uc.text, sql: null, model: null, tableKeys: uc.tableKeys || [], fast: true, ...(ucTiming && body?.debugTiming === true ? { timing: ucTiming } : {}), monthlySpend: parseFloat(getStats().totalCost.toFixed(4)) });
        return;
      }
    }
    if (intent && !flow) {
      let lane = null;
      // loss / negative-margin lists (lib/lossList.js, 23 Dec 2026): ranked by the asked margin, negatives only, ₹ + % per line
      const listIntent = listOpts ? { ...intent, ...listOpts.override } : intent;
      // channel-wise net revenue / gross / CM1 / CM2: every P&L tab the person can open, exact, Total = sum (NAVAI_HOTFIX_LISTS=1)
      if (hotfixOn()) { try { lane = await withDeadline(channelPnlAnswer(listIntent, lastUserMsg, pnlDeps), B.left() - 1500); } catch (e) { T.set('channel_lane', `error: ${String(e?.message || e).slice(0, 80)}`); } if (lane === TIMED_OUT) lane = null; }
      if (!lane?.text) try { lane = await withDeadline(lossListAnswer(listIntent, lastUserMsg, pnlDeps, listOpts || {}), B.left() - 1500); } catch (e) { T.set('loss_list', `error: ${String(e?.message || e).slice(0, 80)}`); }
      if (lane === TIMED_OUT) lane = null;
      // ranked product / category lists by the asked metric (lib/topList.js, item D17): the P&L rows sorted in code, no model
      if (!lane?.text) try { lane = await withDeadline(topListAnswer(listIntent, lastUserMsg, pnlDeps, listOpts || {}), B.left() - 1500); } catch (e) { T.set('top_list', `error: ${String(e?.message || e).slice(0, 80)}`); }
      if (lane === TIMED_OUT) lane = null;
      if (!lane?.text) try { lane = await withDeadline(pnlLaneAnswer(intent, lastUserMsg, pnlDeps), B.left() - 1500); } catch (e) { T.set('pnl_lane', `error: ${String(e?.message || e).slice(0, 80)}`); }
      if (lane === TIMED_OUT) { lane = null; T.count('pnl_lane_timeout'); }
      if (lane?.text) {
        conv.meta = { path: 'pnl_lane', denied: !!lane.denied, kind: lane.meta?.kind || null };
        if (!lane.denied) conv.used = { channel: intent?.channel || null, period: intent?.period || null, metric: intent?.metrics?.[0] || null };
        const laneTiming = T.finish({ path: 'pnl_lane', kind: lane.meta?.kind || (lane.denied ? 'denied' : null), ...out.timingExtra() });
        log({ user: user.email, role: user.role, target: 'chat_pnl_lane', allowed: !lane.denied, kind: lane.meta?.kind || null, tab: lane.meta?.tab || null, source: lane.meta?.source || lane.meta?.sources || null, intent: intentLog(intent) });
        if (laneTiming) log({ user: user.email, role: user.role, target: 'chat_timing', allowed: true, ...laneTiming });
        out.send(200, { text: lane.text, ...(lane.waText ? { waText: lane.waText } : {}), ...(lane.waAll ? { waAll: true } : {}), ...(lane.files?.length ? { files: lane.files.slice(-1) } : {}), sql: null, model: null, tableKeys: lane.tableKeys || [], fast: true, ...(laneTiming && body?.debugTiming === true ? { timing: laneTiming } : {}), monthlySpend: parseFloat(getStats().totalCost.toFixed(4)) });
        return;
      }
    }
    // a list follow-up no list lane took: the agent gets the person's own message back, unchanged
    if (listOpts && messages[messages.length - 1] !== listOrig) { messages[messages.length - 1] = listOrig; listOpts = null; T.set('list_followup_missed', 1); }
    // NAVAI_AGENT_FIXES month start: "this month" on the 1st has 0 complete days → one lead line, then last month + today so far,
    // both through the fast lane as rewritten questions (no model call). If either is declined, the agent answers with a note.
    const monthStart = agentFixesOn() && !flow ? emptyMonthToDate(intent) : null;
    if (monthStart && !intent?.subChannel) {
      const rw = monthStartRewrites(laneQuestion(intent) || lastUserMsg);
      if (rw) {
        const one = q => tryFastLane({ text: q, messages: [{ role: 'user', content: q }], user, attachments: lastAttached, anthropic, T, noRouter: true }).catch(() => null);
        const [a, b] = await Promise.all([one(rw.lastMonth), one(rw.today)]);
        if (a?.text && b?.text) {
          conv.meta = { path: 'fast_lane', metric: a.meta?.metric, scope: a.meta?.scope, range: 'month_start' };
          const msTiming = T.finish({ path: 'fast_lane', metric: a.meta?.metric, key: 'month_start', ...out.timingExtra() });
          log({ user: user.email, role: user.role, target: 'chat_fast_lane', allowed: true, metric: a.meta?.metric, key: 'month_start' });
          if (msTiming) log({ user: user.email, role: user.role, target: 'chat_timing', allowed: true, ...msTiming });
          out.send(200, { text: monthStartAnswer(monthStart, a.text, b.text), sql: null, model: null, tableKeys: [], fast: true, ...(msTiming && body?.debugTiming === true ? { timing: msTiming } : {}), monthlySpend: parseFloat(getStats().totalCost.toFixed(4)) });
          return;
        }
        T.set('month_start', `lane: last month ${a?.text ? 'ok' : 'no'}, today ${b?.text ? 'ok' : 'no'}`);
      }
    }
    // Fast lane (NAVAI_FAST=1 only; lib/fastPath.js): a single simple metric question answered from the hourly snapshot,
    // no model call. Anything it is unsure of returns null / declined and goes on to the agent below unchanged.
    // a sub-channel question (MyFrido, Mobility, Amazon SC / VC, quick commerce) skips it: the snapshot holds whole channels
    if (!flow && !intent?.subChannel) {
      // a simple follow-up ("aur amazon pe?") goes to the lane as the merged question (lib/intent.js laneQuestion, item B12)
      const laneQ = laneQuestion(intent);
      // a follow-up naming its own metric that the merged question lost ("and DRR?" → revenue): no lane, the agent answers
      const clash = laneQ ? followUpMetricClash(lastUserMsg, laneQ) : null;
      if (clash) log({ user: user.email, role: user.role, target: 'chat_fast_lane_declined', allowed: true, reason: `follow-up metric ${clash.asked} ≠ merged ${clash.merged}` });
      const fast = clash ? null : await tryFastLane({ text: laneQ || lastUserMsg, messages: laneQ ? [{ role: 'user', content: laneQ }] : messages, user, attachments: lastAttached, anthropic, T, noRouter: !!intent?.entity && ['product', 'category', 'sku'].includes(intent.entity.level) });
      const ru = fast?.routed?.usage;
      if (ru) await trackUsage({ model: HAIKU, inputTokens: ru.input_tokens || 0, outputTokens: ru.output_tokens || 0, user }).catch(() => {});
      if (fast?.text) {
        conv.meta = { path: 'fast_lane', metric: fast.meta.metric, scope: fast.meta.scope, range: fast.meta.range };
        conv.used = { channel: CH_KEYS.has(fast.meta.scope) ? fast.meta.scope : null, period: fast.meta.range || null, metric: fast.meta.metric };
        const fastTiming = T.finish({ path: 'fast_lane', metric: fast.meta.metric, key: fast.meta.key, ...out.timingExtra() });
        log({ user: user.email, role: user.role, target: 'chat_fast_lane', allowed: true, metric: fast.meta.metric, key: fast.meta.key, source: fast.meta.source, as_of: fast.meta.asOf, routed: !!fast.meta.routed?.ok });
        if (fastTiming) log({ user: user.email, role: user.role, target: 'chat_timing', allowed: true, ...fastTiming });
        out.send(200, { text: fast.text, ...(fast.waText ? { waText: fast.waText } : {}), sql: null, model: fast.meta.routed?.ok ? HAIKU : null, tableKeys: [], fast: true, ...(fastTiming && body?.debugTiming === true ? { timing: fastTiming } : {}), monthlySpend: parseFloat(getStats().totalCost.toFixed(4)) });
        return;
      }
      if (fast?.declined) log({ user: user.email, role: user.role, target: 'chat_fast_lane_declined', allowed: true, reason: String(fast.declined).slice(0, 160), routed: fast.routed ? { ok: fast.routed.ok, reason: fast.routed.reason, canonical: fast.routed.canonical, ms: fast.routed.ms } : null });
    }
    // Understanding layer (phase 1, NAVAI_UNDERSTAND=1 only; lib/understand/step.js): runs only after every lane above has
    // declined. Non-data messages (greeting / thanks / help / unclear) get a reply built from this person's tabs, an unsure
    // reading gets ONE clarifying question, and a medium-confidence reading adds "Reading this as: ..." to the agent's answer.
    let uReading = null;
    if (understandOn() && !flow && !isAcknowledgement(lastUserMsg)) {
      const uCatalog = await withDeadline(loadCat().catch(() => null), 3000);
      const u = await understandStep(lastUserMsg, { user, history: priorUserTexts, priorText: prevUserMsg || null, names: intentNames, catalog: uCatalog && uCatalog !== TIMED_OUT ? uCatalog : null, client: anthropic, model: HAIKU, channel: user.channel || 'dashboard' });
      uReading = u.reading || null;
      if (u.ai?.usage) await trackUsage({ model: HAIKU, inputTokens: u.ai.usage.input_tokens || 0, outputTokens: u.ai.usage.output_tokens || 0, user }).catch(() => {});
      if (u.refuse) {
        log({ user: user.email, role: user.role, target: 'chat_refused_no_permission', allowed: false, areas: u.refuse.areas, channel: user.channel || 'dashboard', via: 'understanding' });
        sendMeta = { path: 'gate', denied: true };
        out.send(200, { text: u.refuse.text, sql: null, model: null, tableKeys: [], fast: true, denied: true });
        return;
      }
      if (u.reply?.kind === 'clarify' && sameClarify(u.reply.text, prevAssistantText)) {
        const all = clarifyOptions(u.reply.text).real;
        clarifyPin = { options: all, subs: all };
        clarifyExtra = `Covers: ${all.join(', ')} (one answer for all of them; this question was already asked).`;
        T.set('clarify_repeat_blocked', 1);
        u.reply = null;
      }
      if (u.reply) {
        sendMeta = { path: 'understanding' };
        log({ user: user.email, role: user.role, target: 'chat_understanding', allowed: true, kind: u.reply.kind, language: u.reading?.language || null, channel: user.channel || 'dashboard' });
        out.send(200, { text: u.reply.text, waText: u.reply.waText, sql: null, model: null, tableKeys: [], followUps: [] });
        return;
      }
      if (u.line) conv.readingLine = u.line;
    }
    // Analyst mode, late position (see analystLane above).
    if (await analystLane(uReading)) return;
    const choice = chooseModel(lastUserMsg, lastAttached);
    const model = choice.model;
    const wantOpus = model === OPUS;

    const tools = toolsFor([{
      name: 'run_command',
      description: TOOL_DESCRIPTION,
      input_schema: {
        type: 'object',
        properties: {
          command: { type: 'string', description: 'SQL query or shell command to run' },
          target: { type: 'string', enum: ['bigquery', 'supabase', 'repo'], description: 'Data source to query' },
        },
        required: ['command', 'target'],
      },
    }, {
      name: 'oos_loss',
      description: OOS_TOOL_DESCRIPTION,
      input_schema: {
        type: 'object',
        properties: {
          limit: { type: 'integer', description: 'Top N SKUs by loss (default 10, max 50)' },
          sku: { type: 'string', description: 'One master SKU, e.g. FR-ERFT-B1' },
        },
      },
    }, {
      name: 'dashboard_api',
      description: DASHBOARD_API_DESCRIPTION,
      input_schema: {
        type: 'object',
        properties: {
          endpoint: { type: 'string', description: 'bq, logistics, inventory, inventory-oos, sales-allocation, inward, return-analysis, returns, customer, customer-support, cogs-monthly, cat-daily, courier-allocation, inv-data-7d, logistics-data-forward, logistics-data-forward-lastmonth, logistics-cost-data, pnl-data-lastmonth, sales-alloc-data, inward-data, ads-data' },
          params: { type: 'object', description: 'Request body the page sends, e.g. {"start":"2026-09-01","end":"2026-09-30"}' },
          paths: { type: 'array', items: { type: 'string' }, description: 'Dot-paths into the response to return (max 8)' },
          describe: { type: 'boolean', description: 'Return the response structure instead of values' },
          groupBy: { type: 'string' }, sum: { type: 'array', items: { type: 'string' } }, sortBy: { type: 'string' },
          limit: { type: 'integer' },
          where: { type: 'object', description: 'Keep only array rows where field = value, e.g. {"stockStatus":"Critical"}' },
          regular: { description: 'inv-data files only: true or {sku, location} — Regular-facility stock per location (the Inventory Health Regular view)' },
          scope: { type: 'string', enum: ['logistics', 'overview'], description: 'logistics endpoint only: "logistics" (default) = Logistics → Performance page, forward shipments; "overview" = Overview Logistics & Ops strip, every direction' },
        },
        required: ['endpoint'],
      },
    }, {
      name: 'inventory_opportunity',
      description: INVENTORY_OPPORTUNITY_DESCRIPTION,
      input_schema: {
        type: 'object',
        properties: {
          mode: { type: 'string', enum: ['plan', 'run'], description: 'plan = assumptions and exclusions to confirm first; run = the result (default)' },
          cover_days: { type: 'number', description: 'Days of cover kept (default 60); stock beyond it is excess' },
          top_n: { type: 'integer', description: 'Sub-categories per list (default 20, max 50)' },
          channel: { type: 'string', enum: ['b2c', 'all'], description: 'Sales channel for the average (default b2c)' },
          sales_days: { type: 'integer', enum: [7, 15, 30, 60, 90], description: 'Days the average daily sale is taken over (default 30)' },
          min_doi: { type: 'number', description: 'Only include SKUs with at least this DOI (default none)' },
          rank_by: { type: 'string', enum: ['excess_value', 'doi', 'stock_value'] },
          exclude_categories: { type: 'array', items: { type: 'string' }, description: 'Replaces the excluded categories (the Settings line shows the current ones)' },
          exclude_sub_categories: { type: 'array', items: { type: 'string' } },
          include_categories: { type: 'array', items: { type: 'string' }, description: 'Only these categories' },
          include_sub_categories: { type: 'array', items: { type: 'string' }, description: 'Only these sub-categories' },
          high_value_categories: { type: 'array', items: { type: 'string' }, description: 'The separate high-value group (default Mobility, Ergo Furniture)' },
        },
      },
    }, {
      name: 'inventory_cost',
      description: INVENTORY_COST_DESCRIPTION,
      input_schema: {
        type: 'object',
        properties: {
          by: { type: 'string', enum: ['summary', 'product', 'sku', 'category', 'no_cogs'], description: 'summary = totals and the no-COGS split; product / sku / category = ranked list; no_cogs = SKUs without their own COGS' },
          category: { type: 'string', description: 'Only this category, e.g. Orthotics' },
          product: { type: 'string', description: 'Only this product = SKU-master sub-category, exactly as in the Product match block' },
          sku: { type: 'string', description: 'Only this SKU' },
          status: { type: 'string', description: 'Only rows with this status: Critical, Low, Sufficient, Excess, No Demand' },
          sortBy: { type: 'string', enum: ['value', 'units', 'doi', 'avgSale'], description: 'Default value (inventory value, high to low)' },
          limit: { type: 'integer', description: 'Rows to list (default 10, max 50)' },
        },
      },
    }, {
      name: 'inventory_products',
      description: 'Stock of named products and / or SKUs, from Inventory > Health (Regular warehouses, 7-day avg sale), as of the stock snapshot. Use it for EVERY inventory / stock / DOI question about a product, product family, sub-category or SKU (never fetch the whole inventory file for that, and never answer a product question with the company total). Returns the product total (units, warehouse split, avg sale/day, DOI, status) and the SKU table (units, avg sale/day, DOI, status, website status); several matching products come as a product table plus the SKU table of the biggest. Copy its figures and its data time as they are.',
      input_schema: {
        type: 'object',
        properties: {
          products: { type: 'array', items: { type: 'string' }, description: 'Product names as the person wrote them (typos and plurals are fine), e.g. ["arch support slippers"]' },
          skus: { type: 'array', items: { type: 'string' }, description: 'SKU codes, e.g. ["FR-OPC-M1"]' },
          location: { type: 'string', description: 'One warehouse, e.g. BLR / GGN / PNQ / MUM / KOL / HYD / CHN (or the city name)' },
          full: { type: 'boolean', description: 'true only when the person asks for the full SKU list' },
          status: { type: 'string', enum: ['critical', 'low', 'critical and low'], description: 'Critical / Low SKUs with no product named: leave products empty and set this; the answer is the company-wide list' },
        },
      },
    }, {
      name: 'find_product',
      description: FIND_PRODUCT_DESCRIPTION,
      input_schema: {
        type: 'object',
        properties: { query: { type: 'string', description: 'The product words or SKU code as the user wrote them, e.g. "knee cap" or "FR-OPC-L1"' } },
        required: ['query'],
      },
    }, {
      name: 'cn_received',
      description: CN_TOOL_DESCRIPTION,
      input_schema: {
        type: 'object',
        properties: {
          month: { type: 'string', description: 'One invoice month as YYYY-MM, e.g. 2026-10' },
          from: { type: 'string', description: 'First invoice month YYYY-MM (with to)' },
          to: { type: 'string', description: 'Last invoice month YYYY-MM' },
        },
      },
    }, {
      name: 'pnl',
      description: PNL_TOOL_DESCRIPTION,
      input_schema: {
        type: 'object',
        properties: {
          channel: { type: 'string', description: 'd2c, amazon, flipkart, ebo, offline, blinkit, zepto, instamart, cred, firstcry or myntra' },
          month: { type: 'string', description: 'Calendar month as YYYY-MM, e.g. 2026-09' },
          start: { type: 'string', description: 'Start date YYYY-MM-DD (instead of month)' },
          end: { type: 'string', description: 'End date YYYY-MM-DD (instead of month)' },
          breakdown: { type: 'boolean', description: 'Also return top/bottom product margins' },
          product: { type: 'string', description: 'One product (sub-category) name, several joined with |, or category:<name>: the product drawer rows' },
          previous_start: { type: 'string', description: 'Comparison period start YYYY-MM-DD (like for like: the same days)' },
          previous_end: { type: 'string', description: 'Comparison period end YYYY-MM-DD' },
        },
        required: ['channel'],
      },
    }, {
      name: 'period_compare',
      description: 'Sales change between two periods ("why did D2C revenue drop last week", "MyFrido this month vs last month"), computed in code from the Sales page\'s daily data: gross, orders, units; volume vs price (units × ASP) and orders × AOV effects that add back to the change; sub-channel, category, sub-category and SKU contributors with their share of the change; the daily series with weekdays and unusual days flagged; returns % and ad spend by platform. A still-syncing latest day is excluded and the same weekdays are compared. Covers the 1st of last month to the latest synced day; for earlier periods use dashboard_api. Use this instead of several dashboard_api calls for any sales "why / change / vs" question.',
      input_schema: {
        type: 'object',
        properties: {
          scope: { type: 'string', description: 'd2c, myfrido, mobility, all, or a channel: amazon, flipkart, blinkit, zepto, instamart, myntra, ebo, cred, firstcry, international' },
          current_start: { type: 'string', description: 'Current period start YYYY-MM-DD' },
          current_end: { type: 'string', description: 'Current period end YYYY-MM-DD' },
          previous_start: { type: 'string', description: 'Previous period start YYYY-MM-DD' },
          previous_end: { type: 'string', description: 'Previous period end YYYY-MM-DD' },
        },
        required: ['scope', 'current_start', 'current_end', 'previous_start', 'previous_end'],
      },
    }, {
      name: 'load_knowledge',
      description: loadKnowledgeDescription('Load the knowledge sections for a topic that the prompt says was left out (see "Knowledge not loaded"). Topics: ' + TOPICS.join(', ') + '. Returns the locked SQL / formulas for that topic. Not data: call it only when you need a formula or SQL that is not in your instructions.'),
      input_schema: { type: 'object', properties: { topics: { type: 'array', items: { type: 'string', enum: knowledgeTopics(TOPICS) } } }, required: ['topics'] },
    }], user);   // NAVAI_ONE_PERM: a non-admin is not offered run_command (lib/onePerm.js)

    if (flow) {
      try {
        const chatSet = settingsFromChat(messages);
        const files = [];
        let text, tableKeys = [];
        if (flow.mode === 'ack') text = ACK_LINE;
        else if (flow.mode === 'ask') text = ASK_LINE;
        else if (flow.mode === 'explain') {
          const a = await answerQuestion(anthropic, FLOW_MODEL, lastUserMsg, flow.prior);
          if (a.usage) flowUse.push(a.usage);
          text = a.text;
        } else {
          let args = flow.args || {};
          if (flow.parse) { const p = await parseSettingChange(anthropic, FLOW_MODEL, lastUserMsg, chatSet || OPP_DEFAULTS); args = p.args; if (p.usage) flowUse.push(p.usage); }
          const r = await executeInventoryOpportunity(user, { ...args, mode: flow.mode }, chatSet, files, true);
          text = r.ok || r.denied ? r.text : `${r.text}\n\nNothing could be computed, so there is no list yet. Try again in a few minutes, or contact data.team@myfrido.com.`;
          if (r.ok) tableKeys = phoneHints(text, mergeSettings(OPP_DEFAULTS, chatSet, args).settings);
        }
        const use = flowUse.reduce((a, u) => ({ input_tokens: a.input_tokens + (u.input_tokens || 0), output_tokens: a.output_tokens + (u.output_tokens || 0), cache_read_input_tokens: a.cache_read_input_tokens + (u.cache_read_input_tokens || 0), cache_creation_input_tokens: a.cache_creation_input_tokens + (u.cache_creation_input_tokens || 0) }), { input_tokens: 0, output_tokens: 0, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 });
        if (flowUse.length) await trackUsage({ model: FLOW_MODEL, inputTokens: use.input_tokens, outputTokens: use.output_tokens, cacheRead: use.cache_read_input_tokens, cacheWrite: use.cache_creation_input_tokens, user }).catch(() => {});
        log({ user: user.email, role: user.role, target: 'chat_usage', allowed: true, model: flowUse.length ? SONNET : null, steps: 0, why: `liquidation_${flow.mode}${flow.kind ? `_${flow.kind}` : ''}`, small_calls: flowUse.length, input_tokens: use.input_tokens, output_tokens: use.output_tokens, cache_read_tokens: use.cache_read_input_tokens, cache_write_tokens: use.cache_creation_input_tokens });
        const flowTiming = T.finish({ path: `flow_${flow.mode}`, ...out.timingExtra() });
        if (flowTiming) log({ user: user.email, role: user.role, target: 'chat_timing', allowed: true, ...flowTiming });
        out.send(200, { text, sql: null, model: flowUse.length ? SONNET : null, tableKeys, ...(flowTiming && body?.debugTiming === true ? { timing: flowTiming } : {}), ...(files.length ? { files: files.slice(-1) } : {}), ...(body?.debugUsage === true ? { usage: flowUse.length ? { [SONNET]: { input: use.input_tokens, output: use.output_tokens, cache_read: use.cache_read_input_tokens, cache_write: use.cache_creation_input_tokens } } : {}, per_request: [], flow: `${flow.mode}${flow.kind ? `/${flow.kind}` : ''}`, small_calls: flowUse.length, topics: ['liquidation_flow'] } : {}), monthlySpend: parseFloat(getStats().totalCost.toFixed(4)) });
      } catch (err) {
        console.error('Liquidation flow error:', err);
        out.send(500, { error: 'The stock analysis failed. Please try again.' });
      }
      return;
    }

    try {
      // An earlier liquidation plan / result of this chat (carries the hidden state) is not sent to the model for an unrelated question: it is ~10k tokens.
      const OMITTED = '[Earlier NavAI answer: the stock liquidation plan / lists, already shown to the user, left out here.]';
      let loopMessages = messages.map(m => (m.role === 'assistant' && parseHidden(String(m.content ?? m.text ?? '')) ? { role: m.role, content: OMITTED } : { role: m.role, content: buildContent(m) }));
      // NAVAI_AGENT_FIXES: a question with its own subject and period is answered on its own (the earlier turns are left out);
      // a short follow-up gets one line naming the previous question; an empty month shifted in code says so
      const fixNotes = [];
      if (agentFixesOn() && messages.length > 1) {
        if (newQuestionOnly(lastUserMsg, intent)) { loopMessages = loopMessages.slice(-1); T.count('agent_new_question_only'); }
        else { const n1 = followUpNote(lastUserMsg, priorUserTexts, intent); if (n1) fixNotes.push(n1); }
      }
      if (agentFixesOn() && shiftNote(intent)) fixNotes.push(shiftNote(intent));
      if (monthStart) fixNotes.push(monthStartNote(monthStart));
      // NAVAI_AGENT2 cause 5: one revenue definition (gross / net) across the chat unless the person names the other
      if (agent2On()) { const rn = revenueDefNote(lastUserMsg, messages); if (rn) { fixNotes.push(rn); T.count('agent2_revenue_def_note'); } }
      if (fixNotes.length) { const last = loopMessages[loopMessages.length - 1]; const note = { type: 'text', text: fixNotes.join('\n') }; if (last?.role === 'user') loopMessages = [...loopMessages.slice(0, -1), { ...last, content: Array.isArray(last.content) ? [...last.content, note] : [{ type: 'text', text: String(last.content) }, note] }]; }
      T.mark('before_product_match');
      const { block: matchBlock, computed } = await productMatchBlock(messages, user, clarifyPin);
      T.mark('product_match');
      const userTexts = agentFixesOn() && loopMessages.length === 1 && messages.length > 1 ? [lastUserMsg] : messages.filter(m => m.role === 'user').map(m => String(m.content ?? m.text ?? '')).slice(-4);
      const { blocks: systemBlocks, kb } = buildSystemBlocks(userTexts);
      { const ns = noSqlBlock(user); if (ns) { systemBlocks.push(ns); T.count('no_sql_tools'); } }   // NAVAI_ONE_PERM: non-admin, no run_command
      if (stockFreshOn()) {   // NAVAI_STOCK_FRESH: stock data older than 3 h -> the agent quotes no stock number and does not reason from stock
        const sb = staleStockBlock((await getSnapshot().catch(() => null))?.inventory, { canSeeStock: checkEndpoint(user, 'inv-data-7d', {}).ok });
        if (sb) { systemBlocks.push(sb); T.count('stale_stock_note'); }
      }
      T.mark('knowledge');
      T.set('topics', kb.topics.join(','));
      T.set('model', model);
      T.set('computed_by_connector', !!computed);
      const chatSettings = settingsFromChat(messages); // analysis settings the user chose earlier in this chat (from the Settings line of our last answer)
      const outFiles = [];      // files made by tools (the Excel of inventory_opportunity), sent back with the answer
      const toolTexts = [];     // everything the tools returned: the only numbers an answer may contain
      let syncCompare = null;   // complete-day compare when the current period's last day is still syncing (lib/syncDay.js)
      let lastTsv = '';         // the last table a tool returned (used to rebuild a table if the answer's numbers do not check out)
      let tsvCount = 0;         // how many tool results carried a table: the rebuild is only safe when there was one (23 Dec 2026, see below)
      if (computed) toolTexts.push(computed.text);
      // Items 16/17: the period resolved in code (whole Mon–Sun weeks, same weekdays for "this week", weekday names from code).
      const latestQ = String(messages.filter(m => m.role === 'user').at(-1)?.content ?? messages.filter(m => m.role === 'user').at(-1)?.text ?? '');
      const period = isAcknowledgement(latestQ) ? { note: '', unsettled: null } : periodInfo(latestQ);
      const periodNote = period.note;
      if (periodNote) T.count('period_resolved');
      if (period.unsettled) T.count('period_unsettled');
      // Phase 2 step 3: a plain sales "why did it change" question gets period_compare in code before the first model call,
      // so the model only writes the answer (one call instead of 3–5 turns of dashboard_api reads).
      let preCompare = null;
      const pcPlan = isAcknowledgement(latestQ) ? null : planCompare(latestQ, q => resolveDateRange(q), previousPeriod);
      if (pcPlan && checkEndpoint(user, 'bq', { params: {} }).ok) {
        const doneCmp = out.status('Comparing the two periods');
        const r = periodCompare(pcPlan, { today: istDates().today, ads: mayReadAds(user) });
        doneCmp();
        if (r.ok) { preCompare = r; toolTexts.push(r.text); T.count('period_compare_prerun'); }
        else T.count('period_compare_not_covered');
      }
      // Category / sub-category totals for one period (canary 00116: 27 s, 16 s of it an uncached bq read): from memory, in code.
      const catPlan = preCompare || isAcknowledgement(latestQ) ? null : planCategory(latestQ, q => resolveDateRange(q));
      if (catPlan && checkEndpoint(user, 'bq', { params: {} }).ok) {
        const r = categoryTotals(catPlan);
        if (r.ok) { preCompare = r; toolTexts.push(r.text); T.count('category_totals_prerun'); }
        else T.count('category_totals_not_covered');
      }
      // cause 3 (NAVAI_AGENT2): "why?" on a total from the previous question — sales totals → period_compare against the equal
      // previous window; total ad spend → the why engine's ads node below (even with NAVAI_WHY off)
      const whyTot = agent2On() && !preCompare && !isAcknowledgement(latestQ) ? whyTotalsPlan(latestQ, priorUserTexts, { now: new Date() }) : null;
      if (whyTot?.kind === 'sales' && checkEndpoint(user, 'bq', { params: {} }).ok && checkEndpoint(user, 'bq', { paths: [whyTot.plan.scope] }).ok) {
        const doneCmp = out.status('Comparing the two periods');
        const r = periodCompare(whyTot.plan, { today: istDates().today, ads: mayReadAds(user) });
        doneCmp();
        if (r.ok) { preCompare = r; toolTexts.push(r.text); T.count('agent2_why_totals_sales'); }
        else T.count('agent2_why_totals_not_covered');
      }
      const whyAds = whyTot?.kind === 'ads' && mayReadAds(user) && !preCompare ? whyTot : null;
      // navai/why (NAVAI_WHY=1): "why did <metric> change" — the metric's driver tree, both periods from the page's own source,
      // the premise check and the metric's analyst checklist, all computed in code (lib/why). The model narrates the findings.
      let whyPre = null;
      if (((whyEnabled() && intent) || whyAds) && !preCompare && !isAcknowledgement(latestQ)) {
        const doneW = out.status('Working out what drove the change');
        const whyDeps = {
          getSummary: pnlDeps.getSummary, access: pnlDeps.access, today: istDates().today,
          fetch: async (endpoint, params) => { if (!checkEndpoint(user, endpoint, { params }).ok) throw new Error(`no access to ${endpoint}`); return (await fetchEndpoint(endpoint, params)).data; },
        };
        try { whyPre = await withDeadline(whyPrerun(whyAds ? whyAds.intent : intent, whyAds ? whyAds.question : lastUserMsg, whyDeps), B.left() - 20000); } catch { whyPre = null; T.count('why_error'); }
        if (whyAds && whyPre?.text) T.count('agent2_why_totals_ads');
        doneW();
        if (whyPre === TIMED_OUT) whyPre = null;
        if (whyPre?.text) { toolTexts.push(whyPre.text); T.count(whyPre.meta.kind === 'why' ? 'why_prerun' : 'why_cant_tell'); T.set('why_node', whyPre.meta.node); }
      }
      // P&L like-for-like compare (fix 5) for a P&L question the lane left to the model (a "why"): both periods computed here.
      let pnlPre = null;
      if (intent?.comparison && !preCompare && !whyPre?.text) {
        const doneP = out.status('Comparing the two P&L periods');
        try { pnlPre = await withDeadline(pnlComparePrerun(intent, lastUserMsg, pnlDeps), B.left() - 20000); } catch { pnlPre = null; }
        doneP();
        if (pnlPre === TIMED_OUT) pnlPre = null;
        if (pnlPre?.text) { toolTexts.push(pnlPre.text); T.count('pnl_compare_prerun'); }
      }
      const rrNote = agent2On() ? returnReasonNote(latestQ) : null;   // cause 1: which channels have return reasons (no numbers)
      if (rrNote) T.count('agent2_return_reason_note');
      const preBlock = [accessNote(user), intentBlock(intent), periodNote, rrNote, whyPre?.text ? `WHY-CHANGE ANALYSIS (computed by the connector for this question: write the answer from it; call a tool only for something it does not cover):\n${whyPre.text}` : '', pnlPre?.text ? `P&L PERIOD COMPARE (computed by the connector from the P&L page for this question, like for like: write the answer from it):\n${pnlPre.text}` : '', preCompare ? `${preCompare.text.startsWith('category_totals') ? 'CATEGORY TOTALS' : 'PERIOD COMPARE'} (computed by the connector for this question: write the answer from it; call a tool only for something it does not cover):\n${preCompare.text}` : '', matchBlock].filter(Boolean).join('\n\n');
      if (preBlock && loopMessages.length && loopMessages[loopMessages.length - 1].role === 'user') {
        const last = loopMessages[loopMessages.length - 1];
        last.content = Array.isArray(last.content) ? [{ type: 'text', text: preBlock }, ...last.content] : `${preBlock}

${last.content}`;
      }
      let finalText = '';
      let draftTrace = null;    // step 0 shadow (lib/draftShadow.js): the streamed call that wrote finalText, with its line times
      let shadowCheck = null;   // the answer's number check, kept for the shadow measurement
      let usedSql = null;
      let iterations = 0;
      // Per-question state: denial cap, SKU names from the master, sync notes, what was tried.
      let denials = 0;
      let forceFinal = false;
      let queriesRun = 0;
      let queryErrors = 0;
      let lastProblem = '';
      const seenSkus = new Map();
      const seenFormatted = new Set();
      let sqlCount = 0, sqlErrors = 0;
      const chatQuestion = String(messages.filter(m => m.role === 'user').at(-1)?.content ?? messages.filter(m => m.role === 'user').at(-1)?.text ?? '');
      const syncNotes = new Set();
      const usageBy = {};       // model -> { input, output } for this answer
      const stepUse = [];       // per request: model, input, output, cache read/write (debugUsage + chat_usage log; no text)
      const addUse = (m, u) => { stepUse.push([m === OPUS ? 'O' : 'S', u?.input_tokens || 0, u?.output_tokens || 0, u?.cache_read_input_tokens || 0, u?.cache_creation_input_tokens || 0].join(':')); const x = usageBy[m] || (usageBy[m] = { input: 0, output: 0, cache_read: 0, cache_write: 0, cache_write_1h: 0 }); x.input += u?.input_tokens || 0; x.output += u?.output_tokens || 0; x.cache_read += u?.cache_read_input_tokens || 0; x.cache_write += u?.cache_creation_input_tokens || 0; x.cache_write_1h += u?.cache_creation?.ephemeral_1h_input_tokens || 0; };

      // At most 6 steps in the tool loop (12 for planning / analysis questions); a repeated identical tool call in the same answer reuses the result already fetched.
      const MAX_STEPS = Math.min(choice.steps, B.steps);   // D9: at most 4 tool steps (NAVAI_STEPS)
      let hardStop = false;     // the 90 s limit was reached: the best answer so far is returned, marked partial
      const pendingTools = new Set();
      let extraSteps = 0;      // +1 once when an answer ends with a promise instead of a number (see lib/promiseCheck.js)
      let promiseNudged = false;
      let nudges = 0;           // continue nudges sent (promise / permission ask), at most 2 per question
      const asked = askedRe(intent);
      const failures = [];      // "tool: reason" for every tool call that failed, shown when nothing could be computed
      let lastStop = '';
      const reuse = new Map();
      // cost cap per answer (lib/answerCost.js): ₹30 by default; when it trips, no more tools and a short answer
      const CL0 = costLimits(process.env);
      const CL = conv.analystCap ? { ...CL0, capInr: Math.max(CL0.capInr, conv.analystCap) } : CL0;
      let costCapped = null;    // null | 'cost' | 'tools'
      let toolCalls = 0;
      let capNoted = false;
      while (iterations < MAX_STEPS + extraSteps) {
        iterations++;
        T.label(promiseNudged && iterations > 1 ? 'loop_after_promise_nudge' : 'loop');
        // soft limit (60 s): no new tools; the next call writes the answer from what it has and says what is missing
        if (!forceFinal && B.pastSoft()) {
          forceFinal = true;
          T.count('budget_soft');
          const last = loopMessages[loopMessages.length - 1];
          const note = { type: 'text', text: `Time limit: write the answer now from the results you already have (no more tools). Say in one line which part could not be checked in time.` };
          if (last?.role === 'user') loopMessages = [...loopMessages.slice(0, -1), { ...last, content: Array.isArray(last.content) ? [...last.content, note] : [{ type: 'text', text: String(last.content) }, note] }];
        }
        const reqParams = {
          model,
          max_tokens: costCapped ? CAPPED_MAX_TOKENS : (wantOpus ? 16000 : 8192),
          system: systemBlocks,
          tools,
          tool_choice: forceFinal ? { type: 'none' } : (iterations === 1 && !preCompare && !pnlPre?.text && !whyPre?.text && allowsForcedTool(model) ? { type: 'any' } : { type: 'auto' }),
          messages: withCache(loopMessages),
        };
        if (wantOpus && !costCapped) reqParams.thinking = { type: 'adaptive' };
        const doneModel = iterations === 1 ? doneUnderstanding : out.status(forceFinal ? 'Writing the answer' : 'Reading the results');
        // streamed replies: "Writing the answer" as soon as the model starts writing answer text (lib/progress.js modelCall)
        let doneWritingStep = () => {};
        const trace = out.stream ? { t0: chatStart } : null;
        const call = modelCall(anthropic, reqParams, { stream: out.stream, trace, onWriting: forceFinal ? null : () => { doneModel(); doneWritingStep = out.status('Writing the answer'); T.count('status_writing'); } });
        const response = await withDeadline(call.promise, B.left() - 1500);
        doneModel();
        doneWritingStep();
        if (response === TIMED_OUT) { call.abort(); hardStop = true; T.count('budget_hard'); break; }

        const usdBefore = answerUsd(usageBy);
        addUse(model, response.usage);
        const usdNow = answerUsd(usageBy);

        for (const block of response.content) {
          if (block.type === 'text') finalText = block.text;
          if (block.type === 'tool_use') toolCalls++;
          if (block.type === 'tool_use') usedSql = block.input?.command || (block.name === 'oos_loss' ? 'oos_loss' : block.name === 'cn_received' ? 'cn_received' : block.name === 'pnl' ? 'pnl' : block.name === 'dashboard_api' ? 'dashboard_api' : usedSql);
        }

        lastStop = response.stop_reason;
        if (response.stop_reason !== 'tool_use') {
          // An answer that ends by announcing a next step ("Let me fetch it.") or by sending the user to the page is not an
          // answer: run the loop once more with tools, once per question.
          // Fix 4 (22 Dec 2026): asking permission to fetch ("Shall I fetch Nov?"), or saying data is needed with no number, is
          // not an answer either: fetch it in the same turn (at most two nudges per question).
          const why = continueReason({ stopReason: response.stop_reason, finalText, nudges, forceFinal, asked });
          if (why) {
            promiseNudged = true;
            nudges++;
            T.count(why === 'permission' ? 'permission_check_fired' : 'promise_check_fired');
            extraSteps = nudges;
            loopMessages = [...loopMessages, { role: 'assistant', content: response.content }, { role: 'user', content: [{ type: 'text', text: why === 'permission' ? PERMISSION_NUDGE : CONTINUE_NUDGE }] }];
            finalText = '';
            continue;
          }
          draftTrace = trace && trace.text === finalText ? trace : null;
          break;
        }

        // Cost cap: when one more step of this size would pass the cap (or the tool allowance is used up), the tools asked for in
        // this turn still run, but this is the last tool turn: the next call writes a short answer (capNote) with no tools.
        if (!forceFinal && !costCapped) {
          const stop = costStop({ usdSoFar: usdNow, lastStepUsd: usdNow - usdBefore, toolCalls, limits: CL });
          if (stop) { costCapped = stop; forceFinal = true; T.count(`answer_cap_${stop}`); }
        }
        // Execute tool calls using the same executeTool() as MCP. All tool calls of one turn run at the same time (plan P2.8:
        // tool time becomes the longest call, not the sum); their results are applied below in the order the model asked.
        const toolResults = [];
        const runTool = async (block0, reuseKey, reusedHit, sqlStop, inputOverride) => {
          const block = inputOverride ? { ...block0, input: inputOverride } : block0;
          const { command, target } = block.input;
          const label = toolLabel(block.name, block.input);
          const doneTool = reusedHit || sqlStop ? () => {} : out.status(label);
          pendingTools.add(label);
          const work = (async () => sqlStop ? { ok: false, guard: true, text: sqlStop } : reuseKey && reuse.has(reuseKey) ? reuse.get(reuseKey) : block.name === 'load_knowledge'
            ? { ok: true, text: loadKnowledge(KNOWLEDGE_FILES, block.input?.topics) }
            : block.name === 'oos_loss'
            ? await executeOos(user, block.input, seenFormatted)
            : block.name === 'find_product'
              ? await executeFindProduct(block.input)
            : block.name === 'inventory_opportunity'
              ? await executeInventoryOpportunity(user, block.input, chatSettings, outFiles)
            : block.name === 'inventory_products'
              ? await executeInventoryProducts(user, block.input)
            : block.name === 'inventory_cost'
              ? await executeInventoryCost(user, block.input)
            : block.name === 'cn_received'
              ? await executeCn(user, block.input, seenFormatted)
            : block.name === 'pnl'
              ? await executePnl(user, block.input, seenFormatted)
            : block.name === 'period_compare'
              ? executePeriodCompare(user, block.input)
              : block.name === 'dashboard_api'
                ? await executeDashboardApi(user, block.input, seenFormatted)
                : await executeTool(user, command, target, seenFormatted))();
          const r = await withDeadline(work, B.left() - 1500);
          doneTool();
          if (r === TIMED_OUT) return { ok: false, timedOut: true, error: `${label}: not finished within the time limit`, text: '' };
          pendingTools.delete(label);
          return r;
        };
        const jobs = [];
        for (const block of response.content) {
          if (block.type !== 'tool_use') continue;
          const { command, target } = block.input;
          const reuseKey = block.name === 'find_product' || block.name === 'load_knowledge' ? null : `${block.name}:${JSON.stringify(block.input)}`;
          const reusedHit = !!(reuseKey && reuse.has(reuseKey));
          // ad-hoc SQL: page numbers first (returns), at most MAX_SQL queries per question (lib/sqlGuard.js)
          const pageDenied = toolPageDenied(user, block.name, block.input || {});
          let sqlStop = !pageDenied && block.name === 'run_command' && target === 'bigquery' && !reusedHit ? sqlGuard(command, { question: chatQuestion, sqlCount, sqlErrors }) : null;
          // the metric registry (fix 2): a source the question's metric / level / period may not use is refused with the right one;
          // a like-for-like range or the product of the question is put into the call (lib/metricRegistry.js checkToolSource)
          const src = sqlStop || pageDenied ? null : checkToolSource(intent, block.name, block.input || {}, { question: chatQuestion });
          if (src?.block) { sqlStop = src.block; T.count('registry_blocked'); }
          if (src?.input) T.count(`registry_${src.note}`);
          if (block.name === 'run_command' && target === 'bigquery' && !reusedHit && !sqlStop) sqlCount++;
          if (sqlStop) T.count('sql_guard_stopped');
          const toolStart = Date.now();
          jobs.push({ block, reuseKey, reusedHit, toolStart, promise: runTool(block, reuseKey, reusedHit, sqlStop, src?.input || null).then(r => (src?.input && r?.ok && typeof r.text === 'string' ? { ...r, text: `(Run with ${JSON.stringify(src.input).slice(0, 240)}: ${src.note === 'like_for_like_range' ? 'the like-for-like range of the question' : "the question's product"}.)\n${r.text}` } : r)) });
        }
        if (jobs.length > 1) T.count('tools_parallel');
        const settled = await Promise.all(jobs.map(j => j.promise.catch(e => ({ ok: false, error: String(e?.message || e), text: '' }))));
        for (const [ji, job] of jobs.entries()) {
          const { block, reuseKey, reusedHit, toolStart } = job;
          const { target, command } = block.input;
          const result = settled[ji];
          if (result.timedOut) hardStop = true;
          T.tool(block.name, block.name === 'dashboard_api' ? `${block.input?.endpoint || ''} ${JSON.stringify(block.input?.params || {})}` : block.name === 'run_command' ? `${target}: ${String(command || '').replace(/\s+/g, ' ')}` : JSON.stringify(block.input || {}), Date.now() - toolStart, result, reusedHit);
          if (reuseKey && result.ok && !result.denied) reuse.set(reuseKey, result);
          queriesRun++;
          let content = result.text;
          if (result.denied) {
            denials++;
            lastProblem = `denied: ${String(result.text).slice(0, 120)}`;
            // a page-permission refusal (lib/pageAccess.js) must never be worked around (permission audit 26 Dec 2026): no other route to the
            // same data; the answer names the tab. Other denials (SQL guard, probe queries) keep the "another route" hint.
            // free SQL refused for a non-admin (one NavAI permission, 1 Jan 2027): point at the verified tools, not at "another route"
            if (/^Free SQL is for admins only/.test(String(result.text || ''))) content = `DENIED (admins only): ${result.text}`;
            else content = /^(?:You don't have access to|Custom analysis isn't enabled|I don't have access to that)/.test(String(result.text || ''))
              ? `DENIED (no page access): ${result.text} Do not try to get this data any other way (no other tool, table, endpoint or estimate). If the question needs it, say which tab is needed, as above, and give no number from it; answer the rest only from pages this person can open.`
              : `DENIED: ${result.text}. Do not retry this; use another route (the locked templates, other allowed tables, or your own logic labelled "Custom calculation, not from the dashboard:").`;
          } else if (!result.ok && !result.guard) {
            queryErrors++;
            // a failed BigQuery query does not use up the question's SQL allowance; at most MAX_SQL_ERRORS may fail (lib/sqlGuard.js)
            if (block.name === 'run_command' && target === 'bigquery' && !reusedHit) { sqlErrors++; sqlCount = Math.max(0, sqlCount - 1); T.count('sql_error'); }
            lastProblem = result.error || 'query failed';
            failures.push(`${block.name}: ${String(result.error || result.text || 'failed').slice(0, 140)}`);
          }
          if (result.ok && !result.denied && typeof result.text === 'string') {
            if (block.name !== 'load_knowledge') toolTexts.push(result.text);
            if (block.name !== 'find_product' && block.name !== 'load_knowledge' && /\n[^\n]*\t/.test(result.text)) { lastTsv = result.text; tsvCount++; }
          }
          if (result.skus) for (const [k, v] of result.skus) seenSkus.set(k, v);
          if (result.note) syncNotes.add(result.note);
          toolResults.push({
            type: 'tool_result',
            tool_use_id: block.id,
            content,
            is_error: !result.ok,
          });
        }
        // A period compare whose latest day is still syncing (orders far below the other days): the complete-day, same-weekday
        // compare is computed here and given to the model once (lib/syncDay.js, 21 Dec 2026). Its numbers count as tool numbers.
        if (!syncCompare) {
          const cmp = completeDayCompare(toolTexts);
          if (cmp) { syncCompare = cmp; const note = compareNote(cmp); toolTexts.push(note); toolResults.push({ type: 'text', text: note }); T.count('sync_day_excluded'); }
        }
        // Max 2 denials per question, then answer with what we have.
        if (denials >= 2 && !forceFinal) {
          forceFinal = true;
          toolResults.push({ type: 'text', text: 'Two requests were denied. Stop calling tools and answer now with what you already have. If you must use your own logic, start with "Custom calculation, not from the dashboard:" and the definition in one line.' });
        }

        if (costCapped && !capNoted) { toolResults.push({ type: 'text', text: capNote(costCapped) }); capNoted = true; }
        loopMessages = [
          ...loopMessages,
          { role: 'assistant', content: response.content },
          { role: 'user', content: toolResults },
        ];
        if (hardStop) break;
      }

      T.mark('loop');
      T.set('loop_turns', iterations);
      // If the loop used all its steps while still asking for tools, the answer is written now from what was collected
      // (text written between tool calls is not an answer).
      if (!hardStop && (lastStop === 'tool_use' || !finalText) && loopMessages.length > messages.length) {
        const lastMsg = loopMessages[loopMessages.length - 1];
        const closing = costCapped && !capNoted ? { type: 'text', text: capNote(costCapped) } : { type: 'text', text: 'You have used all your tool steps. Write the answer now from the results you already have (do not call tools). Show everything that was computed; if something is missing, say exactly which data is missing or failed.' };
        const forced = lastMsg.role === 'user' && Array.isArray(lastMsg.content) ? [...loopMessages.slice(0, -1), { ...lastMsg, content: [...lastMsg.content, closing] }] : loopMessages;
        if (lastStop === 'tool_use') finalText = '';
        draftTrace = null; // this closing call is not streamed
        T.label('final_after_max_steps'); T.count('max_steps_reached');
        const doneWriting = out.status('Writing the answer');
        let finalResponse = await withDeadline(anthropic.messages.create({
          model,
          max_tokens: costCapped ? CAPPED_MAX_TOKENS : 4096,
          system: systemBlocks,
          tools,
          tool_choice: { type: 'none' },
          messages: forced,
        }).catch(() => null), B.left() - 1500);
        doneWriting();
        if (finalResponse === TIMED_OUT) { finalResponse = null; hardStop = true; T.count('budget_hard'); }
        if (finalResponse) {
          addUse(model, finalResponse.usage);
          for (const block of finalResponse.content) {
            if (block.type === 'text') finalText = block.text;
          }
        }
      }

      // Hard limit (90 s, D9): the best answer so far, clearly marked partial; never an empty answer.
      if (hardStop) {
        const md = lastTsv ? tsvToMarkdown(lastTsv, 25) : '';
        finalText = partialAnswer({ lastTable: md, missing: [...pendingTools, ...failures.filter(f => /time limit/.test(f))], seconds: Math.round(B.hard / 1000) });
        T.count('answer_partial');
      }
      const doneChecking = out.status('Checking the numbers');

      // Product names must be the SKU master's sub-category. If the answer shows a different name for a
      // SKU, send it back once with the correct names.
      if (finalText && seenSkus.size && !hardStop) {
        const bad = wrongNames(finalText, seenSkus);
        if (bad.length && B.rewriteOk()) {
          const fix = [...new Map(bad.map(b => [b.sku, b.want])).entries()].map(([k, v]) => `${k} = ${v}`).join('; ');
          T.label('names_fix'); T.count('names_check_fired');
          let retry = await withDeadline(anthropic.messages.create({
            model,
            max_tokens: 4096,
            system: systemBlocks,
            tools,
            tool_choice: { type: 'none' },
            messages: [
              ...loopMessages,
              { role: 'assistant', content: finalText },
              { role: 'user', content: `Some product names in your answer are not the SKU master's sub-category. Rewrite the same answer using exactly these names (never invent a product name): ${fix}. Output only the corrected answer; do not mention this instruction or apologise.` },
            ],
          }).catch(() => null), B.left() - 1500);
          if (retry === TIMED_OUT) retry = null;
          if (retry) {
            addUse(model, retry.usage);
            for (const block of retry.content) if (block.type === 'text') finalText = block.text;
          }
        }
      }

      // Formatting (₹ not in Cr/L/K, bare counts without Indian commas) is fixed in code, never by another model call
      // (item 7, 20 Dec 2026: the format_fix call cost 4–5 s). The count is kept so the timing log still shows how often.
      if (finalText && seenFormatted.size && unformattedNumbers(finalText, seenFormatted).length) {
        T.count('format_check_fired');
        finalText = fixFormats(finalText);
      }

      // Every number in the answer must come from a tool result (formatting like 66,074 / 66.07K / ₹1.5 L is fine). The model may
      // not add or work out numbers itself. One rewrite is allowed; if numbers still do not check out, the answer's table is
      // replaced by the computed one (or the table of the last tool result) and the lines with unchecked numbers are dropped.
      // Logged without the question or any file content: only counts. Skipped when a picture/PDF was attached (its numbers
      // cannot be read here) or when no tool was used.
      if (finalText && (toolTexts.length || computed) && !hardStop) {
        const hasBinary = messages.some(m => Array.isArray(m.attachments) && m.attachments.some(a => a.type === 'image' || a.type === 'pdf'));
        const attachedText = messages.flatMap(m => (Array.isArray(m.attachments) ? m.attachments.filter(a => a.type === 'text').map(a => String(a.data)) : []));
        const userText = messages.filter(m => m.role === 'user').map(m => String(m.content ?? m.text ?? ''));
        const known = knownNumbers([...toolTexts, ...attachedText, ...userText, matchBlock || '']);
        const wholes = connectorTotals(toolTexts);
        // numbers the answer works out from its own verified numbers (sum, share, ratio, difference) need no rewrite (item 7)
        // NAVAI_HOTFIX_LISTS=1: estimated / rounded figures shown as data ("₹88.00 L" ×2+, "~₹73 L") are odd too (lib/hotfixLists.js)
        const hotRound = hotfixOn();
        const roundOdd = text => (hotRound ? roundedFigures(text, { userText: userText.join('\n') }) : []);
        const check = text => { const u = unverified(text, known); const base = u.length ? underivable(text, known, u, wholes) : u; const r = roundOdd(text); return r.length ? [...new Set([...base, ...r])] : base; };
        if (!hasBinary) shadowCheck = check;
        let odd = hasBinary ? [] : check(finalText);
        // Rewrite with the same model first; if the numbers still do not check out, one last rewrite with Opus.
        const rewrite = async m => {
          let retry = await withDeadline(anthropic.messages.create({
            model: m,
            max_tokens: 4096,
            system: systemBlocks,
            tools,
            tool_choice: { type: 'none' },
            messages: [
              ...loopMessages,
              { role: 'assistant', content: finalText },
              { role: 'user', content: `These numbers in your answer are not in the tool results: ${odd.slice(0, 12).join(', ')}. You must not add, subtract, divide, round or compare numbers yourself. Rewrite the same answer using only numbers that appear in the tool results (totals, percentages and comparisons are given there); if a number you wanted is not given, leave it out or say it is not available.${hotRound ? ' Never show estimated or rounded figures as data (no "₹X.00 L" placeholders, no "~" / "approx"): give the exact values the tools return, or say the value is not available.' : ''} Output only the corrected answer; do not mention this instruction.` },
            ],
          }).catch(() => null), B.left() - 1500);
          if (retry === TIMED_OUT) retry = null;
          if (retry) {
            addUse(m, retry.usage);
            for (const block of retry.content) if (block.type === 'text') finalText = block.text;
            odd = check(finalText);
          }
        };
        // the rewrite calls only while the budget allows (plan P2.8): otherwise the unchecked lines are dropped below
        if (odd.length && !B.rewriteOk()) T.count('number_fix_skipped_budget');
        if (odd.length && costCapped) T.count('number_fix_skipped_cost');
        if (odd.length && B.rewriteOk() && !costCapped) { T.label('number_fix'); T.count('number_check_fired'); await rewrite(model); }
        if (odd.length && model !== OPUS && B.opusRetryOk() && B.rewriteOk() && !costCapped) { T.label('number_fix_opus'); T.count('number_check_opus'); log({ user: user.email, role: user.role, target: 'answer_numbers_opus_retry', allowed: true, unchecked: odd.length, sample: odd.slice(0, 6) }); await rewrite(OPUS); }
        if (odd.length) {
          let replaced = 'none';
          if (computed) { finalText = computed.text; replaced = computed.kind; }
          // Only when ONE tool table came back: with several (Nov P&L, Oct P&L, the Dec pnl-data file) the last one can be another
          // period, and swapping it in put a wrong-period figure under the asked heading (23 Dec 2026, Oct S&D % 5.0%). Else drop.
          else if (lastTsv && tsvCount === 1) {
            const md = tsvToMarkdown(lastTsv);
            if (md) { finalText = replaceTables(finalText, md); replaced = 'last_tool_table'; }
            const oddSet = new Set(unverified(finalText, known));
            const rset = roundOdd(finalText);
            if (rset.length) finalText = finalText.split('\n').filter(l => !rset.some(t => l.includes(t))).join('\n');
            if (oddSet.size) finalText = finalText.split('\n').filter(l => /^\s*\|/.test(l) || !unverified(l, known).length).join('\n');
          } else {
            const rset = roundOdd(finalText);
            finalText = finalText.split('\n').filter(l => !unverified(l, known).length && !rset.some(t => l.includes(t))).join('\n');
            replaced = 'dropped_lines';
          }
          T.count('numbers_replaced');
          log({ user: user.email, role: user.role, target: 'answer_numbers_replaced', allowed: true, unchecked: odd.length, replaced });
        }
      }

      // Each table cell against the same row / column of the tool output (21 Dec 2026): a CM1 cell holding the row's gross ex
      // GST passed the "number exists somewhere" check above. A cell that does not match is replaced by the tool's value.
      if (finalText && toolTexts.length) {
        const cells = fixTableCells(finalText, toolTexts);
        if (cells.fixed.length) { T.count('answer_fix_cells'); log({ user: user.email, role: user.role, target: 'answer_cells_fixed', allowed: true, fixed: cells.fixed.length }); finalText = cells.text; }
      }

      // Answer checker (item 17, NAVAI_CHECKER=1 only; lib/answerChecker.js): every part of a multi-part question answered, numbers
      // traceable, sanity rules (rate > 100%, margin beyond ±100%, negative counts, per-day above total). ONE self-correction rewrite
      // when the budget allows; what is still wrong after it is handled in code (missing part → one honest line, bad line removed).
      if (checkerOn() && finalText && !hardStop) {
        // contradictory numbers in one sentence ("nearly grew 24% (+91.2%)") → the computed value, in code
        try {
          const cx = fixContradictions(finalText, toolTexts.join('\n'));
          if (cx.fixes.length) { finalText = cx.text; T.count('checker_contradiction_fixed'); log({ user: user.email, role: user.role, target: 'answer_checker', allowed: true, contradictions: cx.fixes.map(f => f.rule) }); }
        } catch { /* never block an answer */ }
        const ckReading = uReading || understand(lastUserMsg, { history: priorUserTexts, names: intentNames });
        let ck = checkAnswer({ reading: ckReading, answer: finalText, check: shadowCheck });
        if (!ck.ok) {
          T.count('checker_fired');
          log({ user: user.email, role: user.role, target: 'answer_checker', allowed: true, missing: ck.missing.length, untraced: ck.untraced.length, sanity: ck.sanity.map(x => x.rule) });
          if (B.rewriteOk() && !costCapped) {
            let retry = await withDeadline(anthropic.messages.create({ model, max_tokens: 4096, system: systemBlocks, tools, tool_choice: { type: 'none' },
              messages: [...loopMessages, { role: 'assistant', content: finalText }, { role: 'user', content: correctionPrompt(ck) }] }).catch(() => null), B.left() - 1500);
            if (retry === TIMED_OUT) retry = null;
            if (retry) {
              addUse(model, retry.usage);
              let t2 = '';
              for (const block of retry.content) if (block.type === 'text') t2 = block.text;
              if (t2) { const ck2 = checkAnswer({ reading: ckReading, answer: t2, check: shadowCheck }); if (ck2.untraced.length <= ck.untraced.length) { finalText = t2; ck = ck2; T.count('checker_self_corrected'); } }
            }
          }
          if (!ck.ok) { const fin = finalizeAnswer(finalText, ck); for (const f of fin.fixes) T.count(`checker_${f}`); finalText = fin.text; }
        }
      }

      // NAVAI_AGENT2: an answer that says a figure is "not available" while quoting a number for it gets ONE correction pass
      // (no tools), only when it fits the answer's cost cap and time budget; kept only if it has fewer contradictions.
      if (agent2On() && finalText && !hardStop && !costCapped) {
        const fits = B.rewriteOk() && correctionFits({ usdSoFar: answerUsd(usageBy), steps: iterations, limits: CL });
        const nc = await runNaCorrection(finalText, { fits, create: async prompt => {
          let r = await withDeadline(anthropic.messages.create({ model, max_tokens: 4096, system: systemBlocks, tools, tool_choice: { type: 'none' },
            messages: [...loopMessages, { role: 'assistant', content: finalText }, { role: 'user', content: prompt }] }).catch(() => null), B.left() - 1500);
          if (!r || r === TIMED_OUT) return null;
          addUse(model, r.usage);
          let t = '';
          for (const block of r.content) if (block.type === 'text') t = block.text;
          return t;
        } });
        if (nc.claims) T.count(nc.fixed ? 'agent2_na_corrected' : nc.tried ? 'agent2_na_kept' : 'agent2_na_skipped');
        if (nc.fixed) finalText = nc.text;
      }

      // Final-answer guard (lib/answerGuard.js): raw-rupee values, internal names, separators, filler, the Unverified prefix on page data,
      // a product-match opener when no product was named, extra heading levels and wrong weekday names are fixed in code.
      if (finalText) {
        const lastQuestion = String(messages.filter(m => m.role === 'user').at(-1)?.content ?? messages.filter(m => m.role === 'user').at(-1)?.text ?? '');
        const pageData = toolTexts.some(t => /^(?:ACCURACY|VERIFICATION):/m.test(t)) || !!computed;
        const cleaned = sanitizeAnswer(finalText, { productNamed: !!matchBlock, pageData, evidence: `${toolTexts.join('\n')}\n${lastQuestion}` });
        if (cleaned && cleaned !== finalText) { T.count('answer_sanitized'); finalText = cleaned; }
        // Lists top 10, headline number first, claims that match the numbers, length limit: all in code (items 8–10).
        // a product stock answer keeps its SKU table (up to 25 rows, item 15) and is not trimmed
        const invAns = computed?.kind === 'inventory' || toolTexts.some(t => t.startsWith('Copy these figures as they are (Inventory > Health'));
        // Item 19: the COGS note comes only from the pnl tool's own line (the last P&L result of this answer).
        const cogsNote = [...toolTexts.join('\n').matchAll(/^COGS month used: (.+)$/gm)].map(m => m[1].trim()).at(-1) || null;
        const done = finishAnswer(finalText, { question: lastQuestion, limit: invAns ? null : lengthLimit(lastQuestion), top: invAns ? 25 : undefined, totals: claimWholes(toolTexts), pnlFacts: pnlFacts(toolTexts), cogsNote, unsettled: period.unsettled });
        if (done.text && done.text !== finalText) { for (const f of done.fixes) T.count(`answer_fix_${f}`); finalText = done.text; }
        // cause 4 (NAVAI_AGENT2): the headline figure must equal the table's Total row (fixed to it, or the headline dropped)
        if (agent2On()) { const ht = headlineTotalFix(finalText); if (ht.fix) { T.count(`agent2_headline_total_${ht.fix}`); finalText = ht.text; } }
        // a compare whose last day is still syncing: headline from the complete, same-weekday days; the day is never a driver
        if (syncCompare && CHANGE_Q.test(lastQuestion)) { const sf = syncFix(finalText, syncCompare, toolTexts); if (sf !== finalText) { T.count('answer_fix_sync_day'); finalText = sf; } }
        // "x% of the change" only when the part fits inside the net change; otherwise % of the previous period (period_compare headline)
        { const cs = compareShareFix(finalText, toolTexts); if (cs !== finalText) { T.count('answer_fix_change_share'); finalText = cs; } }
        { const pw = perUnitWholeFix(finalText, toolTexts); if (pw !== finalText) { T.count('answer_fix_per_unit_whole'); finalText = pw; } }
        { const cp = categoryProductFix(finalText, toolTexts); if (cp !== finalText) { T.count('answer_fix_category_product'); finalText = cp; } }
        { const wk = weekendFix(finalText, toolTexts); if (wk !== finalText) { T.count('answer_fix_weekend'); finalText = wk; } }
        const withQty = quantityBackstop(lastQuestion, finalText, [...new Set(failures)]);
        if (withQty !== finalText) { T.count('answer_fix_quantity'); finalText = withQty; }
      }
      // Product stock answer (21 Dec 2026): the code answer as it is, plus at most one insight line of the model's. From the
      // inventory_products tool too, when it is the only data, or when the model's answer lost the SKU table.
      {
        const lastQ = String(messages.filter(m => m.role === 'user').at(-1)?.content ?? messages.filter(m => m.role === 'user').at(-1)?.text ?? '');
        const code = stockCodeAnswer({ computed, toolTexts, finalText, question: lastQ });
        if (code) {
          const before = finalText;
          finalText = inventoryFinal(finalText, code);
          if (finalText !== before) T.count(hasSkuTable(before) ? 'answer_inventory_code' : 'answer_inventory_restored');
        }
      }
      // item E2: a line written for the model (tool instructions) never reaches the person
      { const si = stripInternal(finalText); if (si !== finalText) { T.count('answer_internal_stripped'); finalText = si; } }
      if (costCapped && finalText) finalText = ensureAskDetails(finalText);
      // NAVAI_AGENT2 cause 5 (label / flag the revenue definition) + cause 6 (tidy-up; never drops a number, table row or permission line)
      if (agent2On() && finalText) {
        const rl = revenueLabelFix(finalText, { question: lastUserMsg, messages, toolTexts });
        if (rl.fix) { T.count(`agent2_revenue_${rl.fix}`); finalText = rl.text; }
        const td = tidyAnswer(finalText);
        if (td.fixes.length) { for (const f of td.fixes) T.count(`agent2_tidy_${f}`); finalText = td.text; }
      }

      // Cost per answer: one line with the model(s) used and the tokens (no question text), and the spend tracker per model.
      for (const [m, u] of Object.entries(usageBy)) await trackUsage({ model: m, inputTokens: u.input, outputTokens: u.output, cacheRead: u.cache_read, cacheWrite: u.cache_write, cacheWrite1h: u.cache_write_1h, user }).catch(() => {});
      log({ user: user.email, role: user.role, target: 'chat_usage', allowed: true, model, models: Object.keys(usageBy), usd: Math.round(answerUsd(usageBy) * 1e4) / 1e4, inr: toInr(answerUsd(usageBy), CL.inrPerUsd), cost_capped: costCapped, tool_calls: toolCalls, input_tokens: Object.values(usageBy).reduce((x, u) => x + u.input, 0), output_tokens: Object.values(usageBy).reduce((x, u) => x + u.output, 0), cache_read_tokens: Object.values(usageBy).reduce((x, u) => x + u.cache_read, 0), cache_write_tokens: Object.values(usageBy).reduce((x, u) => x + u.cache_write, 0), steps: iterations, topics: kb.topics.join(','), by_model: usageBy, per_request: stepUse.join(' '), why_opus: wantOpus ? choice.why : (usageBy[OPUS] ? 'number_check_retry' : null) });

      // Never "nothing usable came back" when something was computed: show the last table the tools returned, and say what is missing.
      if (!finalText && lastTsv) {
        const md = tsvToMarkdown(lastTsv, 50);
        if (md) finalText = `I could not finish writing the summary, but this is the last result I computed from the data:\n\n${md}\n\n${failures.length ? 'Some of the data could not be read right now.\n\n' : ''}Ask me to continue and I will pick up from here.`;
      }
      if (!finalText) {
        // One line: what was tried and what is missing — never a bare "query failed".
        const tried = queriesRun
          ? `I ran ${queriesRun} data ${queriesRun === 1 ? 'request' : 'requests'}${denials ? ` (${denials} denied)` : ''}${queryErrors ? ` (${queryErrors} failed)` : ''}`
          : 'I could not start a data query';
        const missing = failures.length ? `; data that failed: ${[...new Set(failures)].join('; ')}. Nothing was computed, so I can't give a number yet.` : lastProblem ? `; the last problem was: ${lastProblem}. Missing: a usable result, so I can't give a number yet.` : '; every request ran but returned no rows, so there is nothing to show yet.';
        out.send(502, { error: `${tried}${missing} Try again, or contact data.team@myfrido.com.` });
        return;
      }

      // Never present a partial day as final: one code-added line, whatever the model wrote.
      if (syncNotes.size && !/still syncing/i.test(finalText)) finalText += `\n\n${[...syncNotes].join(' ')}`;

      // A Total row is never empty (the connector's own totals fill it) and each table's key column is marked for the phone view.
      // Fixes 1, 2, 6: a product answer never carries a channel / company total; a single product's table has no Total row; the
      // headline states the asked metric for the asked entity and period (rebuilt from the answer's own table if it does not).
      if (intent && finalText && !hardStop) {
        if (intent.entity?.level === 'product' && !intent.entity.several) {
          const noTot = finalText.split('\n').filter(l => !/^\s*\|\s*\**\s*(?:grand\s+)?total\b/i.test(l)).join('\n');
          if (noTot !== finalText) { T.count('answer_fix_product_total_dropped'); finalText = noTot; }
        }
        const hg = headlineGuard(finalText, intent, { hasRanked: /\btop\s*\d+|\bbest\b|\bworst\b|\brank/i.test(lastUserMsg), sources: toolTexts });
        if (hg.fixed) T.count(`answer_fix_${hg.fixed}`);
        finalText = hg.text;
      }
      finalText = fillTotals(finalText, toolTexts, lastUserMsg, { entityLevel: intent?.level });
      // Roman letters in → Roman letters out (lib/replyScript.js): Devanagari only when the user wrote Devanagari
      if (needsRomanRewrite(lastUserMsg, finalText)) {
        const rs = await romanScript({ anthropic, model: HAIKU, text: finalText, timeoutMs: Math.max(2000, Math.min(8000, B.left() - 1500)) });
        if (rs.usage) await trackUsage({ model: HAIKU, inputTokens: rs.usage.input_tokens || 0, outputTokens: rs.usage.output_tokens || 0, user }).catch(() => {});
        T.count(`answer_fix_script_${rs.how}`);
        finalText = rs.text;
      }
      const tableKeys = keyColumns(lastUserMsg, finalText);

      doneChecking();
      T.mark('checks');
      // Step 0 of line-checked streaming: what a checked line-by-line stream would have shown, and how much of it survived
      // into this final answer. Counts and times only (lib/draftShadow.js); nothing extra is sent. NAVAI_DRAFT_SHADOW=0 turns it off.
      let draftShadow = null;
      if (out.stream && process.env.NAVAI_DRAFT_SHADOW !== '0') {
        try {
          draftShadow = hardStop ? { eligible: false, why: 'partial' }
            : !draftTrace ? { eligible: false, why: 'final_not_streamed' }
            : !shadowCheck ? { eligible: false, why: 'no_number_check' }
            : shadowDraft({ raw: draftTrace.text, lineTimes: draftTrace.lines, endMs: draftTrace.endMs, final: finalText, check: t => !shadowCheck(t).length, format: fixFormats, sentMs: Date.now() - chatStart });
        } catch { draftShadow = { eligible: false, why: 'error' }; }
        if (draftShadow) T.count(draftShadow.eligible ? `draft_shadow_prefix_${draftShadow.prefix}` : `draft_shadow_${draftShadow.why}`);
      }
      const timing = T.finish({ path: 'agent', steps: iterations, answer_chars: finalText.length, partial: hardStop, ...out.timingExtra(), ...(draftShadow ? { draft_shadow: draftShadow } : {}) });
      if (timing) log({ user: user.email, role: user.role, target: 'chat_timing', allowed: true, ...timing });
      const stats = getStats();
      // last pass of the contradiction fix (NAVAI_CHECKER): the code fixes above can rewrite a sentence after the checker ran
      if (checkerOn() && finalText) { try { const cx = fixContradictions(finalText, toolTexts.join('\n')); if (cx.fixes.length) { finalText = cx.text; T.count('checker_contradiction_fixed_late'); log({ user: user.email, role: user.role, target: 'answer_checker', allowed: true, contradictions: cx.fixes.map(f => f.rule), late: true }); } } catch { /* never block an answer */ } }
      if (agentFixesOn() && finalText) { const sc = scrubInternal(finalText); if (sc !== finalText) { T.count('agent_internal_text_removed'); finalText = sc; } }
      if (monthStart && finalText && !/no completed day|0 complete days/i.test(finalText.slice(0, 300))) finalText = `${monthStartLead(monthStart)}\n\n${finalText}`;
      out.send(200, { text: finalText, sql: usedSql, model: usageBy[OPUS] ? OPUS : model, tableKeys, ...(timing && body?.debugTiming === true ? { timing } : {}), ...(outFiles.length ? { files: outFiles.slice(-1) } : {}), ...(body?.debugUsage === true ? { usage: usageBy, per_request: stepUse, topics: kb.topics } : {}), monthlySpend: parseFloat(stats.totalCost.toFixed(4)) });
    } catch (err) {
      console.error('Chat error:', err);
      if (isBillingError(err)) {
        // Credits / billing / quota: say so plainly and alert the team (once per hour).
        alertBilling(err, authResult.user).catch(() => {});
        out.send(503, { error: UNAVAILABLE_MESSAGE });
        return;
      }
      out.send(500, { error: 'Chat failed. Please try again.' });
    }
    return;
  }
}

function getBody(req) {
  return new Promise((resolve) => {
    const chunks = [];
    req.on('data', c => chunks.push(c));
    req.on('end', () => {
      const raw = Buffer.concat(chunks).toString();
      try { resolve(JSON.parse(raw)); } catch { resolve(undefined); }
    });
  });
}

httpServer.listen(PORT, () => {
  // P&L pre-warm (Phase 2 step 2): each hourly build computes the D2C / Amazon P&L (NAVAI_PNL_WARM) from the pnl-data files it
  // already downloads, so the pnl tool answers last month and MTD from the cache (lib/pnlCache.js). NAVAI_PNL_WARM='' turns it off.
  // and keeps the compact daily sales copy period_compare reads (lib/periodCompare.js, ~2 MB).
  setPayloadHook(async (name, data) => {
    const daily = captureSalesDaily(name, data);
    const warm = warmTabs().length ? await warmFromPayload(name, data, runPnl) : null;
    // like-for-like previous range (same days of last month), once per day, in the background (lib/pnlCache.js)
    if (name === 'pnl-data' && warmTabs().length) {
      const mtd = { mtdStart: data?.mtdStart, mtdEnd: data?.mtdEnd };
      setTimeout(() => { warmLikeForLike('pnl-data', mtd, runPnl).then(r => { if (r && !r.skipped) log({ user: 'system', role: 'system', target: 'pnl_warm_lfl', allowed: true, ...r }); }).catch(() => {}); }, 90000);   // after the build: one big payload in memory at a time
    }
    return daily || warm ? { ...(warm || {}), ...(daily ? { sales_daily: daily } : {}) } : null;
  });
  setUnchangedHook((name, asOf) => touchWarm(name, asOf));   // unchanged P&L file: keep its warm summaries
  // prefetch of common analyst series after each hourly snapshot (NAVAI_PREFETCH=1 only; lib/analyst/prefetch.js): shared source
  // caches only (sales grid, Ads file hourly; Return Analysis / Logistics / Support / D2C P&L once a day from 08:00 IST), 2 min after the build
  if (prefetchOn()) {
    let lastDailyDay = null, running = false;
    setBuiltHook(() => { setTimeout(async () => {
      if (running) return; running = true;
      try {
        const { today } = istDates();
        const hourIst = Number(new Date(Date.now() + 5.5 * 3600000).toISOString().slice(11, 13));
        const plan = prefetchPlan({ today, hourIst, lastDailyDay });
        const r = await runPrefetch(plan, { grid: () => (process.env.NAVAI_GRID === '0' ? null : salesGrid({ waitMs: 60000 })), fetchEndpoint: (ep, p) => fetchEndpoint(ep, p), pnl: (tab, s, e) => getPnlSummary(tab, s, e, { keep: 'prefetch' }), heapMb: () => process.memoryUsage().heapUsed / 1048576 });
        if (plan.daily && r.done.length) lastDailyDay = today;
        log({ user: 'system', role: 'system', target: 'navai_prefetch', allowed: true, ...r });
      } catch (e) { log({ user: 'system', role: 'system', target: 'navai_prefetch', allowed: true, error: String(e?.message || e).slice(0, 120) }); } finally { running = false; }
    }, 120000); });
  }
  if (fastLaneOn() && !process.env.NAVAI_SNAPSHOT_URL) startSnapshotSchedule(); // fast-lane snapshot: build now, then hourly
  // daily sales grid (lib/salesGrid.js): built now in the background (~8 s, ~1 GB read), then every 3 h on use; feeds the fast lane's
  // long-range totals and the /api/bq long-range guard. NAVAI_GRID=0 turns it off (both then answer "not available right now").
  if (process.env.NAVAI_GRID !== '0') configureSalesGrid({ getBQ });
  // cached BigQuery schema for the agent's SQL (lib/sqlSchema.js): columns of the datasets it may query, loaded now, refreshed daily on use
  if (process.env.NAVAI_SCHEMA !== '0') {
    setSchemaRunner(async sql => (await getBQ().query({ query: sql, useLegacySql: false, maximumBytesBilled: '200000000', jobTimeoutMs: 30000 }))[0]);
    refreshSchema().then(sc => { if (sc) setTechnicalColumns(technicalColumns(sc, allowlistedTables())); }).catch(() => {});
  }
  // record lookups: ids newer than knowledge/lookup-anchors.json (lib/lookup/anchors.js) — read now, then every 6 h (~40 MB each)
  if (process.env.NAVAI_LOOKUP_TAIL !== '0') startTailRefresh(lookupRunners({ getBQ, queryParams }));
  console.log(`frido-data-connector listening on port ${PORT}`);
});
