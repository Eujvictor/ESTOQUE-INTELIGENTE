import { supabase } from '../../lib/supabase'
import { erroRpc } from '../lotes/api'
import { mensagemErro } from '../produtos/api'
import type { Prioridade } from '../reposicao/api'

export type StatusTarefa = 'pendente' | 'em_andamento' | 'concluida' | 'cancelada'

export const STATUS_TAREFA: Record<StatusTarefa, string> = {
  pendente: 'Pendente',
  em_andamento: 'Em andamento',
  concluida: 'Concluída',
  cancelada: 'Cancelada',
}

export interface Tarefa {
  id: string
  titulo: string
  descricao: string | null
  responsavel_id: string | null
  prioridade: Prioridade
  status: StatusTarefa
  prazo: string | null
  criado_por: string | null
  concluido_por: string | null
  criado_em: string
  concluido_em: string | null
}

export interface EventoTarefa {
  id: string
  usuario_id: string | null
  acao: string
  detalhes: { campos?: string[]; de?: StatusTarefa; para?: StatusTarefa; responsavel?: string | null } | null
  criado_em: string
}

export interface DadosTarefa {
  titulo: string
  descricao: string | null
  responsavelId: string | null
  prioridade: Prioridade
  /** ISO completo (com fuso) ou null. */
  prazo: string | null
}

function db() {
  if (!supabase) throw new Error('Sistema não configurado.')
  return supabase
}

export async function listarTarefas(): Promise<Tarefa[]> {
  const { data, error } = await db()
    .from('tarefas')
    .select('id, titulo, descricao, responsavel_id, prioridade, status, prazo, criado_por, concluido_por, criado_em, concluido_em')
    .order('criado_em', { ascending: false })
    .limit(500)
  if (error) throw new Error(mensagemErro(error))
  return data as Tarefa[]
}

export async function salvarTarefa(empresaId: string, d: DadosTarefa, id?: string): Promise<void> {
  const { error } = await db().rpc('salvar_tarefa', {
    p_empresa: empresaId,
    p_tarefa: id ?? null,
    p_titulo: d.titulo,
    p_descricao: d.descricao,
    p_responsavel: d.responsavelId,
    p_prioridade: d.prioridade,
    p_prazo: d.prazo,
  })
  if (error) throw erroRpc(error)
}

export async function mudarStatus(empresaId: string, tarefaId: string, status: StatusTarefa): Promise<void> {
  const { error } = await db().rpc('mudar_status_tarefa', { p_empresa: empresaId, p_tarefa: tarefaId, p_status: status })
  if (error) throw erroRpc(error)
}

export async function historicoDaTarefa(tarefaId: string): Promise<EventoTarefa[]> {
  const { data, error } = await db()
    .from('tarefas_historico')
    .select('id, usuario_id, acao, detalhes, criado_em')
    .eq('tarefa_id', tarefaId)
    .order('criado_em', { ascending: false })
  if (error) throw new Error(mensagemErro(error))
  return data as EventoTarefa[]
}

/** Converte o valor de um <input type="datetime-local"> (hora local) em ISO. */
export function localParaISO(valor: string): string | null {
  if (!valor) return null
  const d = new Date(valor)
  return Number.isNaN(d.getTime()) ? null : d.toISOString()
}

/** Converte ISO em valor para <input type="datetime-local">. */
export function isoParaLocal(iso: string | null): string {
  if (!iso) return ''
  const d = new Date(iso)
  const p = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`
}
