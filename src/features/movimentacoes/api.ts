import { supabase } from '../../lib/supabase'
import { erroRpc } from '../lotes/api'

export type TipoMov = 'entrada' | 'saida' | 'perda' | 'transferencia' | 'ajuste'

export interface Movimentacao {
  id: string
  tipo: TipoMov
  quantidade: number
  observacao: string | null
  criado_em: string
  produto_nome: string
  numero_lote: string
  usuario: string | null
}

export interface FiltroMov {
  tipo: '' | TipoMov
  de: string
  ate: string
  busca: string
  pagina: number
}

export const MOV_POR_PAGINA = 25

function db() {
  if (!supabase) throw new Error('Sistema não configurado.')
  return supabase
}

export async function listarMovimentacoes(empresaId: string, f: FiltroMov): Promise<{ total: number; itens: Movimentacao[] }> {
  const { data, error } = await db().rpc('listar_movimentacoes', {
    p_empresa: empresaId,
    p_tipo: f.tipo || null,
    p_de: f.de || null,
    p_ate: f.ate || null,
    p_busca: f.busca.trim() || null,
    p_limite: MOV_POR_PAGINA,
    p_offset: f.pagina * MOV_POR_PAGINA,
  })
  if (error) throw erroRpc(error)
  return data as { total: number; itens: Movimentacao[] }
}

export interface ResultadoSaida {
  repetido: boolean
  total?: number
  lotes?: Array<{ lote_id: string; numero_lote: string; quantidade: number }>
}

export async function registrarSaida(
  empresaId: string,
  s: { produtoId: string; quantidade: number; loteId: string | null; motivo: string; chave: string },
): Promise<ResultadoSaida> {
  const { data, error } = await db().rpc('registrar_saida', {
    p_empresa: empresaId,
    p_produto: s.produtoId,
    p_quantidade: s.quantidade,
    p_lote: s.loteId,
    p_motivo: s.motivo,
    p_chave: s.chave,
  })
  if (error) throw erroRpc(error)
  return data as ResultadoSaida
}
