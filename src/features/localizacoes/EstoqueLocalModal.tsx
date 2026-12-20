import { ArrowLeftRight } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Button } from '../../components/ui/Button'
import { Modal } from '../../components/ui/Modal'
import { formatarData, textoPrazo } from '../../lib/datas'
import { formatNumber } from '../../lib/format'
import { FormError } from '../auth/AuthShell'
import { estoqueDoLocal } from './api'
import type { ItemDoLocal, Local } from './api'
import { TransferirModal } from './TransferirModal'

interface Props {
  empresaId: string
  /** null = itens sem local definido. */
  local: Local | null
  locais: Local[]
  onClose: () => void
}

export function EstoqueLocalModal({ empresaId, local, locais, onClose }: Props) {
  const [itens, setItens] = useState<ItemDoLocal[] | null>(null)
  const [erro, setErro] = useState<string | null>(null)
  const [versao, setVersao] = useState(0)
  const [transferindo, setTransferindo] = useState<ItemDoLocal | null>(null)
  const localId = local?.id ?? null

  useEffect(() => {
    let atual = true
    estoqueDoLocal(empresaId, localId)
      .then((r) => { if (atual) { setItens(r); setErro(null) } })
      .catch((e: Error) => { if (atual) { setItens([]); setErro(e.message) } })
    return () => { atual = false }
  }, [empresaId, localId, versao])

  return (
    <Modal title={local ? `Estoque em ${local.nome}` : 'Itens sem local definido'} onClose={onClose}
      footer={<Button variant="secondary" onClick={onClose}>Fechar</Button>}>
      {itens === null ? (
        <p className="py-6 text-center text-sm text-muted" role="status">Carregando...</p>
      ) : itens.length === 0 && !erro ? (
        <p className="py-6 text-center text-sm text-muted">Nenhum item com saldo aqui.</p>
      ) : (
        <ul className="divide-y divide-border">
          {itens.map((i) => (
            <li key={i.lote_id} className="flex items-center justify-between gap-3 py-3 text-sm">
              <span className="min-w-0">
                <span className="block truncate font-medium">{i.produto}</span>
                <span className="block text-xs text-muted">
                  Lote {i.numero_lote} · {i.data_validade ? `${formatarData(i.data_validade)} (${textoPrazo(i.dias_para_vencer)})` : 'sem validade'}
                </span>
              </span>
              <span className="flex shrink-0 items-center gap-2">
                <span className="font-semibold">{formatNumber(i.quantidade)}</span>
                <Button variant="ghost" className="min-h-10 px-2" aria-label={`Transferir ${i.produto}, lote ${i.numero_lote}`} title="Transferir" onClick={() => setTransferindo(i)}>
                  <ArrowLeftRight size={18} aria-hidden />
                </Button>
              </span>
            </li>
          ))}
        </ul>
      )}
      <FormError message={erro} />
      {transferindo && (
        <TransferirModal
          empresaId={empresaId}
          lote={{ id: transferindo.lote_id, produto: transferindo.produto, numeroLote: transferindo.numero_lote, quantidade: transferindo.quantidade, localId }}
          locais={locais}
          onClose={() => setTransferindo(null)}
          onDone={() => { setTransferindo(null); setVersao((v) => v + 1) }}
        />
      )}
    </Modal>
  )
}
