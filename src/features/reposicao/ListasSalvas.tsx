import { CheckCircle, ClipboardList } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Badge } from '../../components/ui/Badge'
import { Button } from '../../components/ui/Button'
import { ConfirmDialog } from '../../components/ui/ConfirmDialog'
import { EmptyState } from '../../components/ui/EmptyState'
import { Checkbox } from '../../components/ui/Field'
import { useToast } from '../../components/ui/Toast'
import { formatDateTime, formatNumber } from '../../lib/format'
import { encerrarLista, listarListas, marcarItem } from './api'
import type { Lista } from './api'
import { PRIORIDADES } from './prioridade'

const SITUACOES = {
  aberta: { texto: 'Aberta', tone: 'warning' },
  concluida: { texto: 'Concluída', tone: 'ok' },
  cancelada: { texto: 'Cancelada', tone: 'pending' },
} as const

export function ListasSalvas() {
  const toast = useToast()
  const [listas, setListas] = useState<Lista[] | null>(null)
  const [erro, setErro] = useState<string | null>(null)
  const [versao, setVersao] = useState(0)
  const [cancelando, setCancelando] = useState<Lista | null>(null)
  const [ocupado, setOcupado] = useState(false)

  useEffect(() => {
    let atual = true
    listarListas()
      .then((l) => { if (atual) { setListas(l); setErro(null) } })
      .catch((e: Error) => { if (atual) setErro(e.message) })
    return () => { atual = false }
  }, [versao])

  async function executar(acao: () => Promise<void>, sucesso?: string) {
    setOcupado(true)
    try {
      await acao()
      if (sucesso) toast.success(sucesso)
      setVersao((v) => v + 1)
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Não foi possível concluir.')
    } finally {
      setOcupado(false)
    }
  }

  if (erro) {
    return <EmptyState icon={ClipboardList} title="Não foi possível carregar as listas" description={erro}
      action={<Button onClick={() => setVersao((v) => v + 1)}>Tentar novamente</Button>} />
  }
  if (listas === null) return <p className="py-10 text-center text-sm text-muted" role="status">Carregando listas...</p>
  if (listas.length === 0) {
    return <EmptyState icon={ClipboardList} title="Nenhuma lista criada" description="Na aba Repor, marque os produtos e crie uma lista." />
  }

  return (
    <div className="flex flex-col gap-4">
      <p className="text-sm text-muted">Marcar um item como feito serve para organizar o trabalho: não altera o estoque. Mercadoria nova é registrada em Entradas, e mudança de lugar em Transferir.</p>
      {listas.map((l) => {
        const feitos = l.itens_lista_reposicao.filter((i) => i.feito).length
        const aberta = l.status === 'aberta'
        return (
          <section key={l.id} className="rounded-card border border-border bg-surface shadow-card" aria-label={l.titulo}>
            <header className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-4 py-3">
              <div>
                <h2 className="font-semibold">{l.titulo}</h2>
                <p className="text-xs text-muted">{formatDateTime(l.criado_em)} · {feitos} de {l.itens_lista_reposicao.length} feitos</p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <Badge tone={SITUACOES[l.status].tone}>{SITUACOES[l.status].texto}</Badge>
                {aberta && (
                  <>
                    <Button variant="ghost" disabled={ocupado} onClick={() => setCancelando(l)}>Cancelar lista</Button>
                    <Button variant="secondary" disabled={ocupado} icon={<CheckCircle size={18} aria-hidden />}
                      onClick={() => void executar(() => encerrarLista(l.id, 'concluida'), 'Lista concluída.')}>Concluir</Button>
                  </>
                )}
              </div>
            </header>
            <ul className="divide-y divide-border">
              {l.itens_lista_reposicao.map((i) => (
                <li key={i.id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-3">
                  <Checkbox
                    label={i.produtos?.nome ?? 'Produto'}
                    hint={`Repor ${formatNumber(i.quantidade_sugerida)} · havia ${formatNumber(i.quantidade_atual)} · mínimo ${formatNumber(i.estoque_minimo)}${i.produtos?.localizacoes ? ` · ${i.produtos.localizacoes.nome}` : ''}`}
                    checked={i.feito}
                    disabled={!aberta || ocupado}
                    onChange={(e) => void executar(() => marcarItem(i.id, e.target.checked))}
                  />
                  <Badge tone={PRIORIDADES[i.prioridade].tone}>{PRIORIDADES[i.prioridade].texto}</Badge>
                </li>
              ))}
            </ul>
          </section>
        )
      })}
      <ConfirmDialog
        open={cancelando !== null}
        tone="danger"
        title="Cancelar lista?"
        message={`A lista "${cancelando?.titulo ?? ''}" ficará como cancelada. Não é possível reabri-la.`}
        confirmLabel="Cancelar lista"
        onCancel={() => setCancelando(null)}
        onConfirm={() => { const l = cancelando; setCancelando(null); if (l) void executar(() => encerrarLista(l.id, 'cancelada'), 'Lista cancelada.') }}
      />
    </div>
  )
}
