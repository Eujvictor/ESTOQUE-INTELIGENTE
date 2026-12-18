import { useEffect, useState } from 'react'
import { Badge } from '../../components/ui/Badge'
import type { StatusTone } from '../../components/ui/Badge'
import { Button } from '../../components/ui/Button'
import { Modal } from '../../components/ui/Modal'
import { formatDateTime, formatNumber } from '../../lib/format'
import { formatarData } from '../../lib/datas'
import { historicoLote } from './api'
import type { Lote, MovimentacaoLote } from './api'

const tipos: Record<MovimentacaoLote['tipo'], { label: string; tone: StatusTone }> = {
  entrada: { label: 'Entrada', tone: 'ok' },
  saida: { label: 'Saída', tone: 'pending' },
  perda: { label: 'Perda', tone: 'critical' },
  transferencia: { label: 'Transferência', tone: 'pending' },
  ajuste: { label: 'Ajuste', tone: 'warning' },
}

export function HistoricoLoteModal({ empresaId, lote, onClose }: { empresaId: string; lote: Lote; onClose: () => void }) {
  const [itens, setItens] = useState<MovimentacaoLote[] | null>(null)
  const [erro, setErro] = useState<string | null>(null)

  useEffect(() => {
    let atual = true
    historicoLote(empresaId, lote.id)
      .then((m) => { if (atual) setItens(m) })
      .catch((e: Error) => { if (atual) setErro(e.message) })
    return () => { atual = false }
  }, [empresaId, lote.id])

  return (
    <Modal title={`Histórico do lote ${lote.numero_lote}`} onClose={onClose} footer={<Button onClick={onClose}>Fechar</Button>}>
      <dl className="mb-4 grid grid-cols-[auto_1fr] gap-x-6 gap-y-1 text-sm">
        <dt className="text-muted">Produto</dt><dd>{lote.produto_nome}</dd>
        <dt className="text-muted">Validade</dt><dd>{formatarData(lote.data_validade)}</dd>
        <dt className="text-muted">Recebido em</dt><dd>{formatarData(lote.data_recebimento)}</dd>
        <dt className="text-muted">Quantidade</dt><dd>{formatNumber(lote.quantidade_disponivel)} disponível de {formatNumber(lote.quantidade_recebida)} recebido</dd>
      </dl>
      {erro ? (
        <p role="alert" className="text-sm text-danger-text">{erro}</p>
      ) : itens === null ? (
        <p className="text-sm text-muted" role="status">Carregando...</p>
      ) : itens.length === 0 ? (
        <p className="text-sm text-muted">Nenhuma movimentação registrada.</p>
      ) : (
        <ul className="divide-y divide-border rounded-lg border border-border text-sm">
          {itens.map((m) => (
            <li key={m.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-3 py-2.5">
              <Badge tone={tipos[m.tipo].tone}>{tipos[m.tipo].label}</Badge>
              <span className="font-medium">{formatNumber(m.quantidade)}</span>
              <span className="text-muted">{formatDateTime(m.criado_em)}</span>
              <span className="text-muted">{m.usuario ?? 'Usuário removido'}</span>
              {m.observacao && <span className="w-full text-muted">{m.observacao}</span>}
            </li>
          ))}
        </ul>
      )}
    </Modal>
  )
}
