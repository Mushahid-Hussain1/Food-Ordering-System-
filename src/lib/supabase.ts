import { createClient } from '@supabase/supabase-js'

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY

/** False until the .env file (or Vercel env vars) contain the Supabase keys. */
export const isSupabaseConfigured = Boolean(supabaseUrl && supabaseAnonKey)

// Placeholder values keep the app from crashing before setup;
// App.tsx shows a setup screen instead of making requests in that case.
export const supabase = createClient(
  supabaseUrl || 'http://localhost:54321',
  supabaseAnonKey || 'missing-anon-key',
)
