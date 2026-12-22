import { Badge } from '../../components/ui/Badge'
import type { Column } from '../../components/ui/DataTable'
import { BarrasHorizontais } from '../../components/ui/Graficos'
import { formatDateTime, formatMoney, formatNumber } from '../../lib/format'
import { MOTIVOS } from '../perdas/api'
import { relatorioPerdas } from './api'
import type { LinhaPerda } from './api'
import { Estado, Resumo, TabelaRelatorio } from './Pecas'
import { useRelatorio } from './useRelatorio'

export function PerdasRelatorio({ empresaId, de, ate }: { empresaId: string; de: string; ate: string }) {
  const r = useRelatorio(() => relatorioPerdas(empresaId, de, ate), `perdas|${empresaId}|${de}|${ate}`)

  const colunas: Column<LinhaPerda>[] = [
    { key: 'data', header: 'Quando', render: (l) => formatDateTime(l.ocorreu_em) },
    {
      key: 'produto', header: 'Produto', primary: true,
      render: (l) => (
        <span className="block min-w-0">
          <span className="block truncate font-medium">{l.produto_nome}</span>
          <span className="block truncate text-xs text-muted">Lote {l.numero_lote}{l.observacoes ? ` · ${l.observacoes}` : ''}</span>
        </span>
      ),
    },
    { key: 'qtd', header: 'Quantidade', align: 'right', render: (l) => formatNumber(l.quantidade) },
    { key: 'motivo', header: 'Motivo', render: (l) => <Badge tone="critical">{MOTIVOS[l.motivo]}</Badge> },
    { key: 'valor', header: 'Valor estimado', align: 'right', render: (l) => (l.valor_estimado === null ? '—' : formatMoney(l.valor_estimado)) },
    { key: 'resp', header: 'Responsável', render: (l) => l.usuario ?? '—' },
  ]

  return (
    <Estado r={r}>
      {(d) => (
        <div className="flex flex-col gap-6">
          <div className="grid gap-3 sm:grid-cols-3">
            <Resumo rotulo="Registros de perda" valor={formatNumber(d.total)} />
            <Resumo rotulo="Unidades perdidas" valor={formatNumber(d.quantidade_total)} />
            <Resumo rotulo="Valor estimado perdido" valor={formatMoney(d.valor_total)} />
          </div>
          <div className="grid gap-4 lg:grid-cols-2">
            <BarrasHorizontais
              titulo="Valor perdido por motivo"
              itens={d.por_motivo.map((m) => ({ rotulo: MOTIVOS[m.motivo], valor: m.valor, texto: `${formatMoney(m.valor)} · ${m.registros}x`, tom: 'danger' }))}
              vazio="Nenhuma perda com valor estimado no período."
            />
            <BarrasHorizontais
              titulo="Produtos que mais perderam (valor)"
              itens={d.por_produto.map((p) => ({ rotulo: p.produto, valor: p.valor, texto: `${formatMoney(p.valor)} · ${formatNumber(p.quantidade)} un.`, tom: 'warning' }))}
              vazio="Nenhuma perda com valor estimado no período."
            />
          </div>
          <TabelaRelatorio
            titulo="Perdas do período"
            arquivo="perdas"
            colunas={colunas}
            linhas={d.itens}
            rowKey={(l) => `${l.ocorreu_em}|${l.produto_nome}|${l.numero_lote}|${l.quantidade}`}
            vazio="Nenhuma perda registrada neste período."
            csv={[
              { titulo: 'Data e hora', valor: (l) => formatDateTime(l.ocorreu_em) },
              { titulo: 'Produto', valor: (l) => l.produto_nome },
              { titulo: 'Lote', valor: (l) => l.numero_lote },
              { titulo: 'Quantidade', valor: (l) => l.quantidade },
              { titulo: 'Motivo', valor: (l) => MOTIVOS[l.motivo] },
              { titulo: 'Valor estimado (R$)', valor: (l) => l.valor_estimado },
              { titulo: 'Responsável', valor: (l) => l.usuario },
              { titulo: 'Observações', valor: (l) => l.observacoes },
            ]}
          />
        </div>
      )}
    </Estado>
  )
}
