import { createContext, useContext } from 'react'
import type { Session, User } from '@supabase/supabase-js'
import type { Vinculo } from '../../types/auth'

export interface AuthState {
  /** true enquanto descobrimos se há sessão e a qual empresa o usuário pertence. */
  loading: boolean
  session: Session | null
  user: User | null
  nome: string | null
  vinculo: Vinculo | null
  signIn: (email: string, senha: string) => Promise<string | null>
  signUp: (nome: string, email: string, senha: string) => Promise<{ erro: string | null; precisaConfirmar: boolean }>
  signOut: () => Promise<void>
  enviarRecuperacao: (email: string) => Promise<string | null>
  definirNovaSenha: (senha: string) => Promise<string | null>
  criarEmpresa: (nome: string, documento: string) => Promise<string | null>
  recarregar: () => Promise<void>
}

export const AuthContext = createContext<AuthState | null>(null)

export function useAuth(): AuthState {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth precisa estar dentro de <AuthProvider>')
  return ctx
}

/** Traduz mensagens do Supabase para o português, sem expor detalhes técnicos. */
export function traduzErro(mensagem: string): string {
  const m = mensagem.toLowerCase()
  if (m.includes('invalid login credentials')) return 'E-mail ou senha incorretos.'
  if (m.includes('email not confirmed')) return 'Confirme seu e-mail antes de entrar. Verifique sua caixa de entrada.'
  if (m.includes('password should be at least')) return 'A senha precisa ter pelo menos 8 caracteres.'
  if (m.includes('rate limit') || m.includes('too many')) return 'Muitas tentativas. Aguarde alguns minutos e tente de novo.'
  if (m.includes('same password')) return 'A nova senha precisa ser diferente da atual.'
  if (m.includes('failed to fetch') || m.includes('network')) return 'Sem conexão com o servidor. Verifique sua internet.'
  if (m.includes('limite de empresas')) return 'Você atingiu o limite de empresas por usuário.'
  return 'Não foi possível concluir a operação. Tente novamente.'
}
