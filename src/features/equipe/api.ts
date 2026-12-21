import { supabase } from '../../lib/supabase'
import type { Papel } from '../../types/auth'
import { erroRpc } from '../lotes/api'

export interface Membro {
  usuario_id: string
  nome: string
  /** Só aparece para dono e gerente. */
  email: string | null
  papel: Papel
  ativo: boolean
}

export interface Convite {
  id: string
  email: string
  papel: Papel
  criado_em: string
}

export interface Equipe {
  membros: Membro[]
  convites: Convite[]
}

function db() {
  if (!supabase) throw new Error('Sistema não configurado.')
  return supabase
}

export async function listarEquipe(empresaId: string): Promise<Equipe> {
  const { data, error } = await db().rpc('listar_equipe', { p_empresa: empresaId })
  if (error) throw erroRpc(error)
  return data as Equipe
}

export async function convidarMembro(empresaId: string, email: string, papel: Papel): Promise<{ adicionado: boolean }> {
  const { data, error } = await db().rpc('convidar_membro', { p_empresa: empresaId, p_email: email, p_papel: papel })
  if (error) throw erroRpc(error)
  return data as { adicionado: boolean }
}

export async function cancelarConvite(empresaId: string, conviteId: string): Promise<void> {
  const { error } = await db().rpc('cancelar_convite', { p_empresa: empresaId, p_convite: conviteId })
  if (error) throw erroRpc(error)
}

export async function alterarMembro(empresaId: string, usuarioId: string, papel: Papel, ativo: boolean): Promise<void> {
  const { error } = await db().rpc('alterar_membro', { p_empresa: empresaId, p_usuario: usuarioId, p_papel: papel, p_ativo: ativo })
  if (error) throw erroRpc(error)
}
