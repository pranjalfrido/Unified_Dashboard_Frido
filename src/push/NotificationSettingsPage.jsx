// Notification settings page — two modes:
//   Regular user: device subscribe toggle + per-category prefs + test button
//   Admin: full panel — stats dashboard, subscriber list, alert preview, manual send, schedule config
import { useState, useEffect, useCallback } from 'react'
import { LoadingLine } from '../shell/Skeleton.jsx'
import { C } from '../utils.js'
import { pushSupported, permissionState, fetchPushStatus, subscribePush, unsubscribePush, savePrefs, sendTestNotification, getActiveSub } from './pushClient.js'
import { isIOS, isStandalone } from '../pwa.js'
import { authFetch } from '../authFetch.js'

const ShareIcon = (
  <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" style={{ display: 'inline-block', verticalAlign: '-1px' }}>
    <path d="M12 3v12" /><path d="M7 8l5-5 5 5" /><path d="M5 12v7a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-7" />
  </svg>
)

function Toggle({ checked, onChange, disabled }) {
  return (
    <div role="switch" aria-checked={checked} tabIndex={0} onClick={() => !disabled && onChange(!checked)}
      onKeyDown={e => (e.key === ' ' || e.key === 'Enter') && !disabled && onChange(!checked)}
      style={{ width: 42, height: 24, borderRadius: 12, background: checked ? C.acc : C.border2, position: 'relative', cursor: disabled ? 'not-allowed' : 'pointer', flexShrink: 0, transition: 'background .15s', opacity: disabled ? 0.5 : 1 }}>
      <div style={{ position: 'absolute', top: 3, left: checked ? 21 : 3, width: 18, height: 18, borderRadius: '50%', background: '#fff', boxShadow: '0 1px 3px rgba(0,0,0,.2)', transition: 'left .15s' }} />
    </div>
  )
}

function Row({ label, sublabel, checked, onChange, disabled }) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '14px 0', borderBottom: `1px solid ${C.border}` }}>
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ fontSize: 14, fontWeight: 600, color: C.t1 }}>{label}</div>
        {sublabel && <div style={{ fontSize: 12, color: C.t3, marginTop: 2 }}>{sublabel}</div>}
      </div>
      <Toggle checked={!!checked} onChange={onChange} disabled={!!disabled} />
    </div>
  )
}

const SL = { fontSize: 11, fontWeight: 700, color: C.t3, letterSpacing: '.06em', textTransform: 'uppercase', padding: '20px 0 4px' }
const adminFetch = async (action, body) => {
  const res = await authFetch(`/api/push-admin${body ? '' : `?action=${action}`}`, body
    ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action, ...body }) }
    : { method: 'GET' })
  if (!res.ok) { const e = await res.json().catch(() => ({})); throw new Error(e.error || res.status) }
  return res.json()
}

// ── Stat card ─────────────────────────────────────────────────────────────────
function StatCard({ label, value, sub, color }) {
  return (
    <div style={{ background: C.card, border: `1.5px solid ${C.border}`, borderRadius: 12, padding: '14px 16px', flex: 1, minWidth: 0 }}>
      <div style={{ fontSize: 11, fontWeight: 700, color: C.t3, textTransform: 'uppercase', letterSpacing: '.05em', marginBottom: 6 }}>{label}</div>
      <div style={{ fontSize: 24, fontWeight: 800, color: color || C.t1, lineHeight: 1 }}>{value ?? '—'}</div>
      {sub && <div style={{ fontSize: 11, color: C.t3, marginTop: 4 }}>{sub}</div>}
    </div>
  )
}

