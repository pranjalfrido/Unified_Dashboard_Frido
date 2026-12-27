/* global process */
// Shared Microsoft Graph mailer: same app/sender as api/_feedbackStore.js (AZURE_* or OTP_FRIDO_* app,
// ALERT_SENDER_EMAIL or REPORT_MAIL_FROM for the sender, default data.team@myfrido.com). Kept in its own
// file so api/auth-admin.js (OTP e-mails) and api/_feedbackStore.js (alert/report e-mails) share one
// token cache and one sendMail call instead of drifting apart.
let tokenCache = null
async function graphToken() {
  if (tokenCache && tokenCache.expiresAt > Date.now() + 30000) return tokenCache.token
  const e = process.env
  const t = e.AZURE_TENANT_ID || e.OTP_FRIDO_TENANT_ID; const c = e.AZURE_CLIENT_ID || e.OTP_FRIDO_CLIENT_ID; const s = e.AZURE_CLIENT_SECRET || e.OTP_FRIDO_CLIENT_SECRET
  if (!t || !c || !s) throw new Error('Missing Azure credentials for mailer')
  const r = await fetch(`https://login.microsoftonline.com/${t}/oauth2/v2.0/token`, {
    signal: AbortSignal.timeout(8000), method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'client_credentials', client_id: c, client_secret: s, scope: 'https://graph.microsoft.com/.default' }),
  })
  if (!r.ok) throw new Error(`Token fetch failed: ${await r.text()}`)
  const d = await r.json()
  tokenCache = { token: d.access_token, expiresAt: Date.now() + d.expires_in * 1000 }
  return tokenCache.token
}

export async function sendGraphMail(subject, html, to) {
  const sender = process.env.ALERT_SENDER_EMAIL || process.env.REPORT_MAIL_FROM || process.env.ALERT_EMAIL || to[0]
  const token = await graphToken()
  const r = await fetch(`https://graph.microsoft.com/v1.0/users/${encodeURIComponent(sender)}/sendMail`, {
    signal: AbortSignal.timeout(8000), method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ message: { subject, body: { contentType: 'HTML', content: html }, toRecipients: to.map(address => ({ emailAddress: { address } })) }, saveToSentItems: false }),
  })
  if (!r.ok) throw new Error(`sendMail failed: ${await r.text()}`)
}
