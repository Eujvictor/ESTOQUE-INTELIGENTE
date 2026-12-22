import { Info } from 'lucide-react'
import { useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { Button } from '../../components/ui/Button'
import { Input } from '../../components/ui/Field'
import { Modal } from '../../components/ui/Modal'
import { useToast } from '../../components/ui/Toast'
import { hojeISO } from '../../lib/datas'
import { FormError } from '../auth/AuthShell'
import type { Produto } from '../produtos/api'
import { registrarLote } from './api'
import { FotoValidade } from './FotoValidade'
import { ProdutoPicker } from './ProdutoPicker'

interface Props {
  empresaId: string
  onSaved: () => void
  onClose: () => void
}

export function LoteForm({ empresaId, onSaved, onClose }: Props) {
  const toast = useToast()
  const hoje = hojeISO()
  // Uma chave por abertura do formulário: clique duplo ou nova tentativa nunca criam dois lotes.
  const chave = useRef(crypto.randomUUID())
  const [produto, setProduto] = useState<Produto | null>(null)
  const [numero, setNumero] = useState('')
  const [quantidade, setQuantidade] = useState('')
  const [validade, setValidade] = useState('')
  const [fabricacao, setFabricacao] = useState('')
  const [recebimento, setRecebimento] = useState(hoje)
  const [erro, setErro] = useState<string | null>(null)
  const [salvando, setSalvando] = useState(false)

  const jaVencido = validade !== '' && validade < hoje

  async function enviar(e: FormEvent) {
    e.preventDefault()
    setErro(null)
    const qtd = Number(quantidade.replace(',', '.'))
    if (!produto) return setErro('Escolha o produto: digite o nome e TOQUE no produto que aparece na lista.')
    if (numero.trim() === '') return setErro('Informe o número do lote (está na embalagem).')
    if (!Number.isFinite(qtd) || qtd <= 0) return setErro('A quantidade deve ser maior que zero.')
    if (produto.controla_validade && validade === '') return setErro('Informe a data de validade: este produto controla validade.')
    if (fabricacao && validade && validade < fabricacao) return setErro('A validade não pode ser anterior à fabricação.')
    if (fabricacao > hoje) return setErro('A data de fabricação não pode estar no futuro.')

    setSalvando(true)
    try {
      const r = await registrarLote(empresaId, {
        produtoId: produto.id, numero: numero.trim(), quantidade: qtd,
        validade: validade || null, fabricacao: fabricacao || null, recebimento: recebimento || null,
        chave: chave.current,
      })
      toast.success(r.repetido ? 'Este lote já havia sido registrado.' : 'Lote registrado.')
      onSaved()
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Não foi possível registrar o lote.')
    } finally {
      setSalvando(false)
    }
  }

  return (
    <Modal
      title="Novo lote"
      onClose={onClose}
      footer={<>
        <Button variant="secondary" onClick={onClose} disabled={salvando}>Cancelar</Button>
        <Button type="submit" form="form-lote" disabled={salvando}>{salvando ? 'Salvando...' : 'Registrar lote'}</Button>
      </>}
    >
      <form id="form-lote" onSubmit={enviar} className="flex flex-col gap-4" noValidate>
        <ProdutoPicker value={produto} onChange={setProduto} autoFocus />
        <div className="grid gap-4 sm:grid-cols-2">
          <Input label="Número do lote *" value={numero} onChange={(e) => setNumero(e.target.value)} maxLength={60} />
          <Input label="Quantidade *" type="number" min={0} step="any" inputMode="decimal" value={quantidade} onChange={(e) => setQuantidade(e.target.value)} />
          <Input
            label={`Data de validade${produto && !produto.controla_validade ? '' : ' *'}`}
            type="date" value={validade} onChange={(e) => setValidade(e.target.value)}
            hint={produto && !produto.controla_validade ? 'Este produto não controla validade.' : undefined}
          />
          <div className="sm:col-span-2"><FotoValidade onData={setValidade} /></div>
          <Input label="Data de fabricação" type="date" max={hoje} value={fabricacao} onChange={(e) => setFabricacao(e.target.value)} />
          <Input label="Data de recebimento" type="date" max={hoje} value={recebimento} onChange={(e) => setRecebimento(e.target.value)} />
        </div>
        {jaVencido && (
          <p role="status" className="flex items-start gap-2 rounded-lg bg-warning-soft px-3 py-2 text-sm text-warning-text">
            <Info size={18} className="mt-0.5 shrink-0" aria-hidden /> Esta validade já passou: o lote será registrado como vencido.
          </p>
        )}
        <p className="text-xs text-muted">A quantidade informada vira o saldo inicial do lote e a entrada fica registrada no histórico.</p>
        <FormError message={erro} />
      </form>
    </Modal>
  )
}
