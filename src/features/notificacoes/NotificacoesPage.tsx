import { Bell, CalendarClock, CheckCheck, ClipboardList, MonitorPlay, Package } from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { PageHeader } from '../../components/layout/PageHeader'
import { Button } from '../../components/ui/Button'
import { EmptyState } from '../../components/ui/EmptyState'
import { Checkbox } from '../../components/ui/Field'
import { useToast } from '../../components/ui/Toast'
import { cn } from '../../lib/cn'
import { formatDateTime } from '../../lib/format'
import { AvisosNoCelular } from './AvisosNoCelular'
import { listarNotificacoes, marcarLida, marcarTodasLidas } from './api'
import type { Notificacao } from './api'
import { useNotificacoes } from './notificacoesContext'

const ICONES: Record<string, LucideIcon> = { validade: CalendarClock, estoque: Package, tarefa: ClipboardList, visor: MonitorPlay }
const DESTINOS: Record<string, string> = { lote: '/validades', produto: '/reposicao', tarefa: '/tarefas', visor_item: '/visor' }

export function NotificacoesPage() {
  const toast = useToast()
  const navigate = useNavigate()
  const { atualizar } = useNotificacoes()
  const [itens, setItens] = useState<Notificacao[] | null>(null)
  const [erro, setErro] = useState<string | null>(null)
  const [versao, setVersao] = useState(0)
  const [soNaoLidas, setSoNaoLidas] = useState(false)

  useEffect(() => {
    let atual = true
    listarNotificacoes()
      .then((r) => { if (atual) { setItens(r); setErro(null) } })
      .catch((e: Error) => { if (atual) setErro(e.message) })
    return () => { atual = false }
  }, [versao])

  async function abrir(n: Notificacao) {
    try {
      if (!n.lida_em) { await marcarLida(n.id); void atualizar() }
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Não foi possível marcar como lida.')
    }
    const destino = n.referencia_tipo ? DESTINOS[n.referencia_tipo] : undefined
    if (destino) navigate(destino)
    else setVersao((v) => v + 1)
  }

  async function lerTodas() {
    try {
      await marcarTodasLidas()
      void atualizar()
      setVersao((v) => v + 1)
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Não foi possível marcar como lidas.')
    }
  }

  const naoLidas = (itens ?? []).filter((n) => !n.lida_em).length
  const lista = (itens ?? []).filter((n) => !soNaoLidas || !n.lida_em)

  return (
    <>
      <PageHeader
        title="Notificações"
        description="Avisos de validade, estoque baixo e tarefas. Cada aviso aparece uma vez."
        actions={<Button variant="secondary" icon={<CheckCheck size={18} aria-hidden />} disabled={naoLidas === 0} onClick={() => void lerTodas()}>Marcar todas como lidas</Button>}
      />
      <AvisosNoCelular />
      <div className="mb-4">
        <Checkbox label="Mostrar só as não lidas" checked={soNaoLidas} onChange={(e) => setSoNaoLidas(e.target.checked)} />
      </div>
      {erro ? (
        <EmptyState icon={Bell} title="Não foi possível carregar as notificações" description={erro} action={<Button onClick={() => setVersao((v) => v + 1)}>Tentar novamente</Button>} />
      ) : itens === null ? (
        <p className="py-10 text-center text-sm text-muted" role="status">Carregando...</p>
      ) : lista.length === 0 ? (
        <EmptyState icon={Bell} title={soNaoLidas ? 'Nada novo por aqui' : 'Nenhuma notificação'} description="Quando algo precisar da sua atenção, o aviso aparece aqui e no sino." />
      ) : (
        <ul className="divide-y divide-border overflow-hidden rounded-card border border-border bg-surface shadow-card">
          {lista.map((n) => {
            const Icone = ICONES[n.tipo] ?? Bell
            return (
              <li key={n.id}>
                <button type="button" onClick={() => void abrir(n)}
                  className={cn('flex w-full items-start gap-3 px-4 py-3 text-left hover:bg-bg', !n.lida_em && 'bg-primary-soft/30')}>
                  <Icone size={20} className="mt-0.5 shrink-0 text-muted" aria-hidden />
                  <span className="min-w-0 flex-1">
                    <span className={cn('block text-sm', !n.lida_em && 'font-semibold')}>{n.titulo}</span>
                    {n.mensagem && <span className="block text-sm text-muted">{n.mensagem}</span>}
                    <span className="block text-xs text-muted">{formatDateTime(n.criado_em)}</span>
                  </span>
                  {!n.lida_em && <span className="mt-1.5 size-2.5 shrink-0 rounded-full bg-primary" role="img" aria-label="Não lida" />}
                </button>
              </li>
            )
          })}
        </ul>
      )}
    </>
  )
}
