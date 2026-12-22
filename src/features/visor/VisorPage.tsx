import { Maximize2, Minimize2, MonitorPlay, RefreshCw, Search } from 'lucide-react'
import { useCallback, useEffect, useRef, useState } from 'react'
import { PageHeader } from '../../components/layout/PageHeader'
import { Badge } from '../../components/ui/Badge'
import type { StatusTone } from '../../components/ui/Badge'
import { Button } from '../../components/ui/Button'
import { EmptyState } from '../../components/ui/EmptyState'
import { Input } from '../../components/ui/Field'
import { cn } from '../../lib/cn'
import { formatarData, textoPrazo } from '../../lib/datas'
import { formatNumber } from '../../lib/format'
import { useAuth } from '../auth/authContext'
import { useAlertaDias } from '../lotes/useAlertaDias'
import { urlsDasImagens } from '../produtos/api'
import { agruparPorSecao, carregarVisor, situacaoDoItem } from './api'
import type { ItemVisor, Situacao } from './api'

const ATUALIZA_A_CADA_MS = 60_000

const aparencia: Record<Situacao, { tone: StatusTone; barra: string }> = {
  vencido: { tone: 'critical', barra: 'bg-danger' },
  critico: { tone: 'critical', barra: 'bg-danger' },
  atencao: { tone: 'warning', barra: 'bg-warning' },
  ok: { tone: 'ok', barra: 'bg-primary' },
  sem_validade: { tone: 'pending', barra: 'bg-border' },
  sem_estoque: { tone: 'pending', barra: 'bg-border' },
}

function rotulo(i: ItemVisor, s: Situacao): string {
  if (s === 'sem_estoque') return 'Sem estoque'
  if (s === 'sem_validade') return 'Sem validade informada'
  return textoPrazo(i.dias_para_vencer)
}

export function VisorPage() {
  const { vinculo } = useAuth()
  const empresaId = vinculo?.empresa.id ?? ''
  const alertaDias = useAlertaDias()
  const raiz = useRef<HTMLDivElement>(null)
  const [itens, setItens] = useState<ItemVisor[] | null>(null)
  const [imagens, setImagens] = useState<Record<string, string>>({})
  const [erro, setErro] = useState<string | null>(null)
  const [busca, setBusca] = useState('')
  const [telaCheia, setTelaCheia] = useState(false)
  const [atualizadoEm, setAtualizadoEm] = useState<Date | null>(null)

  const carregar = useCallback(async () => {
    if (!empresaId) return
    try {
      const lista = await carregarVisor(empresaId)
      setItens(lista)
      setErro(null)
      setAtualizadoEm(new Date())
      const paths = lista.map((i) => i.imagem_path).filter((p): p is string => Boolean(p))
      setImagens(await urlsDasImagens(paths))
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Não foi possível carregar o visor.')
    }
  }, [empresaId])

  useEffect(() => {
    void carregar()
    const t = window.setInterval(() => void carregar(), ATUALIZA_A_CADA_MS)
    return () => window.clearInterval(t)
  }, [carregar])

  useEffect(() => {
    const aoMudar = () => setTelaCheia(document.fullscreenElement !== null)
    document.addEventListener('fullscreenchange', aoMudar)
    return () => document.removeEventListener('fullscreenchange', aoMudar)
  }, [])

  function alternarTelaCheia() {
    if (document.fullscreenElement) void document.exitFullscreen()
    else void raiz.current?.requestFullscreen().catch(() => setErro('Este navegador não permitiu a tela cheia.'))
  }

  const termo = busca.trim().toLowerCase()
  const filtrados = (itens ?? []).filter((i) => !termo || `${i.nome} ${i.marca ?? ''} ${i.categoria} ${i.codigo_barras ?? ''}`.toLowerCase().includes(termo))
  const secoes = agruparPorSecao(filtrados)

  return (
    <div ref={raiz} className={cn(telaCheia && 'min-h-screen overflow-auto bg-bg p-6')}>
      <PageHeader
        title="Visor"
        description="Lista dos produtos por seção, com a validade mais próxima de cada um. Atualiza sozinha a cada minuto."
        actions={<>
          <Button variant="secondary" onClick={() => void carregar()} icon={<RefreshCw size={18} aria-hidden />}>Atualizar</Button>
          <Button variant="secondary" onClick={alternarTelaCheia} icon={telaCheia ? <Minimize2 size={18} aria-hidden /> : <Maximize2 size={18} aria-hidden />}>
            {telaCheia ? 'Sair da tela cheia' : 'Tela cheia'}
          </Button>
        </>}
      />
      <div className="relative mb-4 max-w-md print:hidden">
        <Input label="Buscar" placeholder="Produto, marca ou seção" value={busca} onChange={(e) => setBusca(e.target.value)} className="pl-10" />
        <Search size={18} className="pointer-events-none absolute bottom-3 left-3 text-muted" aria-hidden />
      </div>
      {erro && <p role="alert" className="mb-4 rounded-lg bg-danger-soft px-3 py-2 text-sm text-danger-text">{erro}</p>}
      {itens === null && !erro && <p className="text-sm text-muted" role="status">Carregando...</p>}
      {itens !== null && secoes.length === 0 && (
        <EmptyState icon={MonitorPlay} title={termo ? 'Nada encontrado' : 'Nenhum produto cadastrado'} description={termo ? 'Tente outro nome.' : 'Cadastre produtos e registre lotes para eles aparecerem aqui.'} />
      )}
      <div className="flex flex-col gap-6">
        {secoes.map((s) => (
          <section key={s.nome} aria-labelledby={`sec-${s.nome}`}>
            <h2 id={`sec-${s.nome}`} className="mb-2 text-base font-semibold text-petroleo">{s.nome}</h2>
            <ul className="grid gap-2 lg:grid-cols-2">
              {s.itens.map((i) => {
                const sit = situacaoDoItem(i, alertaDias)
                const { tone, barra } = aparencia[sit]
                return (
                  <li key={i.produto_id} className="flex items-stretch overflow-hidden rounded-card border border-border bg-surface shadow-card">
                    <span className={cn('w-1.5 shrink-0', barra)} aria-hidden />
                    {i.imagem_path && imagens[i.imagem_path] && (
                      <img src={imagens[i.imagem_path]} alt="" className="m-2 size-14 shrink-0 rounded-lg object-cover" loading="lazy" />
                    )}
                    <div className="flex min-w-0 flex-1 flex-col gap-1 px-3 py-2">
                      <div className="flex items-start justify-between gap-2">
                        <p className="min-w-0 break-words font-semibold">{i.nome}</p>
                        {i.proxima_validade && sit !== 'sem_estoque' && (
                          <p className="shrink-0 text-lg font-bold tabular-nums">{formatarData(i.proxima_validade)}</p>
                        )}
                      </div>
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                        <Badge tone={tone}>{rotulo(i, sit)}</Badge>
                        {i.saldo > 0 && (
                          <span className="text-xs text-muted">
                            {formatNumber(i.saldo)} em estoque{i.lotes > 1 ? ` · ${i.lotes} lotes` : ''}
                          </span>
                        )}
                      </div>
                      {i.validades.length > 1 && (
                        <p className="text-xs text-muted">Outras validades: {i.validades.slice(1).map(formatarData).join(', ')}</p>
                      )}
                    </div>
                  </li>
                )
              })}
            </ul>
          </section>
        ))}
      </div>
      {atualizadoEm && <p className="mt-6 text-xs text-muted">Atualizado às {atualizadoEm.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}</p>}
    </div>
  )
}
