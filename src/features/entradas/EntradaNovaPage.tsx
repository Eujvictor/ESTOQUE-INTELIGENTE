import { Plus, Trash2 } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { PageHeader } from '../../components/layout/PageHeader'
import { Button } from '../../components/ui/Button'
import { Card } from '../../components/ui/Card'
import { ConfirmDialog } from '../../components/ui/ConfirmDialog'
import { Input, Select, Textarea } from '../../components/ui/Field'
import { useToast } from '../../components/ui/Toast'
import { hojeISO } from '../../lib/datas'
import { formatMoney } from '../../lib/format'
import { FormError } from '../auth/AuthShell'
import { useAuth } from '../auth/authContext'
import { listarFornecedores } from '../fornecedores/api'
import type { Fornecedor } from '../fornecedores/api'
import { FotoValidade } from '../lotes/FotoValidade'
import { ProdutoPicker } from '../lotes/ProdutoPicker'
import type { Produto } from '../produtos/api'
import { registrarEntrada } from './api'

interface LinhaItem {
  key: string
  produto: Produto | null
  numero: string
  quantidade: string
  validade: string
  fabricacao: string
  preco: string
}

const novaLinha = (): LinhaItem => ({ key: crypto.randomUUID(), produto: null, numero: '', quantidade: '', validade: '', fabricacao: '', preco: '' })
const numero = (t: string) => Number(t.replace(',', '.'))

