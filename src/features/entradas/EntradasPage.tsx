import { ChevronLeft, ChevronRight, Eye, Plus, Truck } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { PageHeader } from '../../components/layout/PageHeader'
import { Button } from '../../components/ui/Button'
import { DataTable } from '../../components/ui/DataTable'
import type { Column } from '../../components/ui/DataTable'
import { EmptyState } from '../../components/ui/EmptyState'
import { Modal } from '../../components/ui/Modal'
import { formatarData } from '../../lib/datas'
import { formatMoney, formatNumber } from '../../lib/format'
import { useAuth } from '../auth/authContext'
import { detalheEntrada, ENTRADAS_POR_PAGINA, listarEntradas } from './api'
import type { DetalheItem, ResumoEntrada } from './api'

function DetalheModal({ empresaId, entrada, onClose }: { empresaId: string; entrada: ResumoEntrada; onClose: () => void }) {
  const [itens, setItens] = useState<DetalheItem[] | null>(null)
  const [erro, setErro] = useState<string | null>(null)
  useEffect(() => {
    let atual = true
    detalheEntrada(empresaId, entrada.id).then((i) => { if (atual) setItens(i) }).catch((e: Error) => { if (atual) setErro(e.message) })
    return () => { atual = false }
  }, [empresaId, entrada.id])

  return (
    <Modal title={`Recebimento de ${formatarData(entrada.data_entrada)}`} onClose={onClose} footer={<Button onClick={onClose}>Fechar</Button>}>
      <dl className="mb-4 grid grid-cols-[auto_1fr] gap-x-6 gap-y-1 text-sm">
        <dt className="text-muted">Fornecedor</dt><dd>{entrada.fornecedor ?? 'Não informado'}</dd>
        <dt className="text-muted">Registrado por</dt><dd>{entrada.usuario ?? '—'}</dd>
        {entrada.observacoes && <><dt className="text-muted">Observações</dt><dd>{entrada.observacoes}</dd></>}
      </dl>
      {erro ? <p role="alert" className="text-sm text-danger-text">{erro}</p>
        : itens === null ? <p className="text-sm text-muted" role="status">Carregando...</p>
        : (
          <ul className="divide-y divide-border rounded-lg border border-border text-sm">
            {itens.map((i) => (
              <li key={i.id} className="flex flex-wrap justify-between gap-x-4 gap-y-1 px-3 py-2.5">
                <span><span className="font-medium">{i.produto}</span><span className="block text-xs text-muted">Lote {i.numero_lote} · validade {formatarData(i.data_validade)}</span></span>
                <span className="text-right">{formatNumber(i.quantidade)}{i.preco_compra !== null && <span className="block text-xs text-muted">{formatMoney(i.preco_compra)} / unid.</span>}</span>
              </li>
            ))}
          </ul>
        )}
    </Modal>
  )
}

export function EntradasPage() {
  const { vinculo } = useAuth()
  const empresaId = vinculo?.empresa.id ?? ''
  const [pagina, setPagina] = useState(0)
  const [itens, setItens] = useState<ResumoEntrada[]>([])
  const [total, setTotal] = useState(0)
  const [carregando, setCarregando] = useState(true)
  const [erro, setErro] = useState<string | null>(null)
  const [tentativa, setTentativa] = useState(0)
  const [detalhe, setDetalhe] = useState<ResumoEntrada | null>(null)

  useEffect(() => {
    let atual = true
    listarEntradas(empresaId, pagina)
      .then((r) => { if (atual) { setItens(r.itens); setTotal(r.total); setErro(null) } })
      .catch((e: Error) => { if (atual) setErro(e.message) })
      .finally(() => { if (atual) setCarregando(false) })
    return () => { atual = false }
  }, [empresaId, pagina, tentativa])

  const colunas: Column<ResumoEntrada>[] = [
    { key: 'data', header: 'Data', primary: true, render: (e) => <span className="font-medium">{formatarData(e.data_entrada)}</span> },
    { key: 'forn', header: 'Fornecedor', render: (e) => e.fornecedor ?? '—' },
    { key: 'itens', header: 'Itens', align: 'right', render: (e) => formatNumber(e.qtd_itens) },
    { key: 'valor', header: 'Valor', align: 'right', render: (e) => (e.valor_total === null ? '—' : formatMoney(e.valor_total)) },
    { key: 'quem', header: 'Registrado por', render: (e) => e.usuario ?? '—' },
    { key: 'ver', header: 'Detalhes', align: 'right', render: (e) => (
      <Button variant="ghost" className="min-h-10 px-2" aria-label="Ver itens do recebimento" title="Ver itens" onClick={() => setDetalhe(e)}><Eye size={18} aria-hidden /></Button>
    ) },
  ]
  const totalPaginas = Math.max(1, Math.ceil(total / ENTRADAS_POR_PAGINA))
  const novo = <Link to="/entradas/nova" className="inline-flex min-h-11 items-center justify-center gap-2 rounded-lg bg-primary px-4 text-sm font-semibold text-on-primary hover:bg-primary-hover"><Plus size={18} aria-hidden /> Novo recebimento</Link>

  return (
    <>
      <PageHeader title="Entradas" description="Histórico de recebimentos de mercadorias." actions={novo} />
      {erro ? (
        <EmptyState icon={Truck} title="Não foi possível carregar as entradas" description={erro} action={<Button onClick={() => { setCarregando(true); setTentativa((t) => t + 1) }}>Tentar novamente</Button>} />
      ) : carregando && itens.length === 0 ? (
        <p className="py-10 text-center text-sm text-muted" role="status">Carregando entradas...</p>
      ) : (
        <>
          <DataTable columns={colunas} rows={itens} rowKey={(e) => e.id}
            empty={<EmptyState icon={Truck} title="Nenhum recebimento registrado" description="Registre o primeiro recebimento para atualizar o estoque com lote e validade." action={novo} />} />
          {total > 0 && (
            <div className="mt-4 flex items-center justify-between text-sm text-muted">
              <span>{formatNumber(total)} {total === 1 ? 'recebimento' : 'recebimentos'}</span>
              <span className="flex items-center gap-2">
                <Button variant="secondary" className="min-h-10 px-2" aria-label="Página anterior" disabled={pagina === 0} onClick={() => setPagina((p) => p - 1)}><ChevronLeft size={18} aria-hidden /></Button>
                Página {pagina + 1} de {totalPaginas}
                <Button variant="secondary" className="min-h-10 px-2" aria-label="Próxima página" disabled={pagina + 1 >= totalPaginas} onClick={() => setPagina((p) => p + 1)}><ChevronRight size={18} aria-hidden /></Button>
              </span>
            </div>
          )}
        </>
      )}
      {detalhe && <DetalheModal empresaId={empresaId} entrada={detalhe} onClose={() => setDetalhe(null)} />}
    </>
  )
}
