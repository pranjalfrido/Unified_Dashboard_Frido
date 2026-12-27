import { createClient } from '@supabase/supabase-js'
import { createHash, randomInt } from 'crypto'
import { passwordProblem } from '../src/passwordRules.js'
import { sendGraphMail } from './_graphMailer.js'

function getAdminClient() {
  const url = process.env.SUPABASE_PROJECT_URL
  const key = process.env.SUPABASE_SECRET_KEY
  if (!url || !key) throw new Error('Missing SUPABASE_PROJECT_URL or SUPABASE_SECRET_KEY env vars')
  return createClient(url, key, { auth: { autoRefreshToken: false, persistSession: false } })
}

// NavAI ('ask') can only be granted or removed by these two (the same list as the app).
const PULSE_WHITELIST = ['pranjal.t@myfrido.com', 'suraj.s@myfrido.com']

// Forgot-password lookups allowed per IP: LOOKUP_MAX per LOOKUP_WINDOW_MS.
const LOOKUP_MAX = 5
const LOOKUP_WINDOW_MS = 60 * 1000
const lookups = new Map()
export function lookupAllowed(ip, now = Date.now()) {
  const hits = (lookups.get(ip) || []).filter(t => now - t < LOOKUP_WINDOW_MS)
  if (hits.length >= LOOKUP_MAX) { lookups.set(ip, hits); return false }
  hits.push(now)
  lookups.set(ip, hits)
  if (lookups.size > 5000) for (const [k, v] of lookups) if (!v.some(t => now - t < LOOKUP_WINDOW_MS)) lookups.delete(k)
  return true
}

// OTP: 6 digits, 10-minute expiry, 5 wrong tries before the code is dead, re-requesting always issues a fresh one.
const OTP_TTL_MS = 10 * 60 * 1000
const OTP_MAX_ATTEMPTS = 5
const otpHash = (otp, email) => createHash('sha256').update(`${otp}:${email}`).digest('hex')
const genOtp = () => String(randomInt(0, 1000000)).padStart(6, '0')

async function sendOtpMail(email, otp) {
  await sendGraphMail(
    'Your Frido Navigator password reset code',
    `<div style="font-family:Arial,sans-serif;font-size:14px;color:#2B2A22;line-height:1.6">
       <p>Use this code to reset your Frido Navigator password. It expires in 10 minutes.</p>
       <p style="font-size:28px;font-weight:700;letter-spacing:4px;margin:16px 0">${otp}</p>
       <p style="color:#6E6858">If you didn't request this, you can ignore this e-mail.</p>
     </div>`,
    [email],
  )
}

