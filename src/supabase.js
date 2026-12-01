import { createClient } from '@supabase/supabase-js'
import { clearDataCache } from './dataCache.js'

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY

export const supabase = createClient(supabaseUrl, supabaseAnonKey)

// Saved copies of the data files (src/dataCache.js) never outlive a login.
supabase.auth.onAuthStateChange(event => { if (event === 'SIGNED_OUT') clearDataCache() })
