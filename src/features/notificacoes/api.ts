import { supabase } from '../../lib/supabase'
import { erroRpc } from '../lotes/api'
import { mensagemErro } from '../produtos/api'

export interface Notificacao {
  id: string
  tipo: string
  titulo: string
  mensagem: string | null
  referencia_tipo: string | null
  referencia_id: string | null
  lida_em: string | null
  criado_em: string
}

function db() {
  if (!supabase) throw new Error('Sistema não configurado.')
  return supabase
}

/** Cria os avisos que faltam (vencimentos, estoque baixo, tarefas atrasadas). Nunca repete. */
export async function gerarNotificacoes(empresaId: string): Promise<void> {
  const { error } = await db().rpc('gerar_notificacoes', { p_empresa: empresaId })
  if (error) throw erroRpc(error)
}

export async function listarNotificacoes(): Promise<Notificacao[]> {
  const { data, error } = await db()
    .from('notificacoes')
    .select('id, tipo, titulo, mensagem, referencia_tipo, referencia_id, lida_em, criado_em')
    .order('criado_em', { ascending: false })
    .limit(100)
  if (error) throw new Error(mensagemErro(error))
  return data as Notificacao[]
}

export async function contarNaoLidas(): Promise<number> {
  const { count, error } = await db().from('notificacoes').select('id', { count: 'exact', head: true }).is('lida_em', null)
  if (error) throw new Error(mensagemErro(error))
  return count ?? 0
}

export async function marcarLida(id: string): Promise<void> {
  const { error } = await db().from('notificacoes').update({ lida_em: new Date().toISOString() }).eq('id', id).is('lida_em', null)
  if (error) throw new Error(mensagemErro(error))
}

export async function marcarTodasLidas(): Promise<void> {
  const { error } = await db().from('notificacoes').update({ lida_em: new Date().toISOString() }).is('lida_em', null)
  if (error) throw new Error(mensagemErro(error))
}
