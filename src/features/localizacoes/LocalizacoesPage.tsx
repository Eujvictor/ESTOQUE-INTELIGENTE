import { Boxes, MapPin, Pencil, Plus, Power } from 'lucide-react'
import { useCallback, useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import { PageHeader } from '../../components/layout/PageHeader'
import { Badge } from '../../components/ui/Badge'
import { Button } from '../../components/ui/Button'
import { ConfirmDialog } from '../../components/ui/ConfirmDialog'
import { DataTable } from '../../components/ui/DataTable'
import type { Column } from '../../components/ui/DataTable'
import { EmptyState } from '../../components/ui/EmptyState'
import { Input, Select, Textarea } from '../../components/ui/Field'
import { Modal } from '../../components/ui/Modal'
import { useToast } from '../../components/ui/Toast'
import { FormError } from '../auth/AuthShell'
import { useAuth } from '../auth/authContext'
import { alterarStatusLocal, listarLocais, salvarLocal, TIPOS_LOCAL } from './api'
import type { Local, TipoLocal } from './api'
import { EstoqueLocalModal } from './EstoqueLocalModal'

function LocalForm({ local, empresaId, onClose, onSaved }: {
  local: Local | null; empresaId: string; onClose: () => void; onSaved: () => void
}) {
  const toast = useToast()
  const [nome, setNome] = useState(local?.nome ?? '')
  const [tipo, setTipo] = useState<TipoLocal>(local?.tipo ?? 'deposito')
  const [descricao, setDescricao] = useState(local?.descricao ?? '')
  const [erro, setErro] = useState<string | null>(null)
  const [salvando, setSalvando] = useState(false)

  async function enviar(e: FormEvent) {
    e.preventDefault()
    setErro(null)
    if (nome.trim().length < 1) return setErro('Informe o nome do local.')
    setSalvando(true)
    try {
      await salvarLocal(empresaId, { nome: nome.trim(), tipo, descricao: descricao.trim() || null }, local?.id)
      toast.success(local ? 'Local atualizado.' : 'Local criado.')
      onSaved()
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Não foi possível salvar.')
    } finally {
      setSalvando(false)
    }
  }

  return (
    <Modal
      title={local ? 'Editar local' : 'Novo local'}
      onClose={onClose}
      footer={<>
        <Button variant="secondary" onClick={onClose} disabled={salvando}>Cancelar</Button>
        <Button type="submit" form="form-local" disabled={salvando}>{salvando ? 'Salvando...' : 'Salvar'}</Button>
      </>}
    >
      <form id="form-local" onSubmit={enviar} className="flex flex-col gap-4" noValidate>
        <Input label="Nome *" placeholder="Ex.: Prateleira 3, Câmara fria" value={nome} onChange={(e) => setNome(e.target.value)} maxLength={80} autoFocus />
        <Select label="Tipo" value={tipo} onChange={(e) => setTipo(e.target.value as TipoLocal)}>
          {Object.entries(TIPOS_LOCAL).map(([v, r]) => <option key={v} value={v}>{r}</option>)}
        </Select>
        <Textarea label="Descrição" value={descricao} onChange={(e) => setDescricao(e.target.value)} maxLength={300} />
        <FormError message={erro} />
      </form>
    </Modal>
  )
}

export function LocalizacoesPage() {
  const { vinculo } = useAuth()
  const toast = useToast()
  const empresaId = vinculo?.empresa.id ?? ''
  const podeEditar = vinculo?.papel === 'dono' || vinculo?.papel === 'gerente'
  const [lista, setLista] = useState<Local[]>([])
  const [carregando, setCarregando] = useState(true)
  const [erro, setErro] = useState<string | null>(null)
  const [formAberto, setFormAberto] = useState(false)
  const [editando, setEditando] = useState<Local | null>(null)
  const [desativando, setDesativando] = useState<Local | null>(null)
  /** undefined = fechado; null = itens sem local. */
  const [vendo, setVendo] = useState<Local | null | undefined>(undefined)
  const [versao, setVersao] = useState(0)

  useEffect(() => {
    let atual = true
    listarLocais()
      .then((l) => { if (atual) { setLista(l); setErro(null) } })
      .catch((e: Error) => { if (atual) setErro(e.message) })
      .finally(() => { if (atual) setCarregando(false) })
    return () => { atual = false }
  }, [versao])

  const recarregar = useCallback(() => { setCarregando(true); setVersao((v) => v + 1) }, [])
  const novo = () => { setEditando(null); setFormAberto(true) }

  async function alterar(l: Local, ativa: boolean) {
    try {
      await alterarStatusLocal(l.id, ativa)
      toast.success(ativa ? 'Local reativado.' : 'Local desativado.')
      recarregar()
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Não foi possível alterar o local.')
    }
  }

  const colunas: Column<Local>[] = [
    {
      key: 'nome', header: 'Local', primary: true,
      render: (l) => (
        <span className="block min-w-0">
          <span className="block truncate font-medium">{l.nome}</span>
          {l.descricao && <span className="block truncate text-xs text-muted">{l.descricao}</span>}
        </span>
      ),
    },
    { key: 'tipo', header: 'Tipo', render: (l) => TIPOS_LOCAL[l.tipo] },
    { key: 'status', header: 'Situação', render: (l) => <Badge tone={l.ativa ? 'ok' : 'pending'}>{l.ativa ? 'Ativo' : 'Inativo'}</Badge> },
    {
      key: 'acoes', header: 'Ações', align: 'right',
      render: (l) => (
        <span className="inline-flex gap-1">
          <Button variant="ghost" className="min-h-10 px-2" aria-label={`Ver estoque de ${l.nome}`} title="Ver estoque" onClick={() => setVendo(l)}><Boxes size={18} aria-hidden /></Button>
          {podeEditar && (
            <>
              <Button variant="ghost" className="min-h-10 px-2" aria-label={`Editar ${l.nome}`} title="Editar" onClick={() => { setEditando(l); setFormAberto(true) }}><Pencil size={18} aria-hidden /></Button>
              <Button variant="ghost" className="min-h-10 px-2" aria-label={`${l.ativa ? 'Desativar' : 'Reativar'} ${l.nome}`} title={l.ativa ? 'Desativar' : 'Reativar'}
                onClick={() => (l.ativa ? setDesativando(l) : void alterar(l, true))}><Power size={18} aria-hidden /></Button>
            </>
          )}
        </span>
      ),
    },
  ]

  return (
    <>
      <PageHeader
        title="Localizações"
        description="Onde os produtos ficam guardados. Use o ícone de caixas para ver o estoque de um local e transferir itens."
        actions={<>
          <Button variant="secondary" icon={<Boxes size={18} aria-hidden />} onClick={() => setVendo(null)}>Itens sem local</Button>
          {podeEditar && <Button icon={<Plus size={18} aria-hidden />} onClick={novo}>Novo local</Button>}
        </>}
      />
      {erro ? (
        <EmptyState icon={MapPin} title="Não foi possível carregar os locais" description={erro} action={<Button onClick={recarregar}>Tentar novamente</Button>} />
      ) : carregando ? (
        <p className="py-10 text-center text-sm text-muted" role="status">Carregando locais...</p>
      ) : (
        <DataTable
          columns={colunas}
          rows={lista}
          rowKey={(l) => l.id}
          empty={<EmptyState icon={MapPin} title="Nenhum local cadastrado"
            description={podeEditar ? 'Crie locais como Depósito, Prateleira 1 ou Câmara fria.' : 'Peça a um gerente para cadastrar os locais.'}
            action={podeEditar ? <Button icon={<Plus size={18} aria-hidden />} onClick={novo}>Criar local</Button> : undefined} />}
        />
      )}
      {formAberto && <LocalForm local={editando} empresaId={empresaId} onClose={() => setFormAberto(false)} onSaved={() => { setFormAberto(false); recarregar() }} />}
      {vendo !== undefined && <EstoqueLocalModal empresaId={empresaId} local={vendo} locais={lista} onClose={() => setVendo(undefined)} />}
      <ConfirmDialog
        open={desativando !== null}
        tone="danger"
        title="Desativar local?"
        message={`"${desativando?.nome ?? ''}" não poderá receber novas transferências. O que já está lá continua registrado e pode ser transferido para outro local.`}
        confirmLabel="Desativar"
        onCancel={() => setDesativando(null)}
        onConfirm={() => { const l = desativando; setDesativando(null); if (l) void alterar(l, false) }}
      />
    </>
  )
}
