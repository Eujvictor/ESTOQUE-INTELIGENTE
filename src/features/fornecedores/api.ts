import { supabase } from '../../lib/supabase'
import { mensagemErro } from '../produtos/api'

export interface Fornecedor {
  id: string
  nome: string
  documento: string | null
  telefone: string | null
  email: string | null
  ativo: boolean
}

export type DadosFornecedor = Omit<Fornecedor, 'id' | 'ativo'>

function db() {
  if (!supabase) throw new Error('Sistema não configurado.')
  return supabase
}

export async function listarFornecedores(): Promise<Fornecedor[]> {
  const { data, error } = await db().from('fornecedores').select('id, nome, documento, telefone, email, ativo').order('nome')
  if (error) throw new Error(mensagemErro(error))
  return data
}

export async function salvarFornecedor(empresaId: string, dados: DadosFornecedor, id?: string): Promise<void> {
  const q = id
    ? db().from('fornecedores').update(dados).eq('id', id).select('id')
    : db().from('fornecedores').insert({ ...dados, empresa_id: empresaId }).select('id')
  const { data, error } = await q
  if (error) throw new Error(mensagemErro(error))
  if (!data || data.length === 0) throw new Error('Você não tem permissão para esta operação.')
}

export async function alterarStatusFornecedor(id: string, ativo: boolean): Promise<void> {
  const { data, error } = await db().from('fornecedores').update({ ativo }).eq('id', id).select('id')
  if (error) throw new Error(mensagemErro(error))
  if (!data || data.length === 0) throw new Error('Você não tem permissão para esta operação.')
}
