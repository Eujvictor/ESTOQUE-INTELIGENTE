import {
  AlertTriangle,
  ArrowLeftRight,
  CalendarClock,
  CheckCircle,
  CircleAlert,
  ClipboardList,
  Package,
  RefreshCw,
  Trash2,
  Warehouse,
} from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import { Link } from 'react-router-dom'
import { PageHeader } from '../../components/layout/PageHeader'
import { Badge } from '../../components/ui/Badge'
import type { StatusTone } from '../../components/ui/Badge'
import { Button } from '../../components/ui/Button'
import { Card } from '../../components/ui/Card'
import { DataTable } from '../../components/ui/DataTable'
import type { Column } from '../../components/ui/DataTable'
import { EmptyState } from '../../components/ui/EmptyState'
import { StatCard } from '../../components/ui/StatCard'
import { formatDateTime, formatMoney, formatNumber } from '../../lib/format'
import { useAuth } from '../auth/authContext'
import type { DashboardResumo } from './types'
import { useDashboard } from './useDashboard'

type Movimentacao = DashboardResumo['movimentacoes_recentes'][number]

const tipoMov: Record<Movimentacao['tipo'], { label: string; tone: StatusTone }> = {
  entrada: { label: 'Entrada', tone: 'ok' },
  saida: { label: 'Saída', tone: 'pending' },
  perda: { label: 'Perda', tone: 'critical' },
  transferencia: { label: 'Transferência', tone: 'pending' },
  ajuste: { label: 'Ajuste', tone: 'warning' },
}

const colunas: Column<Movimentacao>[] = [
  { key: 'produto', header: 'Produto', primary: true, render: (m) => m.produto },
  { key: 'tipo', header: 'Tipo', render: (m) => <Badge tone={tipoMov[m.tipo].tone}>{tipoMov[m.tipo].label}</Badge> },
  { key: 'qtd', header: 'Quantidade', align: 'right', render: (m) => formatNumber(m.quantidade) },
  { key: 'quando', header: 'Quando', render: (m) => formatDateTime(m.criado_em) },
  { key: 'quem', header: 'Responsável', render: (m) => m.usuario ?? '—' },
]

const plural = (n: number, um: string, varios: string) => `${formatNumber(n)} ${n === 1 ? um : varios}`

interface Prioridade {
  id: string
  tone: StatusTone
  icon: LucideIcon
  texto: string
  to: string
  acao: string
}

/** Faixa mostrada no cartão: a maior configurada até 30 dias (ou a menor, se todas passarem disso). */
function faixaDoCartao(faixas: DashboardResumo['a_vencer']) {
  if (faixas.length === 0) return null
  return [...faixas].reverse().find((f) => f.dias <= 30) ?? faixas[0]
}

function montarPrioridades(d: DashboardResumo): Prioridade[] {
  const lista: Prioridade[] = []
  const primeira = d.a_vencer[0]
  const cartao = faixaDoCartao(d.a_vencer)

  if (d.vencidos > 0)
    lista.push({ id: 'vencidos', tone: 'critical', icon: CircleAlert, to: '/validades', acao: 'Ver validades',
      texto: `${plural(d.vencidos, 'lote vencido', 'lotes vencidos')} ainda com saldo em estoque` })
  if (primeira && primeira.lotes > 0)
    lista.push({ id: 'vencendo-curto', tone: 'warning', icon: AlertTriangle, to: '/validades', acao: 'Ver validades',
      texto: `${plural(primeira.lotes, 'lote vence', 'lotes vencem')} em até ${primeira.dias} dias` })
  if (d.sem_estoque > 0)
    lista.push({ id: 'sem-estoque', tone: 'critical', icon: CircleAlert, to: '/reposicao', acao: 'Ver reposição',
      texto: `${plural(d.sem_estoque, 'produto sem estoque', 'produtos sem estoque')}` })
  if (d.tarefas_atrasadas > 0)
    lista.push({ id: 'tarefas', tone: 'warning', icon: ClipboardList, to: '/tarefas', acao: 'Ver tarefas',
      texto: `${plural(d.tarefas_atrasadas, 'tarefa atrasada', 'tarefas atrasadas')}` })
  if (d.estoque_baixo > 0)
    lista.push({ id: 'baixo', tone: 'warning', icon: RefreshCw, to: '/reposicao', acao: 'Ver reposição',
      texto: `${plural(d.estoque_baixo, 'produto com estoque baixo', 'produtos com estoque baixo')}` })
  if (cartao && primeira && cartao.dias !== primeira.dias && cartao.lotes > primeira.lotes)
    lista.push({ id: 'vencendo-medio', tone: 'warning', icon: CalendarClock, to: '/validades', acao: 'Ver validades',
      texto: `${plural(cartao.lotes, 'lote vence', 'lotes vencem')} em até ${cartao.dias} dias` })
  return lista
}

const toneIcon: Record<StatusTone, string> = {
  ok: 'text-primary',
  warning: 'text-warning-text',
  critical: 'text-danger',
  pending: 'text-muted',
}

function Esqueleto() {
  return (
    <div className="grid animate-pulse gap-4 sm:grid-cols-2 xl:grid-cols-4" aria-busy="true" aria-label="Carregando indicadores">
      {Array.from({ length: 8 }, (_, i) => (
        <div key={i} className="h-24 rounded-card border border-border bg-surface" />
      ))}
    </div>
  )
}

