import { cn } from '../../lib/cn'

export type TomGrafico = 'primary' | 'warning' | 'danger' | 'petroleo'

const cores: Record<TomGrafico, string> = {
  primary: 'bg-primary',
  warning: 'bg-warning',
  danger: 'bg-danger',
  petroleo: 'bg-petroleo',
}

export interface ItemBarra {
  rotulo: string
  valor: number
  /** Texto mostrado à direita (ex.: "R$ 12,00"). */
  texto: string
  tom?: TomGrafico
}

/** Barras horizontais. Os números também aparecem em texto, então o gráfico nunca é a única fonte da informação. */
export function BarrasHorizontais({ itens, titulo, vazio = 'Sem dados no período.' }: { itens: ItemBarra[]; titulo: string; vazio?: string }) {
  const maximo = Math.max(...itens.map((i) => i.valor), 0)
  return (
    <figure className="rounded-card border border-border bg-surface p-4 shadow-card">
      <figcaption className="mb-3 text-sm font-semibold">{titulo}</figcaption>
      {itens.length === 0 || maximo === 0 ? (
        <p className="py-4 text-center text-sm text-muted">{vazio}</p>
      ) : (
        <ul className="flex flex-col gap-2.5">
          {itens.map((i) => (
            <li key={i.rotulo} className="text-sm">
              <div className="mb-1 flex justify-between gap-3">
                <span className="min-w-0 truncate">{i.rotulo}</span>
                <span className="shrink-0 font-medium">{i.texto}</span>
              </div>
              <div className="h-2.5 overflow-hidden rounded-full bg-bg" aria-hidden>
                <div className={cn('h-full rounded-full', cores[i.tom ?? 'primary'])} style={{ width: `${Math.max((i.valor / maximo) * 100, i.valor > 0 ? 2 : 0)}%` }} />
              </div>
            </li>
          ))}
        </ul>
      )}
    </figure>
  )
}

export interface PontoDia {
  dia: string
  entrada: number
  saida: number
  perda: number
}

const rotuloDia = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`

/** Colunas por dia: entradas (verde), saídas (petróleo) e perdas (vermelho). */
export function SerieDiaria({ dados, titulo }: { dados: PontoDia[]; titulo: string }) {
  const maximo = Math.max(...dados.flatMap((d) => [d.entrada, d.saida, d.perda]), 0)
  return (
    <figure className="rounded-card border border-border bg-surface p-4 shadow-card">
      <figcaption className="mb-3 flex flex-wrap items-center justify-between gap-2 text-sm">
        <span className="font-semibold">{titulo}</span>
        <span className="flex gap-3 text-xs text-muted">
          <span className="flex items-center gap-1.5"><span className="size-2.5 rounded-sm bg-primary" aria-hidden /> Entradas</span>
          <span className="flex items-center gap-1.5"><span className="size-2.5 rounded-sm bg-petroleo" aria-hidden /> Saídas</span>
          <span className="flex items-center gap-1.5"><span className="size-2.5 rounded-sm bg-danger" aria-hidden /> Perdas</span>
        </span>
      </figcaption>
      {dados.length === 0 || maximo === 0 ? (
        <p className="py-4 text-center text-sm text-muted">Sem movimentações no período.</p>
      ) : (
        <div className="overflow-x-auto">
          <div className="flex h-40 items-end gap-2" style={{ minWidth: `${dados.length * 2.5}rem` }}>
            {dados.map((d) => (
              <div key={d.dia} className="flex h-full min-w-8 flex-1 flex-col justify-end">
                <div className="flex flex-1 items-end justify-center gap-0.5" title={`${rotuloDia(d.dia)}: entradas ${d.entrada}, saídas ${d.saida}, perdas ${d.perda}`}>
                  {([['entrada', 'bg-primary'], ['saida', 'bg-petroleo'], ['perda', 'bg-danger']] as const).map(([k, cor]) => (
                    <div key={k} className={cn('w-2 rounded-t-sm', cor)} style={{ height: `${d[k] > 0 ? Math.max((d[k] / maximo) * 100, 3) : 0}%` }} aria-hidden />
                  ))}
                </div>
                <span className="mt-1 text-center text-[10px] text-muted">{rotuloDia(d.dia)}</span>
              </div>
            ))}
          </div>
        </div>
      )}
    </figure>
  )
}
