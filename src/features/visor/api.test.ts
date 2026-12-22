import { describe, expect, it } from 'vitest'
import { acharPorCodigo, contarAtencao, situacaoDoItem } from './api'
import type { ItemVisor, SecaoVisor } from './api'

const item = (dias: number | null, codigo: string | null = null): ItemVisor => ({
  id: String(Math.random()), nome: 'X', codigo_barras: codigo,
  validades: dias === null ? [] : [{ id: 'v', data_validade: '2027-01-01', dias_para_vencer: dias }],
})

describe('visor', () => {
  const a = [7, 15, 30, 60]
  it('classifica pela validade mais próxima e pelos prazos de alerta', () => {
    expect(situacaoDoItem(item(-1), a)).toBe('vencido')
    expect(situacaoDoItem(item(0), a)).toBe('critico')
    expect(situacaoDoItem(item(7), a)).toBe('critico')
    expect(situacaoDoItem(item(8), a)).toBe('atencao')
    expect(situacaoDoItem(item(60), a)).toBe('atencao')
    expect(situacaoDoItem(item(61), a)).toBe('ok')
    expect(situacaoDoItem(item(null), a)).toBe('sem_validade')
  })
  it('acha o item pelo código de barras', () => {
    const secoes: SecaoVisor[] = [{ id: 's', nome: 'Cervejas', itens: [item(10, '789123'), item(null, '555555')] }]
    expect(acharPorCodigo(secoes, ' 789123 ')?.secao.nome).toBe('Cervejas')
    expect(acharPorCodigo(secoes, '000')).toBeNull()
    expect(acharPorCodigo(secoes, '')).toBeNull()
  })
  it('conta os itens que precisam de atenção na seção', () => {
    const s: SecaoVisor = { id: 's', nome: 'X', itens: [item(-3), item(5), item(40), item(null)] }
    expect(contarAtencao(s, a)).toBe(2)
  })
})
