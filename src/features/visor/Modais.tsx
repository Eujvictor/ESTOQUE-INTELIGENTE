import { Trash2 } from 'lucide-react'
import { useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import { Button } from '../../components/ui/Button'
import { Input, Select } from '../../components/ui/Field'
import { Modal } from '../../components/ui/Modal'
import { cn } from '../../lib/cn'
import { formatarData, hojeISO, textoPrazo } from '../../lib/datas'
import { buscarProdutoExterno } from '../../services/produtoExterno'
import { FormError } from '../auth/AuthShell'
import { FotoValidade } from '../lotes/FotoValidade'
import { adicionarValidade, removerValidade, salvarItem, salvarSecao } from './api'
import type { ItemVisor, SecaoVisor } from './api'

/** Criar ou renomear uma seção (Cervejas 350, Sucos...). */
export function SecaoModal({ empresaId, secao, onClose, onSaved }: { empresaId: string; secao: SecaoVisor | null; onClose: () => void; onSaved: () => void }) {
  const [nome, setNome] = useState(secao?.nome ?? '')
  const [erro, setErro] = useState<string | null>(null)
  const [salvando, setSalvando] = useState(false)

  async function enviar(e: FormEvent) {
    e.preventDefault()
    setErro(null)
    setSalvando(true)
    try {
      await salvarSecao(empresaId, nome, secao?.id ?? null)
      onSaved()
    } catch (er) {
      setErro(er instanceof Error ? er.message : 'Não foi possível salvar a seção.')
    } finally {
      setSalvando(false)
    }
  }

  return (
    <Modal title={secao ? 'Renomear seção' : 'Nova seção'} onClose={onClose}
      footer={<>
        <Button variant="secondary" onClick={onClose} disabled={salvando}>Cancelar</Button>
        <Button type="submit" form="form-secao" disabled={salvando}>{salvando ? 'Salvando...' : 'Salvar'}</Button>
      </>}>
      <form id="form-secao" onSubmit={enviar} className="flex flex-col gap-4" noValidate>
        <Input label="Nome da seção *" placeholder="Ex.: Cervejas 350, Sucos 1 LT, Ices" value={nome} onChange={(e) => setNome(e.target.value)} maxLength={80} autoFocus />
        {erro && <FormError message={erro} />}
      </form>
    </Modal>
  )
}

/** Criar ou editar um item do Visor. Ao criar por código lido, o nome vem sugerido da base externa. */
export function ItemModal({ empresaId, secoes, item, secaoInicial, codigoInicial, onClose, onSaved }: {
  empresaId: string; secoes: SecaoVisor[]; item: ItemVisor | null; secaoInicial: string; codigoInicial: string
  onClose: () => void; onSaved: (itemId: string) => void
}) {
  const [nome, setNome] = useState(item?.nome ?? '')
  const [codigo, setCodigo] = useState(item?.codigo_barras ?? codigoInicial)
  const [secaoId, setSecaoId] = useState(secaoInicial)
  const [buscando, setBuscando] = useState(false)
  const [aviso, setAviso] = useState<string | null>(null)
  const [erro, setErro] = useState<string | null>(null)
  const [salvando, setSalvando] = useState(false)

  useEffect(() => {
    if (item || !codigoInicial) return
    let atual = true
    setBuscando(true)
    buscarProdutoExterno(codigoInicial)
      .then((p) => {
        if (!atual) return
        if (p) { setNome([p.nome, p.marca].filter(Boolean).join(' - ').slice(0, 160)); setAviso('Nome sugerido pela base Open Food Facts. Confira e corrija se precisar.') }
        else setAviso('Este código não foi encontrado na base externa. Digite o nome.')
      })
      .catch(() => { if (atual) setAviso('Não foi possível buscar o nome agora. Digite o nome.') })
      .finally(() => { if (atual) setBuscando(false) })
    return () => { atual = false }
  }, [item, codigoInicial])

  async function enviar(e: FormEvent) {
    e.preventDefault()
    setErro(null)
    if (!secaoId) return setErro('Escolha a seção.')
    if (nome.trim() === '') return setErro('Informe o nome do item.')
    setSalvando(true)
    try {
      onSaved(await salvarItem(empresaId, { id: item?.id ?? null, secaoId, nome, codigo }))
    } catch (er) {
      setErro(er instanceof Error ? er.message : 'Não foi possível salvar o item.')
    } finally {
      setSalvando(false)
    }
  }

  return (
    <Modal title={item ? 'Editar item' : 'Novo item do Visor'} onClose={onClose}
      footer={<>
        <Button variant="secondary" onClick={onClose} disabled={salvando}>Cancelar</Button>
        <Button type="submit" form="form-item-visor" disabled={salvando || buscando}>{salvando ? 'Salvando...' : 'Salvar'}</Button>
      </>}>
      <form id="form-item-visor" onSubmit={enviar} className="flex flex-col gap-4" noValidate>
        <Input label="Código de barras" inputMode="numeric" value={codigo} onChange={(e) => setCodigo(e.target.value)} maxLength={32} />
        {buscando && <p role="status" className="text-sm text-muted">Procurando o nome pelo código...</p>}
        {aviso && <p role="status" className="text-sm text-muted">{aviso}</p>}
        <Input label="Nome *" value={nome} onChange={(e) => setNome(e.target.value)} maxLength={160} autoFocus={!codigoInicial} />
        <Select label="Seção *" value={secaoId} onChange={(e) => setSecaoId(e.target.value)}>
          <option value="">Escolha...</option>
          {secoes.map((s) => <option key={s.id} value={s.id}>{s.nome}</option>)}
        </Select>
        {erro && <FormError message={erro} />}
      </form>
    </Modal>
  )
}

/** Cartão do item: validades lançadas e adição por foto ou digitando. */
export function CartaoItem({ empresaId, item, secaoNome, podeGerenciar, textoSituacao, onClose, onChanged, onEditar, onRemover }: {
  empresaId: string; item: ItemVisor; secaoNome: string; podeGerenciar: boolean; textoSituacao: (dias: number) => string
  onClose: () => void; onChanged: () => void; onEditar: () => void; onRemover: () => void
}) {
  const [data, setData] = useState('')
  const [erro, setErro] = useState<string | null>(null)
  const [ocupado, setOcupado] = useState(false)

  async function adicionar(iso: string) {
    setErro(null)
    if (!iso) return setErro('Escolha a data de validade.')
    setOcupado(true)
    try {
      await adicionarValidade(empresaId, item.id, iso)
      setData('')
      onChanged()
    } catch (er) {
      setErro(er instanceof Error ? er.message : 'Não foi possível salvar a validade.')
    } finally {
      setOcupado(false)
    }
  }

  async function remover(id: string) {
    setErro(null)
    setOcupado(true)
    try {
      await removerValidade(empresaId, id)
      onChanged()
    } catch (er) {
      setErro(er instanceof Error ? er.message : 'Não foi possível remover.')
    } finally {
      setOcupado(false)
    }
  }

  return (
    <Modal title={item.nome} onClose={onClose}
      footer={<>
        {podeGerenciar && <Button variant="secondary" onClick={onEditar} disabled={ocupado}>Editar</Button>}
        {podeGerenciar && <Button variant="danger" onClick={onRemover} disabled={ocupado} icon={<Trash2 size={18} aria-hidden />}>Remover item</Button>}
        <Button onClick={onClose}>Fechar</Button>
      </>}>
      <div className="flex flex-col gap-4">
        <p className="text-sm text-muted">Seção: <span className="font-medium text-text">{secaoNome}</span>{item.codigo_barras ? ` · Código ${item.codigo_barras}` : ''}</p>
        <div>
          <h3 className="mb-2 text-sm font-semibold">Validades</h3>
          {item.validades.length === 0 ? (
            <p className="text-sm text-muted">Nenhuma validade lançada ainda.</p>
          ) : (
            <ul className="divide-y divide-border rounded-lg border border-border">
              {item.validades.map((v) => (
                <li key={v.id} className="flex items-center justify-between gap-3 px-3 py-2">
                  <span>
                    <span className={cn('block font-semibold tabular-nums', v.dias_para_vencer < 0 && 'text-danger-text')}>{formatarData(v.data_validade)}</span>
                    <span className="block text-xs text-muted">{textoSituacao(v.dias_para_vencer)}</span>
                  </span>
                  <Button variant="ghost" className="min-h-10 px-2" aria-label={`Remover validade ${formatarData(v.data_validade)}`} onClick={() => void remover(v.id)} disabled={ocupado}>
                    <Trash2 size={18} aria-hidden />
                  </Button>
                </li>
              ))}
            </ul>
          )}
        </div>
        <div className="flex flex-col gap-3 rounded-lg bg-bg p-3">
          <h3 className="text-sm font-semibold">Adicionar validade</h3>
          <FotoValidade onData={(iso) => void adicionar(iso)} />
          <div className="flex items-end gap-2">
            <div className="min-w-0 flex-1">
              <Input label="Ou digite a data" type="date" value={data} min={hojeISO().slice(0, 4) + '-01-01'} onChange={(e) => setData(e.target.value)} />
            </div>
            <Button onClick={() => void adicionar(data)} disabled={ocupado || !data}>Adicionar</Button>
          </div>
        </div>
        {erro && <FormError message={erro} />}
      </div>
    </Modal>
  )
}

/** Digitar o código de barras (alternativa à câmera). */
export function CodigoModal({ onClose, onCodigo }: { onClose: () => void; onCodigo: (c: string) => void }) {
  const [codigo, setCodigo] = useState('')
  return (
    <Modal title="Digitar código de barras" onClose={onClose}
      footer={<>
        <Button variant="secondary" onClick={onClose}>Cancelar</Button>
        <Button type="submit" form="form-codigo" disabled={codigo.trim().length < 4}>Continuar</Button>
      </>}>
      <form id="form-codigo" onSubmit={(e) => { e.preventDefault(); onCodigo(codigo.trim()) }} noValidate>
        <Input label="Código de barras" inputMode="numeric" value={codigo} onChange={(e) => setCodigo(e.target.value)} maxLength={32} autoFocus />
      </form>
    </Modal>
  )
}

export { textoPrazo }
