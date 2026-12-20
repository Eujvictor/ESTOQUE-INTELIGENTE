import { supabase } from '../../lib/supabase'
import { erroRpc } from '../lotes/api'
import { mensagemErro } from '../produtos/api'

export const TIPOS_LOCAL = {
  deposito: 'Depósito',
  prateleira: 'Prateleira',
  corredor: 'Corredor',
  geladeira: 'Geladeira',
  camara_fria: 'Câmara fria',
  freezer: 'Freezer',
  area_exposicao: 'Área de exposição',
  estoque_secundario: 'Estoque secundário',
  outro: 'Outro',
} as const

export type TipoLocal = keyof typeof TIPOS_LOCAL

export interface Local {
  id: string
  nome: string
  tipo: TipoLocal
  descricao: string | null
  ativa: boolean
}

export type DadosLocal = Pick<Local, 'nome' | 'tipo' | 'descricao'>

export interface ItemDoLocal {
  lote_id: string
  produto: string
  numero_lote: string
  data_validade: string | null
  dias_para_vencer: number | null
  quantidade: number
}

/** O mínimo que a janela de transferência precisa saber sobre um lote. */
export interface LoteTransferivel {
  id: string
  produto: string
  numeroLote: string
  quantidade: number
  localId: string | null
}

function db() {
  if (!supabase) throw new Error('Sistema não configurado.')
  return supabase
}

export async function listarLocais(): Promise<Local[]> {
  const { data, error } = await db().from('localizacoes').select('id, nome, tipo, descricao, ativa').order('nome')
  if (error) throw new Error(mensagemErro(error))
  return data as Local[]
}

export async function salvarLocal(empresaId: string, dados: DadosLocal, id?: string): Promise<void> {
  const q = id
    ? db().from('localizacoes').update(dados).eq('id', id).select('id')
    : db().from('localizacoes').insert({ ...dados, empresa_id: empresaId }).select('id')
  const { data, error } = await q
  if (error) throw new Error(mensagemErro(error))
  if (!data || data.length === 0) throw new Error('Você não tem permissão para esta operação.')
}

export async function alterarStatusLocal(id: string, ativa: boolean): Promise<void> {
  const { data, error } = await db().from('localizacoes').update({ ativa }).eq('id', id).select('id')
  if (error) throw new Error(mensagemErro(error))
  if (!data || data.length === 0) throw new Error('Você não tem permissão para esta operação.')
}

export async function estoqueDoLocal(empresaId: string, localId: string | null): Promise<ItemDoLocal[]> {
  const { data, error } = await db().rpc('estoque_do_local', { p_empresa: empresaId, p_local: localId })
  if (error) throw erroRpc(error)
  return data as ItemDoLocal[]
}

/** Mapa lote -> local, para mostrar onde cada lote está. */
export async function locaisDosLotes(loteIds: string[]): Promise<Record<string, string | null>> {
  if (loteIds.length === 0) return {}
  const { data, error } = await db().from('lotes').select('id, localizacao_id').in('id', loteIds)
  if (error) throw new Error(mensagemErro(error))
  return Object.fromEntries(data.map((l) => [l.id as string, l.localizacao_id as string | null]))
}

export async function transferirEstoque(
  empresaId: string,
  t: { loteId: string; destinoId: string; quantidade: number; chave: string },
): Promise<{ repetido: boolean }> {
  const { data, error } = await db().rpc('transferir_estoque', {
    p_empresa: empresaId,
    p_lote: t.loteId,
    p_destino: t.destinoId,
    p_quantidade: t.quantidade,
    p_chave: t.chave,
  })
  if (error) throw erroRpc(error)
  return data as { repetido: boolean }
}
