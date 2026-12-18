import { supabase } from '../../lib/supabase'
import { mensagemErro } from '../produtos/api'

export interface Lote {
  id: string
  produto_id: string
  produto_nome: string
  produto_marca: string | null
  produto_codigo: string | null
  numero_lote: string
  quantidade_recebida: number
  quantidade_disponivel: number
  data_recebimento: string
  data_fabricacao: string | null
  data_validade: string | null
  dias_para_vencer: number | null
  status: string
  /** 1 = deve sair primeiro entre os lotes com saldo do mesmo produto. */
  fefo_posicao: number | null
}

export type Situacao = 'todos' | 'vencidos' | 'a_vencer' | 'sem_validade' | 'esgotados'

export interface FiltroLotes {
  situacao: Situacao
  dias?: number
  busca: string
  pagina: number
  produtoId?: string
}

export const LOTES_POR_PAGINA = 25
export const ALERTA_PADRAO = [7, 15, 30, 60]

export interface MovimentacaoLote {
  id: string
  tipo: 'entrada' | 'saida' | 'perda' | 'transferencia' | 'ajuste'
  quantidade: number
  observacao: string | null
  criado_em: string
  usuario: string | null
}

function db() {
  if (!supabase) throw new Error('Sistema não configurado.')
  return supabase
}

/** Mensagens escritas pelas funções do servidor (códigos 22023/23503) já são claras para o usuário. */
export function erroRpc(e: { code?: string; message?: string }): Error {
  if ((e.code === '22023' || e.code === '23503') && e.message) return new Error(e.message)
  return new Error(mensagemErro(e))
}

export interface NovoLote {
  produtoId: string
  numero: string
  quantidade: number
  validade: string | null
  fabricacao: string | null
  recebimento: string | null
  /** Identifica esta tentativa: reenviar com a mesma chave nunca duplica o lote. */
  chave: string
}

export async function registrarLote(empresaId: string, l: NovoLote): Promise<{ repetido: boolean }> {
  const { data, error } = await db().rpc('registrar_lote', {
    p_empresa: empresaId,
    p_produto: l.produtoId,
    p_numero_lote: l.numero,
    p_quantidade: l.quantidade,
    p_validade: l.validade,
    p_fabricacao: l.fabricacao,
    p_recebimento: l.recebimento,
    p_chave: l.chave,
  })
  if (error) throw erroRpc(error)
  return { repetido: Boolean((data as { repetido?: boolean }).repetido) }
}

export async function listarLotes(empresaId: string, f: FiltroLotes): Promise<{ total: number; itens: Lote[] }> {
  const { data, error } = await db().rpc('listar_lotes', {
    p_empresa: empresaId,
    p_produto: f.produtoId ?? null,
    p_situacao: f.situacao,
    p_dias: f.dias ?? null,
    p_busca: f.busca.trim() || null,
    p_limite: LOTES_POR_PAGINA,
    p_offset: f.pagina * LOTES_POR_PAGINA,
  })
  if (error) throw erroRpc(error)
  return data as { total: number; itens: Lote[] }
}

export async function historicoLote(empresaId: string, loteId: string): Promise<MovimentacaoLote[]> {
  const { data, error } = await db().rpc('historico_lote', { p_empresa: empresaId, p_lote: loteId })
  if (error) throw erroRpc(error)
  return data as MovimentacaoLote[]
}

export async function carregarAlertaDias(): Promise<number[]> {
  const { data, error } = await db().from('configuracoes').select('alerta_validade_dias').maybeSingle<{ alerta_validade_dias: number[] }>()
  if (error) throw new Error(mensagemErro(error))
  const dias = data?.alerta_validade_dias
  return dias && dias.length > 0 ? [...dias].sort((a, b) => a - b) : ALERTA_PADRAO
}

export async function salvarAlertaDias(empresaId: string, dias: number[]): Promise<void> {
  const { data, error } = await db().from('configuracoes').update({ alerta_validade_dias: dias }).eq('empresa_id', empresaId).select('empresa_id')
  if (error) throw new Error(mensagemErro(error))
  if (!data || data.length === 0) throw new Error('Você não tem permissão para alterar os alertas.')
}
