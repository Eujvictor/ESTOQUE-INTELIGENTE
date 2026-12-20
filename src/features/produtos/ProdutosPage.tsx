import { ChevronLeft, ChevronRight, FileSpreadsheet, Package, PackagePlus, Pencil, Power, Search } from 'lucide-react'
import { lazy, Suspense, useCallback, useEffect, useState } from 'react'
import { PageHeader } from '../../components/layout/PageHeader'
import { Badge } from '../../components/ui/Badge'
import { Button } from '../../components/ui/Button'
import { ConfirmDialog } from '../../components/ui/ConfirmDialog'
import { DataTable } from '../../components/ui/DataTable'
import type { Column } from '../../components/ui/DataTable'
import { EmptyState } from '../../components/ui/EmptyState'
import { Input, Select } from '../../components/ui/Field'
import { useToast } from '../../components/ui/Toast'
import { formatNumber } from '../../lib/format'
import { useAuth } from '../auth/authContext'
import { listarLocais } from '../localizacoes/api'
import type { Local } from '../localizacoes/api'
import { atualizarProduto, listarCategorias, listarProdutos, listarUnidades, POR_PAGINA, urlsDasImagens } from './api'
import type { Categoria, FiltroProdutos, Produto, Unidade } from './api'
import { ProdutoForm } from './ProdutoForm'

// Carregada só quando o usuário clica em "Importar planilha" (traz as bibliotecas de CSV/Excel).
const ImportarProdutosModal = lazy(() => import('./ImportarProdutosModal').then((m) => ({ default: m.ImportarProdutosModal })))

function Miniatura({ url }: { url?: string }) {
  return (
    <span className="flex size-10 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-border bg-bg">
      {url ? <img src={url} alt="" className="size-full object-cover" loading="lazy" /> : <Package size={18} className="text-muted" aria-hidden />}
    </span>
  )
}

