import { ClipboardList, RefreshCw } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { PageHeader } from '../../components/layout/PageHeader'
import { Badge } from '../../components/ui/Badge'
import { Button } from '../../components/ui/Button'
import { DataTable } from '../../components/ui/DataTable'
import type { Column } from '../../components/ui/DataTable'
import { EmptyState } from '../../components/ui/EmptyState'
import { Input, Select } from '../../components/ui/Field'
import { useToast } from '../../components/ui/Toast'
import { cn } from '../../lib/cn'
import { hojeISO, formatarData } from '../../lib/datas'
import { formatNumber } from '../../lib/format'
import { useAuth } from '../auth/authContext'
import { carregarSugestoes, criarLista } from './api'
import type { Sugestao } from './api'
import { ListasSalvas } from './ListasSalvas'
import { PRIORIDADES } from './prioridade'

const ABAS = [
  { id: 'repor', rotulo: 'Repor', explica: 'Produtos sem estoque, no mínimo ou abaixo, ou que no ritmo atual acabam em até 7 dias.', filtro: (s: Sugestao) => s.precisa },
  { id: 'sem', rotulo: 'Sem estoque', explica: 'Nenhuma unidade dentro da validade.', filtro: (s: Sugestao) => s.sem_estoque },
  { id: 'baixo', rotulo: 'Abaixo do mínimo', explica: 'Há estoque, mas no mínimo cadastrado ou abaixo dele.', filtro: (s: Sugestao) => s.abaixo_minimo },
  { id: 'saida', rotulo: 'Mais saídas', explica: 'Produtos com saídas no período, do que mais saiu ao que menos saiu.', filtro: (s: Sugestao) => s.saidas > 0 },
  { id: 'parado', rotulo: 'Parados', explica: 'Com estoque há mais tempo que o período e nenhuma saída nele.', filtro: (s: Sugestao) => s.parado },
  { id: 'excesso', rotulo: 'Excesso', explica: 'Acima do estoque máximo cadastrado.', filtro: (s: Sugestao) => s.excesso },
  { id: 'listas', rotulo: 'Listas salvas', explica: '', filtro: () => false },
] as const

type Aba = (typeof ABAS)[number]['id']

