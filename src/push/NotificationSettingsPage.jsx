// Notification settings: subscribe/unsubscribe this device and control per-category prefs.
// Accessible to any signed-in user with documents access (shown as a card in DocumentsPage).
import { useState, useEffect, useCallback } from 'react'
import { C } from '../utils.js'
import { pushSupported, permissionState, fetchPushStatus, subscribePush, unsubscribePush, savePrefs, sendTestNotification, getActiveSub } from './pushClient.js'
import { isIOS, isStandalone } from '../pwa.js'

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

export default function NotificationSettingsPage({ onBack }) {
  const [status, setStatus] = useState(null)   // { subscriptions, prefs, vapidPublicKey }
  const [activeSub, setActiveSub] = useState(null)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [testState, setTestState] = useState('')  // '' | 'sending' | 'ok' | 'err'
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
      if (isSubscribed) {
        await unsubscribePush()
      } else {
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

  const wrap = { maxWidth: 520, margin: '0 auto', padding: '0 0 40px' }
  const section = { marginBottom: 4 }
  const sectionLabel = { fontSize: 11, fontWeight: 700, color: C.t3, letterSpacing: '.06em', textTransform: 'uppercase', padding: '20px 0 4px' }

  if (loading) return (
    <div style={{ padding: '32px 24px' }}>
      <button onClick={onBack} style={{ font: 'inherit', background: 'none', border: 'none', color: C.acc, cursor: 'pointer', fontSize: 14, fontWeight: 600, padding: 0, marginBottom: 24 }}>← Back</button>
      <div style={{ color: C.t3, fontSize: 14 }}>Loading…</div>
    </div>
  )

  return (
    <div style={{ padding: '32px 24px' }}>
      <button onClick={onBack} style={{ font: 'inherit', background: 'none', border: 'none', color: C.acc, cursor: 'pointer', fontSize: 14, fontWeight: 600, padding: 0, marginBottom: 24 }}>← Back</button>

      <div style={{ fontSize: 22, fontWeight: 800, color: C.t1, marginBottom: 4 }}>Notifications</div>
      <div style={{ fontSize: 13, color: C.t3, marginBottom: 24 }}>Phone alerts for important changes — delivered even when the dashboard is closed.</div>

      <div style={wrap}>

        {/* Blocked state */}
        {perm === 'denied' && (
          <div style={{ background: '#fff3cd', border: '1.5px solid #ffc107', borderRadius: 12, padding: '14px 16px', marginBottom: 20, fontSize: 13, color: '#7a5c00' }}>
            <b>Notifications are blocked</b> in your browser settings.<br />
            To allow them: open your browser's site settings for this page, find <b>Notifications</b>, and set it to <b>Allow</b>.
          </div>
        )}

        {/* iOS install prompt */}
        {iosNeedInstall && perm !== 'denied' && (
          <div style={{ background: C.acl, border: `1.5px solid ${C.acs}`, borderRadius: 12, padding: '14px 16px', marginBottom: 20, fontSize: 13, color: C.t2 }}>
            <b>To get push notifications on iPhone:</b><br />
            Tap <b>Share {ShareIcon}</b>, then <b>Add to Home Screen</b>, then open Frido from that icon.<br />
            <span style={{ fontSize: 12, color: C.t3 }}>Requires iOS 16.4 or later.</span>
          </div>
        )}

        {/* This device toggle */}
        {!iosNeedInstall && perm !== 'denied' && (
          <div style={section}>
            <div style={sectionLabel}>This device</div>
            <Row
              label="Allow phone alerts"
              sublabel={isSubscribed ? 'This device will receive push notifications' : 'Enable to receive alerts on this device'}
              checked={isSubscribed}
              onChange={handleToggleDevice}
              disabled={saving || perm === 'unsupported'}
            />
          </div>
        )}

        {/* Category prefs — only meaningful when subscribed */}
        {prefs && (
          <div style={{ opacity: isSubscribed ? 1 : 0.5, pointerEvents: isSubscribed ? 'auto' : 'none' }}>
            <div style={sectionLabel}>Delivery times</div>
            <Row label="Morning summary" sublabel="10:00 AM" checked={prefs.morning} onChange={v => updatePref('morning', v)} />
            <Row label="Evening update" sublabel="6:00 PM — only if something is new" checked={prefs.evening} onChange={v => updatePref('evening', v)} />

            <div style={sectionLabel}>Alert categories</div>
            <Row label="Logistics" sublabel="Delivery %, RTO, SLA, courier alerts" checked={prefs.logistics} onChange={v => updatePref('logistics', v)} />
            <Row label="Sales and returns" sublabel="Revenue, D2C return rates, zero orders" checked={prefs.sales_returns} onChange={v => updatePref('sales_returns', v)} />
            <Row label="Inventory" sublabel="Stockout risk, OOS loss" checked={prefs.inventory} onChange={v => updatePref('inventory', v)} />
            <Row label="Targets missed" sublabel="Off by default — weekly business targets" checked={prefs.targets} onChange={v => updatePref('targets', v)} />

            <div style={{ marginTop: 24, padding: '12px 14px', background: C.acl, borderRadius: 10, fontSize: 12, color: C.t3, lineHeight: 1.5 }}>
              Some alerts (top-20 SKU stockout, NDR, stuck shipments, ads, CAC) require live data loaded in the app and are only shown in the bell panel, not in push notifications.
            </div>
          </div>
        )}

        {/* Test button */}
        {isSubscribed && (
          <div style={{ marginTop: 28 }}>
            <button type="button" onClick={handleTest} disabled={testState === 'sending'}
              style={{ font: 'inherit', fontSize: 13, fontWeight: 600, color: C.acc, background: C.acl, border: `1.5px solid ${C.acs}`, borderRadius: 10, padding: '10px 20px', cursor: 'pointer', opacity: testState === 'sending' ? 0.7 : 1 }}>
              {testState === 'sending' ? 'Sending…' : testState === 'ok' ? '✓ Notification sent' : testState === 'err' ? 'Failed — check permissions' : 'Send test notification'}
            </button>
          </div>
        )}
      </div>
    </div>
  )
}
