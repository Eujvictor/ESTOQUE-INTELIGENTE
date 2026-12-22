import { Camera, Keyboard, Maximize2, Minimize2, MonitorPlay, Pencil, Plus, RefreshCw, Search, Trash2 } from 'lucide-react'
import { useCallback, useEffect, useRef, useState } from 'react'
import { PageHeader } from '../../components/layout/PageHeader'
import { Badge } from '../../components/ui/Badge'
import type { StatusTone } from '../../components/ui/Badge'
import { Button } from '../../components/ui/Button'
import { ConfirmDialog } from '../../components/ui/ConfirmDialog'
import { EmptyState } from '../../components/ui/EmptyState'
import { Input } from '../../components/ui/Field'
import { useToast } from '../../components/ui/Toast'
import { cn } from '../../lib/cn'
import { formatarData, textoPrazo } from '../../lib/datas'
import { useAuth } from '../auth/authContext'
import { useAlertaDias } from '../lotes/useAlertaDias'
import { BarcodeScanner } from '../produtos/BarcodeScanner'
import { acharPorCodigo, carregarVisor, contarAtencao, proximaValidade, removerItem, removerSecao, situacaoDoItem } from './api'
import type { ItemVisor, SecaoVisor, Situacao } from './api'
import { CartaoItem, CodigoModal, ItemModal, SecaoModal } from './Modais'

const ATUALIZA_A_CADA_MS = 60_000

const aparencia: Record<Situacao, { tone: StatusTone; barra: string }> = {
  vencido: { tone: 'critical', barra: 'bg-danger' },
  critico: { tone: 'critical', barra: 'bg-danger' },
  atencao: { tone: 'warning', barra: 'bg-warning' },
  ok: { tone: 'ok', barra: 'bg-primary' },
  sem_validade: { tone: 'pending', barra: 'bg-border' },
}

type Janela =
  | { tipo: 'camera' }
  | { tipo: 'codigo' }
  | { tipo: 'secao'; secao: SecaoVisor | null }
  | { tipo: 'item'; item: ItemVisor | null; secaoId: string; codigo: string }
  | { tipo: 'cartao'; itemId: string }

