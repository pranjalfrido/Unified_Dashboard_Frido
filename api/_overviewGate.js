/* global process */
// Server-side half of the Overview section access (the middleware gates routes and files; this trims one answer).
// /api/bq's sales answer holds the ad-spend figures next to the sales ones, so for a person without ads / P&L access (or
// overview:ads) they are removed before the answer leaves the server. Same rule as src/overview/sectionAccess.js.
//
// Who is asking is read from the bearer token with the service client (read only: user_profiles, user_permissions).
// Not asked at all (and so nothing removed): a scheduled caller (CRON_SECRET), NavAI's read secret (the connector applies
// the asking person's rights itself), and a server with no Supabase settings (local development only).
// A caller that cannot be identified, or whose rights cannot be read, gets the trimmed answer: fail closed.
import { getAdminClient } from './_auth.js'
import { mayReadAdsData, stripAdsPayload, withAccessMarker } from './_overviewSections.js'
export { accessMarker, withAccessMarker, ADMIN_CHECK_FAILURES } from './_overviewSections.js'

const header = (req, name) => String(req.headers?.[name] || req.headers?.[name.toLowerCase()] || '')
const same = (a, b) => !!a && !!b && a.length === b.length && a === b

export async function callerAccess(req, admin) {
  if (req.__access) return req.__access   // already read for this request (api/bq.js live-range cache)
  const auth = header(req, 'authorization')
  const token = auth.replace(/^Bearer\s+/i, '').trim()
  const cron = process.env.CRON_SECRET || ''
  if (cron.length >= 16 && (same(header(req, 'x-cron-secret'), cron) || same(token, cron))) return { everything: true }
  const navai = process.env.NAVAI_API_SECRET || ''
  if (navai.length >= 32 && same(header(req, 'x-navai-secret'), navai)) return { everything: true }
  if (!admin && (!process.env.SUPABASE_PROJECT_URL || !process.env.SUPABASE_SECRET_KEY)) return { everything: true, unconfigured: true }
  if (token.startsWith('local:')) return { everything: true, unconfigured: true }
  try {
    const db = admin || getAdminClient()
    const { data, error } = await db.auth.getUser(token)
    const uid = data?.user?.id
    if (error || !uid) return { admin: false, tabs: [], reason: 'no_session' }
    const [{ data: prof, error: profErr }, { data: perms, error: pe }] = await Promise.all([
      db.from('user_profiles').select('is_admin, is_active').eq('user_id', uid).maybeSingle(),
      db.from('user_permissions').select('tab').eq('user_id', uid),
    ])
    if (profErr || pe) { warnAccess('profile_read_error', uid); return { admin: false, tabs: [], reason: 'profile_read_error' } }
    if (!prof) { warnAccess('profile_missing', uid); return { admin: false, tabs: [], reason: 'profile_missing' } }
    const tabs = (perms || []).map(r => r.tab)
    if (prof.is_admin === true && prof.is_active !== true) { warnAccess('inactive', uid); return { admin: false, tabs, reason: 'inactive' } }
    return { admin: prof.is_active === true && prof.is_admin === true, tabs }
  } catch {
    warnAccess('profile_read_error')
    return { admin: false, tabs: [], reason: 'profile_read_error' }
  }
}

// One log line per failed admin check: reason and user id only (no email, no token), same prefix style as middleware.js.
export function warnAccess(reason, uid) {
  console.warn(`[permission] admin check failed reason=${reason}${uid ? ` uid=${uid}` : ''} route=overview-ads`)
}

// Wraps res.json so every answer of this request leaves without the ad-spend fields when the caller may not read them.
export async function gateAdsPayload(req, res, admin) {
  const who = await callerAccess(req, admin)
  if (who.everything || mayReadAdsData(who)) return
  const json = res.json.bind(res)
  res.json = body => json(withAccessMarker(stripAdsPayload(body), who))
}
