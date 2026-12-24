/** Encontra datas de validade num texto lido de uma embalagem (OCR). Funções puras, sem rede. */

export interface DataCandidata {
  /** "AAAA-MM-DD". Quando só há mês/ano na embalagem, vale o ÚLTIMO dia do mês. */
  iso: string
  /** Como apareceu na embalagem. */
  texto: string
  /** Só mês e ano (ex.: "VAL 12/26"). */
  soMesAno: boolean
  /** Veio logo depois de "VAL", "VENC"... (mais provável de ser a validade). */
  comPalavraChave: boolean
  /** Quantas leituras diferentes da foto chegaram a esta mesma data (mais vezes = mais confiável). */
  votos: number
}

const MESES: Record<string, number> = {
  JAN: 1, FEV: 2, FEB: 2, MAR: 3, ABR: 4, APR: 4, MAI: 5, MAY: 5, JUN: 6, JUL: 7, AGO: 8, AUG: 8,
  SET: 9, SEP: 9, OUT: 10, OCT: 10, NOV: 11, DEZ: 12, DEC: 12,
}
const NOMES_MES = Object.keys(MESES).join('|')
const SEP = String.raw`[\/.\-\s]`

const pad = (n: number) => String(n).padStart(2, '0')
const diasNoMes = (ano: number, mes: number) => new Date(ano, mes, 0).getDate()

function ano4(a: string): number {
  return a.length === 2 ? 2000 + Number(a) : Number(a)
}

/** Troca confusões comuns do OCR (O→0, I/l→1, S→5, B→8) só entre dígitos/separadores. */
const LETRA_PARA_DIGITO: Record<string, string> = { O: '0', Q: '0', D: '0', I: '1', L: '1', '|': '1', Z: '2', S: '5', B: '8', ':': '/' }

function corrigirLeitura(t: string): string {
  return t
    .toUpperCase()
    // Logo depois de "VAL" (ou "VAI", "VA1", "VENC"...) só pode vir data: aí letras viram números (Z4/l2/2O26 → 24/12/2026).
    .replace(/(?<![A-Z])([VYMNW][A4][LI1|]|[A4]L|VENC|VTO)[A-Z]{0,6}[.:\s]*([0-9OQDILZSB|\/.\-:\s]{6,16})/g, (_m, _k, resto: string) =>
      'VAL ' + resto.replace(/[OQDILZSB|:]/g, (c) => LETRA_PARA_DIGITO[c]).trim() + ' ')
    .replace(/[|]/g, '1')
    .replace(/(?<=\d[\/.\-\s]?)O(?=[\/.\-\s]?\d)/g, '0')
    .replace(/(?<=\d)[IL](?=\d)/g, '1')
    .replace(/[ \t]+/g, ' ')
}

export function extrairDatas(textoBruto: string, hoje: Date = new Date()): DataCandidata[] {
  const t = corrigirLeitura(textoBruto)
  const anoMin = hoje.getFullYear() - 1
  const anoMax = hoje.getFullYear() + 10
  const achadas: Array<DataCandidata & { pos: number }> = []
  const usado: Array<[number, number]> = []
  const sobrepoe = (a: number, b: number) => usado.some(([x, y]) => a < y && b > x)

  function registrar(m: RegExpExecArray, ano: number, mes: number, dia: number | null) {
    if (mes < 1 || mes > 12 || ano < anoMin || ano > anoMax) return
    const ultimo = diasNoMes(ano, mes)
    if (dia !== null && (dia < 1 || dia > ultimo)) return
    const inicio = m.index
    const fim = m.index + m[0].length
    if (sobrepoe(inicio, fim)) return
    usado.push([inicio, fim])
    const antes = t.slice(Math.max(0, inicio - 16), inicio)
    achadas.push({
      iso: `${ano}-${pad(mes)}-${pad(dia ?? ultimo)}`,
      texto: m[0].trim(),
      soMesAno: dia === null,
      votos: 1,
      comPalavraChave: /(VAL|VALID|VENC|VTO|CONSUM|BEST|EXP|USE BY)[A-Z.:\s]*$/.test(antes),
      pos: inicio,
    })
  }

  // 1) dd/mm/aaaa, dd.mm.aa, dd-mm-aaaa, "06 09 27"
  for (const m of t.matchAll(new RegExp(String.raw`(?<!\d)(\d{1,2})${SEP}(\d{1,2})${SEP}(\d{4}|\d{2})(?!\d)`, 'g'))) {
    registrar(m as RegExpExecArray, ano4(m[3]), Number(m[2]), Number(m[1]))
  }
  // 2) ddmmaaaa colado (8 dígitos)
  for (const m of t.matchAll(/(?<!\d)(\d{2})(\d{2})(20\d{2})(?!\d)/g)) {
    registrar(m as RegExpExecArray, Number(m[3]), Number(m[2]), Number(m[1]))
  }
  // 3) 10 JUN 26, 10/JUN/2026
  for (const m of t.matchAll(new RegExp(String.raw`(?<!\d)(\d{1,2})${SEP}?(${NOMES_MES})[A-Z]*${SEP}?(\d{4}|\d{2})(?!\d)`, 'g'))) {
    registrar(m as RegExpExecArray, ano4(m[3]), MESES[m[2]], Number(m[1]))
  }
  // 4) JUN/26, JUN 2026
  for (const m of t.matchAll(new RegExp(String.raw`(?<![A-Z])(${NOMES_MES})[A-Z]*${SEP}?(\d{4}|\d{2})(?!\d)`, 'g'))) {
    registrar(m as RegExpExecArray, ano4(m[2]), MESES[m[1]], null)
  }
  // 5) 12/26 ou 12/2026 (só mês e ano)
  for (const m of t.matchAll(new RegExp(String.raw`(?<!\d)(\d{1,2})${SEP}(\d{4}|\d{2})(?!\d)`, 'g'))) {
    registrar(m as RegExpExecArray, ano4(m[2]), Number(m[1]), null)
  }

  // 6) VAL 241226 (sem separadores, só depois da palavra VAL). Se vier 1 ou 2 dígitos a mais (sujeira da leitura), vale os 6 primeiros.
  for (const m of t.matchAll(/VAL (\d{2})(\d{2})(\d{2})\d{0,2}(?!\d)/g)) {
    const ini = m.index + 4
    const fake = Object.assign([m[0].slice(4), ...m.slice(1)], { index: ini, input: t }) as unknown as RegExpExecArray
    registrar(fake, ano4(m[3]), Number(m[2]), Number(m[1]))
  }

  // 7) 230227 solto (6 dígitos, dia-mês-ano sem separadores, sem a palavra VAL). Só vale como sugestão: a pessoa confere.
  for (const m of t.matchAll(/(?<![\d\/.\-])(\d{2})(\d{2})(\d{2})(?!\d)/g)) {
    registrar(m as RegExpExecArray, ano4(m[3]), Number(m[2]), Number(m[1]))
  }

  const unicas = new Map<string, DataCandidata & { pos: number }>()
  for (const a of achadas) {
    const ja = unicas.get(a.iso)
    if (!ja) unicas.set(a.iso, a)
    else unicas.set(a.iso, { ...(a.comPalavraChave && !ja.comPalavraChave ? a : ja), votos: ja.votos + 1 })
  }
  // Palavra-chave primeiro; depois a mais tardia (fabricação costuma vir antes da validade).
  return [...unicas.values()]
    .sort((a, b) => Number(b.comPalavraChave) - Number(a.comPalavraChave) || b.votos - a.votos || b.iso.localeCompare(a.iso))
    .map(({ pos: _pos, ...resto }) => resto)
}