export function ProdutosPage() {
  const { vinculo, user } = useAuth()
  const toast = useToast()
  const empresaId = vinculo?.empresa.id ?? ''
  const podeEditar = vinculo?.papel === 'dono' || vinculo?.papel === 'gerente'

  const [busca, setBusca] = useState('')
  const [buscaAplicada, setBuscaAplicada] = useState('')
  const [categoriaId, setCategoriaId] = useState('')
  const [status, setStatus] = useState<FiltroProdutos['status']>('ativos')
  const [pagina, setPagina] = useState(0)
  const [versao, setVersao] = useState(0)

  const [produtos, setProdutos] = useState<Produto[]>([])
  const [total, setTotal] = useState(0)
  const [urls, setUrls] = useState<Record<string, string>>({})
  const [categorias, setCategorias] = useState<Categoria[]>([])
  const [unidades, setUnidades] = useState<Unidade[]>([])
  const [locais, setLocais] = useState<Local[]>([])
  const [carregando, setCarregando] = useState(true)
  const [erro, setErro] = useState<string | null>(null)

  const [formAberto, setFormAberto] = useState(false)
  const [editando, setEditando] = useState<Produto | null>(null)
  const [desativando, setDesativando] = useState<Produto | null>(null)
  const [importando, setImportando] = useState(false)

  // Espera o usuário parar de digitar antes de buscar.
  useEffect(() => {
    const t = window.setTimeout(() => {
      setBuscaAplicada(busca)
      setPagina(0)
    }, 350)
    return () => window.clearTimeout(t)
  }, [busca])

  useEffect(() => {
    void Promise.all([listarCategorias(), listarUnidades(), listarLocais()])
      .then(([c, u, l]) => { setCategorias(c); setUnidades(u); setLocais(l) })
      .catch(() => setErro('Não foi possível carregar categorias, unidades e locais.'))
  }, [versao])

  useEffect(() => {
    let atual = true
    listarProdutos({ busca: buscaAplicada, categoriaId, status, pagina })
      .then(async ({ produtos: lista, total: t }) => {
        const mapa = await urlsDasImagens(lista.map((p) => p.imagem_path).filter((p): p is string => !!p))
        if (!atual) return
        setProdutos(lista); setTotal(t); setUrls(mapa); setErro(null)
      })
      .catch((e: Error) => { if (atual) setErro(e.message) })
      .finally(() => { if (atual) setCarregando(false) })
    return () => { atual = false }
  }, [buscaAplicada, categoriaId, status, pagina, versao])

  const recarregar = useCallback(() => { setCarregando(true); setVersao((v) => v + 1) }, [])
  const nomeCategoria = (id: string | null) => categorias.find((c) => c.id === id)?.nome ?? '—'
  const siglaUnidade = (id: string | null) => unidades.find((u) => u.id === id)?.sigla ?? ''
  const totalPaginas = Math.max(1, Math.ceil(total / POR_PAGINA))
  const temFiltro = buscaAplicada !== '' || categoriaId !== '' || status !== 'ativos'

  async function alterarStatus(p: Produto, ativo: boolean) {
    try {
      await atualizarProduto(p.id, { ativo })
      toast.success(ativo ? 'Produto reativado.' : 'Produto desativado.')
      recarregar()
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Não foi possível alterar o produto.')
    }
  }

  const colunas: Column<Produto>[] = [
    {
      key: 'produto', header: 'Produto', primary: true,
      render: (p) => (
        <span className="flex items-center gap-3">
          <Miniatura url={p.imagem_path ? urls[p.imagem_path] : undefined} />
          <span className="min-w-0">
            <span className="block truncate font-medium">{p.nome}</span>
            {p.marca && <span className="block truncate text-xs text-muted">{p.marca}</span>}
          </span>
        </span>
      ),
    },
    { key: 'codigo', header: 'Código de barras', render: (p) => p.codigo_barras ?? '—' },
    { key: 'categoria', header: 'Categoria', render: (p) => nomeCategoria(p.categoria_id) },
    {
      key: 'limites', header: 'Mín. / Máx.', align: 'right',
      render: (p) => `${formatNumber(p.estoque_minimo)} / ${p.estoque_maximo != null ? formatNumber(p.estoque_maximo) : '—'} ${siglaUnidade(p.unidade_id)}`,
    },
    { key: 'status', header: 'Situação', render: (p) => <Badge tone={p.ativo ? 'ok' : 'pending'}>{p.ativo ? 'Ativo' : 'Inativo'}</Badge> },
  ]
  if (podeEditar) {
    colunas.push({
      key: 'acoes', header: 'Ações', align: 'right',
      render: (p) => (
        <span className="inline-flex gap-1">
          <Button variant="ghost" className="min-h-10 px-2" aria-label={`Editar ${p.nome}`} title="Editar"
            onClick={() => { setEditando(p); setFormAberto(true) }}><Pencil size={18} aria-hidden /></Button>
          <Button variant="ghost" className="min-h-10 px-2" aria-label={`${p.ativo ? 'Desativar' : 'Reativar'} ${p.nome}`} title={p.ativo ? 'Desativar' : 'Reativar'}
            onClick={() => (p.ativo ? setDesativando(p) : void alterarStatus(p, true))}><Power size={18} aria-hidden /></Button>
        </span>
      ),
    })
  }

  return (
    <>
      <PageHeader
        title="Produtos"
        description="Cadastro dos produtos do seu estabelecimento."
        actions={
          <>
            {podeEditar && <Button variant="secondary" icon={<FileSpreadsheet size={18} aria-hidden />} onClick={() => setImportando(true)}>Importar planilha</Button>}
            <Button icon={<PackagePlus size={18} aria-hidden />} onClick={() => { setEditando(null); setFormAberto(true) }}>Novo produto</Button>
          </>
        }
      />

      <div className="mb-4 grid gap-3 sm:grid-cols-[1fr_12rem_10rem]">
        <div className="relative">
          <Input label="Buscar" placeholder="Nome, marca ou código de barras" value={busca} onChange={(e) => setBusca(e.target.value)} className="pl-10" />
          <Search size={18} className="pointer-events-none absolute bottom-3 left-3 text-muted" aria-hidden />
        </div>
        <Select label="Categoria" value={categoriaId} onChange={(e) => { setCategoriaId(e.target.value); setPagina(0) }}>
          <option value="">Todas</option>
          {categorias.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}
        </Select>
        <Select label="Situação" value={status} onChange={(e) => { setStatus(e.target.value as FiltroProdutos['status']); setPagina(0) }}>
          <option value="ativos">Ativos</option>
          <option value="inativos">Inativos</option>
          <option value="todos">Todos</option>
        </Select>
      </div>

      {erro ? (
        <EmptyState icon={Package} title="Não foi possível carregar os produtos" description={erro}
          action={<Button onClick={recarregar}>Tentar novamente</Button>} />
      ) : carregando && produtos.length === 0 ? (
        <p className="py-10 text-center text-sm text-muted" role="status">Carregando produtos...</p>
      ) : (
        <>
          <DataTable
            columns={colunas}
            rows={produtos}
            rowKey={(p) => p.id}
            empty={
              temFiltro ? (
                <EmptyState icon={Search} title="Nenhum produto encontrado" description="Tente outro termo de busca ou limpe os filtros." />
              ) : (
                <EmptyState icon={Package} title="Nenhum produto cadastrado" description="Cadastre o primeiro produto para começar a controlar o estoque."
                  action={<Button icon={<PackagePlus size={18} aria-hidden />} onClick={() => { setEditando(null); setFormAberto(true) }}>Cadastrar produto</Button>} />
              )
            }
          />
          {total > 0 && (
            <div className="mt-4 flex items-center justify-between text-sm text-muted">
              <span>{formatNumber(total)} {total === 1 ? 'produto' : 'produtos'}</span>
              <span className="flex items-center gap-2">
                <Button variant="secondary" className="min-h-10 px-2" aria-label="Página anterior" disabled={pagina === 0} onClick={() => setPagina((p) => p - 1)}><ChevronLeft size={18} aria-hidden /></Button>
                Página {pagina + 1} de {totalPaginas}
                <Button variant="secondary" className="min-h-10 px-2" aria-label="Próxima página" disabled={pagina + 1 >= totalPaginas} onClick={() => setPagina((p) => p + 1)}><ChevronRight size={18} aria-hidden /></Button>
              </span>
            </div>
          )}
        </>
      )}

      {formAberto && user && (
        <ProdutoForm
          produto={editando}
          empresaId={empresaId}
          userId={user.id}
          categorias={categorias}
          unidades={unidades}
          locais={locais}
          imagemAtualUrl={editando?.imagem_path ? urls[editando.imagem_path] : undefined}
          onClose={() => setFormAberto(false)}
          onSaved={() => { setFormAberto(false); recarregar() }}
        />
      )}

      {importando && user && (
        <Suspense fallback={null}>
          <ImportarProdutosModal
            empresaId={empresaId}
            userId={user.id}
            onClose={() => setImportando(false)}
            onImported={recarregar}
            />
        </Suspense>
      )}

      <ConfirmDialog
        open={desativando !== null}
        tone="danger"
        title="Desativar produto?"
        message={`"${desativando?.nome ?? ''}" deixará de aparecer nas listas de trabalho. O histórico é mantido e você pode reativá-lo depois.`}
        confirmLabel="Desativar"
        onCancel={() => setDesativando(null)}
        onConfirm={() => { const p = desativando; setDesativando(null); if (p) void alterarStatus(p, false) }}
      />
    </>
  )
}
