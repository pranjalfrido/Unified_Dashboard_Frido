// Focus-ring modality (desktop new layout, see the "Round 5 item 7" rule in index.css): <html data-kbd> is present only while the
// last input was the keyboard. A mouse / touch / pen press removes it, so a click never leaves a ring on the control.
if (typeof document !== 'undefined') {
  const root = document.documentElement
  const NON_NAV = new Set(['Shift', 'Control', 'Alt', 'Meta', 'CapsLock'])
  window.addEventListener('keydown', e => { if (!NON_NAV.has(e.key)) root.setAttribute('data-kbd', '') }, true)
  const off = () => root.removeAttribute('data-kbd')
  window.addEventListener('pointerdown', off, true)
  window.addEventListener('mousedown', off, true)
  window.addEventListener('touchstart', off, true)
}
