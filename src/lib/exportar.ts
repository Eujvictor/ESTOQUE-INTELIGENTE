import { hojeISO } from './datas'

export interface ColunaCSV<T> {
  titulo: string
  valor: (linha: T) => string | number | null | undefined
}

/**
 * Formato pensado para o Excel brasileiro: separador ";", vírgula decimal e acentos corretos (BOM).
 * Textos que começam com = + - @ ganham um apóstrofo: assim, um nome malicioso
 * (ex.: "=HYPERLINK(...)") nunca é executado como fórmula ao abrir a planilha.
 */
function celula(v: string | number | null | undefined): string {
  if (v === null || v === undefined) return ''
  if (typeof v === 'number') return Number.isFinite(v) ? String(v).replace('.', ',') : ''
  let s = v
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`
  if (/[;"\n\r]/.test(s)) s = `"${s.replace(/"/g, '""')}"`
  return s
}

export function gerarCSV<T>(colunas: ColunaCSV<T>[], linhas: T[]): string {
  const cabecalho = colunas.map((c) => celula(c.titulo)).join(';')
  const corpo = linhas.map((l) => colunas.map((c) => celula(c.valor(l))).join(';'))
  return '\uFEFF' + [cabecalho, ...corpo].join('\r\n')
}

export function baixarCSV(nomeBase: string, csv: string): void {
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = `${nomeBase}-${hojeISO()}.csv`
  document.body.appendChild(a)
  a.click()
  a.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
}
