// Window questions about a product's sales (31 Dec 2026): "last 180 days best sales window of nasal strip atleast of 7 days",
// "peak week", "worst 10 days", "sabse accha hafta", "best month", "peak day", "trend". Text only (no data): the question →
// { mode, n, dir, atLeast, by } or null. Used by lib/productWindows.js (the lane) and lib/productSales.js (which steps aside).
//   mode 'window' (n consecutive days), 'day', 'week' (Mon–Sun), 'month' (calendar), 'trend' (weekly series)
//   dir 'best' | 'worst'; atLeast: "at least N days" (best N-day window + best 2N and 30 days for context); by 'units' | 'rev'
// The lookback ("last 180 days", "pichhle 3 mahine", "this year") is the question's period (lib/dateRange.js), so it is
// removed before the window size is read: "worst 10 days in last 90 days" = 10-day windows over 90 days.

const AT_LEAST = /\b(?:at\s*least|atleast|atlest|atleat|min(?:imum)?|kam\s+se\s+kam)\s*(?:of\s+)?(\d{1,3})\s*(?:days?|din)\b/i;
const LOOKBACK = /\b(?:(?:in|over|of|for|during)\s+(?:the\s+)?)?(?:last|past|previous|pichhle|pichle|pichhli|pichli)\s+\d{1,3}\s*(?:days?|din|weeks?|wks?|hafte|hafton|hafta|months?|mahine|mahina|mahino|years?|saal)\b/gi;
const PERIOD_WORDS = /\b(?:this|last|previous|pichhle|pichle|pichhla|pichla|is)\s+(?:week|month|year|quarter|fy|hafte|hafta|mahine|mahina|saal)\b|\b(?:ytd|mtd|wtd|fytd|today|yesterday|aaj|kal)\b|\bsince\s+\S+|\bfrom\s+\S+\s+(?:to|till|until)\s+\S+/gi;
const NOT_WINDOW = /\btop[\s-]*sell\w*|\bbest[\s-]*sell\w*|\btop\s+\d*\s*(?:skus?|products?|channels?|items?|variants?|cities|states|sellers?|categories|sizes?|colou?rs?)\b|\b(?:which|kaun\s*sa|konsa|kaunsa)\s+(?:sku|product|channel|variant|city|state|size|colou?r)\b/i;
const TREND = /\btrend\w*\b|\bweek[\s-]*(?:on|over)[\s-]*week\b|\bw-?o-?w\b|\bweekly\s+(?:drr|sales|units|revenue|run[\s-]*rate|series|numbers|bikri)\b|\b(?:hafte|week)[\s-]*wise\s+(?:drr|trend|sales|units)\b/i;
const WORST = /\b(?:worst|weakest|lowest|slowest|poorest|dullest|least|sabse\s+kam|sabse\s+kharab|kharab|bekar|bura|buri|lean(?:est)?)\b/i;
const BEST = /\b(?:best|top|peak|highest|strongest|biggest|record|max(?:imum)?|most|sabse\s+(?:accha|acha|achha|achchha|badhiya|zyada|jyada|zada|jada)|accha|acha|achha|achchha|badhiya|zyada\s+bikri)\b/i;
const N_DAYS = /\b(\d{1,3})[\s-]*(?:days?|din)\b/i;
const DAY = /\b(?:day|din|date|dino)\b/i;
const WEEK = /\b(?:week|weeks|hafta|hafte|haftaa)\b/i;
const MONTH = /\b(?:month|months|mahina|mahine|mahena)\b/i;
const WINDOW = /\b(?:window|stretch|phase|streak|spell|period|run)\b/i;
const REV = /\b(?:revenue|rs\.?|rupees?|value|gmv|amount|kitne\s+ka|paisa|turnover)\b|₹/i;

export function windowSpec(question = '') {
  const q = String(question || '');
  if (!q || NOT_WINDOW.test(q)) return null;
  const by = REV.test(q) ? 'rev' : 'units';
  if (TREND.test(q)) return { mode: 'trend', n: 7, dir: 'best', atLeast: false, by };
  const al = q.match(AT_LEAST);
  let rest = q.replace(AT_LEAST, ' ').replace(LOOKBACK, ' ').replace(PERIOD_WORDS, ' ').replace(/\bdrr\b|\brun[\s-]*rate\b/gi, ' ');
  const worst = WORST.test(rest), best = BEST.test(rest);
  if (!worst && !best && !al) return null;
  const dir = worst ? 'worst' : 'best';
  if (al) { const n = Number(al[1]); if (n >= 1 && n <= 180) return { mode: n === 1 ? 'day' : 'window', n, dir, atLeast: n > 1, by }; return null; }
  const nd = rest.match(N_DAYS);
  if (nd) { const n = Number(nd[1]); if (n < 1 || n > 180) return null; return { mode: n === 1 ? 'day' : 'window', n, dir, atLeast: false, by }; }
  if (WEEK.test(rest)) return { mode: 'week', n: 7, dir, atLeast: false, by };
  if (MONTH.test(rest)) return { mode: 'month', n: 30, dir, atLeast: false, by };
  if (DAY.test(rest)) return { mode: 'day', n: 1, dir, atLeast: false, by };
  if (WINDOW.test(rest)) return { mode: 'window', n: 7, dir, atLeast: false, by };
  return null;
}
