import { ArrowLeftRight, ChevronLeft, ChevronRight, Minus, Search } from 'lucide-react'
import { useEffect, useState } from 'react'
import { PageHeader } from '../../components/layout/PageHeader'
import { Badge } from '../../components/ui/Badge'
import type { StatusTone } from '../../components/ui/Badge'
import { Button } from '../../components/ui/Button'
import { DataTable } from '../../components/ui/DataTable'
import type { Column } from '../../components/ui/DataTable'
import { EmptyState } from '../../components/ui/EmptyState'
import { Input, Select } from '../../components/ui/Field'
import { hojeISO } from '../../lib/datas'
import { formatDateTime, formatNumber } from '../../lib/format'
import { useAuth } from '../auth/authContext'
import { listarMovimentacoes, MOV_POR_PAGINA } from './api'
import type { FiltroMov, Movimentacao, TipoMov } from './api'
import { SaidaForm } from './SaidaForm'

const tipos: Record<TipoMov, { label: string; tone: StatusTone }> = {
  entrada: { label: 'Entrada', tone: 'ok' },
  saida: { label: 'Saída', tone: 'pending' },
  perda: { label: 'Perda', tone: 'critical' },
  transferencia: { label: 'Transferência', tone: 'pending' },
  ajuste: { label: 'Ajuste', tone: 'warning' },
}

export function MovimentacoesPage() {
  const { vinculo } = useAuth()
  const empresaId = vinculo?.empresa.id ?? ''
  const hoje = hojeISO()
  const [tipo, setTipo] = useState<FiltroMov['tipo']>('')
  const [de, setDe] = useState('')
  const [ate, setAte] = useState('')
  const [busca, setBusca] = useState('')
  const [buscaAplicada, setBuscaAplicada] = useState('')
  const [pagina, setPagina] = useState(0)
  const [itens, setItens] = useState<Movimentacao[]>([])
  const [total, setTotal] = useState(0)
  const [carregando, setCarregando] = useState(true)
  const [erro, setErro] = useState<string | null>(null)
  const [versao, setVersao] = useState(0)
  const [saidaAberta, setSaidaAberta] = useState(false)

  useEffect(() => {
    const t = window.setTimeout(() => { setBuscaAplicada(busca); setPagina(0) }, 350)
    return () => window.clearTimeout(t)
  }, [busca])

  useEffect(() => {
    let atual = true
    listarMovimentacoes(empresaId, { tipo, de, ate, busca: buscaAplicada, pagina })
      .then((r) => { if (atual) { setItens(r.itens); setTotal(r.total); setErro(null) } })
      .catch((e: Error) => { if (atual) setErro(e.message) })
      .finally(() => { if (atual) setCarregando(false) })
    return () => { atual = false }
  }, [empresaId, tipo, de, ate, buscaAplicada, pagina, versao])

  const colunas: Column<Movimentacao>[] = [
    { key: 'produto', header: 'Produto', primary: true, render: (m) => <span className="font-medium">{m.produto_nome}</span> },
    { key: 'tipo', header: 'Tipo', render: (m) => <Badge tone={tipos[m.tipo].tone}>{tipos[m.tipo].label}</Badge> },
    { key: 'qtd', header: 'Quantidade', align: 'right', render: (m) => formatNumber(m.quantidade) },
    { key: 'lote', header: 'Lote', render: (m) => m.numero_lote },
    { key: 'quando', header: 'Quando', render: (m) => formatDateTime(m.criado_em) },
    { key: 'quem', header: 'Responsável', render: (m) => m.usuario ?? '—' },
    { key: 'obs', header: 'Observação', render: (m) => m.observacao ?? '—' },
  ]
  const totalPaginas = Math.max(1, Math.ceil(total / MOV_POR_PAGINA))
  const temFiltro = tipo !== '' || de !== '' || ate !== '' || buscaAplicada !== ''
  const filtrar = <T,>(set: (v: T) => void) => (v: T) => { set(v); setPagina(0); setCarregando(true) }

  return (
    <>
      <PageHeader
        title="Movimentações"
        description="Todo o histórico de entradas, saídas, perdas e ajustes do estoque."
        actions={<Button icon={<Minus size={18} aria-hidden />} onClick={() => setSaidaAberta(true)}>Registrar saída</Button>}
      />
      <div className="mb-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-[1fr_11rem_10rem_10rem]">
        <div className="relative">
          <Input label="Buscar" placeholder="Produto, lote ou código de barras" value={busca} onChange={(e) => setBusca(e.target.value)} className="pl-10" />
          <Search size={18} className="pointer-events-none absolute bottom-3 left-3 text-muted" aria-hidden />
        </div>
        <Select label="Tipo" value={tipo} onChange={(e) => filtrar(setTipo)(e.target.value as FiltroMov['tipo'])}>
          <option value="">Todos</option>
          {(Object.keys(tipos) as TipoMov[]).map((t) => <option key={t} value={t}>{tipos[t].label}</option>)}
        </Select>
        <Input label="De" type="date" max={hoje} value={de} onChange={(e) => filtrar(setDe)(e.target.value)} />
        <Input label="Até" type="date" max={hoje} value={ate} onChange={(e) => filtrar(setAte)(e.target.value)} />
      </div>
      {erro ? (
        <EmptyState icon={ArrowLeftRight} title="Não foi possível carregar as movimentações" description={erro} action={<Button onClick={() => { setCarregando(true); setVersao((v) => v + 1) }}>Tentar novamente</Button>} />
      ) : carregando && itens.length === 0 ? (
        <p className="py-10 text-center text-sm text-muted" role="status">Carregando movimentações...</p>
      ) : (
        <>
          <DataTable columns={colunas} rows={itens} rowKey={(m) => m.id}
            empty={<EmptyState icon={temFiltro ? Search : ArrowLeftRight} title={temFiltro ? 'Nenhuma movimentação encontrada' : 'Nenhuma movimentação ainda'}
              description={temFiltro ? 'Tente outros filtros.' : 'Entradas, saídas e perdas aparecerão aqui.'} />} />
          {total > 0 && (
            <div className="mt-4 flex items-center justify-between text-sm text-muted">
              <span>{formatNumber(total)} {total === 1 ? 'movimentação' : 'movimentações'}</span>
              <span className="flex items-center gap-2">
                <Button variant="secondary" className="min-h-10 px-2" aria-label="Página anterior" disabled={pagina === 0} onClick={() => setPagina((p) => p - 1)}><ChevronLeft size={18} aria-hidden /></Button>
                Página {pagina + 1} de {totalPaginas}
                <Button variant="secondary" className="min-h-10 px-2" aria-label="Próxima página" disabled={pagina + 1 >= totalPaginas} onClick={() => setPagina((p) => p + 1)}><ChevronRight size={18} aria-hidden /></Button>
              </span>
            </div>
          )}
        </>
      )}
      {saidaAberta && <SaidaForm empresaId={empresaId} onClose={() => setSaidaAberta(false)} onDone={() => setVersao((v) => v + 1)} />}
    </>
  )
}
