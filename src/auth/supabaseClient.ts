import { createClient } from '@supabase/supabase-js'

export type SupabaseAuthClient = ReturnType<typeof createClient>

export interface SupabaseAuthConfig {
  url?: string
  anonKey?: string
}

export function createSupabaseAuthClient(config: SupabaseAuthConfig = {}): SupabaseAuthClient {
  const url = config.url ?? import.meta.env.VITE_SUPABASE_URL
  const anonKey = config.anonKey ?? import.meta.env.VITE_SUPABASE_ANON_KEY

  if (!url || !anonKey) {
    throw new Error('Supabase Auth configuration is invalid.')
  }

  try {
    const parsedUrl = new URL(url)
    if (!['http:', 'https:'].includes(parsedUrl.protocol)) throw new Error('invalid protocol')
    const isLoopback = ['localhost', '127.0.0.1', '[::1]'].includes(parsedUrl.hostname.toLowerCase())
    if (parsedUrl.protocol === 'http:' && !isLoopback) throw new Error('HTTPS is required for remote Supabase endpoints.')
  } catch {
    throw new Error('Supabase Auth configuration is invalid.')
  }

  return createClient(url, anonKey, {
    auth: {
      autoRefreshToken: true,
      persistSession: true,
      detectSessionInUrl: true,
      experimental: { recoveryCodes: true },
    },
  })
}

let defaultClient: SupabaseAuthClient | undefined

export function getSupabaseAuthClient(): SupabaseAuthClient {
  defaultClient ??= createSupabaseAuthClient()
  return defaultClient
}
