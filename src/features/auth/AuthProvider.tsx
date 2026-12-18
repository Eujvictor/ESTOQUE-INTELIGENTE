import type { Session } from '@supabase/supabase-js'
import { useCallback, useEffect, useMemo, useState } from 'react'
import type { ReactNode } from 'react'
import { supabase } from '../../lib/supabase'
import type { Papel, Vinculo } from '../../types/auth'
import { AuthContext, traduzErro } from './authContext'
import type { AuthState } from './authContext'

interface LinhaVinculo {
  papel: Papel
  empresas: { id: string; nome: string; documento: string | null } | null
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null)
  const [sessionLoading, setSessionLoading] = useState(true)
  const [carregadoPara, setCarregadoPara] = useState<string | null>(null)
  const [vinculo, setVinculo] = useState<Vinculo | null>(null)
  const [nome, setNome] = useState<string | null>(null)

  const userId = session?.user.id ?? null
  // Enquanto os dados do usuário atual não chegaram, ainda estamos "carregando".
  const dadosLoading = userId !== null && carregadoPara !== userId

  // 1) Sessão atual + mudanças (login, logout, renovação do token).
  useEffect(() => {
    if (!supabase) return
    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session)
      setSessionLoading(false)
    })
    const { data } = supabase.auth.onAuthStateChange((_evento, nova) => {
      setSession(nova)
    })
    return () => data.subscription.unsubscribe()
  }, [])

  const carregarDados = useCallback(async (id: string) => {
    if (!supabase) return
    const [v, p] = await Promise.all([
      supabase
        .from('membros_empresa')
        .select('papel, empresas ( id, nome, documento )')
        .eq('usuario_id', id)
        .eq('ativo', true)
        .order('criado_em', { ascending: true })
        .limit(1)
        .maybeSingle<LinhaVinculo>(),
      supabase.from('perfis').select('nome').eq('id', id).maybeSingle<{ nome: string }>(),
    ])
    setVinculo(v.data?.empresas ? { papel: v.data.papel, empresa: v.data.empresas } : null)
    setNome(p.data?.nome ?? null)
  }, [])

  // 2) Dados do usuário (empresa, papel, nome) sempre que o usuário muda.
  useEffect(() => {
    if (!userId) return
    let cancelado = false
    carregarDados(userId).finally(() => {
      if (!cancelado) setCarregadoPara(userId)
    })
    return () => {
      cancelado = true
    }
  }, [userId, carregarDados])

  const value = useMemo<AuthState>(
    () => ({
      loading: sessionLoading || dadosLoading,
      session,
      user: session?.user ?? null,
      nome: userId ? nome : null,
      vinculo: userId ? vinculo : null,

      async signIn(email, senha) {
        if (!supabase) return 'Sistema não configurado.'
        const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password: senha })
        return error ? traduzErro(error.message) : null
      },

      async signUp(nomeCompleto, email, senha) {
        if (!supabase) return { erro: 'Sistema não configurado.', precisaConfirmar: false }
        const { data, error } = await supabase.auth.signUp({
          email: email.trim(),
          password: senha,
          options: { data: { nome: nomeCompleto.trim() }, emailRedirectTo: window.location.origin },
        })
        if (error) return { erro: traduzErro(error.message), precisaConfirmar: false }
        return { erro: null, precisaConfirmar: !data.session }
      },

      async signOut() {
        await supabase?.auth.signOut()
      },

      async enviarRecuperacao(email) {
        if (!supabase) return 'Sistema não configurado.'
        const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), {
          redirectTo: `${window.location.origin}/redefinir-senha`,
        })
        return error ? traduzErro(error.message) : null
      },

      async definirNovaSenha(senha) {
        if (!supabase) return 'Sistema não configurado.'
        const { error } = await supabase.auth.updateUser({ password: senha })
        return error ? traduzErro(error.message) : null
      },

      async criarEmpresa(nomeEmpresa, documento) {
        if (!supabase || !userId) return 'Sessão expirada. Entre novamente.'
        const { error } = await supabase.rpc('criar_empresa', {
          p_nome: nomeEmpresa,
          p_documento: documento.trim() || null,
        })
        if (error) return traduzErro(error.message)
        await carregarDados(userId)
        return null
      },

      async recarregar() {
        if (userId) await carregarDados(userId)
      },
    }),
    [sessionLoading, dadosLoading, session, nome, vinculo, userId, carregarDados],
  )

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}
