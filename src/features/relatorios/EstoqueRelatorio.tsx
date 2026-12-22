import { useEffect, useState } from 'react'
import { Badge } from '../../components/ui/Badge'
import type { StatusTone } from '../../components/ui/Badge'
import type { Column } from '../../components/ui/DataTable'
import { Select } from '../../components/ui/Field'
import { BarrasHorizontais } from '../../components/ui/Graficos'
import { formatarData } from '../../lib/datas'
import { formatMoney, formatNumber } from '../../lib/format'
import { listarCategorias } from '../produtos/api'
import type { Categoria } from '../produtos/api'
import { relatorioEstoque } from './api'
import type { LinhaEstoque } from './api'
import { Estado, Resumo, TabelaRelatorio } from './Pecas'
import { useRelatorio } from './useRelatorio'

type Situacao = 'Sem estoque' | 'Abaixo do mínimo' | 'Excesso' | 'Normal'

function situacao(l: LinhaEstoque): Situacao {
  if (l.saldo === 0) return 'Sem estoque'
  if (l.minimo > 0 && l.saldo <= l.minimo) return 'Abaixo do mínimo'
  if (l.maximo !== null && l.saldo > l.maximo) return 'Excesso'
  return 'Normal'
}

const TOM: Record<Situacao, StatusTone> = { 'Sem estoque': 'critical', 'Abaixo do mínimo': 'warning', Excesso: 'warning', Normal: 'ok' }

export function EstoqueRelatorio({ empresaId }: { empresaId: string }) {
  const [categoriaId, setCategoriaId] = useState('')
  const [categorias, setCategorias] = useState<Categoria[]>([])
  const r = useRelatorio(() => relatorioEstoque(empresaId, categoriaId), `estoque|${empresaId}|${categoriaId}`)

  useEffect(() => {
    let atual = true
    listarCategorias().then((c) => { if (atual) setCategorias(c) }).catch(() => undefined)
    return () => { atual = false }
  }, [])

  const colunas: Column<LinhaEstoque>[] = [
    {
      key: 'nome', header: 'Produto', primary: true,
      render: (l) => (
        <span className="block min-w-0">
          <span className="block truncate font-medium">{l.nome}</span>
          <span className="block truncate text-xs text-muted">{[l.marca, l.categoria].filter(Boolean).join(' · ')}</span>
        </span>
      ),
    },
    { key: 'saldo', header: 'Em estoque', align: 'right', render: (l) => `${formatNumber(l.saldo)} ${l.unidade ?? ''}` },
    { key: 'min', header: 'Mín. / Máx.', align: 'right', render: (l) => `${formatNumber(l.minimo)} / ${l.maximo !== null ? formatNumber(l.maximo) : '—'}` },
    { key: 'venc', header: 'Vencido', align: 'right', render: (l) => (l.vencido > 0 ? formatNumber(l.vencido) : '—') },
    { key: 'prox', header: 'Próx. validade', render: (l) => formatarData(l.proxima_validade) },
    { key: 'local', header: 'Local', render: (l) => l.local ?? '—' },
    { key: 'valor', header: 'Valor', align: 'right', render: (l) => (l.valor > 0 ? formatMoney(l.valor) : '—') },
    { key: 'sit', header: 'Situação', render: (l) => { const s = situacao(l); return <Badge tone={TOM[s]}>{s}</Badge> } },
  ]

  return (
    <>
      <div className="mb-4 max-w-xs print:hidden">
        <Select label="Categoria" value={categoriaId} onChange={(e) => setCategoriaId(e.target.value)}>
          <option value="">Todas</option>
          {categorias.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}
        </Select>
      </div>
      <Estado r={r}>
        {(d) => {
          const cont = (s: Situacao) => d.itens.filter((l) => situacao(l) === s).length
          return (
            <div className="flex flex-col gap-6">
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <Resumo rotulo="Produtos ativos" valor={formatNumber(d.total)} />
                <Resumo rotulo="Valor em estoque" valor={formatMoney(d.valor_total)} nota="Preço de compra informado nas entradas, sem lotes vencidos." />
                <Resumo rotulo="Sem estoque" valor={formatNumber(cont('Sem estoque'))} />
                <Resumo rotulo="Abaixo do mínimo" valor={formatNumber(cont('Abaixo do mínimo'))} />
              </div>
              <BarrasHorizontais
                titulo="Produtos por situação"
                itens={[
                  { rotulo: 'Normal', valor: cont('Normal'), texto: String(cont('Normal')), tom: 'primary' },
                  { rotulo: 'Abaixo do mínimo', valor: cont('Abaixo do mínimo'), texto: String(cont('Abaixo do mínimo')), tom: 'warning' },
                  { rotulo: 'Excesso', valor: cont('Excesso'), texto: String(cont('Excesso')), tom: 'petroleo' },
                  { rotulo: 'Sem estoque', valor: cont('Sem estoque'), texto: String(cont('Sem estoque')), tom: 'danger' },
                ]}
              />
              <TabelaRelatorio
                titulo="Estoque atual por produto"
                arquivo="estoque-atual"
                colunas={colunas}
                linhas={d.itens}
                rowKey={(l) => l.produto_id}
                vazio="Nenhum produto ativo neste filtro."
                csv={[
                  { titulo: 'Produto', valor: (l) => l.nome },
                  { titulo: 'Marca', valor: (l) => l.marca },
                  { titulo: 'Código de barras', valor: (l) => l.codigo_barras },
                  { titulo: 'Categoria', valor: (l) => l.categoria },
                  { titulo: 'Unidade', valor: (l) => l.unidade },
                  { titulo: 'Em estoque', valor: (l) => l.saldo },
                  { titulo: 'Estoque mínimo', valor: (l) => l.minimo },
                  { titulo: 'Estoque máximo', valor: (l) => l.maximo },
                  { titulo: 'Vencido', valor: (l) => l.vencido },
                  { titulo: 'Próxima validade', valor: (l) => formatarData(l.proxima_validade) },
                  { titulo: 'Local', valor: (l) => l.local },
                  { titulo: 'Valor (R$)', valor: (l) => l.valor },
                  { titulo: 'Situação', valor: (l) => situacao(l) },
                ]}
              />
            </div>
          )
        }}
      </Estado>
    </>
  )
}
