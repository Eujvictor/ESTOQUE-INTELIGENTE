import { createClient } from '@supabase/supabase-js'

/**
 * Cliente Supabase do navegador.
 * Usa SOMENTE a chave pública "anon" — a proteção dos dados vem do RLS no banco.
 * A chave "service_role" nunca deve aparecer no frontend.
 */
const url = import.meta.env.VITE_SUPABASE_URL as string | undefined
const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined

export const isSupabaseConfigured = Boolean(url && anonKey)

export const supabase = isSupabaseConfigured
  ? createClient(url as string, anonKey as string, {
      auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
    })
  : null
