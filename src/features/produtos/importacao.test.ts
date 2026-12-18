import { describe, expect, it } from 'vitest'
import { detectarColunas, lerNumero, normalizar, validarLinhas } from './importacao'
import type { ContextoImportacao } from './importacao'

const ctx: ContextoImportacao = {
  categorias: [{ id: 'c1', nome: 'Bebidas', ativa: true }, { id: 'c2', nome: 'Antigos', ativa: false }],
  unidades: [{ id: 'u1', sigla: 'UN', nome: 'Unidade' }, { id: 'u2', sigla: 'KG', nome: 'Quilograma' }],
  codigosExistentes: new Set(['7891000100103']),
}
const mapa = detectarColunas(['Nome', 'Código de Barras', 'Marca', 'Categoria', 'Unidade', 'Estoque Mínimo', 'Estoque Máximo', 'Descrição'])

describe('normalizar', () => {
  it('remove acentos, caixa e símbolos', () => {
    expect(normalizar('  Código  de-Barras! ')).toBe('codigo de barras')
  })
})

describe('lerNumero', () => {
  it.each([
    ['10', 10], ['10,5', 10.5], ['10.5', 10.5], ['1.234,5', 1234.5], ['1,234.5', 1234.5],
    ['1.234', 1234], [' 7 ', 7], ['0', 0],
  ])('lê %s', (entrada, esperado) => expect(lerNumero(entrada)).toBe(esperado))
  it('vazio vira null e lixo vira NaN', () => {
    expect(lerNumero('')).toBeNull()
    expect(lerNumero('abc')).toBeNaN()
    expect(lerNumero('-3')).toBeNaN()
  })
})

describe('detectarColunas', () => {
  it('reconhece cabeçalhos com acento, caixa e sinônimos', () => {
    const m = detectarColunas(['Produto', 'EAN', 'Fabricante', 'Grupo', 'UND', 'Mínimo', 'Máximo', 'Observação'])
    expect(m).toEqual({ nome: 0, codigo_barras: 1, marca: 2, categoria: 3, unidade: 4, estoque_minimo: 5, estoque_maximo: 6, descricao: 7 })
  })
  it('marca -1 o que não encontra', () => {
    expect(detectarColunas(['Nome']).marca).toBe(-1)
  })
  it('não usa a mesma coluna para dois campos', () => {
    const m = detectarColunas(['Descrição', 'Nome'])
    expect(m.nome).toBe(1)
    expect(m.descricao).toBe(0)
  })
})

describe('validarLinhas', () => {
  const l = (cels: string[]) => validarLinhas([cels], mapa, ctx)[0]

  it('aceita linha completa e válida', () => {
    const r = l(['Coca 2L', '7894900011517', 'Coca-Cola', 'Bebidas', 'UN', '10', '50', 'Refrigerante'])
    expect(r.erros).toEqual([])
    expect(r.produto).toMatchObject({ nome: 'Coca 2L', codigo_barras: '7894900011517', unidade_id: 'u1', estoque_minimo: 10, estoque_maximo: 50 })
  })
  it('só o nome é obrigatório; mínimo vira 0 e unidade padrão UN', () => {
    const r = l(['Arroz', '', '', '', '', '', '', ''])
    expect(r.erros).toEqual([])
    expect(r.produto).toMatchObject({ estoque_minimo: 0, estoque_maximo: null, unidade_id: 'u1', codigo_barras: null })
  })
  it('recusa nome em branco', () => expect(l(['', '7894900011517', '', '', '', '', '', '']).erros[0]).toMatch(/Nome/))
  it('recusa código inválido', () => expect(l(['X', 'abc', '', '', '', '', '', '']).erros[0]).toMatch(/inválido/))
  it('recusa código já cadastrado', () => expect(l(['X', '7891000100103', '', '', '', '', '', '']).erros[0]).toMatch(/já cadastrado/i))
  it('tira o ".0" que o Excel acrescenta', () => {
    const r = l(['X', '7894900011517.0', '', '', '', '', '', ''])
    expect(r.erros).toEqual([])
    expect(r.produto.codigo_barras).toBe('7894900011517')
  })
  it('recusa notação científica', () => expect(l(['X', '7,89E+12', '', '', '', '', '', '']).erros[0]).toMatch(/científica/))
  it('recusa máximo menor que mínimo e números inválidos', () => {
    expect(l(['X', '', '', '', '', '10', '5', '']).erros[0]).toMatch(/menor/)
    expect(l(['X', '', '', '', '', 'abc', '', '']).erros[0]).toMatch(/mínimo inválido/)
  })
  it('detecta código repetido dentro da planilha', () => {
    const r = validarLinhas(
      [['A', '1234567', '', '', '', '', '', ''], ['B', '1234567', '', '', '', '', '', '']], mapa, ctx)
    expect(r[0].erros).toEqual([])
    expect(r[1].erros[0]).toMatch(/linha 2/)
  })
  it('avisa (sem bloquear) sobre categoria nova, categoria inativa e unidade desconhecida', () => {
    const r = l(['X', '', '', 'Congelados', 'caixote', '', '', ''])
    expect(r.erros).toEqual([])
    expect(r.avisos).toHaveLength(2)
    expect(l(['X', '', '', 'antigos', '', '', '', '']).avisos[0]).toMatch(/inativa/)
  })
  it('reconhece unidade por sigla ou nome, ignorando caixa', () => {
    expect(l(['X', '', '', '', 'kg', '', '', '']).produto.unidade_id).toBe('u2')
    expect(l(['X', '', '', '', 'quilograma', '', '', '']).produto.unidade_id).toBe('u2')
  })
  it('ignora linhas totalmente vazias e numera pela planilha', () => {
    const r = validarLinhas([['', '', '', '', '', '', '', ''], ['Y', '', '', '', '', '', '', '']], mapa, ctx)
    expect(r).toHaveLength(1)
    expect(r[0].linha).toBe(3)
  })
})
