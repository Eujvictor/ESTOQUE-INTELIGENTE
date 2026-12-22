import { describe, expect, it } from 'vitest'
import { somarDias } from '../features/relatorios/api'
import { isoParaLocal, localParaISO } from '../features/tarefas/api'

describe('somarDias', () => {
  it('soma e subtrai dias sem erro de fuso', () => {
    expect(somarDias('2026-03-31', 1)).toBe('2026-04-01')
    expect(somarDias('2026-03-01', -1)).toBe('2026-02-28')
    expect(somarDias('2028-02-28', 1)).toBe('2028-02-29')
    expect(somarDias('2026-12-31', 1)).toBe('2027-01-01')
  })

  it('o período padrão de 30 dias tem 29 dias de diferença', () => {
    expect(somarDias('2026-06-30', -29)).toBe('2026-06-01')
  })
})

describe('prazo de tarefa (hora local <-> ISO)', () => {
  it('vai e volta sem mudar a hora digitada, em qualquer fuso', () => {
    for (const v of ['2026-07-01T08:30', '2026-12-31T23:59', '2027-01-01T00:00']) {
      const iso = localParaISO(v)
      expect(iso).not.toBeNull()
      expect(isoParaLocal(iso)).toBe(v)
    }
  })

  it('trata vazio e inválido', () => {
    expect(localParaISO('')).toBeNull()
    expect(localParaISO('lixo')).toBeNull()
    expect(isoParaLocal(null)).toBe('')
  })
})