export function VisorPage() {
  const { vinculo } = useAuth()
  const toast = useToast()
  const empresaId = vinculo?.empresa.id ?? ''
  const podeGerenciar = vinculo?.papel === 'dono' || vinculo?.papel === 'gerente'
  const alertaDias = useAlertaDias()
  const raiz = useRef<HTMLDivElement>(null)
  const [secoes, setSecoes] = useState<SecaoVisor[] | null>(null)
  const [erro, setErro] = useState<string | null>(null)
  const [busca, setBusca] = useState('')
  const [telaCheia, setTelaCheia] = useState(false)
  const [atualizadoEm, setAtualizadoEm] = useState<Date | null>(null)
  const [janela, setJanela] = useState<Janela | null>(null)
  const [removendo, setRemovendo] = useState<{ tipo: 'item'; item: ItemVisor } | { tipo: 'secao'; secao: SecaoVisor } | null>(null)

  const carregar = useCallback(async () => {
    if (!empresaId) return
    try {
      setSecoes(await carregarVisor(empresaId))
      setErro(null)
      setAtualizadoEm(new Date())
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Não foi possível carregar o visor.')
    }
  }, [empresaId])

  useEffect(() => {
    void carregar()
    // Não atualiza sozinho enquanto uma janela está aberta (não atrapalhar quem está digitando).
    const t = window.setInterval(() => { if (!document.querySelector('dialog[open]')) void carregar() }, ATUALIZA_A_CADA_MS)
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

  /** Código lido ou digitado: abre o cartão do item, ou começa o cadastro de um item novo. */
  function aoReceberCodigo(codigo: string) {
    const achado = acharPorCodigo(secoes ?? [], codigo)
    if (achado) { setJanela({ tipo: 'cartao', itemId: achado.item.id }); return }
    if (!podeGerenciar) {
      setJanela(null)
      toast.error('Este item ainda não está no Visor. Peça a um gerente para cadastrá-lo.')
      return
    }
    if ((secoes ?? []).length === 0) {
      setJanela(null)
      toast.error('Crie uma seção primeiro (botão "Nova seção"), depois leia o código de novo.')
      return
    }
    setJanela({ tipo: 'item', item: null, secaoId: '', codigo })
  }

  async function confirmarRemocao() {
    const alvo = removendo
    setRemovendo(null)
    if (!alvo) return
    try {
      if (alvo.tipo === 'item') await removerItem(empresaId, alvo.item.id)
      else await removerSecao(empresaId, alvo.secao.id)
      setJanela(null)
      toast.success(alvo.tipo === 'item' ? 'Item removido do Visor.' : 'Seção removida.')
      void carregar()
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Não foi possível remover.')
    }
  }

  const termo = busca.trim().toLowerCase()
  const visiveis = (secoes ?? [])
    .map((s) => ({ ...s, itens: s.itens.filter((i) => !termo || `${i.nome} ${i.codigo_barras ?? ''} ${s.nome}`.toLowerCase().includes(termo)) }))
    .filter((s) => !termo || s.itens.length > 0)

  const cartaoItem = janela?.tipo === 'cartao' ? (secoes ?? []).flatMap((s) => s.itens.map((i) => ({ item: i, secao: s }))).find((x) => x.item.id === janela.itemId) : undefined

  return (
    <div ref={raiz} className={cn(telaCheia && 'min-h-screen overflow-auto bg-bg p-6')}>
      <PageHeader
        title="Visor"
        description="Lista própria do que a empresa vende, por seção, com as validades. É independente do estoque: nada aqui altera lotes ou quantidades."
        actions={<>
          <Button onClick={() => setJanela({ tipo: 'camera' })} icon={<Camera size={18} aria-hidden />}>Ler código</Button>
          <Button variant="secondary" onClick={() => setJanela({ tipo: 'codigo' })} icon={<Keyboard size={18} aria-hidden />}>Digitar código</Button>
          {podeGerenciar && <Button variant="secondary" onClick={() => setJanela({ tipo: 'secao', secao: null })} icon={<Plus size={18} aria-hidden />}>Nova seção</Button>}
          <Button variant="secondary" onClick={() => void carregar()} icon={<RefreshCw size={18} aria-hidden />}>Atualizar</Button>
          <Button variant="secondary" onClick={alternarTelaCheia} icon={telaCheia ? <Minimize2 size={18} aria-hidden /> : <Maximize2 size={18} aria-hidden />}>
            {telaCheia ? 'Sair da tela cheia' : 'Tela cheia'}
          </Button>
        </>}
      />
      <div className="relative mb-4 max-w-md print:hidden">
        <Input label="Buscar" placeholder="Nome, código ou seção" value={busca} onChange={(e) => setBusca(e.target.value)} className="pl-10" />
        <Search size={18} className="pointer-events-none absolute bottom-3 left-3 text-muted" aria-hidden />
      </div>
      {erro && <p role="alert" className="mb-4 rounded-lg bg-danger-soft px-3 py-2 text-sm text-danger-text">{erro}</p>}
      {secoes === null && !erro && <p className="text-sm text-muted" role="status">Carregando...</p>}
      {secoes !== null && visiveis.length === 0 && (
        <EmptyState icon={MonitorPlay} title={termo ? 'Nada encontrado' : 'O Visor está vazio'}
          description={termo ? 'Tente outro nome.' : podeGerenciar ? 'Comece criando uma seção (por exemplo, Cervejas 350) e depois leia o código de barras dos itens.' : 'Peça a um gerente para criar as seções e os itens.'}
          action={!termo && podeGerenciar ? <Button onClick={() => setJanela({ tipo: 'secao', secao: null })} icon={<Plus size={18} aria-hidden />}>Nova seção</Button> : undefined} />
      )}
      <div className="flex flex-col gap-6">
        {visiveis.map((s) => {
          const atencao = contarAtencao(s, alertaDias)
          return (
            <section key={s.id} aria-labelledby={`sec-${s.id}`}>
              <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                <h2 id={`sec-${s.id}`} className="text-base font-semibold text-petroleo">
                  {s.nome} <span className="text-sm font-normal text-muted">· {s.itens.length} {s.itens.length === 1 ? 'item' : 'itens'}</span>
                  {atencao > 0 && <span className="ml-2 text-sm font-semibold text-danger-text">{atencao} pedindo atenção</span>}
                </h2>
                {podeGerenciar && !telaCheia && (
                  <div className="flex gap-1 print:hidden">
                    <Button variant="ghost" className="min-h-10 px-2" aria-label={`Adicionar item em ${s.nome}`} onClick={() => setJanela({ tipo: 'item', item: null, secaoId: s.id, codigo: '' })}><Plus size={18} aria-hidden /></Button>
                    <Button variant="ghost" className="min-h-10 px-2" aria-label={`Renomear ${s.nome}`} onClick={() => setJanela({ tipo: 'secao', secao: s })}><Pencil size={18} aria-hidden /></Button>
                    <Button variant="ghost" className="min-h-10 px-2" aria-label={`Remover ${s.nome}`} onClick={() => setRemovendo({ tipo: 'secao', secao: s })}><Trash2 size={18} aria-hidden /></Button>
                  </div>
                )}
              </div>
              {s.itens.length === 0 ? (
                <p className="rounded-lg border border-dashed border-border px-3 py-4 text-sm text-muted">Nenhum item nesta seção ainda.</p>
              ) : (
                <ul className="grid gap-2 lg:grid-cols-2">
                  {s.itens.map((i) => {
                    const sit = situacaoDoItem(i, alertaDias)
                    const { tone, barra } = aparencia[sit]
                    const prox = proximaValidade(i)
                    return (
                      <li key={i.id}>
                        <button type="button" onClick={() => setJanela({ tipo: 'cartao', itemId: i.id })}
                          className="flex w-full items-stretch overflow-hidden rounded-card border border-border bg-surface text-left shadow-card hover:bg-bg">
                          <span className={cn('w-1.5 shrink-0', barra)} aria-hidden />
                          <span className="flex min-w-0 flex-1 flex-col gap-1 px-3 py-2">
                            <span className="flex items-start justify-between gap-2">
                              <span className="min-w-0 break-words font-semibold">{i.nome}</span>
                              {prox && <span className="shrink-0 text-lg font-bold tabular-nums">{formatarData(prox.data_validade)}</span>}
                            </span>
                            <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
                              <Badge tone={tone}>{prox ? textoPrazo(prox.dias_para_vencer) : 'Sem validade informada'}</Badge>
                              {i.validades.length > 1 && <span className="text-xs text-muted">{i.validades.length} validades</span>}
                            </span>
                            {i.validades.length > 1 && <span className="text-xs text-muted">Outras: {i.validades.slice(1).map((v) => formatarData(v.data_validade)).join(', ')}</span>}
                          </span>
                        </button>
                      </li>
                    )
                  })}
                </ul>
              )}
            </section>
          )
        })}
      </div>
      {atualizadoEm && <p className="mt-6 text-xs text-muted">Atualizado às {atualizadoEm.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}</p>}

      {janela?.tipo === 'camera' && <BarcodeScanner onDetected={(c) => { setJanela(null); aoReceberCodigo(c) }} onClose={() => setJanela(null)} />}
      {janela?.tipo === 'codigo' && <CodigoModal onClose={() => setJanela(null)} onCodigo={(c) => { setJanela(null); aoReceberCodigo(c) }} />}
      {janela?.tipo === 'secao' && (
        <SecaoModal empresaId={empresaId} secao={janela.secao} onClose={() => setJanela(null)}
          onSaved={() => { setJanela(null); toast.success('Seção salva.'); void carregar() }} />
      )}
      {janela?.tipo === 'item' && (
        <ItemModal empresaId={empresaId} secoes={secoes ?? []} item={janela.item} secaoInicial={janela.secaoId} codigoInicial={janela.codigo} onClose={() => setJanela(null)}
          onSaved={(id) => { toast.success('Item salvo.'); void carregar().then(() => setJanela({ tipo: 'cartao', itemId: id })) }} />
      )}
      {janela?.tipo === 'cartao' && cartaoItem && (
        <CartaoItem empresaId={empresaId} item={cartaoItem.item} secaoNome={cartaoItem.secao.nome} podeGerenciar={podeGerenciar}
          textoSituacao={textoPrazo} onClose={() => setJanela(null)} onChanged={() => void carregar()}
          onEditar={() => setJanela({ tipo: 'item', item: cartaoItem.item, secaoId: cartaoItem.secao.id, codigo: '' })}
          onRemover={() => setRemovendo({ tipo: 'item', item: cartaoItem.item })} />
      )}
      <ConfirmDialog open={removendo !== null} tone="danger"
        title={removendo?.tipo === 'item' ? 'Remover item do Visor?' : 'Remover seção?'}
        message={removendo?.tipo === 'item' ? `"${removendo.item.nome}" e todas as validades dele saem do Visor. O estoque não é afetado.` : removendo ? `A seção "${removendo.secao.nome}" será removida (só é possível se estiver vazia).` : ''}
        confirmLabel="Remover" onConfirm={() => void confirmarRemocao()} onCancel={() => setRemovendo(null)} />
    </div>
  )
}
