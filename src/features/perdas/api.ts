import { supabase } from '../../lib/supabase'
import { erroRpc } from '../lotes/api'

export const MOTIVOS = {
  vencido: 'Vencido',
  danificado: 'Danificado',
  embalagem_violada: 'Embalagem violada',
  armazenamento: 'Problema de armazenamento',
  temperatura: 'Temperatura inadequada',
  furto: 'Furto ou desaparecimento',
  outros: 'Outros',
} as const

export type Motivo = keyof typeof MOTIVOS

export interface Perda {
  id: string
  produto_nome: string
  numero_lote: string
  quantidade: number
  motivo: Motivo
  valor_estimado: number | null
  observacoes: string | null
  foto_path: string | null
  usuario: string | null
  ocorreu_em: string
}

export interface FiltroPerdas {
  motivo: Motivo | ''
  de: string
  ate: string
  pagina: number
}

export const PERDAS_POR_PAGINA = 25

function db() {
  if (!supabase) throw new Error('Sistema não configurado.')
  return supabase
}

export async function listarPerdas(empresaId: string, f: FiltroPerdas): Promise<{ total: number; valor_total: number; itens: Perda[] }> {
  const { data, error } = await db().rpc('listar_perdas', {
    p_empresa: empresaId,
    p_motivo: f.motivo || null,
    p_de: f.de || null,
    p_ate: f.ate || null,
    p_limite: PERDAS_POR_PAGINA,
    p_offset: f.pagina * PERDAS_POR_PAGINA,
  })
  if (error) throw erroRpc(error)
  return data as { total: number; valor_total: number; itens: Perda[] }
}

export interface NovaPerda {
  loteId: string
  quantidade: number
  motivo: Motivo
  valor: number | null
  observacoes: string | null
  fotoPath: string | null
  chave: string
}

export async function registrarPerda(empresaId: string, p: NovaPerda): Promise<{ repetido: boolean; valor_estimado?: number | null }> {
  const { data, error } = await db().rpc('registrar_perda', {
    p_empresa: empresaId,
    p_lote: p.loteId,
    p_quantidade: p.quantidade,
    p_motivo: p.motivo,
    p_valor: p.valor,
    p_observacoes: p.observacoes,
    p_foto_path: p.fotoPath,
    p_chave: p.chave,
  })
  if (error) throw erroRpc(error)
  return data as { repetido: boolean; valor_estimado?: number | null }
}
