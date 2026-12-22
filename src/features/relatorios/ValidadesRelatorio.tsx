import { useState } from 'react'
import { Badge } from '../../components/ui/Badge'
import type { Column } from '../../components/ui/DataTable'
import { Select } from '../../components/ui/Field'
import { BarrasHorizontais } from '../../components/ui/Graficos'
import { formatarData, textoPrazo } from '../../lib/datas'
import { formatMoney, formatNumber } from '../../lib/format'
import { relatorioValidades } from './api'
import type { LinhaValidade } from './api'
import { Estado, Resumo, TabelaRelatorio } from './Pecas'
import { useRelatorio } from './useRelatorio'

const FAIXAS = [
  { rotulo: 'Vencidos', ok: (d: number) => d < 0, tom: 'danger' as const },
  { rotulo: 'Vencem em até 7 dias', ok: (d: number) => d >= 0 && d <= 7, tom: 'warning' as const },
  { rotulo: 'De 8 a 15 dias', ok: (d: number) => d >= 8 && d <= 15, tom: 'warning' as const },
  { rotulo: 'De 16 a 30 dias', ok: (d: number) => d >= 16 && d <= 30, tom: 'primary' as const },
  { rotulo: 'De 31 a 60 dias', ok: (d: number) => d >= 31 && d <= 60, tom: 'primary' as const },
  { rotulo: 'Mais de 60 dias', ok: (d: number) => d > 60, tom: 'petroleo' as const },
]

export function ValidadesRelatorio({ empresaId }: { empresaId: string }) {
  const [dias, setDias] = useState(30)
  const r = useRelatorio(() => relatorioValidades(empresaId, dias), `validades|${empresaId}|${dias}`)

  const colunas: Column<LinhaValidade>[] = [
    { key: 'produto', header: 'Produto', primary: true, render: (l) => <span className="font-medium">{l.produto_nome}</span> },
    { key: 'lote', header: 'Lote', render: (l) => l.numero_lote },
    { key: 'validade', header: 'Validade', render: (l) => formatarData(l.data_validade) },
    { key: 'prazo', header: 'Prazo', render: (l) => <Badge tone={l.dias < 0 ? 'critical' : l.dias <= 7 ? 'warning' : 'ok'}>{textoPrazo(l.dias)}</Badge> },
    { key: 'qtd', header: 'Quantidade', align: 'right', render: (l) => formatNumber(l.quantidade) },
    { key: 'local', header: 'Local', render: (l) => l.local ?? '—' },
    { key: 'valor', header: 'Valor', align: 'right', render: (l) => (l.valor > 0 ? formatMoney(l.valor) : '—') },
  ]

  return (
    <>
      <div className="mb-4 max-w-xs print:hidden">
        <Select label="Incluir lotes que vencem em até" value={dias} onChange={(e) => setDias(Number(e.target.value))}>
          {[7, 15, 30, 60, 90, 180].map((d) => <option key={d} value={d}>{d} dias</option>)}
        </Select>
      </div>
      <Estado r={r}>
        {(d) => (
          <div className="flex flex-col gap-6">
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <Resumo rotulo="Lotes vencidos" valor={formatNumber(d.vencidos)} nota={`${formatNumber(d.quantidade_vencida)} unidade(s) ainda no estoque`} />
              <Resumo rotulo="Valor vencido" valor={formatMoney(d.valor_vencido)} />
              <Resumo rotulo={`Lotes a vencer (${dias} dias)`} valor={formatNumber(d.a_vencer)} />
              <Resumo rotulo="Valor em risco" valor={formatMoney(d.valor_em_risco)} nota="Lotes que ainda vão vencer na janela." />
            </div>
            <BarrasHorizontais
              titulo="Lotes por prazo de validade"
              itens={FAIXAS.map((f) => {
                const n = d.itens.filter((l) => f.ok(l.dias)).length
                return { rotulo: f.rotulo, valor: n, texto: `${n} ${n === 1 ? 'lote' : 'lotes'}`, tom: f.tom }
              })}
            />
            <TabelaRelatorio
              titulo="Lotes vencidos e a vencer"
              arquivo="validades"
              colunas={colunas}
              linhas={d.itens}
              rowKey={(l) => l.lote_id}
              vazio="Nenhum lote vencido ou perto de vencer. Ótimo!"
              csv={[
                { titulo: 'Produto', valor: (l) => l.produto_nome },
                { titulo: 'Lote', valor: (l) => l.numero_lote },
                { titulo: 'Validade', valor: (l) => formatarData(l.data_validade) },
                { titulo: 'Dias para vencer', valor: (l) => l.dias },
                { titulo: 'Quantidade', valor: (l) => l.quantidade },
                { titulo: 'Local', valor: (l) => l.local },
                { titulo: 'Valor (R$)', valor: (l) => l.valor },
              ]}
            />
          </div>
        )}
      </Estado>
    </>
  )
}
