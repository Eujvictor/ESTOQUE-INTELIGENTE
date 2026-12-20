import { supabase } from '../../lib/supabase'
import { erroRpc } from '../lotes/api'
import { mensagemErro } from '../produtos/api'

export type Prioridade = 'baixa' | 'media' | 'alta' | 'urgente'

export interface Sugestao {
  produto_id: string
  nome: string
  marca: string | null
  codigo_barras: string | null
  localizacao: string | null
  minimo: number
  maximo: number | null
  /** Quantidade em estoque, sem contar lotes vencidos. */
  saldo: number
  /** Total de saídas no período analisado. */
  saidas: number
  dias_cobertura: number | null
  sem_estoque: boolean
  abaixo_minimo: boolean
  acabando: boolean
  excesso: boolean
  parado: boolean
  precisa: boolean
  sugerida: number | null
  prioridade: Prioridade | null
}

export interface ItemLista {
  id: string
  quantidade_sugerida: number
  quantidade_atual: number
  estoque_minimo: number
  prioridade: Prioridade
  feito: boolean
  produtos: { nome: string; localizacoes: { nome: string } | null } | null
}

export interface Lista {
  id: string
  titulo: string
  status: 'aberta' | 'concluida' | 'cancelada'
  criado_em: string
  itens_lista_reposicao: ItemLista[]
}

export interface NovoItem {
  produto_id: string
  quantidade_sugerida: number
  quantidade_atual: number
  estoque_minimo: number
  prioridade: Prioridade
}

function db() {
  if (!supabase) throw new Error('Sistema não configurado.')
  return supabase
}

export async function carregarSugestoes(empresaId: string, dias: number): Promise<Sugestao[]> {
  const { data, error } = await db().rpc('sugestoes_reposicao', { p_empresa: empresaId, p_dias: dias })
  if (error) throw erroRpc(error)
  return data as Sugestao[]
}

export async function criarLista(empresaId: string, titulo: string, itens: NovoItem[], chave: string): Promise<void> {
  const { error } = await db().rpc('criar_lista_reposicao', { p_empresa: empresaId, p_titulo: titulo, p_itens: itens, p_chave: chave })
  if (error) throw erroRpc(error)
}

export async function listarListas(): Promise<Lista[]> {
  const { data, error } = await db()
    .from('listas_reposicao')
    .select('id, titulo, status, criado_em, itens_lista_reposicao (id, quantidade_sugerida, quantidade_atual, estoque_minimo, prioridade, feito, produtos (nome, localizacoes (nome)))')
    .order('criado_em', { ascending: false })
    .limit(30)
  if (error) throw new Error(mensagemErro(error))
  return data as unknown as Lista[]
}

export async function marcarItem(id: string, feito: boolean): Promise<void> {
  const { data, error } = await db().from('itens_lista_reposicao').update({ feito }).eq('id', id).select('id')
  if (error) throw new Error(mensagemErro(error))
  if (!data || data.length === 0) throw new Error('Não foi possível marcar o item.')
}

export async function encerrarLista(id: string, status: 'concluida' | 'cancelada'): Promise<void> {
  const { data, error } = await db().from('listas_reposicao').update({ status }).eq('id', id).select('id')
  if (error) throw new Error(mensagemErro(error))
  if (!data || data.length === 0) throw new Error('Não foi possível alterar a lista.')
}
