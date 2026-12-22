import { describe, expect, it } from 'vitest'
import { agruparPorSecao, situacaoDoItem } from './api'
import type { ItemVisor } from './api'

const base: ItemVisor = { produto_id: '1', nome: 'X', marca: null, codigo_barras: null, imagem_path: null, categoria: 'A', saldo: 5, lotes: 1, proxima_validade: '2027-01-01', dias_para_vencer: 100, validades: [] }

describe('visor', () => {
  it('classifica pela validade e pelos prazos de alerta', () => {
    const a = [7, 15, 30, 60]
    expect(situacaoDoItem({ ...base, dias_para_vencer: -1 }, a)).toBe('vencido')
    expect(situacaoDoItem({ ...base, dias_para_vencer: 0 }, a)).toBe('critico')
    expect(situacaoDoItem({ ...base, dias_para_vencer: 7 }, a)).toBe('critico')
    expect(situacaoDoItem({ ...base, dias_para_vencer: 8 }, a)).toBe('atencao')
    expect(situacaoDoItem({ ...base, dias_para_vencer: 60 }, a)).toBe('atencao')
    expect(situacaoDoItem({ ...base, dias_para_vencer: 61 }, a)).toBe('ok')
    expect(situacaoDoItem({ ...base, dias_para_vencer: null, proxima_validade: null }, a)).toBe('sem_validade')
    expect(situacaoDoItem({ ...base, saldo: 0 }, a)).toBe('sem_estoque')
  })
  it('agrupa por seção, com "Sem seção" por último', () => {
    const s = agruparPorSecao([{ ...base, categoria: 'Sem seção' }, { ...base, categoria: 'Sucos' }, { ...base, categoria: 'Cervejas' }, { ...base, categoria: 'Sucos' }])
    expect(s.map((x) => x.nome)).toEqual(['Cervejas', 'Sucos', 'Sem seção'])
    expect(s[1].itens).toHaveLength(2)
  })
})
