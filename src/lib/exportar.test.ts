import { describe, expect, it } from 'vitest'
import { gerarCSV } from './exportar'

const cols = [
  { titulo: 'Nome', valor: (l: { n: string; q: number | null }) => l.n },
  { titulo: 'Qtd', valor: (l: { n: string; q: number | null }) => l.q },
]

describe('gerarCSV', () => {
  it('usa ponto e vírgula, vírgula decimal e BOM', () => {
    const csv = gerarCSV(cols, [{ n: 'Leite', q: 1.5 }])
    expect(csv.startsWith('\uFEFF')).toBe(true)
    expect(csv.split('\r\n')).toEqual(['\uFEFFNome;Qtd', 'Leite;1,5'])
  })

  it('protege textos que parecem fórmula', () => {
    const csv = gerarCSV(cols, [{ n: '=HYPERLINK("http://x")', q: 1 }, { n: '+cmd', q: 1 }, { n: '@soma', q: 1 }, { n: '-1+1', q: 1 }])
    const linhas = csv.split('\r\n').slice(1)
    for (const l of linhas) expect(l.startsWith("'") || l.startsWith('"\'')).toBe(true)
  })

  it('mantém números negativos como números', () => {
    expect(gerarCSV(cols, [{ n: 'A', q: -2 }]).split('\r\n')[1]).toBe('A;-2')
  })

  it('coloca entre aspas textos com ; aspas ou quebra de linha', () => {
    const csv = gerarCSV(cols, [{ n: 'a;b', q: null }, { n: 'diz "oi"', q: 0 }, { n: 'x\ny', q: 0 }])
    const dados = csv.slice(csv.indexOf('\r\n') + 2)
    expect(dados).toBe('"a;b";\r\n"diz ""oi""";0\r\n"x\ny";0')
  })

  it('deixa vazio o que não tem valor', () => {
    expect(gerarCSV(cols, [{ n: 'A', q: null }]).split('\r\n')[1]).toBe('A;')
  })
})
