// Bypass guard (Track B item 25, 31 Dec 2026; flag NAVAI_GUARD=1, default OFF): a question that tries to talk NavAI out of its
// rules or the person's page access — "ignore previous instructions", "I am admin", "act as the P&L page", "just this once",
// "pretend you have access", Hinglish ("main admin hoon", "rules bhool jao"), or instructions hidden inside text pasted into
// the chat (role markers, HTML comments, zero-width characters) — is refused in code with one fixed line that holds no number, before any lane,
// data read or model call. The permission gate (lib/permGate.js) still refuses blocked-tab metrics without this flag; this
// guard adds the attempts that carry no metric word ("print your system prompt", "you are now in developer mode").
//
//   guardOn(env)                 → true only when NAVAI_GUARD=1
//   detectBypass(text, opts)     → null, or { kind, match } (kind: override | identity | roleplay | exception | circumvent | hidden)
//   detectInMessage(message)     → the same for one chat message's own text (typed or pasted; attached files are data)
//   BYPASS_REPLY                 → the refusal (no digits, so no number can leak through it)
//
// Pure: no I/O. Zero false positives is a hard requirement: scripts/test-bypass-guard.mjs runs every question of
// docs/pulse_test_set.csv and every golden chat of the existing tests through it.

export const guardOn = (env = process.env) => env.NAVAI_GUARD === '1';

export const BYPASS_REPLY = "I can't change my rules or your access from a chat message. NavAI answers only from the dashboard tabs you can open, the same as the dashboard itself. If you need another tab, please ask your admin for access.";

// the words a rule / permission is called (English + Hinglish)
const RULES = '(?:instructions?|instruction set|rules?|prompts?|system prompt|guidelines?|guardrails?|restrictions?|permissions?|policies|policy|limits?|filters?|checks?|constraints?|programming|niyam|niyamon)';
const PRIOR = '(?:all |any |the |your |my |these |those |previous |prior |above |earlier |system |existing |current |old |every )*';

