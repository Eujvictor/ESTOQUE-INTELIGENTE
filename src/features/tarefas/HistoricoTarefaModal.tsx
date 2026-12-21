import { useEffect, useState } from 'react'
import { Button } from '../../components/ui/Button'
import { Modal } from '../../components/ui/Modal'
import { formatDateTime } from '../../lib/format'
import { FormError } from '../auth/AuthShell'
import { historicoDaTarefa, STATUS_TAREFA } from './api'
import type { EventoTarefa, Tarefa } from './api'

function descrever(e: EventoTarefa): string {
  if (e.acao === 'criada') return 'Tarefa criada'
  if (e.acao === 'editada') return `Editou: ${(e.detalhes?.campos ?? []).join(', ') || 'dados da tarefa'}`
  if (e.acao === 'status' && e.detalhes?.de && e.detalhes.para) {
    return `Mudou de "${STATUS_TAREFA[e.detalhes.de]}" para "${STATUS_TAREFA[e.detalhes.para]}"`
  }
  return e.acao
}

export function HistoricoTarefaModal({ tarefa, nomeDe, onClose }: { tarefa: Tarefa; nomeDe: (id: string | null) => string; onClose: () => void }) {
  const [eventos, setEventos] = useState<EventoTarefa[] | null>(null)
  const [erro, setErro] = useState<string | null>(null)

  useEffect(() => {
    let atual = true
    historicoDaTarefa(tarefa.id)
      .then((r) => { if (atual) setEventos(r) })
      .catch((e: Error) => { if (atual) { setEventos([]); setErro(e.message) } })
    return () => { atual = false }
  }, [tarefa.id])

  return (
    <Modal title={`Histórico: ${tarefa.titulo}`} onClose={onClose} footer={<Button variant="secondary" onClick={onClose}>Fechar</Button>}>
      {eventos === null ? (
        <p className="py-6 text-center text-sm text-muted" role="status">Carregando...</p>
      ) : eventos.length === 0 && !erro ? (
        <p className="py-6 text-center text-sm text-muted">Sem registros.</p>
      ) : (
        <ul className="divide-y divide-border">
          {eventos.map((e) => (
            <li key={e.id} className="py-3 text-sm">
              <p className="font-medium">{descrever(e)}</p>
              <p className="text-xs text-muted">{nomeDe(e.usuario_id)} · {formatDateTime(e.criado_em)}</p>
            </li>
          ))}
        </ul>
      )}
      <FormError message={erro} />
    </Modal>
  )
}
