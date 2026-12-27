import { createClient } from '@supabase/supabase-js'
import { clearDataCache } from './dataCache.js'

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY

// One-time cleanup: before this fix, the session was saved to localStorage and stays there indefinitely
// (it isn't cleared just because the code changed), which kept silently signing people back in — including
// mid "Forgot password". Sweep any leftover Supabase auth key out of localStorage so that old save can't linger.
try {
  Object.keys(window.localStorage).filter(k => k.startsWith('sb-') && k.includes('-auth-token')).forEach(k => window.localStorage.removeItem(k))
} catch { /* localStorage unavailable (e.g. private mode) */ }

// Session lives in sessionStorage, not localStorage: it survives a refresh (so the tab doesn't need a
// fresh login every reload) but is gone the moment the tab/browser closes — no "stay logged in" across visits.
export const supabase = createClient(supabaseUrl, supabaseAnonKey, { auth: { storage: window.sessionStorage } })

// Saved copies of the data files (src/dataCache.js) never outlive a login.
supabase.auth.onAuthStateChange(event => { if (event === 'SIGNED_OUT') clearDataCache() })

// supabase.auth.signOut() first calls the server to revoke the token, and only clears the locally saved
// session afterwards -- if that network call fails (timeout, the device just went offline, a dropped
// request), the local session is left untouched and the next render reads it right back, signing the
// person back in even though they explicitly chose to sign out. Clear the local copy ourselves first, so
// signing out always works from the user's point of view regardless of what the server call does.
const sessionStorageKey = `sb-${new URL(supabaseUrl).hostname.split('.')[0]}-auth-token`
export async function signOutHard() {
  console.log('[auth-debug] signOutHard() called, key before clear:', window.sessionStorage.getItem(sessionStorageKey) ? 'PRESENT' : 'empty')
  try { window.sessionStorage.removeItem(sessionStorageKey) } catch { /* ignore */ }
  try { await supabase.auth.signOut() } catch { /* local copy is already gone; the server call is best effort */ }
  console.log('[auth-debug] signOutHard() finished, key after:', window.sessionStorage.getItem(sessionStorageKey) ? 'PRESENT' : 'empty')
}
