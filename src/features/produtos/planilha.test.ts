import { describe, expect, it } from 'vitest'
import { detectarColunas, validarLinhas } from './importacao'
import { lerPlanilha } from './planilha'

const arquivo = (conteudo: BlobPart, nome: string) => new File([conteudo], nome)

/** Codifica texto em Windows-1252 (como o Excel do Windows salva CSV), só para os acentos usados aqui. */
function win1252(texto: string): BlobPart {
  const mapa: Record<string, number> = { 'ã': 0xe3, 'á': 0xe1, 'é': 0xe9, 'í': 0xed, 'ç': 0xe7, 'ú': 0xfa, 'ó': 0xf3, 'Í': 0xcd, 'õ': 0xf5 }
  return Uint8Array.from([...texto].map((c) => mapa[c] ?? c.charCodeAt(0))) as BlobPart
}

describe('lerPlanilha (CSV)', () => {
  it('lê CSV com ponto e vírgula, BOM e UTF-8', async () => {
    const csv = '\uFEFFNome;Código de Barras;Estoque Mínimo\r\nLeite Integral;7891234567895;10,5\r\n'
    const dados = await lerPlanilha(arquivo(csv, 'a.csv'))
    expect(dados).toEqual([['Nome', 'Código de Barras', 'Estoque Mínimo'], ['Leite Integral', '7891234567895', '10,5']])
  })

  it('lê CSV em Windows-1252 sem estragar os acentos', async () => {
    const bytes = win1252('Nome;Descrição\r\nFeijão Carioca;Pacote 1kg\r\n')
    const dados = await lerPlanilha(arquivo(bytes, 'b.csv'))
    expect(dados[0]).toEqual(['Nome', 'Descrição'])
    expect(dados[1][0]).toBe('Feijão Carioca')
  })

  it('lê CSV com vírgula e ignora linhas em branco', async () => {
    const dados = await lerPlanilha(arquivo('nome,marca\nArroz,Tio João\n\n,\nFeijão,Camil\n', 'c.csv'))
    expect(dados).toHaveLength(3)
  })

  it('fluxo completo: CSV do Excel -> colunas detectadas -> linhas validadas', async () => {
    const csv = 'Produto;EAN;Grupo;Mínimo\r\nSuco de Uva;7891000100103;Bebidas;5,5\r\nSuco repetido;7891000100103;Bebidas;2\r\n;;;\r\nPão;abc;Padaria;1\r\n'
    const dados = await lerPlanilha(arquivo(csv, 'd.csv'))
    const mapa = detectarColunas(dados[0])
    const r = validarLinhas(dados.slice(1), mapa, { categorias: [{ id: 'c', nome: 'Bebidas', ativa: true }], unidades: [], codigosExistentes: new Set() })
    expect(r).toHaveLength(3)
    expect(r[0].erros).toEqual([])
    expect(r[0].produto.estoque_minimo).toBe(5.5)
    expect(r[1].erros[0]).toMatch(/repetido/)
    expect(r[2].erros[0]).toMatch(/inválido/)
    expect(r[2].avisos[0]).toMatch(/Padaria/)
  })

  it('recusa formatos não aceitos e arquivos vazios', async () => {
    await expect(lerPlanilha(arquivo('x', 'a.xls'))).rejects.toThrow(/\.xlsx ou \.csv/)
    await expect(lerPlanilha(arquivo('x', 'a.pdf'))).rejects.toThrow(/Formato não aceito/)
    await expect(lerPlanilha(arquivo('nome\n', 'a.csv'))).rejects.toThrow(/vazia/)
  })

  it('recusa planilha com mais de 2000 produtos', async () => {
    const corpo = Array.from({ length: 2001 }, (_, i) => `P${i}`).join('\n')
    await expect(lerPlanilha(arquivo(`nome\n${corpo}`, 'e.csv'))).rejects.toThrow(/2000/)
  })
})
