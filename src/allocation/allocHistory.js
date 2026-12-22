// Courier allocation phone view: browser / Android Back for the full-screen Account view. Opening pushes one history entry,
// Back (or ‹) pops it, so Back returns to the screen the account was opened from. Sheets and "Show all" lists already do this
// themselves (BottomSheet / FullScreenList); they stack above this entry, so Back closes the top layer first.
export const ACCOUNT_STATE = 'caAccount'
const top = () => window.history.state

// Call when the account view opens; returns the cleanup. `onClose` runs when Back popped our entry.
export function watchAccount(onClose) {
  let popped = false
  window.history.pushState({ [ACCOUNT_STATE]: true }, '')
  // If our entry is still current, the pop belonged to a sheet opened on top of it.
  const onPop = () => { if (top()?.[ACCOUNT_STATE]) return; popped = true; onClose() }
  window.addEventListener('popstate', onPop)
  return () => {
    window.removeEventListener('popstate', onPop)
    // Closed some other way than Back (e.g. a tab change): drop the entry we pushed.
    if (!popped && top()?.[ACCOUNT_STATE]) window.history.back()
  }
}

// The ‹ button: go through history so the stack stays consistent.
export function backFromAccount(close) {
  if (top()?.[ACCOUNT_STATE]) window.history.back()
  else close()
}

// Run `fn` (open the account) once a full-screen list that is on top of the history has been closed by Back, so the list's own
// history entry is not left behind the account's.
export function afterListClosed(fn) {
  if (!top()?.fullScreenList) { fn(); return }
  const h = () => { window.removeEventListener('popstate', h); fn() }
  window.addEventListener('popstate', h)
  window.history.back()
}
