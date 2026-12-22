import { CheckCircle } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { Button } from '../../components/ui/Button'
import { Input, Select } from '../../components/ui/Field'
import { Modal } from '../../components/ui/Modal'
import { formatarData } from '../../lib/datas'
import { formatNumber } from '../../lib/format'
import { FormError } from '../auth/AuthShell'
import { listarLotes } from '../lotes/api'
import type { Lote } from '../lotes/api'
import { ProdutoPicker } from '../lotes/ProdutoPicker'
import type { Produto } from '../produtos/api'
import { registrarSaida } from './api'
import type { ResultadoSaida } from './api'

interface Props {
  empresaId: string
  onDone: () => void
  onClose: () => void
}

const MOTIVOS = ['Venda', 'Consumo interno', 'Outro'] as const

export function SaidaForm({ empresaId, onDone, onClose }: Props) {
  const chave = useRef(crypto.randomUUID())
  const [produto, setProduto] = useState<Produto | null>(null)
  const [lotes, setLotes] = useState<Lote[] | null>(null)
  const [loteId, setLoteId] = useState('')
  const [quantidade, setQuantidade] = useState('')
  const [motivo, setMotivo] = useState<(typeof MOTIVOS)[number]>('Venda')
  const [detalhe, setDetalhe] = useState('')
  const [erro, setErro] = useState<string | null>(null)
  const [salvando, setSalvando] = useState(false)
  const [resultado, setResultado] = useState<ResultadoSaida | null>(null)

  // Ao escolher o produto, mostra os lotes com saldo (para escolha manual, se quiser).
  useEffect(() => {
    if (!produto) return
    let atual = true
    listarLotes(empresaId, { situacao: 'todos', busca: '', pagina: 0, produtoId: produto.id })
      .then((r) => { if (atual) setLotes(r.itens) })
      .catch((e: Error) => { if (atual) { setLotes([]); setErro(e.message) } })
    return () => { atual = false }
  }, [empresaId, produto])

  function trocarProduto(p: Produto | null) {
    setProduto(p)
    setLotes(null)
    setLoteId('')
    setErro(null)
  }

  const utilizaveis = (lotes ?? []).filter((l) => l.dias_para_vencer === null || l.dias_para_vencer >= 0)
  const totalUtilizavel = utilizaveis.reduce((s, l) => s + l.quantidade_disponivel, 0)
  const vencidos = (lotes ?? []).filter((l) => l.dias_para_vencer !== null && l.dias_para_vencer < 0)

  async function enviar(e: FormEvent) {
    e.preventDefault()
    setErro(null)
    const qtd = Number(quantidade.replace(',', '.'))
    if (!produto) return setErro('Escolha o produto: digite o nome e TOQUE no produto que aparece na lista.')
    if (!Number.isFinite(qtd) || qtd <= 0) return setErro('A quantidade deve ser maior que zero.')
    if (motivo === 'Outro' && detalhe.trim() === '') return setErro('Descreva o motivo da saída.')
    setSalvando(true)
    try {
      const r = await registrarSaida(empresaId, {
        produtoId: produto.id, quantidade: qtd, loteId: loteId || null,
        motivo: motivo === 'Outro' ? detalhe.trim() : motivo, chave: chave.current,
      })
      setResultado(r)
      onDone()
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Não foi possível registrar a saída.')
    } finally {
      setSalvando(false)
    }
  }

  if (resultado) {
    return (
      <Modal title="Saída registrada" onClose={onClose} footer={<Button onClick={onClose}>Fechar</Button>}>
        {resultado.repetido ? (
          <p className="text-sm">Esta saída já havia sido registrada. Nada foi baixado de novo.</p>
        ) : (
          <div className="flex flex-col gap-3 text-sm">
            <p className="flex items-center gap-2 font-medium"><CheckCircle size={20} className="text-primary" aria-hidden /> {formatNumber(resultado.total ?? 0)} unidade(s) de {produto?.nome}</p>
            <p className="text-muted">Retirado de:</p>
            <ul className="divide-y divide-border rounded-lg border border-border">
              {resultado.lotes?.map((l) => (
                <li key={l.lote_id} className="flex justify-between px-3 py-2"><span>Lote {l.numero_lote}</span><span className="font-medium">{formatNumber(l.quantidade)}</span></li>
              ))}
            </ul>
          </div>
        )}
      </Modal>
    )
  }

  return (
    <Modal
      title="Registrar saída"
      onClose={onClose}
      footer={<>
        <Button variant="secondary" onClick={onClose} disabled={salvando}>Cancelar</Button>
        <Button type="submit" form="form-saida" disabled={salvando}>{salvando ? 'Registrando...' : 'Registrar saída'}</Button>
      </>}
    >
      <form id="form-saida" onSubmit={enviar} className="flex flex-col gap-4" noValidate>
        <ProdutoPicker value={produto} onChange={trocarProduto} autoFocus />
        {produto && lotes === null && <p className="text-sm text-muted" role="status">Carregando lotes...</p>}
        {produto && lotes !== null && (
          <>
            {totalUtilizavel === 0 ? (
              <p role="alert" className="rounded-lg bg-warning-soft px-3 py-2 text-sm text-warning-text">
                Este produto não tem saldo disponível para saída{vencidos.length > 0 ? ' (só há lotes vencidos: registre-os como perda)' : ''}.
              </p>
            ) : (
              <Select label="De qual lote?" value={loteId} onChange={(e) => setLoteId(e.target.value)} hint={`Disponível para saída: ${formatNumber(totalUtilizavel)}`}>
                <option value="">Automático: o que vence primeiro (FEFO)</option>
                {utilizaveis.map((l) => (
                  <option key={l.id} value={l.id}>Lote {l.numero_lote} · validade {formatarData(l.data_validade)} · {formatNumber(l.quantidade_disponivel)} disp.</option>
                ))}
              </Select>
            )}
            {vencidos.length > 0 && totalUtilizavel > 0 && (
              <p className="text-xs text-muted">{vencidos.length} lote(s) vencido(s) não aparecem aqui: não podem sair como venda.</p>
            )}
          </>
        )}
        <div className="grid gap-4 sm:grid-cols-2">
          <Input label="Quantidade *" type="number" min={0} step="any" inputMode="decimal" value={quantidade} onChange={(e) => setQuantidade(e.target.value)} />
          <Select label="Motivo" value={motivo} onChange={(e) => setMotivo(e.target.value as (typeof MOTIVOS)[number])}>
            {MOTIVOS.map((m) => <option key={m}>{m}</option>)}
          </Select>
        </div>
        {motivo === 'Outro' && <Input label="Descreva o motivo *" value={detalhe} onChange={(e) => setDetalhe(e.target.value)} maxLength={300} />}
        <FormError message={erro} />
      </form>
    </Modal>
  )
}
