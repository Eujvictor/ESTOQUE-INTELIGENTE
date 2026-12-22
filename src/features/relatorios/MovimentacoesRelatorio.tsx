import type { Column } from '../../components/ui/DataTable'
import { BarrasHorizontais, SerieDiaria } from '../../components/ui/Graficos'
import { formatDateTime, formatNumber } from '../../lib/format'
import { relatorioMovimentacoes } from './api'
import type { LinhaMov, TipoMov } from './api'
import { Estado, Resumo, TabelaRelatorio } from './Pecas'
import { useRelatorio } from './useRelatorio'

const TIPOS: Record<TipoMov, string> = { entrada: 'Entrada', saida: 'Saída', perda: 'Perda', transferencia: 'Transferência', ajuste: 'Ajuste' }

export function MovimentacoesRelatorio({ empresaId, de, ate }: { empresaId: string; de: string; ate: string }) {
  const r = useRelatorio(() => relatorioMovimentacoes(empresaId, de, ate), `mov|${empresaId}|${de}|${ate}`)

  const colunas: Column<LinhaMov>[] = [
    { key: 'data', header: 'Quando', render: (l) => formatDateTime(l.criado_em) },
    {
      key: 'produto', header: 'Produto', primary: true,
      render: (l) => (
        <span className="block min-w-0">
          <span className="block truncate font-medium">{l.produto_nome}</span>
          <span className="block truncate text-xs text-muted">Lote {l.numero_lote}{l.observacao ? ` · ${l.observacao}` : ''}</span>
        </span>
      ),
    },
    { key: 'tipo', header: 'Tipo', render: (l) => TIPOS[l.tipo] },
    { key: 'qtd', header: 'Quantidade', align: 'right', render: (l) => formatNumber(l.quantidade) },
    { key: 'resp', header: 'Responsável', render: (l) => l.usuario ?? '—' },
  ]

  return (
    <Estado r={r}>
      {(d) => {
        const total = (t: TipoMov) => d.por_tipo.find((x) => x.tipo === t)
        return (
          <div className="flex flex-col gap-6">
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <Resumo rotulo="Entradas" valor={formatNumber(total('entrada')?.quantidade ?? 0)} nota={`${total('entrada')?.movimentos ?? 0} movimentos`} />
              <Resumo rotulo="Saídas" valor={formatNumber(total('saida')?.quantidade ?? 0)} nota={`${total('saida')?.movimentos ?? 0} movimentos`} />
              <Resumo rotulo="Perdas" valor={formatNumber(total('perda')?.quantidade ?? 0)} nota={`${total('perda')?.movimentos ?? 0} movimentos`} />
              <Resumo rotulo="Transferências" valor={formatNumber(total('transferencia')?.movimentos ?? 0)} nota="Só mudam de lugar, não alteram o total." />
            </div>
            <SerieDiaria titulo="Movimentação por dia (unidades)" dados={d.por_dia} />
            <BarrasHorizontais
              titulo="Produtos com mais saídas"
              itens={d.top_saidas.map((s) => ({ rotulo: s.produto, valor: s.quantidade, texto: `${formatNumber(s.quantidade)} un.`, tom: 'petroleo' }))}
              vazio="Nenhuma saída no período."
            />
            <TabelaRelatorio
              titulo="Movimentações do período"
              arquivo="movimentacoes"
              colunas={colunas}
              linhas={d.itens}
              rowKey={(l) => `${l.criado_em}|${l.tipo}|${l.produto_nome}|${l.numero_lote}|${l.quantidade}`}
              vazio="Nenhuma movimentação neste período."
              csv={[
                { titulo: 'Data e hora', valor: (l) => formatDateTime(l.criado_em) },
                { titulo: 'Tipo', valor: (l) => TIPOS[l.tipo] },
                { titulo: 'Produto', valor: (l) => l.produto_nome },
                { titulo: 'Lote', valor: (l) => l.numero_lote },
                { titulo: 'Quantidade', valor: (l) => l.quantidade },
                { titulo: 'Responsável', valor: (l) => l.usuario },
                { titulo: 'Observação', valor: (l) => l.observacao },
              ]}
            />
          </div>
        )
      }}
    </Estado>
  )
}
