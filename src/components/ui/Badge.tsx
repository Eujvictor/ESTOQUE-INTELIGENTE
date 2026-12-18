import { AlertTriangle, CheckCircle, CircleAlert, Clock } from 'lucide-react'
import type { ReactNode } from 'react'
import { cn } from '../../lib/cn'

/**
 * Significado fixo das cores em todo o sistema:
 *  ok       → verde:    situação normal / concluído
 *  warning  → amarelo:  atenção (ex.: próximo do vencimento)
 *  critical → vermelho: crítico (ex.: vencido, perda)
 *  pending  → neutro:   pendente
 * Sempre acompanha ícone + texto, nunca só cor.
 */
export type StatusTone = 'ok' | 'warning' | 'critical' | 'pending'

const tones = {
  ok: { cls: 'bg-primary-soft text-primary-soft-text', Icon: CheckCircle },
  warning: { cls: 'bg-warning-soft text-warning-text', Icon: AlertTriangle },
  critical: { cls: 'bg-danger-soft text-danger-text', Icon: CircleAlert },
  pending: { cls: 'bg-bg text-muted border border-border', Icon: Clock },
} satisfies Record<StatusTone, { cls: string; Icon: typeof Clock }>

export function Badge({ tone, children }: { tone: StatusTone; children: ReactNode }) {
  const { cls, Icon } = tones[tone]
  return (
    <span className={cn('inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold', cls)}>
      <Icon size={14} strokeWidth={2} aria-hidden />
      {children}
    </span>
  )
}
