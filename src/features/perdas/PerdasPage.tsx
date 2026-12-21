import { ChevronLeft, ChevronRight, Image as ImageIcon, Plus, Search, Trash2 } from 'lucide-react'
import { useEffect, useState } from 'react'
import { PageHeader } from '../../components/layout/PageHeader'
import { Badge } from '../../components/ui/Badge'
import { Button } from '../../components/ui/Button'
import { DataTable } from '../../components/ui/DataTable'
import type { Column } from '../../components/ui/DataTable'
import { EmptyState } from '../../components/ui/EmptyState'
import { Input, Select } from '../../components/ui/Field'
import { useToast } from '../../components/ui/Toast'
import { formatDateTime, formatMoney, formatNumber } from '../../lib/format'
import { useAuth } from '../auth/authContext'
import { urlsDasImagens } from '../produtos/api'
import { listarPerdas, MOTIVOS, PERDAS_POR_PAGINA } from './api'
import type { FiltroPerdas, Perda } from './api'
import { PerdaForm } from './PerdaForm'

function Resumo({ rotulo, valor }: { rotulo: string; valor: string }) {
  return (
    <div className="rounded-card border border-border bg-surface p-4 shadow-card">
      <p className="text-sm text-muted">{rotulo}</p>
      <p className="mt-1 text-2xl font-semibold tracking-tight">{valor}</p>
    </div>
  )
}

export function PerdasPage() {
  const { vinculo } = useAuth()
  const toast = useToast()
  const empresaId = vinculo?.empresa.id ?? ''
  const [motivo, setMotivo] = useState<FiltroPerdas['motivo']>('')
  const [de, setDe] = useState('')
  const [ate, setAte] = useState('')
  const [pagina, setPagina] = useState(0)
  const [versao, setVersao] = useState(0)
  const [dados, setDados] = useState<{ total: number; valor_total: number; itens: Perda[] } | null>(null)
  const [erro, setErro] = useState<string | null>(null)
  const [formAberto, setFormAberto] = useState(false)

  useEffect(() => {
    let atual = true
    listarPerdas(empresaId, { motivo, de, ate, pagina })
      .then((r) => { if (atual) { setDados(r); setErro(null) } })
      .catch((e: Error) => { if (atual) setErro(e.message) })
    return () => { atual = false }
  }, [empresaId, motivo, de, ate, pagina, versao])

  async function verFoto(p: Perda) {
    if (!p.foto_path) return
    const mapa = await urlsDasImagens([p.foto_path])
    const url = mapa[p.foto_path]
    if (url) window.open(url, '_blank', 'noopener')
    else toast.error('Não foi possível abrir a foto.')
  }

  const colunas: Column<Perda>[] = [
    { key: 'data', header: 'Quando', render: (p) => formatDateTime(p.ocorreu_em) },
    {
      key: 'produto', header: 'Produto', primary: true,
      render: (p) => (
        <span className="block min-w-0">
          <span className="block truncate font-medium">{p.produto_nome}</span>
          <span className="block truncate text-xs text-muted">Lote {p.numero_lote}{p.observacoes ? ` · ${p.observacoes}` : ''}</span>
        </span>
      ),
    },
    { key: 'qtd', header: 'Quantidade', align: 'right', render: (p) => formatNumber(p.quantidade) },
    { key: 'motivo', header: 'Motivo', render: (p) => <Badge tone="critical">{MOTIVOS[p.motivo]}</Badge> },
    { key: 'valor', header: 'Valor estimado', align: 'right', render: (p) => (p.valor_estimado === null ? '—' : formatMoney(p.valor_estimado)) },
    { key: 'resp', header: 'Responsável', render: (p) => p.usuario ?? '—' },
    {
      key: 'foto', header: 'Foto', align: 'right',
      render: (p) => (p.foto_path ? (
        <Button variant="ghost" className="min-h-10 px-2" aria-label={`Ver foto da perda de ${p.produto_nome}`} title="Ver foto" onClick={() => void verFoto(p)}>
          <ImageIcon size={18} aria-hidden />
        </Button>
      ) : '—'),
    },
  ]

  const temFiltro = motivo !== '' || de !== '' || ate !== ''
  const totalPaginas = dados ? Math.max(1, Math.ceil(dados.total / PERDAS_POR_PAGINA)) : 1

  return (
    <>
      <PageHeader
        title="Perdas"
        description="Produtos vencidos, danificados ou desaparecidos. Cada registro baixa o estoque do lote automaticamente."
        actions={<Button icon={<Plus size={18} aria-hidden />} onClick={() => setFormAberto(true)}>Registrar perda</Button>}
      />
      <div className="mb-4 grid gap-3 sm:grid-cols-3">
        <Select label="Motivo" value={motivo} onChange={(e) => { setMotivo(e.target.value as FiltroPerdas['motivo']); setPagina(0) }}>
          <option value="">Todos</option>
          {Object.entries(MOTIVOS).map(([v, r]) => <option key={v} value={v}>{r}</option>)}
        </Select>
        <Input label="De" type="date" value={de} onChange={(e) => { setDe(e.target.value); setPagina(0) }} />
        <Input label="Até" type="date" value={ate} onChange={(e) => { setAte(e.target.value); setPagina(0) }} />
      </div>

      {erro ? (
        <EmptyState icon={Trash2} title="Não foi possível carregar as perdas" description={erro} action={<Button onClick={() => setVersao((v) => v + 1)}>Tentar novamente</Button>} />
      ) : dados === null ? (
        <p className="py-10 text-center text-sm text-muted" role="status">Carregando perdas...</p>
      ) : (
        <>
          <div className="mb-4 grid gap-3 sm:grid-cols-2">
            <Resumo rotulo="Registros" valor={formatNumber(dados.total)} />
            <Resumo rotulo="Valor estimado perdido" valor={formatMoney(dados.valor_total)} />
          </div>
          <DataTable
            columns={colunas}
            rows={dados.itens}
            rowKey={(p) => p.id}
            empty={temFiltro
              ? <EmptyState icon={Search} title="Nenhuma perda encontrada" description="Tente outros filtros." />
              : <EmptyState icon={Trash2} title="Nenhuma perda registrada" description="Quando um produto vencer ou estragar, registre aqui para o estoque e os relatórios ficarem corretos." />}
          />
          {dados.total > 0 && (
            <div className="mt-4 flex items-center justify-between text-sm text-muted">
              <span>{formatNumber(dados.total)} {dados.total === 1 ? 'registro' : 'registros'}</span>
              <span className="flex items-center gap-2">
                <Button variant="secondary" className="min-h-10 px-2" aria-label="Página anterior" disabled={pagina === 0} onClick={() => setPagina((p) => p - 1)}><ChevronLeft size={18} aria-hidden /></Button>
                Página {pagina + 1} de {totalPaginas}
                <Button variant="secondary" className="min-h-10 px-2" aria-label="Próxima página" disabled={pagina + 1 >= totalPaginas} onClick={() => setPagina((p) => p + 1)}><ChevronRight size={18} aria-hidden /></Button>
              </span>
            </div>
          )}
        </>
      )}
      {formAberto && <PerdaForm empresaId={empresaId} onClose={() => setFormAberto(false)} onDone={() => { setFormAberto(false); setPagina(0); setVersao((v) => v + 1) }} />}
    </>
  )
}
