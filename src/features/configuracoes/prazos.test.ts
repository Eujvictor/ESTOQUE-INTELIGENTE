import { describe, expect, it } from 'vitest'
import { lerPrazos } from './prazos'

describe('lerPrazos', () => {
  it('aceita vírgula, ponto e vírgula e espaços, ordena e remove repetidos', () => {
    expect(lerPrazos('30, 7;15 60 7')).toEqual({ dias: [7, 15, 30, 60] })
  })
  it('recusa vazio, texto, decimais, zero e valores enormes', () => {
    for (const ruim of ['', '  ', 'abc', '7, x', '1.5', '0', '-3', '99999']) expect(lerPrazos(ruim)).toHaveProperty('erro')
  })
  it('recusa mais de 8 prazos', () => {
    expect(lerPrazos('1 2 3 4 5 6 7 8 9')).toHaveProperty('erro')
    expect(lerPrazos('1 2 3 4 5 6 7 8')).toEqual({ dias: [1, 2, 3, 4, 5, 6, 7, 8] })
  })
})
