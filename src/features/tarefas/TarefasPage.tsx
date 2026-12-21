import { Ban, CheckCircle, ClipboardList, History, Pencil, Play, Plus, RotateCcw } from 'lucide-react'
import { useCallback, useEffect, useState } from 'react'
import { PageHeader } from '../../components/layout/PageHeader'
import { Badge } from '../../components/ui/Badge'
import type { StatusTone } from '../../components/ui/Badge'
import { Button } from '../../components/ui/Button'
import { ConfirmDialog } from '../../components/ui/ConfirmDialog'
import { DataTable } from '../../components/ui/DataTable'
import type { Column } from '../../components/ui/DataTable'
import { EmptyState } from '../../components/ui/EmptyState'
import { useToast } from '../../components/ui/Toast'
import { cn } from '../../lib/cn'
import { formatDateTime } from '../../lib/format'
import { useAuth } from '../auth/authContext'
import { useEquipe } from '../equipe/useEquipe'
import { PRIORIDADES } from '../reposicao/prioridade'
import { listarTarefas, mudarStatus, STATUS_TAREFA } from './api'
import type { StatusTarefa, Tarefa } from './api'
import { HistoricoTarefaModal } from './HistoricoTarefaModal'
import { TarefaForm } from './TarefaForm'

const TOM_STATUS: Record<StatusTarefa, StatusTone> = { pendente: 'pending', em_andamento: 'warning', concluida: 'ok', cancelada: 'pending' }

type Filtro = 'abertas' | 'minhas' | 'atrasadas' | 'concluidas' | 'canceladas' | 'todas'

const abertaOuAtrasada = (t: Tarefa) => t.status === 'pendente' || t.status === 'em_andamento'
const atrasada = (t: Tarefa) => abertaOuAtrasada(t) && t.prazo !== null && new Date(t.prazo).getTime() < Date.now()

