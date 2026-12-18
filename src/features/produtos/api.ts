import { supabase } from '../../lib/supabase'

export interface Categoria {
  id: string
  nome: string
  ativa: boolean
}

export interface Unidade {
  id: string
  sigla: string
  nome: string
}

export interface Produto {
  id: string
  empresa_id: string
  nome: string
  marca: string | null
  codigo_barras: string | null
  categoria_id: string | null
  unidade_id: string | null
  descricao: string | null
  imagem_path: string | null
  estoque_minimo: number
  estoque_maximo: number | null
  controla_validade: boolean
  ativo: boolean
}

export type DadosProduto = Omit<Produto, 'id' | 'empresa_id'>

export interface FiltroProdutos {
  busca: string
  categoriaId: string
  status: 'ativos' | 'inativos' | 'todos'
  pagina: number
}

export const POR_PAGINA = 25
/** Mesma regra do banco (constraint em produtos.codigo_barras). */
export const REGEX_CODIGO = /^[0-9A-Za-z-]{4,32}$/

function db() {
  if (!supabase) throw new Error('Sistema não configurado.')
  return supabase
}

/** Converte erros do banco em mensagens claras para o usuário. */
export function mensagemErro(e: { code?: string; message?: string } | null | undefined): string {
  if (!e) return 'Não foi possível concluir a operação.'
  if (e.code === '23505') {
    return (e.message ?? '').includes('barras')
      ? 'Já existe um produto com este código de barras.'
      : 'Já existe um registro com este nome.'
  }
  if (e.code === '42501') return 'Você não tem permissão para esta operação.'
  if (e.code === '23514') return 'Algum valor informado é inválido. Revise o formulário.'
  return 'Não foi possível concluir a operação. Tente novamente.'
}

export async function listarCategorias(): Promise<Categoria[]> {
  const { data, error } = await db().from('categorias').select('id, nome, ativa').order('nome')
  if (error) throw new Error(mensagemErro(error))
  return data
}

export async function listarUnidades(): Promise<Unidade[]> {
  const { data, error } = await db().from('unidades_medida').select('id, sigla, nome').order('nome')
  if (error) throw new Error(mensagemErro(error))
  return data
}

export async function listarProdutos(f: FiltroProdutos): Promise<{ produtos: Produto[]; total: number }> {
  let q = db()
    .from('produtos')
    .select('*', { count: 'exact' })
    .order('nome')
    .range(f.pagina * POR_PAGINA, f.pagina * POR_PAGINA + POR_PAGINA - 1)
  if (f.status !== 'todos') q = q.eq('ativo', f.status === 'ativos')
  if (f.categoriaId) q = q.eq('categoria_id', f.categoriaId)
  // Remove caracteres que têm significado especial na sintaxe do filtro.
  const termo = f.busca.replace(/[,()%*\\]/g, ' ').trim()
  if (termo) q = q.or(`nome.ilike.%${termo}%,marca.ilike.%${termo}%,codigo_barras.ilike.%${termo}%`)
  const { data, error, count } = await q
  if (error) throw new Error(mensagemErro(error))
  return { produtos: data as Produto[], total: count ?? 0 }
}

/** Procura um produto pelo código de barras (para avisar de duplicidade). */
export async function buscarPorCodigo(codigo: string): Promise<{ id: string; nome: string } | null> {
  const { data, error } = await db().from('produtos').select('id, nome').eq('codigo_barras', codigo).maybeSingle()
  if (error) throw new Error(mensagemErro(error))
  return data
}

export async function criarProduto(empresaId: string, userId: string, dados: DadosProduto): Promise<void> {
  const { error } = await db().from('produtos').insert({ ...dados, empresa_id: empresaId, criado_por: userId })
  if (error) throw new Error(mensagemErro(error))
}

export async function atualizarProduto(id: string, dados: Partial<DadosProduto>): Promise<void> {
  const { data, error } = await db().from('produtos').update(dados).eq('id', id).select('id')
  if (error) throw new Error(mensagemErro(error))
  if (!data || data.length === 0) throw new Error('Você não tem permissão para alterar este produto.')
}

export async function salvarCategoria(empresaId: string, nome: string, id?: string): Promise<void> {
  const q = id
    ? db().from('categorias').update({ nome }).eq('id', id).select('id')
    : db().from('categorias').insert({ empresa_id: empresaId, nome }).select('id')
  const { data, error } = await q
  if (error) throw new Error(mensagemErro(error))
  if (!data || data.length === 0) throw new Error('Você não tem permissão para esta operação.')
}

export async function alterarStatusCategoria(id: string, ativa: boolean): Promise<void> {
  const { data, error } = await db().from('categorias').update({ ativa }).eq('id', id).select('id')
  if (error) throw new Error(mensagemErro(error))
  if (!data || data.length === 0) throw new Error('Você não tem permissão para esta operação.')
}

// ---- Imagens (bucket privado "imagens", pasta <empresa_id>/produtos/) ----

export async function enviarImagem(empresaId: string, blob: Blob): Promise<string> {
  const ext = blob.type === 'image/png' ? 'png' : blob.type === 'image/jpeg' ? 'jpg' : 'webp'
  const path = `${empresaId}/produtos/${crypto.randomUUID()}.${ext}`
  const { error } = await db().storage.from('imagens').upload(path, blob, { contentType: blob.type, upsert: false })
  if (error) throw new Error('Não foi possível enviar a imagem. Tente uma foto menor.')
  return path
}

export async function removerImagem(path: string): Promise<void> {
  await db().storage.from('imagens').remove([path])
}

export async function urlsDasImagens(paths: string[]): Promise<Record<string, string>> {
  if (paths.length === 0) return {}
  const { data } = await db().storage.from('imagens').createSignedUrls(paths, 3600)
  const mapa: Record<string, string> = {}
  for (const item of data ?? []) if (item.path && item.signedUrl) mapa[item.path] = item.signedUrl
  return mapa
}
