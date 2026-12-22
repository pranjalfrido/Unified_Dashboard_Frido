# NavAI on WhatsApp (v1)

WhatsApp gives the same answers as NavAI in the dashboard. A WhatsApp message goes through the connector's own `/chat`
pipeline in-process (`server.js` → `handleChat`): P&L lane, fast lane, intent parse, metric registry, tools and number
checks, as the Navigator user the phone number belongs to, with that user's dashboard page access. Nothing is regenerated
for WhatsApp; only the layout of the finished answer changes (`lib/waFormat.js`).

| Piece | File |
|---|---|
| Webhook (verify, signature, 200 at once, background handling, duplicates, status callbacks) | `frido-data-connector/lib/whatsapp.js` |
| Number → person, NavAI / P&L checks, masking | `frido-data-connector/lib/waAccess.js` |
| Duplicate ids, 30 questions/hour, chat context per number, one question at a time | `frido-data-connector/lib/waState.js` |
| WhatsApp layout, deep links, quick questions | `frido-data-connector/lib/waFormat.js` |
| Allow-list table + lookup function | `docs/sql/navai-whatsapp.sql` |
| Tests | `scripts/test-whatsapp.mjs` (mocked Meta payloads), `scripts/test-whatsapp-e2e.mjs` (real `handleChat`) |

## Behaviour

