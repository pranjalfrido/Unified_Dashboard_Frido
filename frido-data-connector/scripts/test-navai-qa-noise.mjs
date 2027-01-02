// QA judge noise fixes (2 Jan 2027, cause 7): page facts checked against their sources, masked-id lookups scored on intent,
// bounded judge retries inside the ₹ cap. Offline: a mock judge, no network.
import { readFileSync } from 'node:fs';
import { PAGE_FACTS, pageFacts, judgeSystem, JUDGE_SYSTEM, naCoveredByFacts, codeChecks, codeChecks2, cleanCodeTags, maskedLookup, judgePrompt2, judgePrompt, cleanJudge, withRetry, turnFits, RUBRIC } from './navai-qa-lib.mjs';

let pass = 0, fail = 0;
const check = (name, ok, detail = '') => { if (ok) { pass++; console.log(`OK   ${name}`); } else { fail++; console.log(`FAIL ${name}${detail ? ` -> ${detail}` : ''}`); } };
const read = rel => readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8');

// ── page facts ──
const F = pageFacts(read);
check('every page fact still matches its source (none dropped)', F.dropped.length === 0, JSON.stringify(F.dropped));
check('every fact names a source and an answer pattern', PAGE_FACTS.every(f => f.source && f.answer instanceof RegExp && f.fact.length > 20));
check('facts without a file quote are only the agreed-plan ones', PAGE_FACTS.filter(f => !f.quote).every(f => /QA plan/.test(f.source)));
{
  const fake = pageFacts(rel => rel === 'knowledge/ENDPOINT_MAP.md' ? 'nothing here' : read(rel));
  check('a fact whose quote left its file is dropped (stale limit never reaches the judge)', fake.dropped.length > 0 && fake.facts.length < PAGE_FACTS.length && fake.dropped.every(d => /quote no longer/.test(d.why)));
  const none = pageFacts(() => { throw new Error('missing'); });
  check('an unreadable source drops its facts', none.dropped.length === PAGE_FACTS.filter(f => f.quote).length);
}
check('judge system: facts appended, base rubric unchanged', judgeSystem(F.facts).startsWith(JUDGE_SYSTEM) && /Page facts/.test(judgeSystem(F.facts)) && /Myntra P&L tab has no product rows/.test(judgeSystem(F.facts)));
check('judge system without facts = the base rubric', judgeSystem([]) === JUDGE_SYSTEM);

// ── false_unavailable vs page facts ──
const ok200 = text => ({ status: 200, text, ms: 2000 });
const adm = q => ({ role: 'admin', question: q, prior: [], expectRefusal: false });
const cases = [
  ['Blinkit return % isn\'t available: quick commerce has no return data.', true],
  ['Product CM2 isn\'t available for Myntra (the tab has no product rows).', true],
  ['S&D is not available for CRED.', true],
  ['Return reasons aren\'t available for Flipkart.', true],
  ['CM2 isn\'t available for D2C products.', false],
  ['ASP is not available for Amazon.', false],
];
for (const [t, covered] of cases) {
  check(`naCoveredByFacts: "${t.slice(0, 50)}" → ${covered}`, naCoveredByFacts(t, F.facts) === covered);
  const tags = codeChecks2(ok200(t), { ...adm('q'), facts: F.facts });
  check(`codeChecks2: false_unavailable ${covered ? 'dropped' : 'kept'}`, tags.includes('false_unavailable') === !covered, tags.join(','));
  check('codeChecks (old) still tags it (unchanged)', codeChecks(ok200(t), adm('q')).includes('false_unavailable'));
}
check('mixed: one true limit + one false claim keeps the tag', codeChecks2(ok200('Blinkit return % isn\'t available. ASP is not available for Amazon.'), { ...adm('q'), facts: F.facts }).includes('false_unavailable'));
check('other tags untouched', codeChecks2({ status: 500, text: '' }, { ...adm('q'), facts: F.facts }).includes('error'));

