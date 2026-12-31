# NavAI — plans not yet built (31 Dec 2026)

Status: proposals only. Nothing here is live, scheduled or applied.

## Item 24: WhatsApp voice notes (plan only)

**Flow.** WhatsApp sends an `audio` message (OGG/Opus, usually under 1 minute). The connector downloads it with the media id (Graph API, same token as today), transcribes it, then treats the text exactly like a typed question: the permission gate, lanes, understanding layer and analyst mode all apply. The reply starts with "Heard: <transcript>", so a wrong transcript is visible straight away.

**Transcription service options**

| Option | Hindi / Hinglish | Cost (approx.) | Data location |
|---|---|---|---|
| Google Cloud Speech-to-Text v2 (`chirp_2`, asia-south1) | good, supports hi-IN + en-IN | ~₹1.3 per minute | stays in our GCP project (frido-429506), Mumbai region |
| OpenAI / other hosted APIs | good | ~₹0.5–1 per minute | leaves our cloud: needs approval |
| Self-hosted Whisper on Cloud Run GPU | good | GPU idle cost: not worth it at our volume | ours |

**Recommendation.** Google Speech-to-Text v2 in asia-south1: same project and billing, no new vendor, audio stays in India.

**Cost cap.** 2 minutes per note (longer notes get "please keep voice notes under 2 minutes"). Expected about 50 notes a day × 0.5 min ≈ ₹30/day.

**Privacy.**
- Audio is held in memory only; nothing is written to disk or a bucket.
- Only the transcript is logged, masked like every question (phones, emails and ids removed).
- Voice is opt-in per person (preference `voice: on`).

**Build steps.**
1. `lib/voice.js` (download + transcribe, mock-tested).
2. Whatsapp webhook: route `type === 'audio'` to it.
3. Add the "Heard:" prefix to the reply.
4. Add a cost line to chat_usage.
5. Tests with a recorded sample (no live calls in CI).

## Item 30: per-user preferences (SQL proposed, NOT run)

People set preferences in chat ("always show units", "reply in Hinglish", "default channel Amazon", "short answers"). They are stored on the WhatsApp allow-list record. Proposed Supabase change (run by Suraj only):

```sql
alter table public.whatsapp_allowlist
  add column if not exists preferences jsonb not null default '{}'::jsonb;
comment on column public.whatsapp_allowlist.preferences is
  'NavAI per-user preferences: {"language":"hinglish","metric":"units","channel":"amazon","length":"short","voice":"off"}';
-- the connector reads/writes it with the service role; no new RLS policy is needed if the table is already service-role only
```

**Connector side (to build after the column exists).**
- `lib/preferences.js` parses "always/default/from now on …" into the five keys above.
- Preferences only fill fields the question leaves open. A named metric, channel or period always wins.
- "show my preferences" lists them; "reset preferences" clears them.

## Item 31: exports and charts (not built)

- "send as Excel" / "excel bhejo" turns the last answer's table into an .xlsx file. Today's workbook builder handles this, the same way as the liquidation file.
- The file goes behind a 24-hour signed link, checked against the person's tabs when opened.
- The Ask page draws a line chart for analyst series answers (daily / weekly / monthly points are already computed in `lib/analyst/engine.js` `meta.numbers`).

## Items 17, 19 and 22: what exists and what is left

- **17 Answer checker.** The existing checks stay: number check, technical-text guard, promise check, headline guard. Left to build:
  - a parts-answered check for multi-part questions, using the understanding layer's `parts`;
  - one self-correction pass.
- **19 Honest fallback.** The missed-question log (`lib/missed.js`) and the analyst's `declined` reasons are logged. Left to build: the "closest answer + what's missing + logged for the team" reply wording.
- **22 Speed.** Caches already in place:
  - fast lane snapshot (hourly);
  - daily sales grid (3 h);
  - dashboard payloads (1 h);
  - windows / product sales memos (30 min);
  - analyst series (1 h, keyed by access set).

  Left to build: prefetch of the top 20 questions' series at 08:00 IST.
