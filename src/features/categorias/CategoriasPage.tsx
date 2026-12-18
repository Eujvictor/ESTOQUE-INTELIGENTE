import { Pencil, Plus, Power, Tags } from 'lucide-react'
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
import { alterarStatusCategoria, listarCategorias, salvarCategoria } from '../produtos/api'
import type { Categoria } from '../produtos/api'

function CategoriaForm({ categoria, empresaId, onClose, onSaved }: {
  categoria: Categoria | null; empresaId: string; onClose: () => void; onSaved: () => void
}) {
  const toast = useToast()
  const [nome, setNome] = useState(categoria?.nome ?? '')
  const [erro, setErro] = useState<string | null>(null)
  const [salvando, setSalvando] = useState(false)

  async function enviar(e: FormEvent) {
    e.preventDefault()
    setErro(null)
    if (nome.trim().length < 1) return setErro('Informe o nome da categoria.')
    setSalvando(true)
    try {
      await salvarCategoria(empresaId, nome.trim(), categoria?.id)
      toast.success(categoria ? 'Categoria atualizada.' : 'Categoria criada.')
      onSaved()
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Não foi possível salvar.')
    } finally {
      setSalvando(false)
    }
  }

  return (
    <Modal
      title={categoria ? 'Editar categoria' : 'Nova categoria'}
      onClose={onClose}
      footer={<>
        <Button variant="secondary" onClick={onClose} disabled={salvando}>Cancelar</Button>
        <Button type="submit" form="form-categoria" disabled={salvando}>{salvando ? 'Salvando...' : 'Salvar'}</Button>
      </>}
    >
      <form id="form-categoria" onSubmit={enviar} className="flex flex-col gap-4" noValidate>
        <Input label="Nome da categoria" value={nome} onChange={(e) => setNome(e.target.value)} maxLength={80} autoFocus />
        <FormError message={erro} />
      </form>
    </Modal>
  )
}

export function CategoriasPage() {
  const { vinculo } = useAuth()
  const toast = useToast()
  const empresaId = vinculo?.empresa.id ?? ''
  const podeEditar = vinculo?.papel === 'dono' || vinculo?.papel === 'gerente'
  const [lista, setLista] = useState<Categoria[]>([])
  const [carregando, setCarregando] = useState(true)
  const [erro, setErro] = useState<string | null>(null)
  const [formAberto, setFormAberto] = useState(false)
  const [editando, setEditando] = useState<Categoria | null>(null)
  const [desativando, setDesativando] = useState<Categoria | null>(null)
  const [versao, setVersao] = useState(0)

  useEffect(() => {
    let atual = true
    listarCategorias()
      .then((c) => { if (atual) { setLista(c); setErro(null) } })
      .catch((e: Error) => { if (atual) setErro(e.message) })
      .finally(() => { if (atual) setCarregando(false) })
    return () => { atual = false }
  }, [versao])

  const recarregar = useCallback(() => { setCarregando(true); setVersao((v) => v + 1) }, [])

  async function alterar(c: Categoria, ativa: boolean) {
    try {
      await alterarStatusCategoria(c.id, ativa)
      toast.success(ativa ? 'Categoria reativada.' : 'Categoria desativada.')
      recarregar()
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Não foi possível alterar a categoria.')
    }
  }

  const colunas: Column<Categoria>[] = [
    { key: 'nome', header: 'Categoria', primary: true, render: (c) => <span className="font-medium">{c.nome}</span> },
    { key: 'status', header: 'Situação', render: (c) => <Badge tone={c.ativa ? 'ok' : 'pending'}>{c.ativa ? 'Ativa' : 'Inativa'}</Badge> },
  ]
  if (podeEditar) {
    colunas.push({
      key: 'acoes', header: 'Ações', align: 'right',
      render: (c) => (
        <span className="inline-flex gap-1">
          <Button variant="ghost" className="min-h-10 px-2" aria-label={`Editar ${c.nome}`} title="Editar" onClick={() => { setEditando(c); setFormAberto(true) }}><Pencil size={18} aria-hidden /></Button>
          <Button variant="ghost" className="min-h-10 px-2" aria-label={`${c.ativa ? 'Desativar' : 'Reativar'} ${c.nome}`} title={c.ativa ? 'Desativar' : 'Reativar'}
            onClick={() => (c.ativa ? setDesativando(c) : void alterar(c, true))}><Power size={18} aria-hidden /></Button>
        </span>
      ),
    })
  }

  return (
    <>
      <PageHeader
        title="Categorias"
        description="Agrupe os produtos para facilitar buscas e relatórios."
        actions={podeEditar ? <Button icon={<Plus size={18} aria-hidden />} onClick={() => { setEditando(null); setFormAberto(true) }}>Nova categoria</Button> : undefined}
      />
      {erro ? (
        <EmptyState icon={Tags} title="Não foi possível carregar as categorias" description={erro} action={<Button onClick={recarregar}>Tentar novamente</Button>} />
      ) : carregando ? (
        <p className="py-10 text-center text-sm text-muted" role="status">Carregando categorias...</p>
      ) : (
        <DataTable
          columns={colunas}
          rows={lista}
          rowKey={(c) => c.id}
          empty={<EmptyState icon={Tags} title="Nenhuma categoria cadastrada"
            description={podeEditar ? 'Crie categorias como Bebidas, Laticínios ou Limpeza.' : 'Peça a um gerente para criar as categorias.'}
            action={podeEditar ? <Button icon={<Plus size={18} aria-hidden />} onClick={() => { setEditando(null); setFormAberto(true) }}>Criar categoria</Button> : undefined} />}
        />
      )}
      {formAberto && (
        <CategoriaForm categoria={editando} empresaId={empresaId} onClose={() => setFormAberto(false)} onSaved={() => { setFormAberto(false); recarregar() }} />
      )}
      <ConfirmDialog
        open={desativando !== null}
        tone="danger"
        title="Desativar categoria?"
        message={`"${desativando?.nome ?? ''}" deixará de aparecer ao cadastrar novos produtos. Produtos já cadastrados mantêm a categoria.`}
        confirmLabel="Desativar"
        onCancel={() => setDesativando(null)}
        onConfirm={() => { const c = desativando; setDesativando(null); if (c) void alterar(c, false) }}
      />
    </>
  )
}
