import { describe, expect, it } from 'vitest'
import { extrairDatas } from './dataValidade'

const hoje = new Date(2026, 11, 22)
const isos = (t: string) => extrairDatas(t, hoje).map((d) => d.iso)

describe('extrairDatas', () => {
  it('lê a data gravada em relevo na garrafa (VAL 230227, sem barras), mesmo com o V falhando', () => {
    expect(isos('GOS VAL 230227')).toEqual(['2027-02-23'])
    expect(isos('/ 1  AL 230227 1 I 831228 0 IETS')).toEqual(['2027-02-23'])
    expect(isos('YAL 230227')).toEqual(['2027-02-23'])
    expect(extrairDatas('TOTAL 230227', hoje)[0].comPalavraChave).toBe(false)
    expect(isos('OS VAL 230970 A 230227 A 230227')).toEqual(['2027-02-23'])
    expect(extrairDatas('A 230227 B 230227 C 250227', hoje).map((d) => [d.iso, d.votos])).toEqual([['2027-02-23', 2], ['2027-02-25', 1]])
    expect(isos('I AL 2302271 E')).toEqual(['2027-02-23'])
    expect(isos('X AL 2302274')).toEqual(['2027-02-23'])
  })
  it('lê "VAL 24/12/2026" mesmo com erros comuns da leitura de garrafa transparente', () => {
    expect(isos('VAL 24/12/2026')).toEqual(['2026-12-24'])
    expect(isos('VAL24/12/2026')).toEqual(['2026-12-24'])
    expect(isos('VAL: 24 12 2026')).toEqual(['2026-12-24'])
    expect(isos('VAI Z4/l2/2O26')).toEqual(['2026-12-24'])
    expect(isos('VAL 24:12:2026')).toEqual(['2026-12-24'])
    expect(isos('VAL 241226')).toEqual(['2026-12-24'])
    expect(extrairDatas('LOTE L123 VAL 24/12/2026 22:10', hoje)[0].comPalavraChave).toBe(true)
  })
  it('lê formatos comuns de latas e garrafas', () => {
    expect(isos('06/09/27')).toEqual(['2027-09-06'])
    expect(isos('VAL 15.04.2027')).toEqual(['2027-04-15'])
    expect(isos('VENC: 24-05-27')).toEqual(['2027-05-24'])
    expect(isos('10 JUN 26')).toEqual(['2026-06-10'])
    expect(isos('27/DEZ/26')).toEqual(['2026-12-27'])
    expect(isos('06 09 27')).toEqual(['2027-09-06'])
    expect(isos('06092027')).toEqual(['2027-09-06'])
  })
  it('mês e ano valem o último dia do mês', () => {
    const [d] = extrairDatas('VAL 02/27', hoje)
    expect(d.iso).toBe('2027-02-28')
    expect(d.soMesAno).toBe(true)
    expect(isos('JUN/27')).toEqual(['2027-06-30'])
    expect(isos('VAL 12/2028')).toEqual(['2028-12-31'])
  })
  it('não confunde dia/mês com mês/ano nem aceita datas impossíveis', () => {
    expect(isos('06/09/27')).not.toContain('2027-09-30')
    expect(isos('31/02/27')).toEqual([])
    expect(isos('45/13/27')).toEqual([])
    expect(isos('06/09')).toEqual([])
  })
  it('ignora números de lote e anos fora do razoável', () => {
    expect(isos('L2312 B7')).toEqual([])
    expect(isos('LOTE 123456')).toEqual([])
    expect(isos('01/01/1999')).toEqual([])
    expect(isos('01/01/2099')).toEqual([])
  })
  it('corrige confusões do leitor (O por 0)', () => {
    expect(isos('O6/O9/27')).toEqual(['2027-09-06'])
  })
  it('com fabricação e validade, a que vem depois de VAL aparece primeiro', () => {
    const r = extrairDatas('FAB 06/09/26 VAL 06/09/27', hoje)
    expect(r.map((d) => d.iso)).toEqual(['2027-09-06', '2026-09-06'])
    expect(r[0].comPalavraChave).toBe(true)
  })
  it('sem palavra-chave, a mais tardia vem primeiro', () => {
    expect(isos('06/03/26 06/03/27')).toEqual(['2027-03-06', '2026-03-06'])
  })
  it('não repete datas', () => {
    expect(isos('06/09/27 06/09/2027')).toEqual(['2027-09-06'])
  })
})
