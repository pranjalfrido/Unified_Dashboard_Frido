import { passwordProblem, passwordErrorText } from '../passwordRules.js'
import { useEffect, useState } from 'react'
import { supabase } from '../supabase.js'
import { weakFlag } from '../weakFlag.js'
import { PERMISSION_TREE, getAllLeafKeys, normalizeTabs } from '../permissionTree.js'

// Shared by the laptop Profile page (ProfilePage.jsx) and the phone one (ProfileMobile.jsx): same
// data, same API calls; only the layout differs (PROFILE_MOBILE_PROMPT.md).

const API = import.meta.env.VITE_API_URL || ''

// Team member actions go through the admin API (service role); the result always carries `error` when
// anything failed (network, a refused change such as the last admin, a database error), so callers can
// show it instead of a success message.
export async function adminCall(action, session, payload) {
  try {
    const res = await fetch(`${API}/api/auth-admin`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action, callerToken: session.access_token, ...payload }),
    })
    const body = await res.json().catch(() => ({}))
    return res.ok ? body : { ...body, error: body.error || `Request failed (${res.status})` }
  } catch {
    return { error: "Can't reach the server. Check your connection and try again." }
  }
}

export function fmtDate(ts) {
  if (!ts) return '—'
  return new Date(ts).toLocaleString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })
}

export function initials(name) {
  if (!name) return '?'
  return name.trim().split(/\s+/).map(w => w[0]).join('').toUpperCase().slice(0, 2)
}

// Login activity of one user (the same query the laptop modal always used).
export function useActivity(userId) {
  const [state, setState] = useState({ loading: true, logs: [] })
  useEffect(() => {
    let live = true
    supabase.from('login_activity').select('*').eq('user_id', userId).order('created_at', { ascending: false }).limit(50)
      .then(({ data }) => { if (live) setState({ loading: false, logs: data || [] }) })
    return () => { live = false }
  }, [userId])
  return state
}

// NavAI can only be granted by these two (unchanged rule).
export const PULSE_WHITELIST = ['pranjal.t@myfrido.com', 'suraj.s@myfrido.com']

// Access sections for the phone member page / "My access": one per section of the app, built from
// PERMISSION_TREE. A top-level group whose children are all groups (Sales & Ads) splits into one
// section per child (Sales, Ads); a group marked oneSection (P&L Analytics) stays one section with a group per
// sub-section, like Logistics; standalone tabs (Overview, Documents, Pulse) become
// their own small sections. Each section: { key, label, groups: [{ key, label, leaves: [{key,label}] }] }.
export function accessSections(callerEmail) {
  const canPulse = PULSE_WHITELIST.includes((callerEmail || '').toLowerCase())
  const leavesOf = node => (node.isGroup ? node.children.flatMap(leavesOf) : [{ key: node.key, label: node.label }])
  const groupsOf = node => {
    const out = []
    let loose = []
    for (const ch of node.children) {
      if (ch.isGroup) {
        if (loose.length) { out.push({ key: `${node.key}:loose${out.length}`, label: null, leaves: loose }); loose = [] }
        out.push({ key: `${ch.key}#g`, label: ch.label, leaves: leavesOf(ch) })
      } else loose.push({ key: ch.key, label: ch.label })
    }
    if (loose.length) out.push({ key: `${node.key}:loose${out.length}`, label: null, leaves: loose })
    return out
  }
  const sections = []
  for (const node of PERMISSION_TREE) {
    if (node.key === 'ask' && !canPulse) continue
    if (!node.isGroup) { sections.push({ key: node.key, label: node.label, groups: [{ key: `${node.key}#g`, label: null, leaves: [{ key: node.key, label: node.label }] }] }); continue }
    if (node.children.every(c => c.isGroup) && !node.oneSection) {
      for (const ch of node.children) sections.push({ key: ch.key, label: ch.label, groups: groupsOf(ch).length && ch.children.some(c => c.isGroup) ? groupsOf(ch) : [{ key: `${ch.key}#g`, label: null, leaves: leavesOf(ch) }] })
    } else {
      sections.push({ key: node.key, label: node.label, groups: groupsOf(node) })
    }
  }
  return sections
}

// user_permissions rows → { user_id: [tab, …] }, read the way the app reads them (the old single Product Cost key
// shows as the four source chips, so the counts and chips match what that person can open).
export function permMapOf(rows) {
  const m = {}
  for (const p of rows || []) (m[p.user_id] ||= []).push(p.tab)
  for (const k of Object.keys(m)) m[k] = normalizeTabs(m[k])
  return m
}