// Every action returns { error } with a 4xx/5xx status when anything fails, so the Profile screens can
// say so instead of showing a success toast. Role and status changes guard against locking everyone out:
// you can't demote, revoke or delete yourself, and the last active admin can't be removed.
export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' })

  const { action, callerToken, ...payload } = req.body || {}
  const admin = getAdminClient()

  // ── "Forgot password" on the login page (no session yet): three steps, all unauthenticated and rate-limited
  //    per IP. The reply never reveals whether the email has an account — same shape either way.
  const ipOf = () => String(req.headers?.['x-forwarded-for'] || req.headers?.['x-real-ip'] || req.socket?.remoteAddress || 'unknown').split(',')[0].trim()

  // Step 1: request a code. If the email belongs to an active account, generate a 6-digit OTP, store its
  // hash (never the plain code) with a 10-minute expiry, and e-mail it to that same address from data.team@myfrido.com.
  if (action === 'request_otp') {
    if (!lookupAllowed(ipOf())) return res.status(429).json({ error: 'Too many attempts. Try again in a minute.' })
    const email = String(payload.email || '').trim().toLowerCase()
    if (!email || email.length > 254) return res.status(400).json({ error: 'Enter your email.' })
    try {
      const { data } = await admin.from('user_profiles').select('is_active').eq('email', email).maybeSingle()
      if (data?.is_active) {
        const otp = genOtp()
        const { error: insErr } = await admin.from('password_reset_otps').insert({
          email, otp_hash: otpHash(otp, email), expires_at: new Date(Date.now() + OTP_TTL_MS).toISOString(),
        })
        if (insErr) throw new Error(insErr.message)
        await sendOtpMail(email, otp)
      }
    } catch (e) { return res.status(500).json({ error: e.message }) }
    return res.status(200).json({ ok: true })
  }

  // Step 2: check the code without consuming it, so the UI can move to "set new password" before asking
  // for the password too. Wrong codes count against OTP_MAX_ATTEMPTS for that same row.
  if (action === 'verify_otp') {
    if (!lookupAllowed(ipOf())) return res.status(429).json({ error: 'Too many attempts. Try again in a minute.' })
    const email = String(payload.email || '').trim().toLowerCase()
    const otp = String(payload.otp || '').trim()
    if (!email || !/^\d{6}$/.test(otp)) return res.status(400).json({ error: 'Enter the 6-digit code.' })
    const { data: row, error: selErr } = await admin.from('password_reset_otps').select('id, otp_hash, attempts, expires_at, used')
      .eq('email', email).eq('used', false).order('created_at', { ascending: false }).limit(1).maybeSingle()
    if (selErr) return res.status(500).json({ error: selErr.message })
    if (!row || new Date(row.expires_at) < new Date()) return res.status(400).json({ error: 'That code has expired. Request a new one.' })
    if (row.attempts >= OTP_MAX_ATTEMPTS) return res.status(400).json({ error: 'Too many wrong attempts. Request a new code.' })
    if (row.otp_hash !== otpHash(otp, email)) {
      await admin.from('password_reset_otps').update({ attempts: row.attempts + 1 }).eq('id', row.id)
      return res.status(400).json({ error: 'Incorrect code.' })
    }
    return res.status(200).json({ ok: true })
  }

  // Step 3: code + new password together, re-checked here (never trust that step 2 already happened), then
  // the password is updated via the admin API (no old password needed) and the OTP is marked used.
  if (action === 'reset_with_otp') {
    if (!lookupAllowed(ipOf())) return res.status(429).json({ error: 'Too many attempts. Try again in a minute.' })
    const email = String(payload.email || '').trim().toLowerCase()
    const otp = String(payload.otp || '').trim()
    const newPassword = payload.new_password
    if (!email || !/^\d{6}$/.test(otp)) return res.status(400).json({ error: 'Enter the 6-digit code.' })
    { const bad = passwordProblem(newPassword); if (bad) return res.status(400).json({ error: bad }) }
    const { data: row, error: selErr } = await admin.from('password_reset_otps').select('id, otp_hash, attempts, expires_at, used')
      .eq('email', email).eq('used', false).order('created_at', { ascending: false }).limit(1).maybeSingle()
    if (selErr) return res.status(500).json({ error: selErr.message })
    if (!row || new Date(row.expires_at) < new Date()) return res.status(400).json({ error: 'That code has expired. Request a new one.' })
    if (row.attempts >= OTP_MAX_ATTEMPTS) return res.status(400).json({ error: 'Too many wrong attempts. Request a new code.' })
    if (row.otp_hash !== otpHash(otp, email)) {
      await admin.from('password_reset_otps').update({ attempts: row.attempts + 1 }).eq('id', row.id)
      return res.status(400).json({ error: 'Incorrect code.' })
    }
    const { data: prof, error: profErr } = await admin.from('user_profiles').select('user_id, is_active').eq('email', email).maybeSingle()
    if (profErr) return res.status(500).json({ error: profErr.message })
    if (!prof?.is_active) return res.status(400).json({ error: 'No active account for that email.' })
    const { error: updErr } = await admin.auth.admin.updateUserById(prof.user_id, { password: newPassword })
    if (updErr) return res.status(400).json({ error: updErr.message })
    await admin.from('user_profiles').update({ weak_password: false, weak_skips: 0 }).eq('user_id', prof.user_id)
    await admin.from('password_reset_otps').update({ used: true }).eq('id', row.id)
    return res.status(200).json({ ok: true })
  }

  if (!callerToken) return res.status(401).json({ error: 'Unauthorized' })

  // ── Weak-password flag. weak_password / weak_skips are protected columns (the browser can't write them, see
  //    docs/sql/security-profile-lock.sql), so the app asks here, as the signed-in person, about their own row only.
  //    flag: Supabase said at sign-in that the password is weak. skip: "Remind me later", counted here and capped.
  //    clear: only after the person proves a password that meets the rules (it must sign in without the weak warning).
  if (action === 'weak_flag') {
    const { data: ud, error: ue } = await admin.auth.getUser(callerToken)
    const me = ud?.user
    if (ue || !me) return res.status(401).json({ error: 'Invalid session' })
    const { data: prof, error: pe } = await admin.from('user_profiles').select('is_active, weak_password, weak_skips').eq('user_id', me.id).maybeSingle()
    if (pe) return res.status(500).json({ error: pe.message })
    if (!prof?.is_active) return res.status(403).json({ error: 'Account not active' })
    const op = payload.op
    let patch
    if (op === 'flag') patch = { weak_password: true }
    else if (op === 'skip') {
      if (!prof.weak_password) return res.status(200).json({ ok: true, weak_skips: 0 })
      patch = { weak_skips: Math.min(3, (Number(prof.weak_skips) || 0) + 1) }
    } else if (op === 'clear') {
      const anon = process.env.VITE_SUPABASE_ANON_KEY || process.env.SUPABASE_ANON_KEY
      if (!anon) return res.status(500).json({ error: 'Missing anon key' })
      if (passwordProblem(payload.password)) return res.status(400).json({ error: 'That password does not meet the rules.' })
      const probe = createClient(process.env.SUPABASE_PROJECT_URL, anon, { auth: { autoRefreshToken: false, persistSession: false } })
      const { data: si, error: se } = await probe.auth.signInWithPassword({ email: me.email, password: payload.password })
      if (se || !si?.session || si.weakPassword) return res.status(400).json({ error: 'Password check failed.' })
      patch = { weak_password: false, weak_skips: 0 }
    } else return res.status(400).json({ error: 'Unknown op' })
    const { error: upErr } = await admin.from('user_profiles').update(patch).eq('user_id', me.id)
    if (upErr) return res.status(500).json({ error: upErr.message })
    return res.status(200).json({ ok: true, ...patch })
  }

  // Verify the caller is an active admin using the admin client (bypasses RLS)
  const { data: userData, error: userErr } = await admin.auth.getUser(callerToken)
  const user = userData?.user
  if (userErr || !user) return res.status(401).json({ error: 'Invalid session', detail: userErr?.message })

  const { data: callerProfile, error: profileErr } = await admin.from('user_profiles').select('is_admin, is_active').eq('user_id', user.id).single()
  if (profileErr || !callerProfile?.is_admin || !callerProfile?.is_active) return res.status(403).json({ error: 'Admin access required', detail: profileErr?.message })

  const canPulse = PULSE_WHITELIST.includes((user.email || '').toLowerCase())
  const fail = (status, error) => res.status(status).json({ error })

  async function target(userId) {
    if (!userId) return { err: 'user_id required' }
    const { data, error } = await admin.from('user_profiles').select('user_id, name, is_admin, is_active').eq('user_id', userId).maybeSingle()
    if (error) return { err: error.message, status: 500 }
    if (!data) return { err: 'No such team member', status: 404 }
    return { t: data }
  }
  // true when removing this user's admin role / access would leave no active admin
  async function isLastAdmin(t) {
    if (!t.is_admin || !t.is_active) return false
    const { count, error } = await admin.from('user_profiles').select('user_id', { count: 'exact', head: true }).eq('is_admin', true).eq('is_active', true).neq('user_id', t.user_id)
    if (error) throw new Error(error.message)
    return (count || 0) === 0
  }
  // Set a member's tabs to exactly `tabs`: add the new rows first, then remove the old ones, so a
  // failure half-way never leaves them with no access. Pulse ('ask') is kept as it was unless the
  // caller may grant it.
  async function setTabs(userId, tabs) {
    const { data: rows, error } = await admin.from('user_permissions').select('tab').eq('user_id', userId)
    if (error) throw new Error(error.message)
    const had = (rows || []).map(r => r.tab)
    let want = [...new Set((Array.isArray(tabs) ? tabs : []).filter(t => typeof t === 'string' && t))]
    // NavAI chat ('ask'), custom analysis ('ask:sql') and file upload ('ask:files') are granted only by the NavAI owners.
    const NAVAI_KEYS = ['ask', 'ask:sql', 'ask:files']
    if (!canPulse) want = [...want.filter(t => !NAVAI_KEYS.includes(t)), ...had.filter(t => NAVAI_KEYS.includes(t))]
    const add = want.filter(t => !had.includes(t))
    const drop = had.filter(t => !want.includes(t))
    if (add.length) {
      const { error: insErr } = await admin.from('user_permissions').insert(add.map(tab => ({ user_id: userId, tab })))
      if (insErr) throw new Error(insErr.message)
    }
    if (drop.length) {
      const { error: delErr } = await admin.from('user_permissions').delete().eq('user_id', userId).in('tab', drop)
      if (delErr) throw new Error(delErr.message)
    }
    return want.sort()
  }

  try {
    // ── Create user ──────────────────────────────────────────────────────────
    if (action === 'create_user') {
      const { email, password, name, tabs, is_admin } = payload
      { const bad = passwordProblem(password); if (bad) return fail(400, bad) }

      const { data, error } = await admin.auth.admin.createUser({
        email, password, email_confirm: true,
      })
      if (error) return fail(400, error.message)

      const userId = data.user.id

      const { error: insErr } = await admin.from('user_profiles').insert({
        user_id: userId, name, email, is_admin: !!is_admin, is_active: true,
      })
      if (insErr) {
        await admin.auth.admin.deleteUser(userId) // don't leave a login without a profile
        return fail(500, 'Could not create the profile: ' + insErr.message)
      }

      // An admin sees every tab without rows; the only row an admin can need is Pulse ('ask').
      const want = is_admin ? (Array.isArray(tabs) && tabs.includes('ask') ? ['ask'] : []) : tabs
      const saved = want?.length > 0 ? await setTabs(userId, want) : []
      return res.status(200).json({ success: true, user_id: userId, tabs: saved })
    }

    // ── Reset user password (admin, no old password needed) ──────────────────
    if (action === 'reset_password') {
      const { user_id, new_password } = payload
      { const bad = passwordProblem(new_password); if (bad) return fail(400, bad) }
      const { error } = await admin.auth.admin.updateUserById(user_id, { password: new_password })
      if (error) return fail(400, error.message)
      // The new password meets the rules, so any weak-password flag on the profile is cleared (column may not exist yet).
      await admin.from('user_profiles').update({ weak_password: false, weak_skips: 0 }).eq('user_id', user_id)
      return res.status(200).json({ success: true })
    }

    // ── Set a member's tabs (replaces the browser's delete + insert) ─────────
    if (action === 'set_permissions') {
      const { t, err, status } = await target(payload.user_id)
      if (err) return fail(status || 400, err)
      if (t.is_admin) return fail(400, `${t.name} is an admin and sees every tab. Make them a member first.`)
      return res.status(200).json({ success: true, tabs: await setTabs(t.user_id, payload.tabs) })
    }

    // ── Give or remove NavAI (members and admins: being admin doesn't include Pulse) ──
    if (action === 'set_pulse') {
      if (!canPulse) return fail(403, 'Only Suraj or Pranjal can give or remove NavAI access.')
      const { t, err, status } = await target(payload.user_id)
      if (err) return fail(status || 400, err)
      const { data: rows, error: selErr } = await admin.from('user_permissions').select('tab').eq('user_id', t.user_id).eq('tab', 'ask')
      if (selErr) return fail(500, selErr.message)
      if (payload.on && !rows?.length) {
        const { error: insErr } = await admin.from('user_permissions').insert({ user_id: t.user_id, tab: 'ask' })
        if (insErr) return fail(500, insErr.message)
      }
      if (!payload.on && rows?.length) {
        const { error: delErr } = await admin.from('user_permissions').delete().eq('user_id', t.user_id).eq('tab', 'ask')
        if (delErr) return fail(500, delErr.message)
      }
      return res.status(200).json({ success: true, pulse: !!payload.on })
    }

    // ── Admin → member, keeping the tabs given ───────────────────────────────
    if (action === 'demote_user') {
      const { t, err, status } = await target(payload.user_id)
      if (err) return fail(status || 400, err)
      if (t.user_id === user.id) return fail(400, "You can't remove your own admin role.")
      if (!t.is_admin) return fail(400, `${t.name} is already a member.`)
      if (await isLastAdmin(t)) return fail(400, `${t.name} is the last active admin. Make someone else admin first.`)
      const { error } = await admin.from('user_profiles').update({ is_admin: false }).eq('user_id', t.user_id)
      if (error) return fail(500, error.message)
      return res.status(200).json({ success: true, tabs: await setTabs(t.user_id, payload.tabs) })
    }

    // ── Member → admin ───────────────────────────────────────────────────────
    if (action === 'promote_user') {
      const { t, err, status } = await target(payload.user_id)
      if (err) return fail(status || 400, err)
      if (t.is_admin) return fail(400, `${t.name} is already an admin.`)
      if (!t.is_active) return fail(400, `${t.name}'s access is revoked. Restore it first.`)
      const { error } = await admin.from('user_profiles').update({ is_admin: true }).eq('user_id', t.user_id)
      if (error) return fail(500, error.message)
      return res.status(200).json({ success: true })
    }

    // ── Revoke user (blocks login, signs out everywhere) ─────────────────────
    if (action === 'revoke_user') {
      const { t, err, status } = await target(payload.user_id)
      if (err) return fail(status || 400, err)
      if (t.user_id === user.id) return fail(400, "You can't revoke your own access.")
      if (await isLastAdmin(t)) return fail(400, `${t.name} is the last active admin. Make someone else admin first.`)
      const { error: banErr } = await admin.auth.admin.updateUserById(t.user_id, { ban_duration: '876600h' }) // 100 years
      if (banErr) return fail(500, banErr.message)
      const { error } = await admin.from('user_profiles').update({ is_active: false }).eq('user_id', t.user_id)
      if (error) return fail(500, error.message)
      await admin.auth.admin.signOut(t.user_id, 'global').catch(() => {}) // best effort; the ban already blocks them
      return res.status(200).json({ success: true })
    }

    // ── Restore user (lifts the block) ───────────────────────────────────────
    if (action === 'restore_user') {
      const { t, err, status } = await target(payload.user_id)
      if (err) return fail(status || 400, err)
      const { error: banErr } = await admin.auth.admin.updateUserById(t.user_id, { ban_duration: 'none' })
      if (banErr) return fail(500, banErr.message)
      const { error } = await admin.from('user_profiles').update({ is_active: true }).eq('user_id', t.user_id)
      if (error) return fail(500, error.message)
      return res.status(200).json({ success: true })
    }

    // ── Delete user ──────────────────────────────────────────────────────────
    if (action === 'delete_user') {
      const { t, err, status } = await target(payload.user_id)
      if (err) return fail(status || 400, err)
      if (t.user_id === user.id) return fail(400, "You can't delete your own account.")
      if (await isLastAdmin(t)) return fail(400, `${t.name} is the last active admin. Make someone else admin first.`)
      const { error } = await admin.auth.admin.deleteUser(t.user_id)
      if (error) return fail(500, error.message)
      // Cascade deletes profile + permissions via FK ON DELETE CASCADE
      return res.status(200).json({ success: true })
    }

    return fail(400, 'Unknown action')
  } catch (e) {
    return fail(500, e.message)
  }
}
