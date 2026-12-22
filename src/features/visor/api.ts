import { supabase } from '../../lib/supabase'
import { erroRpc } from '../lotes/api'

export interface ItemVisor {
  produto_id: string
  nome: string
  marca: string | null
  codigo_barras: string | null
  imagem_path: string | null
  categoria: string
  saldo: number
  lotes: number
  proxima_validade: string | null
  dias_para_vencer: number | null
  validades: string[]
}

export async function carregarVisor(empresaId: string): Promise<ItemVisor[]> {
  if (!supabase) throw new Error('Sistema não configurado.')
  const { data, error } = await supabase.rpc('visor_produtos', { p_empresa: empresaId })
  if (error) throw erroRpc(error)
  return (data as { itens: ItemVisor[] }).itens
}

export interface Secao { nome: string; itens: ItemVisor[] }

/** Agrupa por seção (categoria) mantendo a ordem alfabética; "Sem seção" vai por último. */
export function agruparPorSecao(itens: ItemVisor[]): Secao[] {
  const mapa = new Map<string, ItemVisor[]>()
  for (const i of itens) mapa.set(i.categoria, [...(mapa.get(i.categoria) ?? []), i])
  return [...mapa.entries()]
    .sort(([a], [b]) => (a === 'Sem seção' ? 1 : b === 'Sem seção' ? -1 : a.localeCompare(b, 'pt-BR')))
    .map(([nome, lista]) => ({ nome, itens: lista }))
}

export type Situacao = 'vencido' | 'critico' | 'atencao' | 'ok' | 'sem_validade' | 'sem_estoque'

/** `alertaDias` em ordem crescente (ex.: 7, 15, 30, 60). */
export function situacaoDoItem(i: ItemVisor, alertaDias: number[]): Situacao {
  if (i.saldo <= 0) return 'sem_estoque'
  if (i.dias_para_vencer === null) return 'sem_validade'
  if (i.dias_para_vencer < 0) return 'vencido'
  if (i.dias_para_vencer <= (alertaDias[0] ?? 7)) return 'critico'
  if (i.dias_para_vencer <= (alertaDias[alertaDias.length - 1] ?? 60)) return 'atencao'
  return 'ok'
}
