import { Download, Printer, ChartNoAxesCombined } from 'lucide-react'
import type { ReactNode } from 'react'
import { Button } from '../../components/ui/Button'
import { DataTable } from '../../components/ui/DataTable'
import type { Column } from '../../components/ui/DataTable'
import { EmptyState } from '../../components/ui/EmptyState'
import { useToast } from '../../components/ui/Toast'
import { baixarCSV, gerarCSV } from '../../lib/exportar'
import type { ColunaCSV } from '../../lib/exportar'
import { formatNumber } from '../../lib/format'
import type { EstadoRelatorio } from './useRelatorio'

const LIMITE_TELA = 300

export function Resumo({ rotulo, valor, nota }: { rotulo: string; valor: string; nota?: string }) {
  return (
    <div className="rounded-card border border-border bg-surface p-4 shadow-card">
      <p className="text-sm text-muted">{rotulo}</p>
      <p className="mt-1 text-2xl font-semibold tracking-tight">{valor}</p>
      {nota && <p className="mt-0.5 text-xs text-muted">{nota}</p>}
    </div>
  )
}

/** Carregando / erro / conteúdo, igual em todos os relatórios. */
export function Estado<T>({ r, children }: { r: EstadoRelatorio<T>; children: (dados: T) => ReactNode }) {
  if (r.erro) {
    return <EmptyState icon={ChartNoAxesCombined} title="Não foi possível gerar o relatório" description={r.erro} action={<Button onClick={r.recarregar}>Tentar novamente</Button>} />
  }
  if (r.dados === null) return <p className="py-10 text-center text-sm text-muted" role="status">Gerando relatório...</p>
  return <>{children(r.dados)}</>
}

interface TabelaProps<T> {
  titulo: string
  arquivo: string
  colunas: Column<T>[]
  csv: ColunaCSV<T>[]
  linhas: T[]
  rowKey: (l: T) => string
  vazio: string
}

/** Tabela do relatório com os botões de exportar (CSV para Excel) e imprimir (PDF). */
export function TabelaRelatorio<T>({ titulo, arquivo, colunas, csv, linhas, rowKey, vazio }: TabelaProps<T>) {
  const toast = useToast()
  const visiveis = linhas.slice(0, LIMITE_TELA)

  function exportar() {
    baixarCSV(arquivo, gerarCSV(csv, linhas))
    toast.success('Arquivo gerado. Abra no Excel ou em qualquer planilha.')
  }

  return (
    <section aria-label={titulo}>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3 print:hidden">
        <h2 className="text-base font-semibold">{titulo}</h2>
        <div className="flex flex-wrap gap-2">
          <Button variant="secondary" icon={<Download size={18} aria-hidden />} disabled={linhas.length === 0} onClick={exportar}>Exportar para Excel (CSV)</Button>
          <Button variant="secondary" icon={<Printer size={18} aria-hidden />} onClick={() => window.print()}>Imprimir / salvar PDF</Button>
        </div>
      </div>
      <h2 className="mb-2 hidden text-base font-semibold print:block">{titulo}</h2>
      <DataTable columns={colunas} rows={visiveis} rowKey={rowKey} empty={<EmptyState icon={ChartNoAxesCombined} title="Nada para mostrar" description={vazio} />} />
      {linhas.length > LIMITE_TELA && (
        <p className="mt-3 text-sm text-muted">
          Mostrando {formatNumber(LIMITE_TELA)} de {formatNumber(linhas.length)} linhas. O arquivo CSV traz todas.
        </p>
      )}
    </section>
  )
}
