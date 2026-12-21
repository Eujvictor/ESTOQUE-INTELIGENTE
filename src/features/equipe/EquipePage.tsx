import { Pencil, Plus, UserPlus, Users, X } from 'lucide-react'
import { useCallback, useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import { PageHeader } from '../../components/layout/PageHeader'
import { Badge } from '../../components/ui/Badge'
import { Button } from '../../components/ui/Button'
import { DataTable } from '../../components/ui/DataTable'
import type { Column } from '../../components/ui/DataTable'
import { EmptyState } from '../../components/ui/EmptyState'
import { Checkbox, Input, Select } from '../../components/ui/Field'
import { Modal } from '../../components/ui/Modal'
import { useToast } from '../../components/ui/Toast'
import { papelLabel } from '../../types/auth'
import type { Papel } from '../../types/auth'
import { FormError } from '../auth/AuthShell'
import { useAuth } from '../auth/authContext'
import { alterarMembro, cancelarConvite, convidarMembro, listarEquipe } from './api'
import type { Convite, Equipe, Membro } from './api'

function ConviteForm({ empresaId, souDono, onClose, onDone }: { empresaId: string; souDono: boolean; onClose: () => void; onDone: () => void }) {
  const toast = useToast()
  const [email, setEmail] = useState('')
  const [papel, setPapel] = useState<Papel>('funcionario')
  const [erro, setErro] = useState<string | null>(null)
  const [salvando, setSalvando] = useState(false)

  async function enviar(e: FormEvent) {
    e.preventDefault()
    setErro(null)
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email.trim())) return setErro('Informe um e-mail válido.')
    setSalvando(true)
    try {
      const r = await convidarMembro(empresaId, email, papel)
      toast.success(r.adicionado
        ? 'Pessoa adicionada à equipe.'
        : 'Convite criado. Quando essa pessoa se cadastrar com este e-mail, entrará na equipe automaticamente.')
      onDone()
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Não foi possível convidar.')
    } finally {
      setSalvando(false)
    }
  }

  return (
    <Modal
      title="Adicionar pessoa à equipe"
      onClose={onClose}
      footer={<>
        <Button variant="secondary" onClick={onClose} disabled={salvando}>Cancelar</Button>
        <Button type="submit" form="form-convite" disabled={salvando}>{salvando ? 'Enviando...' : 'Adicionar'}</Button>
      </>}
    >
      <form id="form-convite" onSubmit={enviar} className="flex flex-col gap-4" noValidate>
        <Input label="E-mail da pessoa *" type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoFocus maxLength={254}
          hint="Se a pessoa já tem conta, entra agora. Se não, entra assim que se cadastrar com este e-mail." />
        <Select label="Papel" value={papel} onChange={(e) => setPapel(e.target.value as Papel)}
          hint="Funcionário registra entradas, saídas, perdas e executa tarefas. Gerente também cadastra e gerencia.">
          <option value="funcionario">Funcionário</option>
          {souDono && <option value="gerente">Gerente</option>}
        </Select>
        <FormError message={erro} />
      </form>
    </Modal>
  )
}

function AcessoForm({ empresaId, membro, onClose, onDone }: { empresaId: string; membro: Membro; onClose: () => void; onDone: () => void }) {
  const toast = useToast()
  const [papel, setPapel] = useState<Papel>(membro.papel)
  const [ativo, setAtivo] = useState(membro.ativo)
  const [erro, setErro] = useState<string | null>(null)
  const [salvando, setSalvando] = useState(false)

  async function enviar(e: FormEvent) {
    e.preventDefault()
    setErro(null)
    setSalvando(true)
    try {
      await alterarMembro(empresaId, membro.usuario_id, papel, ativo)
      toast.success('Acesso atualizado.')
      onDone()
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Não foi possível salvar.')
    } finally {
      setSalvando(false)
    }
  }

  return (
    <Modal
      title={`Acesso de ${membro.nome}`}
      onClose={onClose}
      footer={<>
        <Button variant="secondary" onClick={onClose} disabled={salvando}>Cancelar</Button>
        <Button type="submit" form="form-acesso" disabled={salvando}>{salvando ? 'Salvando...' : 'Salvar'}</Button>
      </>}
    >
      <form id="form-acesso" onSubmit={enviar} className="flex flex-col gap-4" noValidate>
        <Select label="Papel" value={papel} onChange={(e) => setPapel(e.target.value as Papel)}>
          <option value="funcionario">Funcionário</option>
          <option value="gerente">Gerente</option>
        </Select>
        <Checkbox label="Acesso ativo" hint="Desmarque para impedir que a pessoa entre no sistema. O histórico dela é mantido." checked={ativo} onChange={(e) => setAtivo(e.target.checked)} />
        <FormError message={erro} />
      </form>
    </Modal>
  )
}