// ── Send button with status ───────────────────────────────────────────────────
function SendButton({ slot, label, lastSent, onSent }) {
  const [state, setState] = useState('') // '' | 'sending' | 'ok' | 'err'
  const [dryRun, setDryRun] = useState(false)

  const send = async () => {
    setState('sending')
    try {
      await adminFetch('trigger', { slot, dry_run: dryRun })
      setState('ok')
      setTimeout(() => { setState(''); onSent?.() }, 3000)
    } catch (e) { console.error(e); setState('err'); setTimeout(() => setState(''), 4000) }
  }

  const sentTime = lastSent?.sent_at ? new Date(lastSent.sent_at).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Kolkata' }) : null
  const sentCount = lastSent?.alert_count

  return (
    <div style={{ padding: '16px 0', borderBottom: `1px solid ${C.border}` }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
        <div style={{ flex: 1, minWidth: 120 }}>
          <div style={{ fontSize: 14, fontWeight: 600, color: C.t1 }}>{label}</div>
          <div style={{ fontSize: 12, color: C.t3, marginTop: 2 }}>
            {sentTime ? `✓ Sent today at ${sentTime} IST${sentCount != null ? ` · ${sentCount} alert${sentCount !== 1 ? 's' : ''}` : ''}` : 'Not sent today'}
          </div>
        </div>
        <label style={{ display: 'flex', alignItems: 'center', gap: 5, fontSize: 12, color: C.t3, cursor: 'pointer', userSelect: 'none' }}>
          <input type="checkbox" checked={dryRun} onChange={e => setDryRun(e.target.checked)} style={{ accentColor: C.acc }} />
          Dry run
        </label>
        <button type="button" onClick={send} disabled={state === 'sending'}
          style={{ font: 'inherit', fontSize: 13, fontWeight: 700, color: state === 'ok' ? '#fff' : C.acc, background: state === 'ok' ? '#22c55e' : state === 'err' ? '#fee2e2' : C.acl, border: `1.5px solid ${state === 'ok' ? '#22c55e' : state === 'err' ? '#f87171' : C.acs}`, borderRadius: 10, padding: '8px 16px', cursor: state === 'sending' ? 'wait' : 'pointer', whiteSpace: 'nowrap', opacity: state === 'sending' ? 0.7 : 1 }}>
          {state === 'sending' ? 'Dispatching…' : state === 'ok' ? '✓ Dispatched' : state === 'err' ? 'Failed — check GITHUB_PAT' : `Send ${slot}`}
        </button>
      </div>
    </div>
  )
}

// ── Alert preview chip ────────────────────────────────────────────────────────
function AlertChip({ alert }) {
  const color = alert.type === 'red' ? { bg: '#fee2e2', border: '#f87171', text: '#991b1b' } : { bg: '#fef3c7', border: '#fbbf24', text: '#92400e' }
  return (
    <div style={{ background: color.bg, border: `1px solid ${color.border}`, borderRadius: 8, padding: '8px 12px', marginBottom: 6 }}>
      <div style={{ fontSize: 13, fontWeight: 700, color: color.text }}>{alert.title}</div>
      <div style={{ fontSize: 11, color: color.text, opacity: 0.8, marginTop: 2 }}>{alert.body}</div>
      <div style={{ fontSize: 10, color: color.text, opacity: 0.6, marginTop: 2, textTransform: 'uppercase', letterSpacing: '.04em' }}>{alert.category}</div>
    </div>
  )
}

// ── Admin panel ───────────────────────────────────────────────────────────────
function AdminPanel() {
  const [stats, setStats] = useState(null)
  const [subscribers, setSubscribers] = useState(null)
  const [alertPreview, setAlertPreview] = useState(null)
  const [loading, setLoading] = useState(true)
  const [activeTab, setActiveTab] = useState('overview') // overview | subscribers | alerts | schedule
  const [config, setConfig] = useState(null)
  const [savingConfig, setSavingConfig] = useState(false)
  const [removingId, setRemovingId] = useState(null)

  const loadStats = useCallback(async () => {
    try {
      const s = await adminFetch('stats')
      setStats(s)
      setConfig(s.config)
    } catch (e) { console.error(e) }
  }, [])

  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => {
    setLoading(true)
    loadStats().finally(() => setLoading(false))
  }, [loadStats])

  useEffect(() => {
    if (activeTab === 'subscribers' && !subscribers) {
      adminFetch('subscribers').then(d => setSubscribers(d.subscribers)).catch(console.error)
    }
    if (activeTab === 'alerts' && !alertPreview) {
      adminFetch('preview-alerts').then(setAlertPreview).catch(console.error)
    }
  }, [activeTab, subscribers, alertPreview])

  const saveConfig = async () => {
    setSavingConfig(true)
    try { await adminFetch('save-config', config); await loadStats() }
    catch (e) { console.error(e) }
    finally { setSavingConfig(false) }
  }

  const removeDevice = async (id) => {
    setRemovingId(id)
    try {
      await adminFetch('unsubscribe-device', { id })
      setSubscribers(prev => prev?.filter(s => s.id !== id))
      await loadStats()
    } catch (e) { console.error(e) }
    finally { setRemovingId(null) }
  }

  const tabs = [
    { id: 'overview', label: 'Overview' },
    { id: 'subscribers', label: `Users${stats ? ` (${stats.uniqueUsers})` : ''}` },
    { id: 'alerts', label: 'Alert preview' },
    { id: 'schedule', label: 'Schedule' },
  ]

  const tabStyle = id => ({
    font: 'inherit', fontSize: 13, fontWeight: 600, border: 'none', cursor: 'pointer', padding: '8px 14px', borderRadius: 8,
    background: activeTab === id ? C.acc : 'transparent', color: activeTab === id ? '#fff' : C.t2,
  })

  if (loading) return <LoadingLine rows={4} label="Loading notification settings"><div style={{ color: C.t3, fontSize: 14, padding: '20px 0' }}>Loading…</div></LoadingLine>

  return (
    <div>
      {/* Tab bar */}
      <div style={{ display: 'flex', gap: 4, marginBottom: 20, overflowX: 'auto', padding: '2px 0' }}>
        {tabs.map(t => <button key={t.id} style={tabStyle(t.id)} onClick={() => setActiveTab(t.id)}>{t.label}</button>)}
      </div>

      {/* ── Overview tab ── */}
      {activeTab === 'overview' && stats && (
        <div>
          {/* Stat cards */}
          <div style={{ display: 'flex', gap: 10, marginBottom: 20, flexWrap: 'wrap' }}>
            <StatCard label="Devices" value={stats.totalDevices} sub={`${stats.uniqueUsers} user${stats.uniqueUsers !== 1 ? 's' : ''}`} />
            <StatCard label="Morning" value={stats.todayMorning ? '✓ Sent' : '—'} sub={stats.todayMorning ? `${(stats.todayMorning.alert_keys || []).length} alerts` : 'Not sent today'} color={stats.todayMorning ? '#22c55e' : C.t3} />
            <StatCard label="Urgent" value={stats.todayAfternoon ? '✓ Sent' : '—'} sub={stats.todayAfternoon ? `${(stats.todayAfternoon.alert_keys || []).length} alerts` : 'Not sent today'} color={stats.todayAfternoon ? '#22c55e' : C.t3} />
            <StatCard label="Evening" value={stats.todayEvening ? '✓ Sent' : '—'} sub={stats.todayEvening ? `${(stats.todayEvening.alert_keys || []).length} alerts` : 'Not sent today'} color={stats.todayEvening ? '#22c55e' : C.t3} />
          </div>

          {/* Paused banner */}
          {stats.config?.paused && (
            <div style={{ background: '#fff3cd', border: '1.5px solid #ffc107', borderRadius: 10, padding: '10px 14px', marginBottom: 16, fontSize: 13, color: '#7a5c00', fontWeight: 600 }}>
              ⏸ Sends are paused — go to Schedule to resume
            </div>
          )}

          {/* Manual send */}
          <div style={SL}>Send now</div>
          <SendButton slot="morning" label="Morning brief" lastSent={stats.todayMorning} onSent={loadStats} />
          <SendButton slot="afternoon" label="Urgent check" lastSent={stats.todayAfternoon} onSent={loadStats} />
          <SendButton slot="evening" label="Evening update" lastSent={stats.todayEvening} onSent={loadStats} />

          {/* Recent log */}
          {stats.recentLogs?.length > 0 && (
            <>
              <div style={SL}>Recent sends</div>
              {stats.recentLogs.map(log => (
                <div key={log.id} style={{ display: 'flex', gap: 10, padding: '10px 0', borderBottom: `1px solid ${C.border}`, fontSize: 13 }}>
                  <div style={{ width: 70, fontWeight: 600, color: C.t1, textTransform: 'capitalize' }}>{log.slot}</div>
                  <div style={{ color: C.t2 }}>{log.sent_date}</div>
                  <div style={{ color: C.t3, flex: 1 }}>{(log.alert_keys || []).length} alerts</div>
                  <div style={{ color: C.t3, fontSize: 11 }}>{new Date(log.created_at).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Kolkata' })} IST</div>
                </div>
              ))}
            </>
          )}
        </div>
      )}

      {/* ── Subscribers tab ── */}
      {activeTab === 'subscribers' && (
        <div>
          {!subscribers && <LoadingLine rows={4} label="Loading subscribers"><div style={{ color: C.t3, fontSize: 14 }}>Loading…</div></LoadingLine>}
          {subscribers?.length === 0 && <div style={{ color: C.t3, fontSize: 14 }}>No subscribed users yet.</div>}
          {subscribers?.map(u => (
            <div key={u.userId} style={{ padding: '14px 0', borderBottom: `1px solid ${C.border}` }}>
              {/* Name + email row */}
              <div style={{ display: 'flex', alignItems: 'flex-start', gap: 8, marginBottom: 8 }}>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontSize: 13, fontWeight: 700, color: C.t1 }}>
                    {u.name || u.email || u.userId.slice(0, 8)}
                    {u.isAdmin && <span style={{ marginLeft: 6, fontSize: 10, fontWeight: 700, color: C.acc, background: C.acl, borderRadius: 4, padding: '1px 5px' }}>Admin</span>}
                  </div>
                  {u.name && u.email && <div style={{ fontSize: 11, color: C.t3 }}>{u.email}</div>}
                  <div style={{ fontSize: 11, color: C.t3, marginTop: 2 }}>
                    {u.deviceCount} device{u.deviceCount !== 1 ? 's' : ''} · {u.lastSuccess ? `Last delivery ${new Date(u.lastSuccess).toLocaleDateString('en-IN', { timeZone: 'Asia/Kolkata' })}` : 'Never delivered'}
                  </div>
                </div>
                {/* Enabled / disabled pill */}
                <span style={{ fontSize: 11, fontWeight: 700, padding: '3px 8px', borderRadius: 6, flexShrink: 0,
                  background: u.enabled ? '#dcfce7' : '#fee2e2', color: u.enabled ? '#166534' : '#991b1b' }}>
                  {u.enabled ? 'Allowed' : 'Muted'}
                </span>
              </div>

              {/* What they get */}
              {u.enabled && u.slots.length > 0 && (
                <div style={{ fontSize: 11, color: C.t2, marginBottom: 4 }}>
                  <span style={{ fontWeight: 600 }}>When: </span>{u.slots.join(' · ')}
                </div>
              )}
              {u.enabled && u.categories.length > 0 && (
                <div style={{ fontSize: 11, color: C.t2, marginBottom: 4 }}>
                  <span style={{ fontWeight: 600 }}>Alerts: </span>{u.categories.join(', ')}
                </div>
              )}
              {u.enabled && u.categories.length === 0 && (
                <div style={{ fontSize: 11, color: '#dc2626' }}>No alert categories — no tab access or all toggled off</div>
              )}

              {/* Per-device remove buttons */}
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 6 }}>
                {u.devices.map(d => (
                  <button key={d.id} type="button" onClick={() => removeDevice(d.id)} disabled={removingId === d.id}
                    style={{ font: 'inherit', fontSize: 10, fontWeight: 600, color: '#dc2626', background: '#fee2e2', border: 'none', borderRadius: 6, padding: '3px 8px', cursor: 'pointer', opacity: removingId === d.id ? 0.5 : 1 }}>
                    {removingId === d.id ? '…' : `Remove ${(d.userAgent || '').includes('iPhone') || (d.userAgent || '').includes('Android') ? 'phone' : 'device'}`}
                  </button>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* ── Alert preview tab ── */}
      {activeTab === 'alerts' && (
        <div>
          {!alertPreview && <LoadingLine rows={4} label="Loading alert preview"><div style={{ color: C.t3, fontSize: 14 }}>Loading…</div></LoadingLine>}
          {alertPreview && (
            <>
              <div style={{ fontSize: 12, color: C.t3, marginBottom: 12 }}>
                Alert data age: {alertPreview.ageMinutes != null ? `${alertPreview.ageMinutes} min` : 'unknown'}
                {alertPreview.ageMinutes > 120 && <span style={{ color: '#dc2626', marginLeft: 6 }}>⚠ stale</span>}
              </div>
              {alertPreview.alerts?.length === 0 && (
                <div style={{ color: C.t3, fontSize: 14 }}>No alerts would fire right now — all metrics healthy.</div>
              )}
              {alertPreview.alerts?.map(a => <AlertChip key={a.key} alert={a} />)}
              {alertPreview.error && <div style={{ color: '#dc2626', fontSize: 13 }}>{alertPreview.error}</div>}
              <button type="button" onClick={() => { setAlertPreview(null); adminFetch('preview-alerts').then(setAlertPreview).catch(console.error) }}
                style={{ font: 'inherit', fontSize: 12, color: C.acc, background: 'none', border: 'none', cursor: 'pointer', padding: '10px 0' }}>
                Refresh
              </button>
            </>
          )}
        </div>
      )}

      {/* ── Schedule tab ── */}
      {activeTab === 'schedule' && config && (
        <div>
          <div style={{ background: C.acl, border: `1.5px solid ${C.acs}`, borderRadius: 10, padding: '12px 14px', marginBottom: 16, fontSize: 12, color: C.t2, lineHeight: 1.5 }}>
            Times are in IST. Vercel checks every minute and sends when the clock matches — changes here take effect on the next minute tick.
          </div>

          <Row label="Pause all sends" sublabel="Temporarily stop all push notifications" checked={config.paused} onChange={v => setConfig(c => ({ ...c, paused: v }))} />

          <div style={{ padding: '16px 0', borderBottom: `1px solid ${C.border}` }}>
            <div style={{ fontSize: 14, fontWeight: 600, color: C.t1, marginBottom: 8 }}>Morning send time (IST)</div>
            <input type="time" value={config.morning_time || '10:00'} onChange={e => setConfig(c => ({ ...c, morning_time: e.target.value }))}
              style={{ font: 'inherit', fontSize: 14, color: C.t1, background: C.card, border: `1.5px solid ${C.border}`, borderRadius: 8, padding: '8px 12px' }} />
          </div>

          <div style={{ padding: '16px 0', borderBottom: `1px solid ${C.border}` }}>
            <div style={{ fontSize: 14, fontWeight: 600, color: C.t1, marginBottom: 8 }}>Urgent check time (IST)</div>
            <input type="time" value={config.afternoon_time || '14:00'} onChange={e => setConfig(c => ({ ...c, afternoon_time: e.target.value }))}
              style={{ font: 'inherit', fontSize: 14, color: C.t1, background: C.card, border: `1.5px solid ${C.border}`, borderRadius: 8, padding: '8px 12px' }} />
            <div style={{ fontSize: 11, color: C.t3, marginTop: 4 }}>Sends only new urgent alerts not already sent in the morning</div>
          </div>

          <div style={{ padding: '16px 0', borderBottom: `1px solid ${C.border}` }}>
            <div style={{ fontSize: 14, fontWeight: 600, color: C.t1, marginBottom: 8 }}>Evening send time (IST)</div>
            <input type="time" value={config.evening_time || '18:00'} onChange={e => setConfig(c => ({ ...c, evening_time: e.target.value }))}
              style={{ font: 'inherit', fontSize: 14, color: C.t1, background: C.card, border: `1.5px solid ${C.border}`, borderRadius: 8, padding: '8px 12px' }} />
          </div>

          <button type="button" onClick={saveConfig} disabled={savingConfig}
            style={{ font: 'inherit', fontSize: 14, fontWeight: 700, color: '#fff', background: C.acc, border: 'none', borderRadius: 10, padding: '12px 24px', cursor: 'pointer', marginTop: 20, opacity: savingConfig ? 0.7 : 1 }}>
            {savingConfig ? 'Saving…' : 'Save'}
          </button>
        </div>
      )}
    </div>
  )
}

// ── Main page ─────────────────────────────────────────────────────────────────
export default function NotificationSettingsPage({ onBack, isAdmin }) {
  const [status, setStatus] = useState(null)
  const [activeSub, setActiveSub] = useState(null)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [testState, setTestState] = useState('')
  const [prefs, setPrefs] = useState(null)

  const perm = pushSupported() ? permissionState() : 'unsupported'
  const iosNeedInstall = isIOS() && !isStandalone()

  const reload = useCallback(async () => {
    setLoading(true)
    try {
      const [s, sub] = await Promise.all([fetchPushStatus(), getActiveSub()])
      setStatus(s)
      setActiveSub(sub)
      setPrefs(s.prefs)
    } catch { /* network error */ } finally { setLoading(false) }
  }, [])

  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { reload() }, [reload])

  const isSubscribed = !!activeSub

  const handleToggleDevice = async () => {
    setSaving(true)
    try {
      if (isSubscribed) { await unsubscribePush() }
      else {
        const permission = perm === 'granted' ? 'granted' : await Notification.requestPermission()
        if (permission !== 'granted') return
        await subscribePush(status.vapidPublicKey)
      }
      await reload()
    } catch { /* user cancelled */ } finally { setSaving(false) }
  }

  const updatePref = async (key, value) => {
    const next = { ...prefs, [key]: value }
    setPrefs(next)
    try { await savePrefs({ [key]: value }) } catch { setPrefs(prefs) }
  }

  const handleTest = async () => {
    setTestState('sending')
    try {
      await sendTestNotification(activeSub?.endpoint)
      setTestState('ok')
      setTimeout(() => setTestState(''), 3000)
    } catch { setTestState('err'); setTimeout(() => setTestState(''), 3000) }
  }

  if (loading) return (
    <div style={{ padding: '32px 24px' }}>
      <button onClick={onBack} style={{ font: 'inherit', background: 'none', border: 'none', color: C.acc, cursor: 'pointer', fontSize: 14, fontWeight: 600, padding: 0, marginBottom: 24 }}>← Back</button>
      <LoadingLine rows={4} label="Loading"><div style={{ color: C.t3, fontSize: 14 }}>Loading…</div></LoadingLine>
    </div>
  )

  return (
    <div style={{ padding: '32px 24px', maxWidth: 600, margin: '0 auto' }}>
      <button onClick={onBack} style={{ font: 'inherit', background: 'none', border: 'none', color: C.acc, cursor: 'pointer', fontSize: 14, fontWeight: 600, padding: 0, marginBottom: 24 }}>← Back</button>

      <div style={{ fontSize: 22, fontWeight: 800, color: C.t1, marginBottom: 4 }}>Notifications</div>
      <div style={{ fontSize: 13, color: C.t3, marginBottom: 28 }}>Daily alerts on this device — delivered even when the dashboard is closed.</div>

      {/* ── This device section (all users) ── */}
      <div style={{ marginBottom: 32 }}>
        {perm === 'denied' && (
          <div style={{ background: '#fff3cd', border: '1.5px solid #ffc107', borderRadius: 12, padding: '14px 16px', marginBottom: 16, fontSize: 13, color: '#7a5c00' }}>
            <b>Notifications are blocked</b> in your browser settings. Find <b>Notifications</b> in site settings and set it to <b>Allow</b>.
          </div>
        )}
        {iosNeedInstall && perm !== 'denied' && (
          <div style={{ background: C.acl, border: `1.5px solid ${C.acs}`, borderRadius: 12, padding: '14px 16px', marginBottom: 16, fontSize: 13, color: C.t2 }}>
            <b>To get push notifications on iPhone:</b><br />
            Tap <b>Share {ShareIcon}</b> → <b>Add to Home Screen</b> → open Frido from that icon.<br />
            <span style={{ fontSize: 12, color: C.t3 }}>Requires iOS 16.4+</span>
          </div>
        )}

        {!iosNeedInstall && perm !== 'denied' && (
          <Row label="Allow phone alerts on this device"
            sublabel={isSubscribed ? 'This device will receive push notifications' : 'Enable to receive alerts on this device'}
            checked={isSubscribed} onChange={handleToggleDevice} disabled={saving || perm === 'unsupported'} />
        )}

        {prefs && (
          <div style={{ opacity: isSubscribed ? 1 : 0.4, pointerEvents: isSubscribed ? 'auto' : 'none' }}>
            <div style={SL}>Delivery times</div>
            <Row label="Morning brief" sublabel="10:00 AM IST — urgent and daily alerts" checked={prefs.morning} onChange={v => updatePref('morning', v)} />
            <Row label="Urgent check" sublabel="2:00 PM IST — only new urgent alerts" checked={prefs.afternoon !== false} onChange={v => updatePref('afternoon', v)} />
            <Row label="Evening update" sublabel="6:00 PM IST — only alerts not sent today" checked={prefs.evening} onChange={v => updatePref('evening', v)} />
            <div style={SL}>Alert categories</div>
            <Row label="Logistics" sublabel="Delivery %, RTO, SLA, courier" checked={prefs.logistics} onChange={v => updatePref('logistics', v)} />
            <Row label="Sales & returns" sublabel="Revenue, D2C return rates, zero orders" checked={prefs.sales_returns} onChange={v => updatePref('sales_returns', v)} />
            <Row label="Inventory" sublabel="Stockout risk, OOS loss" checked={prefs.inventory} onChange={v => updatePref('inventory', v)} />
            <Row label="Targets missed" sublabel="Off by default — weekly targets" checked={prefs.targets} onChange={v => updatePref('targets', v)} />
            <div style={{ marginTop: 16, padding: '10px 12px', background: C.acl, borderRadius: 8, fontSize: 11, color: C.t3, lineHeight: 1.5 }}>
              Top-20 SKU stockout, NDR, stuck shipments, ads and CAC alerts are bell-panel only — not sent as push.
            </div>
          </div>
        )}

        {isSubscribed && (
          <div style={{ marginTop: 20 }}>
            <button type="button" onClick={handleTest} disabled={testState === 'sending'}
              style={{ font: 'inherit', fontSize: 13, fontWeight: 600, color: C.acc, background: C.acl, border: `1.5px solid ${C.acs}`, borderRadius: 10, padding: '10px 20px', cursor: 'pointer', opacity: testState === 'sending' ? 0.7 : 1 }}>
              {testState === 'sending' ? 'Sending…' : testState === 'ok' ? '✓ Sent' : testState === 'err' ? 'Failed — check permissions' : 'Send test notification'}
            </button>
          </div>
        )}
      </div>

      {/* ── Admin panel ── */}
      {isAdmin && (
        <div style={{ borderTop: `2px solid ${C.border}`, paddingTop: 28 }}>
          <div style={{ fontSize: 15, fontWeight: 800, color: C.t1, marginBottom: 4 }}>Admin — Push Control</div>
          <div style={{ fontSize: 12, color: C.t3, marginBottom: 20 }}>Manage all devices, trigger sends, preview alerts, configure schedule.</div>
          <AdminPanel />
        </div>
      )}
    </div>
  )
}
