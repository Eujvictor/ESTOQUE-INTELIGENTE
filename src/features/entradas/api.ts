import { supabase } from '../../lib/supabase'
import { erroRpc } from '../lotes/api'

export interface ItemEntrada {
  produto_id: string
  numero_lote: string
  quantidade: number
  data_validade: string | null
  data_fabricacao: string | null
  preco_compra: number | null
}

export interface NovaEntrada {
  fornecedorId: string | null
  data: string
  observacoes: string
  itens: ItemEntrada[]
  /** Reenviar com a mesma chave nunca duplica o recebimento. */
  chave: string
}

export interface ResumoEntrada {
  id: string
  data_entrada: string
  criado_em: string
  observacoes: string | null
  fornecedor: string | null
  usuario: string | null
  qtd_itens: number
  valor_total: number | null
}

export interface DetalheItem {
  id: string
  produto: string
  numero_lote: string
  quantidade: number
  data_validade: string | null
  preco_compra: number | null
}

export const ENTRADAS_POR_PAGINA = 25

function db() {
  if (!supabase) throw new Error('Sistema não configurado.')
  return supabase
}

export async function registrarEntrada(empresaId: string, e: NovaEntrada): Promise<{ repetido: boolean }> {
  const { data, error } = await db().rpc('registrar_entrada', {
    p_empresa: empresaId,
    p_fornecedor: e.fornecedorId,
    p_data: e.data,
    p_observacoes: e.observacoes.trim() || null,
    p_itens: e.itens,
    p_chave: e.chave,
  })
  if (error) throw erroRpc(error)
  return { repetido: Boolean((data as { repetido?: boolean }).repetido) }
}

export async function listarEntradas(empresaId: string, pagina: number): Promise<{ total: number; itens: ResumoEntrada[] }> {
  const { data, error } = await db().rpc('listar_entradas', {
    p_empresa: empresaId, p_limite: ENTRADAS_POR_PAGINA, p_offset: pagina * ENTRADAS_POR_PAGINA,
  })
  if (error) throw erroRpc(error)
  return data as { total: number; itens: ResumoEntrada[] }
}

export async function detalheEntrada(empresaId: string, entradaId: string): Promise<DetalheItem[]> {
  const { data, error } = await db().rpc('detalhe_entrada', { p_empresa: empresaId, p_entrada: entradaId })
  if (error) throw erroRpc(error)
  return data as DetalheItem[]
}
