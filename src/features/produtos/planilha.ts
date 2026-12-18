import Papa from 'papaparse'
import { MAX_LINHAS } from './importacao'

const TAMANHO_MAX = 5 * 1024 * 1024

function decodificar(buffer: ArrayBuffer): string {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(buffer)
  } catch {
    // Arquivos CSV salvos pelo Excel no Windows costumam estar em Windows-1252 (acentos).
    return new TextDecoder('windows-1252').decode(buffer)
  }
}

/** Lê CSV ou XLSX e devolve uma matriz de textos (primeira linha = cabeçalhos). */
export async function lerPlanilha(arquivo: File): Promise<string[][]> {
  if (arquivo.size > TAMANHO_MAX) throw new Error('O arquivo é muito grande. O limite é 5 MB.')
  const nome = arquivo.name.toLowerCase()
  let linhas: string[][]

  if (nome.endsWith('.xlsx')) {
    const { readSheet } = await import('read-excel-file/browser')
    try {
      const dados = await readSheet(arquivo)
      linhas = dados.map((l) => l.map((c) => (c === null || c === undefined ? '' : String(c))))
    } catch {
      throw new Error('Não foi possível ler este arquivo Excel. Confira se ele não está protegido ou corrompido.')
    }
  } else if (nome.endsWith('.csv') || nome.endsWith('.txt')) {
    const texto = decodificar(await arquivo.arrayBuffer()).replace(/^\uFEFF/, '')
    const r = Papa.parse<string[]>(texto, { skipEmptyLines: 'greedy' })
    linhas = r.data.map((l) => l.map((c) => String(c ?? '')))
  } else if (nome.endsWith('.xls')) {
    throw new Error('O formato .xls (Excel antigo) não é aceito. No Excel, use "Salvar como" e escolha .xlsx ou .csv.')
  } else {
    throw new Error('Formato não aceito. Envie um arquivo .csv ou .xlsx.')
  }

  linhas = linhas.filter((l) => l.some((c) => c.trim() !== ''))
  if (linhas.length < 2) throw new Error('A planilha está vazia ou só tem o cabeçalho.')
  if (linhas.length - 1 > MAX_LINHAS) throw new Error(`A planilha tem mais de ${MAX_LINHAS} produtos. Divida em arquivos menores.`)
  return linhas
}
