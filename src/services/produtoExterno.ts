/**
 * Busca dados de um produto em base externa pelo código de barras.
 * Fonte atual: Open Food Facts (gratuita e colaborativa — cobre principalmente alimentos e bebidas,
 * e os dados podem estar incompletos ou errados; por isso o usuário sempre confirma antes de salvar).
 * Só o código de barras é enviado. Outras fontes podem ser acrescentadas implementando a mesma função.
 */
export interface ProdutoExterno {
  nome: string
  marca: string | null
  descricao: string | null
  fonte: string
}

interface RespostaOFF {
  status?: number
  product?: {
    product_name?: string
    product_name_pt?: string
    generic_name?: string
    brands?: string
    quantity?: string
  }
}

const limite = (t: string, max: number) => t.trim().slice(0, max)

export async function buscarProdutoExterno(codigo: string): Promise<ProdutoExterno | null> {
  const controle = new AbortController()
  const timer = window.setTimeout(() => controle.abort(), 8000)
  try {
    const url = `https://world.openfoodfacts.org/api/v2/product/${encodeURIComponent(codigo)}.json?fields=product_name,product_name_pt,generic_name,brands,quantity`
    const resposta = await fetch(url, { signal: controle.signal })
    if (resposta.status === 404) return null
    if (!resposta.ok) throw new Error(`HTTP ${resposta.status}`)
    const json = (await resposta.json()) as RespostaOFF
    const p = json.product
    if (json.status !== 1 || !p) return null

    const nome = (p.product_name_pt || p.product_name || p.generic_name || '').trim()
    if (!nome) return null
    const marca = (p.brands ?? '').split(',')[0]?.trim() || null
    const partes = [
      p.generic_name && p.generic_name.trim() !== nome ? p.generic_name.trim() : '',
      p.quantity ? `Conteúdo: ${p.quantity.trim()}` : '',
    ].filter(Boolean)

    return {
      nome: limite(nome, 160),
      marca: marca ? limite(marca, 80) : null,
      descricao: partes.length ? limite(partes.join(' · '), 1000) : null,
      fonte: 'Open Food Facts',
    }
  } catch {
    throw new Error('Não foi possível consultar a base de produtos agora. Preencha manualmente ou tente de novo.')
  } finally {
    window.clearTimeout(timer)
  }
}