export function EquipePage() {
  const { vinculo, user } = useAuth()
  const toast = useToast()
  const empresaId = vinculo?.empresa.id ?? ''
  const souDono = vinculo?.papel === 'dono'
  const gestor = souDono || vinculo?.papel === 'gerente'
  const [equipe, setEquipe] = useState<Equipe | null>(null)
  const [erro, setErro] = useState<string | null>(null)
  const [versao, setVersao] = useState(0)
  const [convidando, setConvidando] = useState(false)
  const [editando, setEditando] = useState<Membro | null>(null)

  useEffect(() => {
    let atual = true
    listarEquipe(empresaId)
      .then((e) => { if (atual) { setEquipe(e); setErro(null) } })
      .catch((e: Error) => { if (atual) setErro(e.message) })
    return () => { atual = false }
  }, [empresaId, versao])

  const recarregar = useCallback(() => setVersao((v) => v + 1), [])

  async function cancelar(c: Convite) {
    try {
      await cancelarConvite(empresaId, c.id)
      toast.success('Convite cancelado.')
      recarregar()
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Não foi possível cancelar.')
    }
  }

  const colunas: Column<Membro>[] = [
    {
      key: 'nome', header: 'Pessoa', primary: true,
      render: (m) => (
        <span className="block min-w-0">
          <span className="block truncate font-medium">{m.nome}{m.usuario_id === user?.id && <span className="text-muted"> (você)</span>}</span>
          {m.email && <span className="block truncate text-xs text-muted">{m.email}</span>}
        </span>
      ),
    },
    { key: 'papel', header: 'Papel', render: (m) => papelLabel[m.papel] },
    { key: 'status', header: 'Situação', render: (m) => <Badge tone={m.ativo ? 'ok' : 'pending'}>{m.ativo ? 'Ativo' : 'Desativado'}</Badge> },
  ]
  if (souDono) {
    colunas.push({
      key: 'acoes', header: 'Ações', align: 'right',
      render: (m) => (m.papel === 'dono' || m.usuario_id === user?.id ? '—' : (
        <Button variant="ghost" className="min-h-10 px-2" aria-label={`Alterar acesso de ${m.nome}`} title="Alterar acesso" onClick={() => setEditando(m)}>
          <Pencil size={18} aria-hidden />
        </Button>
      )),
    })
  }

  const colunasConvites: Column<Convite>[] = [
    { key: 'email', header: 'E-mail', primary: true, render: (c) => <span className="font-medium">{c.email}</span> },
    { key: 'papel', header: 'Papel', render: (c) => papelLabel[c.papel] },
    {
      key: 'acoes', header: 'Ações', align: 'right',
      render: (c) => (
        <Button variant="ghost" className="min-h-10 px-2" aria-label={`Cancelar convite de ${c.email}`} title="Cancelar convite" onClick={() => void cancelar(c)}>
          <X size={18} aria-hidden />
        </Button>
      ),
    },
  ]

  return (
    <>
      <PageHeader
        title="Usuários"
        description="Quem trabalha com você no sistema e o que cada um pode fazer."
        actions={gestor ? <Button icon={<UserPlus size={18} aria-hidden />} onClick={() => setConvidando(true)}>Adicionar pessoa</Button> : undefined}
      />
      {erro ? (
        <EmptyState icon={Users} title="Não foi possível carregar a equipe" description={erro} action={<Button onClick={recarregar}>Tentar novamente</Button>} />
      ) : equipe === null ? (
        <p className="py-10 text-center text-sm text-muted" role="status">Carregando equipe...</p>
      ) : (
        <div className="flex flex-col gap-8">
          <DataTable columns={colunas} rows={equipe.membros} rowKey={(m) => m.usuario_id}
            empty={<EmptyState icon={Users} title="Ninguém por aqui" description="A equipe aparecerá aqui." />} />
          {gestor && equipe.convites.length > 0 && (
            <section aria-label="Convites pendentes">
              <h2 className="mb-1 text-base font-semibold">Convites pendentes</h2>
              <p className="mb-3 text-sm text-muted">Estas pessoas ainda não têm conta. Ao se cadastrarem com o e-mail abaixo, entram na equipe.</p>
              <DataTable columns={colunasConvites} rows={equipe.convites} rowKey={(c) => c.id} empty={null} />
            </section>
          )}
          <section className="rounded-card border border-border bg-surface p-4 text-sm shadow-card">
            <h2 className="mb-2 flex items-center gap-2 font-semibold"><Plus size={16} aria-hidden /> O que cada papel pode fazer</h2>
            <ul className="list-disc space-y-1 pl-5 text-muted">
              <li><strong className="text-text">Dono:</strong> tudo, inclusive gerenciar a equipe.</li>
              <li><strong className="text-text">Gerente:</strong> cadastros, tarefas, adicionar funcionários e ver relatórios.</li>
              <li><strong className="text-text">Funcionário:</strong> registrar entradas, saídas, perdas e transferências, e cumprir as tarefas dele.</li>
            </ul>
          </section>
        </div>
      )}
      {convidando && <ConviteForm empresaId={empresaId} souDono={souDono} onClose={() => setConvidando(false)} onDone={() => { setConvidando(false); recarregar() }} />}
      {editando && <AcessoForm empresaId={empresaId} membro={editando} onClose={() => setEditando(null)} onDone={() => { setEditando(null); recarregar() }} />}
    </>
  )
}
