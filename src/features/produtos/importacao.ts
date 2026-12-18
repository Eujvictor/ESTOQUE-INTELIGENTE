import { REGEX_CODIGO } from './validacao'

/** Campos que podem ser importados de uma planilha. */
export type Campo =
  | 'nome' | 'marca' | 'codigo_barras' | 'categoria' | 'unidade'
  | 'estoque_minimo' | 'estoque_maximo' | 'descricao'

export const CAMPOS: Array<{ campo: Campo; rotulo: string; obrigatorio?: boolean }> = [
  { campo: 'nome', rotulo: 'Nome do produto', obrigatorio: true },
  { campo: 'codigo_barras', rotulo: 'Código de barras' },
  { campo: 'marca', rotulo: 'Marca' },
  { campo: 'categoria', rotulo: 'Categoria' },
  { campo: 'unidade', rotulo: 'Unidade de medida' },
  { campo: 'estoque_minimo', rotulo: 'Estoque mínimo' },
  { campo: 'estoque_maximo', rotulo: 'Estoque máximo' },
  { campo: 'descricao', rotulo: 'Descrição' },
]

/** Nomes de coluna reconhecidos automaticamente (já normalizados). */
const SINONIMOS: Record<Campo, string[]> = {
  nome: ['nome', 'produto', 'nome do produto', 'descricao do produto', 'item'],
  codigo_barras: ['codigo de barras', 'codigo barras', 'cod barras', 'ean', 'gtin', 'codigo', 'barras', 'ean13'],
  marca: ['marca', 'fabricante'],
  categoria: ['categoria', 'grupo', 'departamento', 'secao'],
  unidade: ['unidade', 'unidade de medida', 'un', 'und', 'medida'],
  estoque_minimo: ['estoque minimo', 'minimo', 'est minimo', 'estoque min'],
  estoque_maximo: ['estoque maximo', 'maximo', 'est maximo', 'estoque max'],
  descricao: ['descricao', 'observacao', 'observacoes', 'detalhes'],
}

/** Minúsculas, sem acentos, só letras/números separados por espaço. */
export function normalizar(texto: string): string {
  return texto
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
}

/** Para cada campo, o índice da coluna da planilha (ou -1 se não achou). */
export function detectarColunas(cabecalhos: string[]): Record<Campo, number> {
  const norm = cabecalhos.map(normalizar)
  const usados = new Set<number>()
  const resultado = {} as Record<Campo, number>
  // Procura os nomes mais específicos primeiro (ex.: "nome" antes de "descricao").
  for (const { campo } of CAMPOS) {
    let achado = -1
    for (const s of SINONIMOS[campo]) {
      const i = norm.findIndex((c, idx) => c === s && !usados.has(idx))
      if (i >= 0) { achado = i; break }
    }
    if (achado >= 0) usados.add(achado)
    resultado[campo] = achado
  }
  return resultado
}

/** Lê números no formato brasileiro ("10,5", "1.234,5") ou internacional ("10.5"). Vazio => null. */
export function lerNumero(texto: string): number | null {
  const t = texto.trim().replace(/\s/g, '')
  if (t === '') return null
  let s = t
  if (s.includes(',') && s.includes('.')) {
    s = s.lastIndexOf(',') > s.lastIndexOf('.') ? s.replace(/\./g, '').replace(',', '.') : s.replace(/,/g, '')
  } else if (s.includes(',')) {
    s = s.replace(',', '.')
  } else if (/^\d{1,3}(\.\d{3})+$/.test(s)) {
    s = s.replace(/\./g, '')
  }
  if (!/^\d+(\.\d+)?$/.test(s)) return Number.NaN
  return Number(s)
}

export interface ContextoImportacao {
  categorias: Array<{ id: string; nome: string; ativa: boolean }>
  unidades: Array<{ id: string; sigla: string; nome: string }>
  /** Códigos de barras que já existem no cadastro da empresa. */
  codigosExistentes: Set<string>
}

export interface ProdutoImportado {
  nome: string
  marca: string | null
  codigo_barras: string | null
  /** Nome da categoria (a ser localizada ou criada). */
  categoria: string | null
  unidade_id: string | null
  descricao: string | null
  estoque_minimo: number
  estoque_maximo: number | null
}

export interface LinhaImportacao {
  /** Número da linha na planilha (a linha 1 é o cabeçalho). */
  linha: number
  produto: ProdutoImportado
  erros: string[]
  avisos: string[]
}

export const MAX_LINHAS = 2000