export function EntradaNovaPage() {
  const { vinculo } = useAuth()
  const toast = useToast()
  const navigate = useNavigate()
  const empresaId = vinculo?.empresa.id ?? ''
  const hoje = hojeISO()
  // Uma chave por recebimento: clique duplo ou nova tentativa nunca registram duas vezes.
  const chave = useRef(crypto.randomUUID())

  const [fornecedores, setFornecedores] = useState<Fornecedor[]>([])
  const [fornecedorId, setFornecedorId] = useState('')
  const [data, setData] = useState(hoje)
  const [observacoes, setObservacoes] = useState('')
  const [itens, setItens] = useState<LinhaItem[]>([novaLinha()])
  const [erro, setErro] = useState<string | null>(null)
  const [confirmando, setConfirmando] = useState(false)
  const [salvando, setSalvando] = useState(false)

  useEffect(() => {
    listarFornecedores().then((f) => setFornecedores(f.filter((x) => x.ativo))).catch(() => { /* a lista é opcional */ })
  }, [])

  const atualizar = (key: string, campo: Partial<LinhaItem>) => setItens((l) => l.map((i) => (i.key === key ? { ...i, ...campo } : i)))
  const total = itens.reduce((s, i) => {
    const q = numero(i.quantidade), p = numero(i.preco)
    return s + (Number.isFinite(q) && Number.isFinite(p) && i.preco !== '' ? q * p : 0)
  }, 0)

  /** Confere os itens e devolve a primeira mensagem de erro, apontando o número do item. */
  function validar(): string | null {
    if (data > hoje) return 'A data de entrada não pode estar no futuro.'
    for (const [idx, i] of itens.entries()) {
      const n = idx + 1
      if (!i.produto) return `Item ${n}: escolha o produto.`
      if (i.numero.trim() === '') return `Item ${n}: informe o número do lote (está na embalagem).`
      const q = numero(i.quantidade)
      if (!Number.isFinite(q) || q <= 0) return `Item ${n}: a quantidade deve ser maior que zero.`
      if (i.produto.controla_validade && i.validade === '') return `Item ${n}: informe a validade (${i.produto.nome} controla validade).`
      if (i.fabricacao && i.validade && i.validade < i.fabricacao) return `Item ${n}: a validade não pode ser anterior à fabricação.`
      if (i.fabricacao > hoje) return `Item ${n}: a fabricação não pode estar no futuro.`
      if (i.preco !== '' && (!Number.isFinite(numero(i.preco)) || numero(i.preco) < 0)) return `Item ${n}: preço de compra inválido.`
    }
    return null
  }

  function pedirConfirmacao() {
    const e = validar()
    setErro(e)
    if (!e) setConfirmando(true)
  }

  async function confirmar() {
    setConfirmando(false)
    setSalvando(true)
    setErro(null)
    try {
      const r = await registrarEntrada(empresaId, {
        fornecedorId: fornecedorId || null,
        data,
        observacoes,
        chave: chave.current,
        itens: itens.map((i) => ({
          produto_id: i.produto!.id,
          numero_lote: i.numero.trim(),
          quantidade: numero(i.quantidade),
          data_validade: i.validade || null,
          data_fabricacao: i.fabricacao || null,
          preco_compra: i.preco === '' ? null : numero(i.preco),
        })),
      })
      toast.success(r.repetido ? 'Este recebimento já havia sido registrado.' : 'Recebimento confirmado e estoque atualizado.')
      navigate('/entradas', { replace: true })
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Não foi possível registrar o recebimento.')
      setSalvando(false)
    }
  }

  return (
    <>
      <PageHeader title="Novo recebimento" description="Registre as mercadorias recebidas. O estoque só muda quando você confirmar." />

      <div className="flex flex-col gap-6">
        <Card>
          <div className="grid gap-4 sm:grid-cols-2">
            <Select label="Fornecedor" value={fornecedorId} onChange={(e) => setFornecedorId(e.target.value)} hint={fornecedores.length === 0 ? 'Nenhum fornecedor cadastrado (opcional).' : undefined}>
              <option value="">Não informado</option>
              {fornecedores.map((f) => <option key={f.id} value={f.id}>{f.nome}</option>)}
            </Select>
            <Input label="Data da entrada" type="date" max={hoje} value={data} onChange={(e) => setData(e.target.value)} />
          </div>
          <div className="mt-4"><Textarea label="Observações (nota fiscal, etc.)" value={observacoes} onChange={(e) => setObservacoes(e.target.value)} maxLength={1000} /></div>
        </Card>

        {itens.map((i, idx) => (
          <Card key={i.key}>
            <div className="mb-3 flex items-center justify-between">
              <h2 className="font-semibold">Item {idx + 1}</h2>
              {itens.length > 1 && (
                <Button variant="ghost" className="min-h-10 px-2" aria-label={`Remover item ${idx + 1}`} onClick={() => setItens((l) => l.filter((x) => x.key !== i.key))} icon={<Trash2 size={18} aria-hidden />}>Remover</Button>
              )}
            </div>
            <div className="flex flex-col gap-4">
              <ProdutoPicker value={i.produto} onChange={(p) => atualizar(i.key, { produto: p })} />
              <div className="grid gap-4 sm:grid-cols-3">
                <Input label="Número do lote *" value={i.numero} onChange={(e) => atualizar(i.key, { numero: e.target.value })} maxLength={60} />
                <Input label="Quantidade *" type="number" min={0} step="any" inputMode="decimal" value={i.quantidade} onChange={(e) => atualizar(i.key, { quantidade: e.target.value })} />
                <Input label="Preço de compra (unid.)" type="number" min={0} step="0.01" inputMode="decimal" value={i.preco} onChange={(e) => atualizar(i.key, { preco: e.target.value })} />
                <Input label={`Validade${i.produto && !i.produto.controla_validade ? '' : ' *'}`} type="date" value={i.validade} onChange={(e) => atualizar(i.key, { validade: e.target.value })} />
                <div className="sm:col-span-3"><FotoValidade onData={(iso) => atualizar(i.key, { validade: iso })} /></div>
                <Input label="Fabricação" type="date" max={hoje} value={i.fabricacao} onChange={(e) => atualizar(i.key, { fabricacao: e.target.value })} />
              </div>
            </div>
          </Card>
        ))}

        <div>
          <Button variant="secondary" icon={<Plus size={18} aria-hidden />} onClick={() => setItens((l) => [...l, novaLinha()])} disabled={itens.length >= 100}>Adicionar produto</Button>
        </div>

        <Card className="flex flex-col gap-3">
          {total > 0 && <p className="text-sm">Valor total informado: <strong>{formatMoney(total)}</strong></p>}
          <FormError message={erro} />
          <p className="text-xs text-muted">Se o mesmo lote (mesmo produto, número e validade) já existir, a quantidade é somada a ele.</p>
          <div className="flex flex-wrap gap-2">
            <Button onClick={pedirConfirmacao} disabled={salvando}>{salvando ? 'Registrando...' : 'Confirmar recebimento'}</Button>
            <Button variant="secondary" onClick={() => navigate('/entradas')} disabled={salvando}>Cancelar</Button>
          </div>
        </Card>
      </div>

      <ConfirmDialog
        open={confirmando}
        title="Confirmar recebimento?"
        message={`O estoque será atualizado com ${itens.length} ${itens.length === 1 ? 'item' : 'itens'}. Depois de confirmado, o recebimento fica no histórico e não pode ser alterado.`}
        confirmLabel="Confirmar"
        onCancel={() => setConfirmando(false)}
        onConfirm={() => void confirmar()}
      />
    </>
  )
}
