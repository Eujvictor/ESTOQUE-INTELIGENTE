import { useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { Button } from '../../components/ui/Button'
import { Input, Select } from '../../components/ui/Field'
import { Modal } from '../../components/ui/Modal'
import { useToast } from '../../components/ui/Toast'
import { formatNumber } from '../../lib/format'
import { FormError } from '../auth/AuthShell'
import { TIPOS_LOCAL, transferirEstoque } from './api'
import type { Local, LoteTransferivel } from './api'

interface Props {
  empresaId: string
  lote: LoteTransferivel
  locais: Local[]
  onDone: () => void
  onClose: () => void
}

export function TransferirModal({ empresaId, lote, locais, onDone, onClose }: Props) {
  const toast = useToast()
  const chave = useRef(crypto.randomUUID())
  const [destino, setDestino] = useState('')
  const [quantidade, setQuantidade] = useState(String(lote.quantidade))
  const [erro, setErro] = useState<string | null>(null)
  const [salvando, setSalvando] = useState(false)

  const origem = locais.find((l) => l.id === lote.localId)?.nome ?? 'Sem local definido'
  const destinos = locais.filter((l) => l.ativa && l.id !== lote.localId)

  async function enviar(e: FormEvent) {
    e.preventDefault()
    setErro(null)
    const qtd = Number(quantidade.replace(',', '.'))
    if (!destino) return setErro('Escolha o local de destino.')
    if (!Number.isFinite(qtd) || qtd <= 0) return setErro('A quantidade deve ser maior que zero.')
    if (qtd > lote.quantidade) return setErro(`Este lote tem apenas ${formatNumber(lote.quantidade)}.`)
    setSalvando(true)
    try {
      const r = await transferirEstoque(empresaId, { loteId: lote.id, destinoId: destino, quantidade: qtd, chave: chave.current })
      toast.success(r.repetido ? 'Esta transferência já havia sido registrada.' : 'Transferência registrada.')
      onDone()
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Não foi possível transferir.')
    } finally {
      setSalvando(false)
    }
  }

  return (
    <Modal
      title="Transferir estoque"
      onClose={onClose}
      footer={<>
        <Button variant="secondary" onClick={onClose} disabled={salvando}>Cancelar</Button>
        {destinos.length > 0 && <Button type="submit" form="form-transferir" disabled={salvando}>{salvando ? 'Transferindo...' : 'Transferir'}</Button>}
      </>}
    >
      <form id="form-transferir" onSubmit={enviar} className="flex flex-col gap-4" noValidate>
        <p className="rounded-lg bg-bg px-3 py-2 text-sm">
          <span className="block font-medium">{lote.produto}</span>
          <span className="block text-muted">Lote {lote.numeroLote} · {formatNumber(lote.quantidade)} em {origem}</span>
        </p>
        {destinos.length === 0 ? (
          <p role="alert" className="rounded-lg bg-warning-soft px-3 py-2 text-sm text-warning-text">
            Não há outro local ativo. Cadastre um em Estoque → Localizações.
          </p>
        ) : (
          <>
            <Select label="Para onde? *" value={destino} onChange={(e) => setDestino(e.target.value)}>
              <option value="">Escolha o destino</option>
              {destinos.map((l) => <option key={l.id} value={l.id}>{l.nome} ({TIPOS_LOCAL[l.tipo]})</option>)}
            </Select>
            <Input label="Quantidade *" type="number" min={0} step="any" inputMode="decimal" value={quantidade}
              onChange={(e) => setQuantidade(e.target.value)} hint="Já vem com o saldo todo. Diminua para mover só uma parte." />
          </>
        )}
        <FormError message={erro} />
      </form>
    </Modal>
  )
}