export function DashboardPage() {
  const { vinculo, nome } = useAuth()
  const empresaId = vinculo?.empresa.id ?? ''
  const { data, erro, carregando, recarregar } = useDashboard(empresaId)

  const primeiroNome = nome?.split(' ')[0]
  const dataHoje = data ? new Date(`${data.hoje}T12:00:00`).toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' }) : ''

  if (carregando && !data) {
    return (
      <>
        <PageHeader title="Dashboard" />
        <Esqueleto />
      </>
    )
  }

  if (erro || !data) {
    return (
      <>
        <PageHeader title="Dashboard" />
        <EmptyState
          icon={CircleAlert}
          title="Não foi possível carregar o painel"
          description="Verifique sua conexão e tente novamente."
          action={<Button onClick={recarregar} icon={<RefreshCw size={18} aria-hidden />}>Tentar novamente</Button>}
        />
      </>
    )
  }

  const cartao = faixaDoCartao(data.a_vencer)
  const prioridades = montarPrioridades(data)

  return (
    <>
      <PageHeader
        title={primeiroNome ? `Olá, ${primeiroNome}` : 'Dashboard'}
        description={`${dataHoje} · ${vinculo?.empresa.nome}`}
        actions={
          <Button variant="secondary" onClick={recarregar} disabled={carregando} icon={<RefreshCw size={18} aria-hidden />}>
            Atualizar
          </Button>
        }
      />

      <section aria-label="Indicadores" className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Produtos cadastrados" value={formatNumber(data.total_produtos)} icon={Package} tone="pending" to="/produtos" />
        <StatCard label="Produtos em estoque" value={formatNumber(data.em_estoque)} icon={Warehouse} tone="ok" to="/lotes" />
        <StatCard
          label={cartao ? `Lotes vencem em até ${cartao.dias} dias` : 'Lotes a vencer'}
          value={formatNumber(cartao?.lotes ?? 0)}
          icon={CalendarClock}
          tone={cartao && cartao.lotes > 0 ? 'warning' : 'pending'}
          to="/validades"
        />
        <StatCard label="Lotes vencidos" value={formatNumber(data.vencidos)} icon={CircleAlert} tone={data.vencidos > 0 ? 'critical' : 'pending'} to="/validades" />
        <StatCard label="Estoque baixo" value={formatNumber(data.estoque_baixo)} icon={AlertTriangle} tone={data.estoque_baixo > 0 ? 'warning' : 'pending'} to="/reposicao" />
        <StatCard label="Sem estoque" value={formatNumber(data.sem_estoque)} icon={CircleAlert} tone={data.sem_estoque > 0 ? 'critical' : 'pending'} to="/reposicao" />
        <StatCard
          label="Perdas nos últimos 30 dias"
          value={formatMoney(data.perdas_30d.valor)}
          note={plural(data.perdas_30d.registros, 'registro', 'registros')}
          icon={Trash2}
          tone={data.perdas_30d.registros > 0 ? 'critical' : 'pending'}
          to="/perdas"
        />
        <StatCard
          label="Tarefas pendentes"
          value={formatNumber(data.tarefas_pendentes)}
          note={data.tarefas_atrasadas > 0 ? plural(data.tarefas_atrasadas, 'atrasada', 'atrasadas') : undefined}
          icon={ClipboardList}
          tone={data.tarefas_atrasadas > 0 ? 'warning' : 'pending'}
          to="/tarefas"
        />
      </section>

      <div className="mt-6 grid gap-6 lg:grid-cols-5">
        <Card className="lg:col-span-2">
          <h2 className="font-semibold">Prioridades do dia</h2>
          {prioridades.length > 0 ? (
            <ul className="mt-3 flex flex-col divide-y divide-border">
              {prioridades.map(({ id, tone, icon: Icon, texto, to, acao }) => (
                <li key={id} className="flex items-center gap-3 py-3">
                  <Icon size={20} strokeWidth={1.75} className={`shrink-0 ${toneIcon[tone]}`} aria-hidden />
                  <span className="flex-1 text-sm">{texto}</span>
                  <Link to={to} className="shrink-0 text-sm font-semibold text-petroleo underline">{acao}</Link>
                </li>
              ))}
            </ul>
          ) : data.total_produtos === 0 ? (
            <p className="mt-3 text-sm text-muted">
              Nenhum produto cadastrado ainda. Os indicadores e as prioridades aparecem conforme o estoque for registrado.
            </p>
          ) : (
            <p className="mt-3 flex items-center gap-2 text-sm">
              <CheckCircle size={20} className="text-primary" aria-hidden /> Nada urgente por enquanto.
            </p>
          )}
        </Card>

        <section className="lg:col-span-3" aria-label="Movimentações recentes">
          <h2 className="mb-3 flex items-center gap-2 font-semibold">
            <ArrowLeftRight size={18} strokeWidth={1.75} aria-hidden /> Movimentações recentes
          </h2>
          <DataTable
            columns={colunas}
            rows={data.movimentacoes_recentes}
            rowKey={(m) => m.id}
            empty={
              <EmptyState
                icon={ArrowLeftRight}
                title="Nenhuma movimentação ainda"
                description="Entradas, saídas, perdas e transferências aparecerão aqui."
              />
            }
          />
        </section>
      </div>
    </>
  )
}
