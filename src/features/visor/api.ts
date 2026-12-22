import { supabase } from '../../lib/supabase'
import { erroRpc } from '../lotes/api'

/** O Visor é independente do estoque: tem suas próprias seções, itens e validades. */
export interface ValidadeVisor { id: string; data_validade: string; dias_para_vencer: number }
export interface ItemVisor { id: string; nome: string; codigo_barras: string | null; validades: ValidadeVisor[] }
export interface SecaoVisor { id: string; nome: string; itens: ItemVisor[] }

function db() {
  if (!supabase) throw new Error('Sistema não configurado.')
  return supabase
}

export async function carregarVisor(empresaId: string): Promise<SecaoVisor[]> {
  const { data, error } = await db().rpc('visor_listar', { p_empresa: empresaId })
  if (error) throw erroRpc(error)
  return (data as { secoes: SecaoVisor[] }).secoes
}

export async function salvarSecao(empresaId: string, nome: string, id: string | null = null): Promise<string> {
  const { data, error } = await db().rpc('visor_salvar_secao', { p_empresa: empresaId, p_secao: id, p_nome: nome })
  if (error) throw erroRpc(error)
  return data as string
}

export async function removerSecao(empresaId: string, id: string): Promise<void> {
  const { error } = await db().rpc('visor_remover_secao', { p_empresa: empresaId, p_secao: id })
  if (error) throw erroRpc(error)
}

export async function salvarItem(empresaId: string, d: { id: string | null; secaoId: string; nome: string; codigo: string }): Promise<string> {
  const { data, error } = await db().rpc('visor_salvar_item', {
    p_empresa: empresaId, p_item: d.id, p_secao: d.secaoId, p_nome: d.nome, p_codigo: d.codigo.trim() || null,
  })
  if (error) throw erroRpc(error)
  return data as string
}

export async function removerItem(empresaId: string, id: string): Promise<void> {
  const { error } = await db().rpc('visor_remover_item', { p_empresa: empresaId, p_item: id })
  if (error) throw erroRpc(error)
}

export async function adicionarValidade(empresaId: string, itemId: string, data: string): Promise<void> {
  const { error } = await db().rpc('visor_adicionar_validade', { p_empresa: empresaId, p_item: itemId, p_data: data })
  if (error) throw erroRpc(error)
}

export async function removerValidade(empresaId: string, id: string): Promise<void> {
  const { error } = await db().rpc('visor_remover_validade', { p_empresa: empresaId, p_validade: id })
  if (error) throw erroRpc(error)
}

export type Situacao = 'vencido' | 'critico' | 'atencao' | 'ok' | 'sem_validade'

/** A validade que manda é a mais próxima (as validades já vêm em ordem crescente). */
export function proximaValidade(i: ItemVisor): ValidadeVisor | null {
  return i.validades[0] ?? null
}

/** `alertaDias` em ordem crescente (ex.: 7, 15, 30, 60). */
export function situacaoDoItem(i: ItemVisor, alertaDias: number[]): Situacao {
  const v = proximaValidade(i)
  if (!v) return 'sem_validade'
  if (v.dias_para_vencer < 0) return 'vencido'
  if (v.dias_para_vencer <= (alertaDias[0] ?? 7)) return 'critico'
  if (v.dias_para_vencer <= (alertaDias[alertaDias.length - 1] ?? 60)) return 'atencao'
  return 'ok'
}

/** Procura um item pelo código de barras em todas as seções. */
export function acharPorCodigo(secoes: SecaoVisor[], codigo: string): { item: ItemVisor; secao: SecaoVisor } | null {
  const c = codigo.trim()
  if (!c) return null
  for (const secao of secoes) {
    const item = secao.itens.find((i) => i.codigo_barras === c)
    if (item) return { item, secao }
  }
  return null
}

/** Quantos itens da seção precisam de atenção (vencidos ou dentro do primeiro prazo de alerta). */
export function contarAtencao(secao: SecaoVisor, alertaDias: number[]): number {
  return secao.itens.filter((i) => ['vencido', 'critico'].includes(situacaoDoItem(i, alertaDias))).length
}
