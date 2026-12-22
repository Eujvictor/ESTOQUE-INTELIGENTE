import { supabase } from '../../lib/supabase'
import { erroRpc } from '../lotes/api'
import type { Motivo } from '../perdas/api'
import type { PontoDia } from '../../components/ui/Graficos'

export interface LinhaEstoque {
  produto_id: string
  nome: string
  marca: string | null
  codigo_barras: string | null
  categoria: string | null
  unidade: string | null
  local: string | null
  minimo: number
  maximo: number | null
  saldo: number
  vencido: number
  proxima_validade: string | null
  valor: number
}
export interface RelEstoque { total: number; valor_total: number; itens: LinhaEstoque[] }

export interface LinhaValidade {
  lote_id: string
  produto_nome: string
  numero_lote: string
  data_validade: string
  dias: number
  quantidade: number
  local: string | null
  valor: number
}
export interface RelValidades {
  total: number; vencidos: number; a_vencer: number
  quantidade_vencida: number; valor_vencido: number; valor_em_risco: number
  itens: LinhaValidade[]
}

export interface LinhaPerda {
  ocorreu_em: string
  produto_nome: string
  numero_lote: string
  quantidade: number
  motivo: Motivo
  valor_estimado: number | null
  observacoes: string | null
  usuario: string | null
}
export interface RelPerdas {
  de: string; ate: string; total: number; quantidade_total: number; valor_total: number
  por_motivo: Array<{ motivo: Motivo; registros: number; quantidade: number; valor: number }>
  por_produto: Array<{ produto: string; registros: number; quantidade: number; valor: number }>
  itens: LinhaPerda[]
}

export type TipoMov = 'entrada' | 'saida' | 'perda' | 'transferencia' | 'ajuste'
export interface LinhaMov {
  criado_em: string
  tipo: TipoMov
  produto_nome: string
  numero_lote: string
  quantidade: number
  usuario: string | null
  observacao: string | null
}
export interface RelMovimentacoes {
  de: string; ate: string; total: number
  por_tipo: Array<{ tipo: TipoMov; movimentos: number; quantidade: number }>
  por_dia: PontoDia[]
  top_saidas: Array<{ produto: string; quantidade: number }>
  itens: LinhaMov[]
}

function db() {
  if (!supabase) throw new Error('Sistema não configurado.')
  return supabase
}

export async function relatorioEstoque(empresaId: string, categoriaId: string): Promise<RelEstoque> {
  const { data, error } = await db().rpc('relatorio_estoque', { p_empresa: empresaId, p_categoria: categoriaId || null })
  if (error) throw erroRpc(error)
  return data as RelEstoque
}

export async function relatorioValidades(empresaId: string, dias: number): Promise<RelValidades> {
  const { data, error } = await db().rpc('relatorio_validades', { p_empresa: empresaId, p_dias: dias })
  if (error) throw erroRpc(error)
  return data as RelValidades
}

export async function relatorioPerdas(empresaId: string, de: string, ate: string): Promise<RelPerdas> {
  const { data, error } = await db().rpc('relatorio_perdas', { p_empresa: empresaId, p_de: de || null, p_ate: ate || null })
  if (error) throw erroRpc(error)
  return data as RelPerdas
}

export async function relatorioMovimentacoes(empresaId: string, de: string, ate: string): Promise<RelMovimentacoes> {
  const { data, error } = await db().rpc('relatorio_movimentacoes', { p_empresa: empresaId, p_de: de || null, p_ate: ate || null })
  if (error) throw erroRpc(error)
  return data as RelMovimentacoes
}

/** Soma (ou subtrai) dias de uma data "AAAA-MM-DD", sem problemas de fuso. */
export function somarDias(iso: string, dias: number): string {
  const d = new Date(`${iso}T12:00:00Z`)
  d.setUTCDate(d.getUTCDate() + dias)
  return d.toISOString().slice(0, 10)
}
