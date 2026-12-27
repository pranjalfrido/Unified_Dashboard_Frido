import { createClient } from '@supabase/supabase-js'
import { clearDataCache } from './dataCache.js'

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY

// Session lives in sessionStorage, not localStorage: it survives a refresh (so the tab doesn't need a
// fresh login every reload) but is gone the moment the tab/browser closes — no "stay logged in" across visits.
export const supabase = createClient(supabaseUrl, supabaseAnonKey, { auth: { storage: window.sessionStorage } })

// Saved copies of the data files (src/dataCache.js) never outlive a login.
supabase.auth.onAuthStateChange(event => { if (event === 'SIGNED_OUT') clearDataCache() })
