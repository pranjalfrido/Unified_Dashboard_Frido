import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react'
import { setToastHandler } from './errorLogger.js'

const Ctx = createContext(null)

let _show = null
// Call this from anywhere — including non-React files like errorLogger.js
export function showToast(message, type = 'error') {
  if (_show) _show(message, type)
  else {
    // Queue before the provider mounts (rare, but safe)
    setTimeout(() => { if (_show) _show(message, type) }, 300)
  }
}
// errorLogger.js shows its toasts through this (it must not import a .jsx file: Node scripts load it)
setToastHandler(showToast)

export function ToastProvider({ children }) {
  const [toasts, setToasts] = useState([])
  const id = useRef(0)

  const show = useCallback((message, type = 'error') => {
    const key = ++id.current
    setToasts(prev => [...prev, { key, message, type }])
    setTimeout(() => setToasts(prev => prev.filter(t => t.key !== key)), 5000)
  }, [])

  useEffect(() => { _show = show; return () => { if (_show === show) _show = null } }, [show])

  return (
    <Ctx.Provider value={show}>
      {children}
      <div style={{ position: 'fixed', bottom: 24, left: '50%', transform: 'translateX(-50%)', zIndex: 9999, display: 'flex', flexDirection: 'column', gap: 8, alignItems: 'center', pointerEvents: 'none' }}>
        {toasts.map(t => (
          <Toast key={t.key} message={t.message} type={t.type} onDone={() => setToasts(prev => prev.filter(x => x.key !== t.key))} />
        ))}
      </div>
    </Ctx.Provider>
  )
}

function Toast({ message, type, onDone }) {
  const [visible, setVisible] = useState(false)

  useEffect(() => {
    // mount → fade in
    const t1 = setTimeout(() => setVisible(true), 10)
    // 4.4 s → start fade out
    const t2 = setTimeout(() => setVisible(false), 4400)
    // 5 s → remove
    const t3 = setTimeout(onDone, 5000)
    return () => { clearTimeout(t1); clearTimeout(t2); clearTimeout(t3) }
  }, [onDone])

  const bg = type === 'error' ? '#1a1a1a' : type === 'warning' ? '#7c5c00' : '#1a3a2a'
  const icon = type === 'error' ? '⚠️' : type === 'warning' ? '⚠️' : '✓'

  return (
    <div style={{
      background: bg,
      color: '#fff',
      padding: '10px 16px',
      borderRadius: 10,
      fontSize: 13,
      fontFamily: 'Inter, sans-serif',
      fontWeight: 500,
      display: 'flex',
      alignItems: 'center',
      gap: 8,
      boxShadow: '0 4px 20px rgba(0,0,0,0.35)',
      pointerEvents: 'auto',
      maxWidth: 340,
      opacity: visible ? 1 : 0,
      transform: visible ? 'translateY(0)' : 'translateY(12px)',
      transition: 'opacity 0.25s ease, transform 0.25s ease',
      cursor: 'pointer',
      userSelect: 'none',
    }} onClick={onDone}>
      <span>{icon}</span>
      <span style={{ flex: 1 }}>{message}</span>
      <span style={{ opacity: 0.5, fontSize: 11 }}>✕</span>
    </div>
  )
}

export function useToast() { return useContext(Ctx) }
