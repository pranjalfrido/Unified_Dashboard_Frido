import { createClient } from '@supabase/supabase-js'
import { clearDataCache } from './dataCache.js'

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY

// One-time cleanup: the session used to be saved to sessionStorage; before that, to localStorage under
// the same key the client now uses again. Sweep any leftover Supabase auth key out of sessionStorage
// (never written there by this client any more, so safe to clear unconditionally) so an old save can't
// linger and silently sign someone back in — including mid "Forgot password".
try {
  Object.keys(window.sessionStorage).filter(k => k.startsWith('sb-') && k.includes('-auth-token')).forEach(k => window.sessionStorage.removeItem(k))
} catch { /* sessionStorage unavailable (e.g. private mode) */ }

// Session lives in localStorage, not sessionStorage. sessionStorage used to cause an infinite
// login loop on mobile: phones reload a backgrounded tab (app switch, screen lock, low memory) as
// routine memory management, which wipes sessionStorage exactly like a real tab close, kicking the
// user back to the login page every time they returned to the app. localStorage survives that
// reload; App.jsx's own 48h SESSION_MAX_MS check and signOutHard() still end the session on
// expiry/explicit sign-out.
export const supabase = createClient(supabaseUrl, supabaseAnonKey, { auth: { storage: window.localStorage } })

// Saved copies of the data files (src/dataCache.js) never outlive a login.
supabase.auth.onAuthStateChange(event => { if (event === 'SIGNED_OUT') clearDataCache() })

// supabase.auth.signOut() first calls the server to revoke the token, and only clears the locally saved
// session afterwards -- if that network call fails (timeout, the device just went offline, a dropped
// request), the local session is left untouched and the next render reads it right back, signing the
// person back in even though they explicitly chose to sign out. Clear the local copy ourselves first, so
// signing out always works from the user's point of view regardless of what the server call does.
const authTokenKey = `sb-${new URL(supabaseUrl).hostname.split('.')[0]}-auth-token`
export async function signOutHard() {
  try { window.localStorage.removeItem(authTokenKey) } catch { /* ignore */ }
  try { await supabase.auth.signOut() } catch { /* local copy is already gone; the server call is best effort */ }
}
