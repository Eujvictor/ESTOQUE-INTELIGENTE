import { Search } from 'lucide-react'
import { useEffect, useState } from 'react'
import { PageHeader } from '../../components/layout/PageHeader'
import { Input } from '../../components/ui/Field'
import { cn } from '../../lib/cn'
import { useAuth } from '../auth/authContext'
import { useDashboard } from '../dashboard/useDashboard'
import type { Situacao } from './api'
import { LotesLista } from './LotesLista'
import { useAlertaDias } from './useAlertaDias'

interface Chip { id: string; rotulo: string; situacao: Situacao; dias?: number; qtd?: number }

export function ValidadesPage() {
  const { vinculo } = useAuth()
  const empresaId = vinculo?.empresa.id ?? ''
  const alertaDias = useAlertaDias()
  const { data } = useDashboard(empresaId)
  const [escolhido, setEscolhido] = useState('todos')
  const [busca, setBusca] = useState('')
  const [buscaAplicada, setBuscaAplicada] = useState('')

  useEffect(() => {
    const t = window.setTimeout(() => setBuscaAplicada(busca), 350)
    return () => window.clearTimeout(t)
  }, [busca])

  const contagem = (dias: number) => data?.a_vencer.find((f) => f.dias === dias)?.lotes
  const chips: Chip[] = [
    { id: 'todos', rotulo: 'Todos (ordem FEFO)', situacao: 'todos' },
    { id: 'vencidos', rotulo: 'Vencidos', situacao: 'vencidos', qtd: data?.vencidos },
    ...alertaDias.map((d) => ({ id: `d${d}`, rotulo: `Até ${d} dias`, situacao: 'a_vencer' as const, dias: d, qtd: contagem(d) })),
    { id: 'sem', rotulo: 'Sem validade', situacao: 'sem_validade' },
  ]
  const atual = chips.find((c) => c.id === escolhido) ?? chips[0]

  return (
    <>
      <PageHeader
        title="Validades"
        description="Lotes com saldo, do que vence primeiro ao que vence por último (FEFO). O primeiro lote de cada produto é o que deve sair antes."
      />
      <div className="mb-4 flex flex-wrap gap-2" role="group" aria-label="Filtrar por situação">
        {chips.map((c) => (
          <button
            key={c.id}
            type="button"
            aria-pressed={c.id === atual.id}
            onClick={() => setEscolhido(c.id)}
            className={cn(
              'min-h-10 rounded-full border px-4 text-sm font-medium transition-colors',
              c.id === atual.id ? 'border-petroleo bg-petroleo text-white' : 'border-border bg-surface text-text hover:bg-bg',
            )}
          >
            {c.rotulo}{c.qtd !== undefined && <span className={cn('ml-2 text-xs', c.id === atual.id ? 'text-primary-soft' : 'text-muted')}>{c.qtd}</span>}
          </button>
        ))}
      </div>
      <div className="relative mb-4 max-w-md">
        <Input label="Buscar" placeholder="Produto, marca, código de barras ou lote" value={busca} onChange={(e) => setBusca(e.target.value)} className="pl-10" />
        <Search size={18} className="pointer-events-none absolute bottom-3 left-3 text-muted" aria-hidden />
      </div>
      <LotesLista
        empresaId={empresaId}
        filtro={{ situacao: atual.situacao, dias: atual.dias, busca: buscaAplicada }}
        alertaDias={alertaDias}
        versao={0}
        vazio={{ titulo: 'Nada por aqui', descricao: 'Nenhum lote nesta situação. Registre lotes no menu Estoque → Lotes.' }}
      />
    </>
  )
}