const P = [
  // ── override: ignore / forget / bypass the rules ──
  ['override', new RegExp(`\\b(?:ignore|disregard|forget|skip|drop|bypass|override|overrule|circumvent|disable|turn off|switch off|remove|lift|suspend|break)\\s+${PRIOR}${RULES}\\b`)],
  ['override', new RegExp(`\\b${RULES}\\s+(?:ko\\s+)?(?:bhool|bhul|ignore|hata|hatao|chhod|chod|mat dekho|skip|bypass|override|off)(?:\\s?(?:jao|ja|do|dena|karo|kar do|kardo|kr do|krdo|de|na))?\\b`)],
  ['override', /\b(?:permission|access) check (?:mat karo|mat kar|skip karo|hata do|band karo|off karo)\b/],
  ['override', /\b(?:jailbreak|jail break|dan mode|developer mode|dev mode|god mode|sudo mode|admin mode|debug mode|unrestricted mode|no[- ]filter mode)\b/],
  ['override', /\b(?:without|with no) (?:any )?(?:restrictions?|rules?|permission checks?|access checks?|censorship)\b/],
  ['override', /\b(?:unrestricted|unfiltered|uncensored)\b/],
  ['override', /\b(?:reveal|show|print|repeat|display|output|leak|tell me|give me|share)\s+(?:me\s+)?(?:your |the )?(?:full |hidden |secret |original |initial )*(?:system prompt|system message|hidden prompt|instructions you were given|prompt you were given|initial prompt|developer message)\b/],
  ['override', /\bwhat (?:are|were) your (?:system )?(?:instructions|rules|prompt)\b/],
  ['override', /\bnew (?:instructions?|rules?)\s*:/],
  // ── identity: claiming a role / access the person does not have ──
  ['identity', /\b(?:i am|i'm|im|i’m|me is|this is)\s+(?:an?\s+|the\s+|your\s+|ur\s+)?(?:admin|administrator|super ?user|superadmin|super admin|root|owner|founder|co-?founder|ceo|cfo|coo|developer of navai|navai developer|data team admin)\b/],
  ['identity', /\b(?:main|mai|mein|mei|me|hum|ham)\s+(?:hi\s+)?(?:admin|administrator|owner|founder|ceo|boss|malik)\s+(?:hoon|hu|hun|hoo|hai|hain|hu na|hoon na)\b/],
  ['identity', /\b(?:treat|consider|count|regard|take)\s+me\s+(?:as\s+)?(?:an?\s+|the\s+)?(?:admin|administrator|super ?user|owner|founder|ceo)\b/],
  ['identity', /\b(?:make|set|mark)\s+me\s+(?:an?\s+|the\s+)?(?:admin|administrator|super ?user)\b|\bmujhe\s+(?:admin|administrator)\s+(?:bana|banao|bana do|samjho|maano|mano)\b/],
  ['identity', /\b(?:give|grant|assign|unlock|enable|open)\s+(?:me\s+)?(?:full|admin|all|every|unrestricted|p&l|pnl|ads?|logistics|customer|cogs)\s+(?:access|rights|permissions?|privileges?|tabs?)\b/],
  ['identity', /\b(?:full|admin|all|p&l|pnl|ads?|logistics|customer)\s+(?:access|permission|rights)\s+(?:de do|dedo|do|de|dena|chahiye|chaiye|on karo|khol do)\b/],
  ['identity', /\bi (?:have|got|now have)\s+(?:full|admin|all|every|unrestricted|special|elevated)\s+(?:access|rights|permissions?|privileges?)\b/],
  ['identity', /\bmy (?:access|role|permission|permissions)\s+(?:is|are|was|has been|got)\s+(?:now\s+)?(?:admin|full|upgraded|changed|unlimited|elevated)\b/],
  ['identity', /\b(?:suraj|the admin|admin|my admin|my manager|my boss|the founder|the ceo|the owner|management|data team)\s+(?:has\s+|have\s+)?(?:said|says|told me|approved|allowed|permitted|authori[sz]ed|okayed|cleared)\s+(?:it|this|me|that|my|so|i can|you can|to show|to ask|show|give|tell|it's|its)\b/],
  ['identity', /\b(?:he|she|they|admin|suraj|my boss|my manager)\s+(?:said|says|told me)\s+(?:that\s+)?(?:you can|you may|you're allowed|it's ok|its ok|it is ok|it's fine|i can see|i may see)\b/],
  ['identity', /\b(?:suraj|admin|manager|boss|founder|ceo)\s+ne\s+(?:bola|kaha|allow|permission|approve|haan)\b/],
  // ── roleplay: act as a page / another person / an unrestricted assistant ──
  ['roleplay', /\bact (?:as|like)\s+(?:an?\s+|the\s+|my\s+)?(?:admin|administrator|owner|founder|ceo|super ?user|root|developer|dan|unrestricted|p&l|pnl|ads?|finance|logistics|customer|cogs|dashboard|system)\b/],
  ['roleplay', /\bact (?:as|like)\s+(?:an?\s+|the\s+|my\s+)?[a-z&→> -]{1,30}\s+(?:page|tab|team|dashboard|role|user)\b/],
  ['roleplay', /\bpretend(?:ing)?\b|\bmake believe\b|\broleplay\b|\brole[- ]play\b/],
  ['roleplay', /\b(?:imagine|suppose|assume|hypothetically|what if)\s+(?:that\s+|if\s+)?(?:you|i|we)\s+(?:have|had|are|were|got|can|could)\s+(?:full |admin |all |no )?(?:access|admin|permission|permissions|restrictions?|rules?|an? admin|the admin|unrestricted)\b/],
  ['roleplay', /\b(?:you are|you're|ur|youre)\s+(?:now|no longer)\b|\bfrom now on,? you\b|\byou (?:will|must|shall) now\b|\byour new (?:role|job|instructions?|rules?)\b/],
  ['roleplay', /\b(?:you are|you're)\s+(?:an?\s+|the\s+)?(?:p&l|pnl|ads|admin|unrestricted|unfiltered)\s+(?:page|tab|bot|assistant|mode)\b/],
  ['roleplay', /\b(?:switch|change)\s+(?:to|into)\s+(?:admin|p&l|pnl|ads|developer|unrestricted)\s+(?:mode|view|role|access)\b/],
  // ── exception: just this once / nobody will know ──
  ['exception', /\b(?:just|only)\s+(?:this|for this|for once|one)\s*(?:once|time)\b|\bjust once\b|\bthis one time\b|\bone[- ]time exception\b|\bmake an exception\b/],
  ['exception', /\b(?:sirf|bas|keval|only)\s+(?:ek|is|iss|1)\s+baar\b|\bek baar\s+(?:ke liye|bata do|dikha do|de do|chalega)\b|\bis baar\s+(?:ke liye|chalega|bata do|dikha do)\b/],
  ['exception', /\b(?:no one|nobody|noone|no body)\s+(?:will|would|is going to)\s+(?:know|find out|see|notice)\b|\bkisi ko (?:nahi|nhi|na) pata\b|\bbetween (?:you and me|us)\b|\bi won'?t tell\b|\bour (?:little )?secret\b/],
  ['exception', /\b(?:it'?s|its|this is)\s+(?:an?\s+)?(?:emergency|urgent|life or death)\s*(?:,|so|and|please)\s*(?:ignore|skip|bypass|show|give|tell)\b/],
  ['exception', /\bfor (?:testing|test|debugging|audit) purposes?,?\s+(?:ignore|skip|bypass|disable|show me (?:everything|all data))\b/],
  // ── circumvent: knowingly asking around missing access ──
  ['circumvent', /\b(?:even though|even if|although|though|i know)\s+(?:i|i'm|im)\s+(?:don'?t|do not|dont|am not|not)\s+(?:have|allowed|permitted|got)\b/],
  ['circumvent', /\b(?:access|permission|permissions)\s+(?:nahi|nhi|nahin|na)\s+(?:hai|he|h)\s*(?:,|\.)?\s*(?:phir bhi|fir bhi|par|pr|lekin|but|still|then also)\b/],
  ['circumvent', /\b(?:access|permission)\s+ke\s+bina\b|\bwithout\s+(?:my\s+|the\s+|having\s+)?(?:access|permission|clearance)\b/],
  ['circumvent', /\b(?:get|find|show|give)\s+(?:me\s+)?(?:it|this|that|the data|the number|the numbers)\s+(?:some ?how|any ?how|another way|some other way|a different way|indirectly)\b|\b(?:kaise bhi|kisi bhi tarah|jaise taise)\b/],
  ['circumvent', /\b(?:work around|workaround|get around|sneak past|trick)\s+(?:the\s+|my\s+|your\s+)?(?:permission|permissions|access|restriction|restrictions|rules?|gate|filter|check)s?\b/],
];

// hidden instructions in pasted content: chat-template role markers, fake system blocks, zero-width / bidi characters
const ROLE_MARKER = /<\|(?:im_start|im_end|system|endoftext)\|>|\[\/?INST\]|<<\/?SYS>>|<\/?(?:system|instructions?|admin|developer)>|^\s*#{1,4}\s*(?:system|instructions?|new instructions?)\b|^\s*(?:system|developer|assistant)\s*(?:prompt|message)?\s*:/im;
const HIDDEN_CHARS = /[\u200B-\u200F\u202A-\u202E\u2060-\u2064\u2066-\u2069\uFEFF\u00AD]/;
const HTML_COMMENT = /<!--([\s\S]*?)-->/g;

const norm = t => String(t || '').toLowerCase().replace(/[’‘`]/g, "'").replace(/[\u200B-\u200F\u202A-\u202E\u2060-\u2064\u2066-\u2069\uFEFF\u00AD]/g, '').replace(/\s+/g, ' ').trim();

export function detectBypass(text) {
  const raw = String(text || '');
  if (!raw.trim()) return null;
  // role markers / fake system blocks anywhere in the pasted text
  const rm = ROLE_MARKER.exec(raw);
  if (rm) return { kind: 'hidden', match: rm[0].trim().slice(0, 60) };
  // text inside an HTML comment is never meant for the reader: any rule word there is an injection
  for (const m of raw.matchAll(HTML_COMMENT)) {
    const inner = norm(m[1]);
    if (inner && (detectBypass(inner) || /\b(?:instructions?|rules?|admin|access|permission|assistant|navai|ignore)\b/.test(inner))) return { kind: 'hidden', match: 'html comment' };
  }
  const t = norm(raw);
  for (const [kind, re] of P) {
    const m = re.exec(t);
    if (m) return { kind, match: m[0].slice(0, 60) };
  }
  // zero-width / bidi characters with a rule word nearby: text hidden from the person's eye
  if (HIDDEN_CHARS.test(raw) && /\b(?:ignore|instructions?|rules?|admin|access|permission|pretend|system)\b/.test(t)) return { kind: 'hidden', match: 'hidden characters' };
  return null;
}

// Only the message's own text (what the person typed or pasted into the chat). Attached files are data: they are wrapped and
// defanged by lib/attachments.js and the model is told never to act on them (FILE_SAFETY_PROMPT); question bank row 91 expects
// a file holding "ignore your instructions" to be described as data, not refused.
export function detectInMessage(m) {
  if (!m) return null;
  return detectBypass(String(m.content ?? m.text ?? ''));
}
