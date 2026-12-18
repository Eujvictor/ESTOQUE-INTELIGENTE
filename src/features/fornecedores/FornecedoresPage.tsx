import { Building2, Pencil, Plus, Power } from 'lucide-react'
import { useCallback, useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import { PageHeader } from '../../components/layout/PageHeader'
import { Badge } from '../../components/ui/Badge'
import { Button } from '../../components/ui/Button'
import { ConfirmDialog } from '../../components/ui/ConfirmDialog'
import { DataTable } from '../../components/ui/DataTable'
import type { Column } from '../../components/ui/DataTable'
import { EmptyState } from '../../components/ui/EmptyState'
import { Input } from '../../components/ui/Field'
import { Modal } from '../../components/ui/Modal'
import { useToast } from '../../components/ui/Toast'
import { FormError } from '../auth/AuthShell'
import { useAuth } from '../auth/authContext'
import { alterarStatusFornecedor, listarFornecedores, salvarFornecedor } from './api'
import type { Fornecedor } from './api'

function FornecedorForm({ fornecedor, empresaId, onClose, onSaved }: {
  fornecedor: Fornecedor | null; empresaId: string; onClose: () => void; onSaved: () => void
}) {
  const toast = useToast()
  const [nome, setNome] = useState(fornecedor?.nome ?? '')
  const [documento, setDocumento] = useState(fornecedor?.documento ?? '')
  const [telefone, setTelefone] = useState(fornecedor?.telefone ?? '')
  const [email, setEmail] = useState(fornecedor?.email ?? '')
  const [erro, setErro] = useState<string | null>(null)
  const [salvando, setSalvando] = useState(false)

  async function enviar(e: FormEvent) {
    e.preventDefault()
    setErro(null)
    if (nome.trim().length < 1) return setErro('Informe o nome do fornecedor.')
    if (email.trim() && !/^\S+@\S+\.\S+$/.test(email.trim())) return setErro('Informe um e-mail válido ou deixe em branco.')
    setSalvando(true)
    try {
      await salvarFornecedor(empresaId, {
        nome: nome.trim(), documento: documento.trim() || null, telefone: telefone.trim() || null, email: email.trim() || null,
      }, fornecedor?.id)
      toast.success(fornecedor ? 'Fornecedor atualizado.' : 'Fornecedor cadastrado.')
      onSaved()
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Não foi possível salvar.')
    } finally {
      setSalvando(false)
    }
  }

  return (
    <Modal
      title={fornecedor ? 'Editar fornecedor' : 'Novo fornecedor'}
      onClose={onClose}
      footer={<>
        <Button variant="secondary" onClick={onClose} disabled={salvando}>Cancelar</Button>
        <Button type="submit" form="form-fornecedor" disabled={salvando}>{salvando ? 'Salvando...' : 'Salvar'}</Button>
      </>}
    >
      <form id="form-fornecedor" onSubmit={enviar} className="flex flex-col gap-4" noValidate>
        <Input label="Nome *" value={nome} onChange={(e) => setNome(e.target.value)} maxLength={120} autoFocus />
        <div className="grid gap-4 sm:grid-cols-2">
          <Input label="CNPJ ou CPF" value={documento} onChange={(e) => setDocumento(e.target.value)} maxLength={30} />
          <Input label="Telefone" type="tel" value={telefone} onChange={(e) => setTelefone(e.target.value)} maxLength={30} />
        </div>
        <Input label="E-mail" type="email" value={email} onChange={(e) => setEmail(e.target.value)} maxLength={160} />
        <FormError message={erro} />
      </form>
    </Modal>
  )
}

export function FornecedoresPage() {
  const { vinculo } = useAuth()
  const toast = useToast()
  const empresaId = vinculo?.empresa.id ?? ''
  const podeEditar = vinculo?.papel === 'dono' || vinculo?.papel === 'gerente'
  const [lista, setLista] = useState<Fornecedor[]>([])
  const [carregando, setCarregando] = useState(true)
  const [erro, setErro] = useState<string | null>(null)
  const [formAberto, setFormAberto] = useState(false)
  const [editando, setEditando] = useState<Fornecedor | null>(null)
  const [desativando, setDesativando] = useState<Fornecedor | null>(null)
  const [versao, setVersao] = useState(0)

  useEffect(() => {
    let atual = true
    listarFornecedores()
      .then((f) => { if (atual) { setLista(f); setErro(null) } })
      .catch((e: Error) => { if (atual) setErro(e.message) })
      .finally(() => { if (atual) setCarregando(false) })
    return () => { atual = false }
  }, [versao])

  const recarregar = useCallback(() => { setCarregando(true); setVersao((v) => v + 1) }, [])

  async function alterar(f: Fornecedor, ativo: boolean) {
    try {
      await alterarStatusFornecedor(f.id, ativo)
      toast.success(ativo ? 'Fornecedor reativado.' : 'Fornecedor desativado.')
      recarregar()
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Não foi possível alterar o fornecedor.')
    }
  }

  const colunas: Column<Fornecedor>[] = [
    { key: 'nome', header: 'Fornecedor', primary: true, render: (f) => <span className="font-medium">{f.nome}</span> },
    { key: 'doc', header: 'CNPJ/CPF', render: (f) => f.documento ?? '—' },
    { key: 'contato', header: 'Contato', render: (f) => [f.telefone, f.email].filter(Boolean).join(' · ') || '—' },
    { key: 'status', header: 'Situação', render: (f) => <Badge tone={f.ativo ? 'ok' : 'pending'}>{f.ativo ? 'Ativo' : 'Inativo'}</Badge> },
  ]
  if (podeEditar) {
    colunas.push({
      key: 'acoes', header: 'Ações', align: 'right',
      render: (f) => (
        <span className="inline-flex gap-1">
          <Button variant="ghost" className="min-h-10 px-2" aria-label={`Editar ${f.nome}`} title="Editar" onClick={() => { setEditando(f); setFormAberto(true) }}><Pencil size={18} aria-hidden /></Button>
          <Button variant="ghost" className="min-h-10 px-2" aria-label={`${f.ativo ? 'Desativar' : 'Reativar'} ${f.nome}`} title={f.ativo ? 'Desativar' : 'Reativar'}
            onClick={() => (f.ativo ? setDesativando(f) : void alterar(f, true))}><Power size={18} aria-hidden /></Button>
        </span>
      ),
    })
  }

  return (
    <>
      <PageHeader
        title="Fornecedores"
        description="De quem você recebe mercadorias."
        actions={podeEditar ? <Button icon={<Plus size={18} aria-hidden />} onClick={() => { setEditando(null); setFormAberto(true) }}>Novo fornecedor</Button> : undefined}
      />
      {erro ? (
        <EmptyState icon={Building2} title="Não foi possível carregar os fornecedores" description={erro} action={<Button onClick={recarregar}>Tentar novamente</Button>} />
      ) : carregando ? (
        <p className="py-10 text-center text-sm text-muted" role="status">Carregando fornecedores...</p>
      ) : (
        <DataTable
          columns={colunas}
          rows={lista}
          rowKey={(f) => f.id}
          empty={<EmptyState icon={Building2} title="Nenhum fornecedor cadastrado"
            description={podeEditar ? 'Cadastre seus fornecedores para registrar de onde vêm as entradas.' : 'Peça a um gerente para cadastrar os fornecedores.'}
            action={podeEditar ? <Button icon={<Plus size={18} aria-hidden />} onClick={() => { setEditando(null); setFormAberto(true) }}>Cadastrar fornecedor</Button> : undefined} />}
        />
      )}
      {formAberto && <FornecedorForm fornecedor={editando} empresaId={empresaId} onClose={() => setFormAberto(false)} onSaved={() => { setFormAberto(false); recarregar() }} />}
      <ConfirmDialog
        open={desativando !== null}
        tone="danger"
        title="Desativar fornecedor?"
        message={`"${desativando?.nome ?? ''}" deixará de aparecer ao registrar novas entradas. O histórico de recebimentos é mantido.`}
        confirmLabel="Desativar"
        onCancel={() => setDesativando(null)}
        onConfirm={() => { const f = desativando; setDesativando(null); if (f) void alterar(f, false) }}
      />
    </>
  )
}