function valor(linha: string[], indice: number): string {
  return indice >= 0 ? (linha[indice] ?? '').trim() : ''
}

/** Limpa o código vindo de planilhas: tira espaços e o ".0" que o Excel costuma acrescentar. */
function limparCodigo(bruto: string): string {
  return bruto.replace(/\s/g, '').replace(/\.0+$/, '')
}

export function validarLinhas(
  dados: string[][],
  mapa: Record<Campo, number>,
  ctx: ContextoImportacao,
): LinhaImportacao[] {
  const visto = new Map<string, number>()
  const unidadePadrao = ctx.unidades.find((u) => u.sigla === 'UN')?.id ?? null
  const resultado: LinhaImportacao[] = []

  dados.forEach((cels, i) => {
    if (cels.every((c) => (c ?? '').toString().trim() === '')) return
    const linha = i + 2
    const erros: string[] = []
    const avisos: string[] = []

    const nome = valor(cels, mapa.nome)
    if (!nome) erros.push('Nome do produto em branco.')
    else if (nome.length > 160) erros.push('Nome com mais de 160 caracteres.')

    let codigo: string | null = limparCodigo(valor(cels, mapa.codigo_barras)) || null
    if (codigo) {
      if (/e[+-]\d+$/i.test(codigo)) {
        erros.push('Código em notação científica. No Excel, formate a coluna como Texto e digite de novo.')
        codigo = null
      } else if (!REGEX_CODIGO.test(codigo)) {
        erros.push('Código de barras inválido (use 4 a 32 letras, números ou hífen).')
      } else if (ctx.codigosExistentes.has(codigo)) {
        erros.push('Código já cadastrado no sistema.')
      } else if (visto.has(codigo)) {
        erros.push(`Código repetido na planilha (primeira vez na linha ${visto.get(codigo)}).`)
      } else {
        visto.set(codigo, linha)
      }
    }

    const marca = valor(cels, mapa.marca)
    if (marca.length > 80) erros.push('Marca com mais de 80 caracteres.')
    const descricao = valor(cels, mapa.descricao)
    if (descricao.length > 1000) erros.push('Descrição com mais de 1000 caracteres.')

    const minimo = lerNumero(valor(cels, mapa.estoque_minimo))
    const maximo = lerNumero(valor(cels, mapa.estoque_maximo))
    if (Number.isNaN(minimo) || (minimo !== null && minimo < 0)) erros.push('Estoque mínimo inválido.')
    if (Number.isNaN(maximo) || (maximo !== null && maximo < 0)) erros.push('Estoque máximo inválido.')
    if (minimo !== null && maximo !== null && !Number.isNaN(minimo) && !Number.isNaN(maximo) && maximo < minimo)
      erros.push('Estoque máximo menor que o mínimo.')

    let unidadeId = unidadePadrao
    const unidadeTexto = valor(cels, mapa.unidade)
    if (unidadeTexto) {
      const n = normalizar(unidadeTexto)
      const achada = ctx.unidades.find((u) => normalizar(u.sigla) === n || normalizar(u.nome) === n)
      if (achada) unidadeId = achada.id
      else avisos.push(`Unidade "${unidadeTexto}" não existe; será usada a unidade padrão.`)
    }

    const categoriaTexto = valor(cels, mapa.categoria)
    if (categoriaTexto.length > 80) erros.push('Categoria com mais de 80 caracteres.')
    else if (categoriaTexto) {
      const existente = ctx.categorias.find((c) => normalizar(c.nome) === normalizar(categoriaTexto))
      if (!existente) avisos.push(`Categoria "${categoriaTexto}" será criada.`)
      else if (!existente.ativa) avisos.push(`Categoria "${existente.nome}" está inativa.`)
    }

    resultado.push({
      linha,
      erros,
      avisos,
      produto: {
        nome,
        marca: marca || null,
        codigo_barras: codigo,
        categoria: categoriaTexto || null,
        unidade_id: unidadeId,
        descricao: descricao || null,
        estoque_minimo: minimo !== null && !Number.isNaN(minimo) ? minimo : 0,
        estoque_maximo: maximo !== null && !Number.isNaN(maximo) ? maximo : null,
      },
    })
  })
  return resultado
}

/** Planilha-modelo (somente cabeçalhos) para o usuário preencher. */
export function modeloCsv(): string {
  const cabecalho = CAMPOS.map((c) => c.rotulo).join(';')
  return `\uFEFF${cabecalho}\r\n`
}