export function TarefasPage() {
  const { vinculo, user } = useAuth()
  const toast = useToast()
  const empresaId = vinculo?.empresa.id ?? ''
  const gestor = vinculo?.papel === 'dono' || vinculo?.papel === 'gerente'
  const { membros, nomeDe } = useEquipe(empresaId)
  const [tarefas, setTarefas] = useState<Tarefa[] | null>(null)
  const [erro, setErro] = useState<string | null>(null)
  const [versao, setVersao] = useState(0)
  const [filtro, setFiltro] = useState<Filtro>('abertas')
  const [formAberto, setFormAberto] = useState(false)
  const [editando, setEditando] = useState<Tarefa | null>(null)
  const [historico, setHistorico] = useState<Tarefa | null>(null)
  const [cancelando, setCancelando] = useState<Tarefa | null>(null)
  const [ocupado, setOcupado] = useState(false)

  useEffect(() => {
    let atual = true
    listarTarefas()
      .then((t) => { if (atual) { setTarefas(t); setErro(null) } })
      .catch((e: Error) => { if (atual) setErro(e.message) })
    return () => { atual = false }
  }, [versao])

  const recarregar = useCallback(() => setVersao((v) => v + 1), [])

  async function mudar(t: Tarefa, status: StatusTarefa, msg: string) {
    setOcupado(true)
    try {
      await mudarStatus(empresaId, t.id, status)
      toast.success(msg)
      recarregar()
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Não foi possível alterar a tarefa.')
    } finally {
      setOcupado(false)
    }
  }

  const filtros: { id: Filtro; rotulo: string; fn: (t: Tarefa) => boolean }[] = [
    { id: 'abertas', rotulo: 'Abertas', fn: abertaOuAtrasada },
    { id: 'minhas', rotulo: 'Minhas', fn: (t) => abertaOuAtrasada(t) && t.responsavel_id === user?.id },
    { id: 'atrasadas', rotulo: 'Atrasadas', fn: atrasada },
    { id: 'concluidas', rotulo: 'Concluídas', fn: (t) => t.status === 'concluida' },
    { id: 'canceladas', rotulo: 'Canceladas', fn: (t) => t.status === 'cancelada' },
    { id: 'todas', rotulo: 'Todas', fn: () => true },
  ]
  const atual = filtros.find((f) => f.id === filtro) ?? filtros[0]
  const ordemPrio = { urgente: 0, alta: 1, media: 2, baixa: 3 } as const
  const linhas = (tarefas ?? []).filter(atual.fn).sort((a, b) => {
    // Abertas: as mais urgentes primeiro, depois as de prazo mais próximo.
    if (abertaOuAtrasada(a) && abertaOuAtrasada(b)) {
      return ordemPrio[a.prioridade] - ordemPrio[b.prioridade] || (a.prazo ?? '9').localeCompare(b.prazo ?? '9')
    }
    return b.criado_em.localeCompare(a.criado_em)
  })

  const colunas: Column<Tarefa>[] = [
    {
      key: 'titulo', header: 'Tarefa', primary: true,
      render: (t) => (
        <span className="block min-w-0">
          <span className="block truncate font-medium">{t.titulo}</span>
          {t.descricao && <span className="block truncate text-xs text-muted">{t.descricao}</span>}
        </span>
      ),
    },
    { key: 'resp', header: 'Responsável', render: (t) => nomeDe(t.responsavel_id) },
    { key: 'prio', header: 'Prioridade', render: (t) => <Badge tone={PRIORIDADES[t.prioridade].tone}>{PRIORIDADES[t.prioridade].texto}</Badge> },
    {
      key: 'prazo', header: 'Prazo',
      render: (t) => (
        <span className={cn('block', atrasada(t) && 'font-medium text-danger-text')}>
          {t.prazo ? formatDateTime(t.prazo) : '—'}
          {atrasada(t) && <span className="block text-xs">Atrasada</span>}
        </span>
      ),
    },
    { key: 'status', header: 'Situação', render: (t) => <Badge tone={TOM_STATUS[t.status]}>{STATUS_TAREFA[t.status]}</Badge> },
    {
      key: 'acoes', header: 'Ações', align: 'right',
      render: (t) => {
        const aberta = abertaOuAtrasada(t)
        const meu = t.responsavel_id === user?.id
        const botao = 'min-h-10 px-2'
        return (
          <span className="inline-flex flex-wrap justify-end gap-1">
            {aberta && (gestor || meu) && t.status === 'pendente' && (
              <Button variant="ghost" className={botao} disabled={ocupado} aria-label={`Iniciar ${t.titulo}`} title="Iniciar" onClick={() => void mudar(t, 'em_andamento', 'Tarefa iniciada.')}><Play size={18} aria-hidden /></Button>
            )}
            {aberta && (gestor || meu) && (
              <Button variant="ghost" className={botao} disabled={ocupado} aria-label={`Concluir ${t.titulo}`} title="Concluir" onClick={() => void mudar(t, 'concluida', 'Tarefa concluída.')}><CheckCircle size={18} aria-hidden /></Button>
            )}
            {aberta && gestor && (
              <>
                <Button variant="ghost" className={botao} aria-label={`Editar ${t.titulo}`} title="Editar" onClick={() => { setEditando(t); setFormAberto(true) }}><Pencil size={18} aria-hidden /></Button>
                <Button variant="ghost" className={botao} disabled={ocupado} aria-label={`Cancelar ${t.titulo}`} title="Cancelar tarefa" onClick={() => setCancelando(t)}><Ban size={18} aria-hidden /></Button>
              </>
            )}
            {!aberta && gestor && (
              <Button variant="ghost" className={botao} disabled={ocupado} aria-label={`Reabrir ${t.titulo}`} title="Reabrir" onClick={() => void mudar(t, 'pendente', 'Tarefa reaberta.')}><RotateCcw size={18} aria-hidden /></Button>
            )}
            <Button variant="ghost" className={botao} aria-label={`Histórico de ${t.titulo}`} title="Histórico" onClick={() => setHistorico(t)}><History size={18} aria-hidden /></Button>
          </span>
        )
      },
    },
  ]

  const nova = () => { setEditando(null); setFormAberto(true) }

  return (
    <>
      <PageHeader
        title="Tarefas"
        description={gestor ? 'Distribua o trabalho da equipe e acompanhe o andamento.' : 'Suas tarefas e as da equipe. Inicie e conclua as que são suas.'}
        actions={gestor ? <Button icon={<Plus size={18} aria-hidden />} onClick={nova}>Nova tarefa</Button> : undefined}
      />
      <div className="mb-4 flex flex-wrap gap-2" role="group" aria-label="Filtrar tarefas">
        {filtros.map((f) => {
          const qtd = tarefas?.filter(f.fn).length
          const ativo = f.id === atual.id
          return (
            <button key={f.id} type="button" aria-pressed={ativo} onClick={() => setFiltro(f.id)}
              className={cn('min-h-10 rounded-full border px-4 text-sm font-medium transition-colors',
                ativo ? 'border-petroleo bg-petroleo text-white' : 'border-border bg-surface text-text hover:bg-bg')}>
              {f.rotulo}{qtd !== undefined && <span className={cn('ml-2 text-xs', ativo ? 'text-primary-soft' : 'text-muted')}>{qtd}</span>}
            </button>
          )
        })}
      </div>

      {erro ? (
        <EmptyState icon={ClipboardList} title="Não foi possível carregar as tarefas" description={erro} action={<Button onClick={recarregar}>Tentar novamente</Button>} />
      ) : tarefas === null ? (
        <p className="py-10 text-center text-sm text-muted" role="status">Carregando tarefas...</p>
      ) : (
        <DataTable
          columns={colunas}
          rows={linhas}
          rowKey={(t) => t.id}
          empty={<EmptyState icon={ClipboardList} title="Nenhuma tarefa aqui"
            description={gestor ? 'Crie uma tarefa e escolha quem vai cumpri-la.' : 'Quando um gerente passar uma tarefa para você, ela aparece aqui.'}
            action={gestor ? <Button icon={<Plus size={18} aria-hidden />} onClick={nova}>Criar tarefa</Button> : undefined} />}
        />
      )}

      {formAberto && <TarefaForm empresaId={empresaId} tarefa={editando} membros={membros} onClose={() => setFormAberto(false)} onSaved={() => { setFormAberto(false); recarregar() }} />}
      {historico && <HistoricoTarefaModal tarefa={historico} nomeDe={nomeDe} onClose={() => setHistorico(null)} />}
      <ConfirmDialog
        open={cancelando !== null}
        tone="danger"
        title="Cancelar tarefa?"
        message={`"${cancelando?.titulo ?? ''}" ficará como cancelada. Um gerente pode reabri-la depois.`}
        confirmLabel="Cancelar tarefa"
        onCancel={() => setCancelando(null)}
        onConfirm={() => { const t = cancelando; setCancelando(null); if (t) void mudar(t, 'cancelada', 'Tarefa cancelada.') }}
      />
    </>
  )
}
