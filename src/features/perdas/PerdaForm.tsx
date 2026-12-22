import { ImagePlus, Trash2 } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { Button } from '../../components/ui/Button'
import { ConfirmDialog } from '../../components/ui/ConfirmDialog'
import { Input, Select, Textarea } from '../../components/ui/Field'
import { Modal } from '../../components/ui/Modal'
import { useToast } from '../../components/ui/Toast'
import { formatarData } from '../../lib/datas'
import { formatNumber } from '../../lib/format'
import { FormError } from '../auth/AuthShell'
import { listarLotes } from '../lotes/api'
import type { Lote } from '../lotes/api'
import { ProdutoPicker } from '../lotes/ProdutoPicker'
import { enviarImagem, removerImagem } from '../produtos/api'
import type { Produto } from '../produtos/api'
import { prepararImagem } from '../produtos/imagem'
import { MOTIVOS, registrarPerda } from './api'
import type { Motivo } from './api'

interface Props {
  empresaId: string
  onDone: () => void
  onClose: () => void
}

export function PerdaForm({ empresaId, onDone, onClose }: Props) {
  const toast = useToast()
  const chave = useRef(crypto.randomUUID())
  const fotoEnviada = useRef<string | null>(null)
  const inputFoto = useRef<HTMLInputElement>(null)
  const [produto, setProduto] = useState<Produto | null>(null)
  const [lotes, setLotes] = useState<Lote[] | null>(null)
  const [loteId, setLoteId] = useState('')
  const [quantidade, setQuantidade] = useState('')
  const [motivo, setMotivo] = useState<Motivo>('vencido')
  const [valor, setValor] = useState('')
  const [obs, setObs] = useState('')
  const [foto, setFoto] = useState<Blob | null>(null)
  const [previa, setPrevia] = useState<string | null>(null)
  const [erro, setErro] = useState<string | null>(null)
  const [confirmando, setConfirmando] = useState(false)
  const [salvando, setSalvando] = useState(false)

  useEffect(() => {
    if (!produto) return
    let atual = true
    listarLotes(empresaId, { situacao: 'todos', busca: '', pagina: 0, produtoId: produto.id })
      .then((r) => { if (atual) setLotes(r.itens) })
      .catch((e: Error) => { if (atual) { setLotes([]); setErro(e.message) } })
    return () => { atual = false }
  }, [empresaId, produto])

  const lote = lotes?.find((l) => l.id === loteId)

  function trocarProduto(p: Produto | null) {
    setProduto(p); setLotes(null); setLoteId(''); setErro(null)
  }

  function escolherLote(id: string) {
    setLoteId(id)
    const l = lotes?.find((x) => x.id === id)
    // Lote vencido: o motivo mais provável já vem marcado (pode trocar).
    if (l && l.dias_para_vencer !== null && l.dias_para_vencer < 0) setMotivo('vencido')
  }

  async function escolherFoto(arquivo: File | undefined) {
    if (!arquivo) return
    setErro(null)
    try {
      const blob = await prepararImagem(arquivo)
      if (previa) URL.revokeObjectURL(previa)
      fotoEnviada.current = null
      setFoto(blob)
      setPrevia(URL.createObjectURL(blob))
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Não foi possível usar esta imagem.')
    }
  }

  function tirarFoto() {
    if (previa) URL.revokeObjectURL(previa)
    fotoEnviada.current = null
    setFoto(null); setPrevia(null)
    if (inputFoto.current) inputFoto.current.value = ''
  }

  function validar(e: FormEvent) {
    e.preventDefault()
    setErro(null)
    const qtd = Number(quantidade.replace(',', '.'))
    const v = valor.trim() === '' ? null : Number(valor.replace(',', '.'))
    if (!lote) return setErro('Escolha o produto (toque nele na lista) e depois o lote.')
    if (!Number.isFinite(qtd) || qtd <= 0) return setErro('A quantidade deve ser maior que zero.')
    if (qtd > lote.quantidade_disponivel) return setErro(`Este lote tem apenas ${formatNumber(lote.quantidade_disponivel)}.`)
    if (v !== null && (!Number.isFinite(v) || v < 0)) return setErro('O valor estimado deve ser zero ou maior.')
    if (motivo === 'outros' && obs.trim() === '') return setErro('Descreva o que aconteceu no campo de observações.')
    setConfirmando(true)
  }

  async function gravar() {
    setConfirmando(false)
    if (!lote) return
    setSalvando(true)
    try {
      if (foto && !fotoEnviada.current) fotoEnviada.current = await enviarImagem(empresaId, foto, 'perdas')
      const r = await registrarPerda(empresaId, {
        loteId: lote.id,
        quantidade: Number(quantidade.replace(',', '.')),
        motivo,
        valor: valor.trim() === '' ? null : Number(valor.replace(',', '.')),
        observacoes: obs.trim() || null,
        fotoPath: fotoEnviada.current,
        chave: chave.current,
      })
      toast.success(r.repetido ? 'Esta perda já havia sido registrada.' : 'Perda registrada e estoque atualizado.')
      onDone()
    } catch (e) {
      // Falhou: tenta não deixar a foto solta no armazenamento (sem permissão, apenas ignora).
      if (fotoEnviada.current) { void removerImagem(fotoEnviada.current).catch(() => undefined); fotoEnviada.current = null }
      setErro(e instanceof Error ? e.message : 'Não foi possível registrar a perda.')
    } finally {
      setSalvando(false)
    }
  }

  const vencido = (l: Lote) => l.dias_para_vencer !== null && l.dias_para_vencer < 0

  return (
    <Modal
      title="Registrar perda"
      onClose={onClose}
      footer={<>
        <Button variant="secondary" onClick={onClose} disabled={salvando}>Cancelar</Button>
        <Button type="submit" form="form-perda" variant="danger" disabled={salvando}>{salvando ? 'Registrando...' : 'Registrar perda'}</Button>
      </>}
    >
      <form id="form-perda" onSubmit={validar} className="flex flex-col gap-4" noValidate>
        <ProdutoPicker value={produto} onChange={trocarProduto} autoFocus />
        {produto && lotes === null && <p className="text-sm text-muted" role="status">Carregando lotes...</p>}
        {produto && lotes !== null && (lotes.length === 0 ? (
          <p role="alert" className="rounded-lg bg-warning-soft px-3 py-2 text-sm text-warning-text">Este produto não tem lotes com saldo.</p>
        ) : (
          <Select label="Qual lote? *" value={loteId} onChange={(e) => escolherLote(e.target.value)}>
            <option value="">Escolha o lote</option>
            {lotes.map((l) => (
              <option key={l.id} value={l.id}>
                Lote {l.numero_lote} · validade {formatarData(l.data_validade)}{vencido(l) ? ' (VENCIDO)' : ''} · {formatNumber(l.quantidade_disponivel)} disp.
              </option>
            ))}
          </Select>
        ))}
        <div className="grid gap-4 sm:grid-cols-2">
          <Input label="Quantidade perdida *" type="number" min={0} step="any" inputMode="decimal" value={quantidade} onChange={(e) => setQuantidade(e.target.value)} />
          <Select label="Motivo *" value={motivo} onChange={(e) => setMotivo(e.target.value as Motivo)}>
            {Object.entries(MOTIVOS).map(([v, r]) => <option key={v} value={v}>{r}</option>)}
          </Select>
        </div>
        <Input label="Valor estimado (R$)" type="number" min={0} step="0.01" inputMode="decimal" value={valor} onChange={(e) => setValor(e.target.value)}
          hint="Opcional. Em branco: usamos o preço de compra do lote, quando ele foi informado na entrada." />
        <Textarea label={motivo === 'outros' ? 'O que aconteceu? *' : 'Observações'} value={obs} onChange={(e) => setObs(e.target.value)} maxLength={1000} />

        <div>
          <p className="mb-1.5 text-sm font-medium">Foto (opcional)</p>
          <div className="flex items-center gap-4">
            <div className="flex size-20 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-border bg-bg">
              {previa ? <img src={previa} alt="Foto da perda" className="size-full object-cover" /> : <ImagePlus size={26} className="text-muted" aria-hidden />}
            </div>
            <div className="flex flex-col gap-2">
              <input ref={inputFoto} type="file" accept="image/*" capture="environment" className="sr-only" id="foto-perda"
                onChange={(e) => void escolherFoto(e.target.files?.[0])} />
              <Button variant="secondary" onClick={() => inputFoto.current?.click()} icon={<ImagePlus size={18} aria-hidden />}>{previa ? 'Trocar foto' : 'Tirar ou escolher foto'}</Button>
              {previa && <Button variant="ghost" onClick={tirarFoto} icon={<Trash2 size={18} aria-hidden />}>Remover foto</Button>}
            </div>
          </div>
        </div>
        <FormError message={erro} />
      </form>
      <ConfirmDialog
        open={confirmando}
        tone="danger"
        title="Registrar esta perda?"
        message={`${quantidade || '0'} unidade(s) de ${produto?.nome ?? ''} sairão do estoque (${MOTIVOS[motivo].toLowerCase()}). Esta ação não pode ser desfeita.`}
        confirmLabel="Registrar perda"
        onCancel={() => setConfirmando(false)}
        onConfirm={() => void gravar()}
      />
    </Modal>
  )
}