export function ReposicaoPage() {
  const { vinculo } = useAuth()
  const toast = useToast()
  const empresaId = vinculo?.empresa.id ?? ''
  const [aba, setAba] = useState<Aba>('repor')
  const [dias, setDias] = useState(30)
  const [sugestoes, setSugestoes] = useState<Sugestao[] | null>(null)
  const [erro, setErro] = useState<string | null>(null)
  const [versao, setVersao] = useState(0)

  const [marcados, setMarcados] = useState<Set<string>>(new Set())
  const [quantidades, setQuantidades] = useState<Record<string, string>>({})
  const [titulo, setTitulo] = useState(`Reposição ${formatarData(hojeISO())}`)
  const [salvando, setSalvando] = useState(false)
  const chave = useRef(crypto.randomUUID())

  useEffect(() => {
    let atual = true
    carregarSugestoes(empresaId, dias)
      .then((s) => { if (atual) { setSugestoes(s); setErro(null) } })
      .catch((e: Error) => { if (atual) setErro(e.message) })
    return () => { atual = false }
  }, [empresaId, dias, versao])

  const info = ABAS.find((a) => a.id === aba) ?? ABAS[0]
  const linhas = (sugestoes ?? []).filter(info.filtro)
  if (aba === 'saida') linhas.sort((a, b) => b.saidas - a.saidas)

  const paraRepor = (sugestoes ?? []).filter((s) => s.precisa)
  const escolhidos = paraRepor.filter((s) => marcados.has(s.produto_id))
  const quantidadeDe = (s: Sugestao) => quantidades[s.produto_id] ?? (s.sugerida !== null ? String(s.sugerida) : '')

  function alternar(id: string) {
    setMarcados((m) => {
      const novo = new Set(m)
      if (!novo.delete(id)) novo.add(id)
      return novo
    })
  }

  async function salvar() {
    const itens = escolhidos.map((s) => ({
      produto_id: s.produto_id,
      quantidade_sugerida: Number(quantidadeDe(s).replace(',', '.')),
      quantidade_atual: s.saldo,
      estoque_minimo: s.minimo,
      prioridade: s.prioridade ?? ('media' as const),
    }))
    const invalido = itens.findIndex((i) => !Number.isFinite(i.quantidade_sugerida) || i.quantidade_sugerida <= 0)
    if (invalido >= 0) return toast.error(`Informe a quantidade de "${escolhidos[invalido].nome}".`)
    if (!titulo.trim()) return toast.error('Dê um nome à lista.')
    setSalvando(true)
    try {
      await criarLista(empresaId, titulo.trim(), itens, chave.current)
      chave.current = crypto.randomUUID()
      setMarcados(new Set())
      setQuantidades({})
      toast.success('Lista criada.')
      setAba('listas')
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Não foi possível criar a lista.')
    } finally {
      setSalvando(false)
    }
  }

  const produto: Column<Sugestao> = {
    key: 'produto', header: 'Produto', primary: true,
    render: (s) => (
      <span className="flex items-start gap-3">
        {aba === 'repor' && (
          <input type="checkbox" className="mt-0.5 size-5 shrink-0 accent-primary" checked={marcados.has(s.produto_id)}
            onChange={() => alternar(s.produto_id)} aria-label={`Incluir ${s.nome} na lista`} />
        )}
        <span className="min-w-0">
          <span className="block truncate font-medium">{s.nome}</span>
          <span className="block truncate text-xs text-muted">{[s.marca, s.codigo_barras].filter(Boolean).join(' · ')}</span>
        </span>
      </span>
    ),
  }
  const colunas: Column<Sugestao>[] = [
    produto,
    { key: 'saldo', header: 'Em estoque', align: 'right', render: (s) => formatNumber(s.saldo) },
    { key: 'limites', header: 'Mín. / Máx.', align: 'right', render: (s) => `${formatNumber(s.minimo)} / ${s.maximo !== null ? formatNumber(s.maximo) : '—'}` },
    { key: 'saidas', header: `Saídas (${dias} dias)`, align: 'right', render: (s) => formatNumber(s.saidas) },
    { key: 'cobertura', header: 'Dura', align: 'right', render: (s) => (s.dias_cobertura === null ? '—' : `${formatNumber(s.dias_cobertura)} dia(s)`) },
    { key: 'local', header: 'Local', render: (s) => s.localizacao ?? '—' },
  ]
  if (aba === 'repor') {
    colunas.push(
      {
        key: 'sugerida', header: 'Quantidade a repor', align: 'right',
        render: (s) => (
          <input type="number" min={0} step="any" inputMode="decimal" aria-label={`Quantidade a repor de ${s.nome}`}
            className="min-h-10 w-24 rounded-lg border border-border bg-surface px-2 text-right text-sm focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/30"
            value={quantidadeDe(s)} onChange={(e) => setQuantidades((q) => ({ ...q, [s.produto_id]: e.target.value }))} />
        ),
      },
      {
        key: 'prioridade', header: 'Prioridade',
        render: (s) => (s.prioridade ? <Badge tone={PRIORIDADES[s.prioridade].tone}>{PRIORIDADES[s.prioridade].texto}</Badge> : '—'),
      },
    )
  }

  const todosMarcados = paraRepor.length > 0 && escolhidos.length === paraRepor.length

  return (
    <>
      <PageHeader title="Reposição" description="Sugestões calculadas por regras simples, a partir do estoque e das saídas registradas." />

      <div className="mb-4 flex flex-wrap gap-2" role="group" aria-label="Tipo de análise">
        {ABAS.map((a) => {
          const qtd = a.id === 'listas' ? undefined : sugestoes?.filter(a.filtro).length
          const ativa = a.id === aba
          return (
            <button key={a.id} type="button" aria-pressed={ativa} onClick={() => setAba(a.id)}
              className={cn('min-h-10 rounded-full border px-4 text-sm font-medium transition-colors',
                ativa ? 'border-petroleo bg-petroleo text-white' : 'border-border bg-surface text-text hover:bg-bg')}>
              {a.rotulo}{qtd !== undefined && <span className={cn('ml-2 text-xs', ativa ? 'text-primary-soft' : 'text-muted')}>{qtd}</span>}
            </button>
          )
        })}
      </div>

      {aba === 'listas' ? <ListasSalvas /> : erro ? (
        <EmptyState icon={RefreshCw} title="Não foi possível calcular as sugestões" description={erro}
          action={<Button onClick={() => { setErro(null); setVersao((v) => v + 1) }}>Tentar novamente</Button>} />
      ) : sugestoes === null ? (
        <p className="py-10 text-center text-sm text-muted" role="status">Calculando...</p>
      ) : (
        <>
          <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
            <p className="max-w-xl text-sm text-muted">{info.explica}</p>
            <div className="w-44">
              <Select label="Analisar saídas de" value={dias} onChange={(e) => setDias(Number(e.target.value))}>
                <option value={30}>Últimos 30 dias</option>
                <option value={60}>Últimos 60 dias</option>
                <option value={90}>Últimos 90 dias</option>
              </Select>
            </div>
          </div>

          {aba === 'repor' && paraRepor.length > 0 && (
            <div className="mb-4 flex flex-wrap items-end gap-3 rounded-card border border-border bg-surface p-4 shadow-card">
              <Button variant="secondary" onClick={() => setMarcados(todosMarcados ? new Set() : new Set(paraRepor.map((s) => s.produto_id)))}>
                {todosMarcados ? 'Desmarcar todos' : 'Marcar todos'}
              </Button>
              <div className="min-w-52 flex-1">
                <Input label="Nome da lista" value={titulo} onChange={(e) => setTitulo(e.target.value)} maxLength={120} />
              </div>
              <Button icon={<ClipboardList size={18} aria-hidden />} disabled={escolhidos.length === 0 || salvando} onClick={() => void salvar()}>
                {salvando ? 'Criando...' : `Criar lista (${escolhidos.length})`}
              </Button>
            </div>
          )}

          <DataTable
            columns={colunas}
            rows={linhas}
            rowKey={(s) => s.produto_id}
            empty={<EmptyState icon={RefreshCw} title="Nada nesta situação"
              description="As sugestões dependem de estoque mínimo e máximo nos produtos e de entradas e saídas registradas." />}
          />
        </>
      )}
    </>
  )
}
