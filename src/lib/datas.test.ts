import { describe, expect, it } from 'vitest'
import { formatarData, hojeISO, textoPrazo } from './datas'

describe('datas', () => {
  it('formata AAAA-MM-DD como DD/MM/AAAA sem mudar o dia por causa do fuso', () => {
    expect(formatarData('2027-01-10')).toBe('10/01/2027')
    expect(formatarData('2027-03-01T00:00:00+00:00')).toBe('01/03/2027')
    expect(formatarData(null)).toBe('—')
  })
  it('hojeISO tem o formato do banco', () => {
    expect(hojeISO()).toMatch(/^\d{4}-\d{2}-\d{2}$/)
  })
  it('descreve o prazo em português', () => {
    expect(textoPrazo(null)).toBe('Sem validade')
    expect(textoPrazo(-1)).toBe('Vencido há 1 dia')
    expect(textoPrazo(-5)).toBe('Vencido há 5 dias')
    expect(textoPrazo(0)).toBe('Vence hoje')
    expect(textoPrazo(1)).toBe('Vence amanhã')
    expect(textoPrazo(12)).toBe('Vence em 12 dias')
  })
})
