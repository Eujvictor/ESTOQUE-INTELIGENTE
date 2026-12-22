import { createClient } from '@supabase/supabase-js'

/**
 * Cliente Supabase do navegador.
 * Usa SOMENTE a chave pública "anon" — a proteção dos dados vem do RLS no banco.
 * A chave "service_role" nunca deve aparecer no frontend.
 */
const url = (import.meta.env.VITE_SUPABASE_URL as string | undefined)?.trim()
const anonKey = (import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined)?.trim()

/** Chave nova ("sb_publishable_...") ou antiga ("anon", um JWT). */
const FORMATO_PUBLICA = /^(sb_publishable_[A-Za-z0-9_-]{16,}|eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+)$/

function papelDoJwt(chave: string): string | null {
  try {
    const corpo = chave.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')
    return (JSON.parse(atob(corpo)) as { role?: string }).role ?? null
  } catch {
    return null
  }
}

/** Explica, em português, o que está errado na configuração (ou null se estiver tudo certo). */
export function diagnosticarConfiguracao(u: string | undefined, k: string | undefined): string | null {
  if (!u && !k) return 'Os valores VITE_SUPABASE_URL e VITE_SUPABASE_ANON_KEY não foram informados.'
  // http só é aceito no próprio computador (Supabase local); na internet exige https.
  const urlOk = /^https:\/\/[^\s/]+\.[^\s/]+\/?$/.test(u ?? '') || /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?\/?$/.test(u ?? '')
  if (!u || !urlOk) return 'O valor de VITE_SUPABASE_URL não parece um endereço https válido.'
  if (!k) return 'O valor de VITE_SUPABASE_ANON_KEY não foi informado.'
  if (k.startsWith('sb_secret_') || (k.startsWith('eyJ') && papelDoJwt(k) === 'service_role')) {
    return 'ATENÇÃO: foi informada uma chave SECRETA. Use somente a chave pública (publishable/anon).'
  }
  if (!FORMATO_PUBLICA.test(k)) {
    return 'O valor de VITE_SUPABASE_ANON_KEY não é uma chave válida. Copie a chave pública real (ela começa com "sb_publishable_" e não tem espaços).'
  }
  return null
}

export const problemaDeConfiguracao = diagnosticarConfiguracao(url, anonKey)
export const isSupabaseConfigured = problemaDeConfiguracao === null

export const supabase = isSupabaseConfigured
  ? createClient(url as string, anonKey as string, {
      auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
    })
  : null
