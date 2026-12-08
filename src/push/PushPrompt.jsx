// First-visit push permission prompt. Shows once after login if the user hasn't subscribed yet
// and hasn't dismissed it in the last 3 days.
// - Bottom sheet on phones, centred dialog on desktop.
// - On iOS not running in standalone mode: shows install steps instead (iOS 16.4+ required).
// - Never shown if: permission denied, push unsupported, already subscribed.
import { useState, useEffect } from 'react'
import { C } from '../utils.js'
import { isIOS, isStandalone } from '../pwa.js'
import { pushSupported, permissionState, fetchPushStatus, subscribePush } from './pushClient.js'

const DISMISS_KEY = 'frido.pushDismissedAt'
const THREE_DAYS = 3 * 24 * 60 * 60 * 1000

function dismissedRecently() {
  try { return Date.now() - Number(localStorage.getItem(DISMISS_KEY) || 0) < THREE_DAYS } catch { return false }
}

const ShareIcon = (
  <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" style={{ display: 'inline-block', verticalAlign: '-1px' }}>
    <path d="M12 3v12" /><path d="M7 8l5-5 5 5" /><path d="M5 12v7a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-7" />
  </svg>
)

export default function PushPrompt({ onSubscribed }) {
  const [visible, setVisible] = useState(false)
  const [vapidKey, setVapidKey] = useState('')
  const [busy, setBusy] = useState(false)

  // iOS in browser (not installed): needs install first to support push.
  const iosNotInstalled = isIOS() && !isStandalone()

  useEffect(() => {
    // Only show in production (service worker only registers in prod).
    if (!import.meta.env.PROD) return
    // Mobile only — push notifications are a phone feature
    if (!window.matchMedia?.('(max-width: 768px)').matches) return
    if (!pushSupported() && !iosNotInstalled) return
    if (permissionState() === 'denied') return
    if (dismissedRecently()) return

    fetchPushStatus().then(status => {
      if (status.subscriptions?.length) return   // already subscribed
      setVapidKey(status.vapidPublicKey || '')
      setVisible(true)
    }).catch(() => {})
  }, [iosNotInstalled])

  if (!visible) return null

  const dismiss = () => {
    try { localStorage.setItem(DISMISS_KEY, String(Date.now())) } catch { /* private mode */ }
    setVisible(false)
  }

  const turnOn = async () => {
    if (iosNotInstalled) return  // button not shown in that branch
    setBusy(true)
    try {
      const permission = await Notification.requestPermission()
      if (permission !== 'granted') { dismiss(); return }
      await subscribePush(vapidKey)
      onSubscribed?.()
      setVisible(false)
    } catch { /* user cancelled or browser error */ } finally { setBusy(false) }
  }

  const isPhone = window.matchMedia?.('(max-width:768px)').matches

  const overlay = { position: 'fixed', inset: 0, zIndex: C.z.modal, display: 'flex', alignItems: isPhone ? 'flex-end' : 'center', justifyContent: 'center', background: 'rgba(0,0,0,.35)' }
  const sheet = {
    background: C.card, borderRadius: isPhone ? '20px 20px 0 0' : 16, padding: '28px 24px 32px',
    width: isPhone ? '100%' : 360, maxWidth: '100%', boxShadow: C.sh3,
    display: 'flex', flexDirection: 'column', gap: 20,
    paddingBottom: isPhone ? 'max(32px, calc(32px + env(safe-area-inset-bottom)))' : 32,
  }
  const btn = { font: 'inherit', fontSize: 14, fontWeight: 700, border: 'none', borderRadius: 10, height: 44, cursor: 'pointer', width: '100%' }

  return (
    <div style={overlay} onClick={e => { if (e.target === e.currentTarget) dismiss() }}>
      <div style={sheet} role="dialog" aria-modal="true" aria-labelledby="push-prompt-title">
        <div style={{ fontSize: 22, fontWeight: 800, color: C.t1, lineHeight: 1.2 }} id="push-prompt-title">
          Get daily alerts on your phone?
        </div>

        {iosNotInstalled ? (
          <div style={{ fontSize: 13.5, color: C.t2, lineHeight: 1.6 }}>
            To receive notifications on iPhone, first install the app:<br />
            Tap <b>Share {ShareIcon}</b>, then <b>Add to Home Screen</b>, then open Frido from that icon.
            <br /><span style={{ fontSize: 12, color: C.t3 }}>Requires iOS 16.4 or later.</span>
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <button type="button" disabled={busy} onClick={turnOn}
              style={{ ...btn, background: C.acc, color: '#fff', opacity: busy ? 0.7 : 1 }}>
              {busy ? 'Turning on…' : 'Turn on'}
            </button>
            <button type="button" onClick={dismiss}
              style={{ ...btn, background: 'transparent', color: C.t2, fontWeight: 600, border: `1.5px solid ${C.border}` }}>
              Not now
            </button>
          </div>
        )}

        {iosNotInstalled && (
          <button type="button" onClick={dismiss}
            style={{ ...btn, background: 'transparent', color: C.t3, fontWeight: 600, fontSize: 13 }}>
            Not now
          </button>
        )}
      </div>
    </div>
  )
}
