import { ChartNoAxesCombined, ShieldCheck } from 'lucide-react'
import { useState } from 'react'
import { PageHeader } from '../../components/layout/PageHeader'
import { EmptyState } from '../../components/ui/EmptyState'
import { Input } from '../../components/ui/Field'
import { cn } from '../../lib/cn'
import { hojeISO } from '../../lib/datas'
import { useAuth } from '../auth/authContext'
import { somarDias } from './api'
import { EstoqueRelatorio } from './EstoqueRelatorio'
import { MovimentacoesRelatorio } from './MovimentacoesRelatorio'
import { PerdasRelatorio } from './PerdasRelatorio'
import { ValidadesRelatorio } from './ValidadesRelatorio'

const ABAS = [
  { id: 'estoque', rotulo: 'Estoque atual', periodo: false },
  { id: 'validades', rotulo: 'Validades', periodo: false },
  { id: 'perdas', rotulo: 'Perdas', periodo: true },
  { id: 'movimentacoes', rotulo: 'Movimentações', periodo: true },
] as const

type Aba = (typeof ABAS)[number]['id']

export function RelatoriosPage() {
  const { vinculo } = useAuth()
  const empresaId = vinculo?.empresa.id ?? ''
  const gestor = vinculo?.papel === 'dono' || vinculo?.papel === 'gerente'
  const [aba, setAba] = useState<Aba>('estoque')
  const [de, setDe] = useState(() => somarDias(hojeISO(), -29))
  const [ate, setAte] = useState(() => hojeISO())

  if (!gestor) {
    return (
      <>
        <PageHeader title="Relatórios" />
        <EmptyState icon={ShieldCheck} title="Acesso restrito" description="Os relatórios mostram valores da empresa e ficam disponíveis para o dono e os gerentes." />
      </>
    )
  }

  const atual = ABAS.find((a) => a.id === aba) ?? ABAS[0]
  const periodoInvalido = atual.periodo && (!de || !ate || ate < de)

  return (
    <>
      <PageHeader title="Relatórios" description="Veja como está o estoque, o que está para vencer e onde estão as perdas. Exporte para Excel ou salve em PDF." />

      <div className="mb-4 flex flex-wrap gap-2 print:hidden" role="group" aria-label="Escolher relatório">
        {ABAS.map((a) => (
          <button key={a.id} type="button" aria-pressed={a.id === aba} onClick={() => setAba(a.id)}
            className={cn('min-h-10 rounded-full border px-4 text-sm font-medium transition-colors',
              a.id === aba ? 'border-petroleo bg-petroleo text-white' : 'border-border bg-surface text-text hover:bg-bg')}>
            {a.rotulo}
          </button>
        ))}
      </div>

      {atual.periodo && (
        <div className="mb-4 grid max-w-md gap-3 sm:grid-cols-2 print:hidden">
          <Input label="De" type="date" value={de} max={ate || undefined} onChange={(e) => setDe(e.target.value)} />
          <Input label="Até" type="date" value={ate} min={de || undefined} onChange={(e) => setAte(e.target.value)} />
        </div>
      )}

      {/* Cabeçalho que só aparece na impressão / PDF */}
      <div className="mb-4 hidden border-b border-border pb-3 print:block">
        <p className="text-lg font-semibold">{vinculo?.empresa.nome}</p>
        <p className="text-sm">Relatório: {atual.rotulo}{atual.periodo ? ` · de ${de.split('-').reverse().join('/')} até ${ate.split('-').reverse().join('/')}` : ''}</p>
        <p className="text-xs text-muted">Gerado em {new Date().toLocaleString('pt-BR')}</p>
      </div>

      {periodoInvalido ? (
        <EmptyState icon={ChartNoAxesCombined} title="Confira o período" description="A data final deve ser igual ou depois da inicial." />
      ) : aba === 'estoque' ? (
        <EstoqueRelatorio empresaId={empresaId} />
      ) : aba === 'validades' ? (
        <ValidadesRelatorio empresaId={empresaId} />
      ) : aba === 'perdas' ? (
        <PerdasRelatorio empresaId={empresaId} de={de} ate={ate} />
      ) : (
        <MovimentacoesRelatorio empresaId={empresaId} de={de} ate={ate} />
      )}
    </>
  )
}