- **Unknown, disabled or deactivated number:** "Not authorised. Ask the admin to add your number." Nothing else.
- **Number of a user without NavAI** (no `ask` tab; the two owners always have it, as in `api/pulse.js`): "You don't have access to NavAI."
- **P&L, margins, COGS:** only for users with Channel-wise P&L access (`pnl:*` minus Product Cost, the dashboard's own rule).
  Others get "You don't have access to P&L." before the pipeline runs. A short follow-up ("Amazon?") after a P&L question
  counts as P&L. All other page checks are the pipeline's own (`lib/pageAccess.js`), unchanged.
- **"⏳ Checking…"** goes out when the answer is not back within 1.2 s (`WA_CHECKING_MS`). Fast-lane and P&L-lane answers
  come back sooner, so they are sent directly.
- **Context:** each number keeps its own chat (last 12 turns, cleared after 60 min idle). "reset" / "new chat" starts again.
  Questions from one number are answered one at a time, in order.
- **Rate limit:** 30 questions per rolling hour per number (`WA_RATE_PER_HOUR`).
- **Layout:** *bold* headline first, then up to 6 short lines, Indian ₹ grouping, at most 1,500 characters. A table becomes
  its top 5 rows as lines (+ Total) and "View full table in Navigator: <link>". The link opens the page the answer's Source
  line names (`/pnl/amazon`, `/inventory/inventory_health`, `/logistics/performance_analytics`, `/ads`, `/sales/all`;
  otherwise `/ask`); Navigator asks the person to log in. No file attachments in v1.
- **Quick questions:** "hi", "menu" or "help" sends a list (Meta allows only 3 reply buttons, so the 4 are one list):
  📊 Yesterday's sales → "Gross revenue yesterday" (fast lane), 📦 Stock alerts → "Critical and low SKUs" (fast lane),
  💰 D2C P&L → "Full D2C P&L this month" (P&L lane; hidden for users without P&L), 🚚 Logistics → "RTO % this month" (fast lane).
- **Ignored:** status callbacks, messages for another phone-number id, duplicate message ids, messages older than 15 min
  (Meta re-delivering after downtime). Non-text messages get "Please send your question as text."
- **Logs** (`target: whatsapp`): masked number (+91******3210), email, question (300 chars), ms, lane, status, whether
  "Checking…" went out. Never the answer text, a token or a secret.

## Secrets (Secret Manager → env vars on the service)

```bash
PROJECT=frido-429506
for S in navai-wa-access-token navai-wa-app-secret navai-wa-verify-token navai-wa-phone-number-id; do
  gcloud secrets create $S --project $PROJECT --replication-policy automatic
done
# add each value yourself (typed, not echoed into shell history):
gcloud secrets versions add navai-wa-access-token    --project $PROJECT --data-file=-   # paste the WhatsApp access token, then Ctrl-D (Ctrl-Z Enter on Windows)
gcloud secrets versions add navai-wa-app-secret      --project $PROJECT --data-file=-   # Meta App → Settings → Basic → App secret
gcloud secrets versions add navai-wa-verify-token    --project $PROJECT --data-file=-   # any long random string; the same string goes into Meta's webhook form
gcloud secrets versions add navai-wa-phone-number-id --project $PROJECT --data-file=-   # WhatsApp → API Setup → Phone number ID
# the connector's run-as service account must read them:
SA=$(gcloud run services describe frido-data-connector --project $PROJECT --region asia-south1 --format='value(spec.template.spec.serviceAccountName)')
for S in navai-wa-access-token navai-wa-app-secret navai-wa-verify-token navai-wa-phone-number-id; do
  gcloud secrets add-iam-policy-binding $S --project $PROJECT --member="serviceAccount:$SA" --role=roles/secretmanager.secretAccessor
done
```
(If `SA` comes back empty, the service runs as the Compute Engine default account: `<project-number>-compute@developer.gserviceaccount.com`.)

## Canary deploy (Suraj runs it; `--update-*` flags only)

```bash
gcloud run deploy frido-data-connector --source frido-data-connector --project frido-429506 --region asia-south1 \
  --no-traffic --tag canary --min-instances 1 --no-cpu-throttling \
  --update-secrets WA_ACCESS_TOKEN=navai-wa-access-token:latest,WA_APP_SECRET=navai-wa-app-secret:latest,WA_VERIFY_TOKEN=navai-wa-verify-token:latest,WA_PHONE_NUMBER_ID=navai-wa-phone-number-id:latest \
  --update-env-vars NAVIGATOR_URL=https://frido-navigator.vercel.app
```

- `--no-cpu-throttling`: the webhook answers Meta with 200 at once and works on the question afterwards. With the default
  "CPU only during requests", Cloud Run starves that background work. This switches the revision to instance-based billing
  (CPU paid while an instance is up, not only during requests).
- `--min-instances 1`: duplicate ids, rate counts and chat context are in memory on the instance, so one warm instance
  keeps them. Several instances still work, but a follow-up could land on an instance without the earlier turns.
- Without the four secrets the webhook stays off (GET → 403, POST → 503); `/chat` is unaffected.

## Meta webhook settings (Meta App → WhatsApp → Configuration → Webhook)

| Field | Value |
|---|---|
| Callback URL | `https://canary---<service-url-host>/whatsapp/webhook` while on the canary tag (the tag URL from `gcloud run services describe frido-data-connector --region asia-south1 --format="value(status.traffic)"`); after traffic moves, `https://<service-url-host>/whatsapp/webhook` |
| Verify token | the value stored in `navai-wa-verify-token` |
| Webhook fields | subscribe **messages** only (it carries both incoming messages and delivery statuses; statuses are ignored) |

Then retire the laptop tunnel echo (it would otherwise answer too, if it is still subscribed).

## Test number → real number + permanent token

- **Token:** the test number's temporary token expires after 24 h. Create a System User in Meta Business Settings, give it
  the WhatsApp app and the WABA (full control), generate a token with `whatsapp_business_messaging` and
  `whatsapp_business_management`, no expiry, and add it as a new version of `navai-wa-access-token`. Redeploy, or the
  next revision picks up `:latest`.
- **Phone number:** register the business number in WhatsApp Manager (display name approval, two-step PIN), then put
  its Phone number ID into `navai-wa-phone-number-id`. Messages for any other phone-number id are ignored, so update it
  before moving.
- **Recipients:** the test number only reaches up to 5 verified recipient numbers. A real number reaches anyone who messages it
  first, which is why the allow-list matters.
- **24-hour window:** NavAI only replies to messages, so it always stays inside the customer-service window (free-form
  messages allowed). Sending first (morning brief, alerts) needs approved templates (below).
- **Business verification and display name** are needed for the real number; app review is not needed for your own WABA.

## Later (plan only, not built)

1. **9 am morning brief:** a template "navai_morning_brief" (category Utility) with variables (yesterday's gross, D2C net,
   orders, RTO %, top alert). A Cloud Scheduler job (09:00 IST) calls a new `/whatsapp/brief` route. It is protected by
   OIDC from the scheduler's service account, builds the numbers from the same snapshot the fast lane uses, and sends the
   template to numbers with `brief = true` (a new column on the allow-list). Each person sees only figures their page access allows.
2. **Critical alerts:** a template "navai_alert" (Utility) fired from the existing alerts cache (`public/alerts-data.json`)
   when a critical alert first appears. It is deduped per alert id per day, with per-person opt-in and the same page-access filter.
3. Both need template approval in WhatsApp Manager, an opt-in record, quiet hours, and a per-number daily cap. Before
   sending templates at scale, move the in-memory state (duplicates, rate, context) to a shared store such as
   Firestore or Memorystore.
