import { ArrowLeftRight, CalendarClock, ChevronLeft, ChevronRight, History, Layers, Search } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Badge } from '../../components/ui/Badge'
import type { StatusTone } from '../../components/ui/Badge'
import { Button } from '../../components/ui/Button'
import { DataTable } from '../../components/ui/DataTable'
import type { Column } from '../../components/ui/DataTable'
import { EmptyState } from '../../components/ui/EmptyState'
import { formatarData, textoPrazo } from '../../lib/datas'
import { formatNumber } from '../../lib/format'
import { listarLocais, locaisDosLotes } from '../localizacoes/api'
import type { Local } from '../localizacoes/api'
import { TransferirModal } from '../localizacoes/TransferirModal'
import { listarLotes, LOTES_POR_PAGINA } from './api'
import type { FiltroLotes, Lote } from './api'
import { HistoricoLoteModal } from './HistoricoLoteModal'

/** Cor da situação: vencido = vermelho; dentro do prazo de alerta = amarelo; senão verde. */
function situacao(l: Lote, maiorAlerta: number): { tone: StatusTone; texto: string } {
  if (l.quantidade_disponivel === 0) return { tone: 'pending', texto: 'Esgotado' }
  const d = l.dias_para_vencer
  if (d === null) return { tone: 'pending', texto: 'Sem validade' }
  if (d < 0) return { tone: 'critical', texto: 'Vencido' }
  if (d <= maiorAlerta) return { tone: 'warning', texto: textoPrazo(d) }
  return { tone: 'ok', texto: 'No prazo' }
}

interface Props {
  empresaId: string
  filtro: Omit<FiltroLotes, 'pagina'>
  alertaDias: number[]
  /** Muda quando algo foi cadastrado, para recarregar. */
  versao: number
  vazio: { titulo: string; descricao: string }
}