export const sectionKeys = section => [...new Set(section.groups.flatMap(g => g.leaves.map(l => l.key)))]

// Every grantable tab key (the "N" in "x of N tabs").
export function allTabKeys(callerEmail) {
  const canPulse = PULSE_WHITELIST.includes((callerEmail || '').toLowerCase())
  return [...new Set(PERMISSION_TREE.filter(n => n.key !== 'ask' || canPulse).flatMap(getAllLeafKeys))]
}

// The signed-in user's own profile: load, photo upload, name save, password change (the same
// Supabase calls the laptop page always made; shared by laptop and phone).
export function useMyProfile(session, onProfileUpdated) {
  const [profile, setProfile] = useState(null)
  const [name, setName] = useState('')
  const [avatarUrl, setAvatarUrl] = useState('')
  const [uploading, setUploading] = useState(false)
  const [saving, setSaving] = useState(false)
  const [saveMsg, setSaveMsg] = useState('')
  const [showChangePw, setShowChangePw] = useState(false)
  const [curPw, setCurPw] = useState('')
  const [newPw, setNewPw] = useState('')
  const [confirmPw, setConfirmPw] = useState('')
  const [showCur, setShowCur] = useState(false)
  const [showNew, setShowNew] = useState(false)
  const [pwErr, setPwErr] = useState('')
  const [pwMsg, setPwMsg] = useState('')
  const [pwLoading, setPwLoading] = useState(false)

  useEffect(() => {
    supabase.from('user_profiles').select('*').eq('user_id', session.user.id).single()
      .then(({ data }) => { if (data) { setProfile(data); setName(data.name || ''); setAvatarUrl(data.avatar_url || '') } })
  }, [])

  async function uploadAvatar(file) {
    if (!file) return
    setUploading(true)
    const ext = file.name.split('.').pop()
    const path = `${session.user.id}/avatar.${ext}`
    await supabase.storage.from('avatars').upload(path, file, { upsert: true })
    const { data } = supabase.storage.from('avatars').getPublicUrl(path)
    const url = data.publicUrl + '?t=' + Date.now()
    setAvatarUrl(url)
    await supabase.from('user_profiles').update({ avatar_url: url }).eq('user_id', session.user.id)
    setUploading(false)
    onProfileUpdated()
  }

  async function saveProfile() {
    if (!name.trim()) return
    setSaving(true)
    await supabase.from('user_profiles').update({ name: name.trim() }).eq('user_id', session.user.id)
    setSaveMsg('✓ Saved')
    setTimeout(() => setSaveMsg(''), 2500)
    setSaving(false)
    onProfileUpdated()
  }

  async function changePassword(e) {
    e.preventDefault()
    setPwErr('')
    if (!curPw) { setPwErr('Enter your current password.'); return }
    const bad = passwordProblem(newPw)
    if (bad) { setPwErr(bad); return }
    if (newPw !== confirmPw) { setPwErr('Passwords do not match.'); return }
    setPwLoading(true)
    const { error } = await changeOwnPassword(session.user.email, curPw, newPw)
    if (error) { setPwErr(error.message); setPwLoading(false); return }
    setPwMsg('Password updated successfully!')
    setCurPw(''); setNewPw(''); setConfirmPw('')
    setShowChangePw(false)
    setTimeout(() => setPwMsg(''), 3000)
    setPwLoading(false)
  }

  return { profile, name, setName, avatarUrl, uploading, uploadAvatar, saving, saveMsg, saveProfile,
    showChangePw, setShowChangePw, curPw, setCurPw, newPw, setNewPw, confirmPw, setConfirmPw,
    showCur, setShowCur, showNew, setShowNew, pwErr, setPwErr, pwMsg, pwLoading, changePassword }
}

// Checks the current password, then sets the new one. updateUser carries current_password too, so it also works
// once Supabase's "Require current password when updating" is on. A success means the new password met the rules,
// so the weak-password flag on the profile is cleared (those columns may not exist yet: that error is ignored).
export async function changeOwnPassword(email, current, next) {
  const { error: signInErr } = await supabase.auth.signInWithPassword({ email, password: current })
  if (signInErr && signInErr.code !== 'weak_password') return { error: { message: 'Current password is incorrect.' } }
  const { error } = await supabase.auth.updateUser({ password: next, current_password: current })
  if (error) return { error: { message: passwordErrorText(error) } }
  await weakFlag('clear', next)
  return { error: null }
}