// ── masked lookups ──
check('maskedLookup', maskedLookup('where is order [id]') && maskedLookup('customer [phone] ka order') && !maskedLookup('where is order MF12345'));
{
  const input = { role: 'admin', prior: [], question: 'status of order [id]', text: 'I could not find order [id]…', codeTags: [] };
  check('judge prompt: masked note first, then the usual prompt', judgePrompt2(input).startsWith('Masked lookup:') && judgePrompt2(input).endsWith(judgePrompt(input)));
  check('judge prompt: unchanged without a mask', judgePrompt2({ ...input, question: 'status of order MF1' }) === judgePrompt({ ...input, question: 'status of order MF1' }));
  const j = { score: 50, tags: ['false_unavailable', 'no_number', 'unclear'], root_cause: 'x' };
  check('masked: missing-data judge tags removed, others kept', JSON.stringify(cleanJudge(j, 'order [id]').tags) === '["unclear"]');
  check('not masked: judge tags untouched', cleanJudge(j, 'order MF1') === j);
  check('masked: code false_unavailable dropped', !codeChecks2(ok200('That order isn\'t available in the data.'), { ...adm('order [id]'), facts: [] }).includes('false_unavailable'));
  check('cleanCodeTags (rejudge path) = codeChecks2 rule', JSON.stringify(cleanCodeTags(['false_unavailable', 'slow_45s'], { question: 'x', text: 'Blinkit return % isn\'t available.', facts: F.facts })) === '["slow_45s"]');
}

// ── judge retries inside the cap (mock judge) ──
{
  let calls = 0;
  const r = await withRetry(async () => (++calls < 2 ? null : { score: 80, tags: [] }), { tries: 3 });
  check('retry: a missing score is retried and found', r.value?.score === 80 && r.attempts === 2 && calls === 2);
  let c2 = 0;
  const r2 = await withRetry(async () => { c2++; return null; }, { tries: 3 });
  check('retry: bounded (3 tries), then no score', r2.value === null && r2.attempts === 3 && c2 === 3);
  let c3 = 0;
  const r3 = await withRetry(async () => { c3++; throw new Error('529'); }, { tries: 3 });
  check('retry: errors count as missing, never throw', r3.value === null && c3 === 3);
  let c4 = 0;
  const r4 = await withRetry(async () => { c4++; return null; }, { tries: 3, fits: () => false });
  check('retry: no retry when it would pass the cap', r4.capped && c4 === 1);
  let waited = [];
  await withRetry(async () => null, { tries: 3, wait: 100, sleep: async ms => { waited.push(ms); } });
  check('retry: waits grow between tries', JSON.stringify(waited) === '[100,200]');
  // spend never passes the cap: each judge call costs 0.4, cap 1.0, one call per turn + retries
  let spent = 0, dearest = 0.4;
  const cap = 1.0;
  const once = async () => { spent += 0.4; return null; };
  for (let t = 0; t < 3; t++) if (spent + dearest <= cap) await withRetry(once, { tries: 3, fits: () => spent + dearest <= cap });
  check('retry: judge retries are counted against the ₹ cap', spent <= cap + 1e-9, `spent ${spent}`);
  check('turnFits unchanged', turnFits(0, 1, 0, 1) && !turnFits(0.5, 1, 0, 1));
}

// ── the runner uses all of it ──
{
  const src = read('scripts/navai-qa.mjs');
  check('runner: judge uses facts system + masked prompt + retries + cleanJudge', /system: JUDGE_SYS/.test(src) && /judgePrompt2\(input\)/.test(src) && /withRetry\(/.test(src) && /cleanJudge\(r\.value/.test(src));
  check('runner: code checks with facts on new turns and on --rejudge', /codeChecks2\(a, \{ \.\.\.ctx, facts: FACTS\.facts \}\)/.test(src) && /cleanCodeTags\(r\.codeTags/.test(src));
  check('runner: cap still checked before every turn', /if \(!turnFits\(spentUsd, dearestTurnUsd\(\), inFlight, capUsd\)\)/.test(src));
  check('runner: results carry rubric + judge retry counts', /rubric: RUBRIC, judgeRetries, judgeMissing/.test(src) && /^v4/.test(RUBRIC));
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