export function LotesLista({ empresaId, filtro, alertaDias, versao, vazio }: Props) {
  const [pagina, setPagina] = useState(0)
  const [itens, setItens] = useState<Lote[]>([])
  const [total, setTotal] = useState(0)
  const [carregando, setCarregando] = useState(true)
  const [erro, setErro] = useState<string | null>(null)
  const [tentativa, setTentativa] = useState(0)
  const [historico, setHistorico] = useState<Lote | null>(null)
  const [locais, setLocais] = useState<Local[]>([])
  const [localDoLote, setLocalDoLote] = useState<Record<string, string | null>>({})
  const [transferindo, setTransferindo] = useState<Lote | null>(null)
  const maiorAlerta = alertaDias[alertaDias.length - 1] ?? 0
  const { situacao: sit, dias, busca, produtoId } = filtro

  // Ao mudar o filtro, volta para a primeira página.
  useEffect(() => { setPagina(0) }, [sit, dias, busca, produtoId])

  useEffect(() => {
    let atual = true
    listarLotes(empresaId, { situacao: sit, dias, busca, produtoId, pagina })
      .then((r) => { if (atual) { setItens(r.itens); setTotal(r.total); setErro(null) } })
      .catch((e: Error) => { if (atual) setErro(e.message) })
      .finally(() => { if (atual) setCarregando(false) })
    return () => { atual = false }
  }, [empresaId, sit, dias, busca, produtoId, pagina, versao, tentativa])

  // Onde cada lote da página está guardado.
  useEffect(() => {
    let atual = true
    Promise.all([listarLocais(), locaisDosLotes(itens.map((l) => l.id))])
      .then(([l, mapa]) => { if (atual) { setLocais(l); setLocalDoLote(mapa) } })
      .catch((e: Error) => { if (atual) setErro(e.message) })
    return () => { atual = false }
  }, [itens])

  const colunas: Column<Lote>[] = [
    {
      key: 'produto', header: 'Produto', primary: true,
      render: (l) => (
        <span className="block min-w-0">
          <span className="block truncate font-medium">{l.produto_nome}</span>
          <span className="block truncate text-xs text-muted">{[l.produto_marca, l.produto_codigo].filter(Boolean).join(' · ')}</span>
        </span>
      ),
    },
    { key: 'lote', header: 'Lote', render: (l) => l.numero_lote },
    { key: 'local', header: 'Local', render: (l) => locais.find((x) => x.id === localDoLote[l.id])?.nome ?? '—' },
    {
      key: 'validade', header: 'Validade',
      render: (l) => (
        <span className="block">
          {formatarData(l.data_validade)}
          {l.quantidade_disponivel > 0 && <span className="block text-xs text-muted">{textoPrazo(l.dias_para_vencer)}</span>}
        </span>
      ),
    },
    {
      key: 'qtd', header: 'Disponível', align: 'right',
      render: (l) => <span>{formatNumber(l.quantidade_disponivel)}<span className="text-xs text-muted"> / {formatNumber(l.quantidade_recebida)}</span></span>,
    },
    {
      key: 'fefo', header: 'Saída (FEFO)',
      render: (l) => (l.fefo_posicao === null ? '—' : l.fefo_posicao === 1 ? <Badge tone="ok">Sai primeiro</Badge> : `${l.fefo_posicao}º`),
    },
    { key: 'sit', header: 'Situação', render: (l) => { const s = situacao(l, maiorAlerta); return <Badge tone={s.tone}>{s.texto}</Badge> } },
    {
      key: 'acoes', header: 'Ações', align: 'right',
      render: (l) => (
        <span className="inline-flex gap-1">
        {l.quantidade_disponivel > 0 && (
          <Button variant="ghost" className="min-h-10 px-2" aria-label={`Transferir lote ${l.numero_lote}`} title="Transferir" onClick={() => setTransferindo(l)}>
            <ArrowLeftRight size={18} aria-hidden />
          </Button>
        )}
        <Button variant="ghost" className="min-h-10 px-2" aria-label={`Ver histórico do lote ${l.numero_lote}`} title="Histórico" onClick={() => setHistorico(l)}>
          <History size={18} aria-hidden />
        </Button>
        </span>
      ),
    },
  ]

  if (erro) {
    return <EmptyState icon={CalendarClock} title="Não foi possível carregar os lotes" description={erro}
      action={<Button onClick={() => { setCarregando(true); setTentativa((t) => t + 1) }}>Tentar novamente</Button>} />
  }
  if (carregando && itens.length === 0) return <p className="py-10 text-center text-sm text-muted" role="status">Carregando lotes...</p>

  const totalPaginas = Math.max(1, Math.ceil(total / LOTES_POR_PAGINA))
  return (
    <>
      <DataTable
        columns={colunas}
        rows={itens}
        rowKey={(l) => l.id}
        empty={<EmptyState icon={busca ? Search : Layers} title={busca ? 'Nenhum lote encontrado' : vazio.titulo} description={busca ? 'Tente outro termo de busca.' : vazio.descricao} />}
      />
      {total > 0 && (
        <div className="mt-4 flex items-center justify-between text-sm text-muted">
          <span>{formatNumber(total)} {total === 1 ? 'lote' : 'lotes'}</span>
          <span className="flex items-center gap-2">
            <Button variant="secondary" className="min-h-10 px-2" aria-label="Página anterior" disabled={pagina === 0} onClick={() => setPagina((p) => p - 1)}><ChevronLeft size={18} aria-hidden /></Button>
            Página {pagina + 1} de {totalPaginas}
            <Button variant="secondary" className="min-h-10 px-2" aria-label="Próxima página" disabled={pagina + 1 >= totalPaginas} onClick={() => setPagina((p) => p + 1)}><ChevronRight size={18} aria-hidden /></Button>
          </span>
        </div>
      )}
      {transferindo && (
        <TransferirModal
          empresaId={empresaId}
          lote={{ id: transferindo.id, produto: transferindo.produto_nome, numeroLote: transferindo.numero_lote, quantidade: transferindo.quantidade_disponivel, localId: localDoLote[transferindo.id] ?? null }}
          locais={locais}
          onClose={() => setTransferindo(null)}
          onDone={() => { setTransferindo(null); setTentativa((t) => t + 1) }}
        />
      )}
      {historico && <HistoricoLoteModal empresaId={empresaId} lote={historico} onClose={() => setHistorico(null)} />}
    </>
  )
}
