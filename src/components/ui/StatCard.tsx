import type { LucideIcon } from 'lucide-react'
import { Link } from 'react-router-dom'
import { cn } from '../../lib/cn'
import type { StatusTone } from './Badge'

const tones: Record<StatusTone, string> = {
  ok: 'bg-primary-soft text-primary-soft-text',
  warning: 'bg-warning-soft text-warning-text',
  critical: 'bg-danger-soft text-danger-text',
  pending: 'bg-bg text-muted',
}

interface StatCardProps {
  label: string
  value: string
  note?: string
  icon: LucideIcon
  tone: StatusTone
  to: string
}

/** Cartão de indicador. A cor do ícone só sai do "neutro" quando há algo a resolver. */
export function StatCard({ label, value, note, icon: Icon, tone, to }: StatCardProps) {
  return (
    <Link
      to={to}
      className="group flex items-start gap-3 rounded-card border border-border bg-surface p-4 shadow-card transition-colors hover:border-primary"
    >
      <span className={cn('flex size-10 shrink-0 items-center justify-center rounded-lg', tones[tone])}>
        <Icon size={20} strokeWidth={1.75} aria-hidden />
      </span>
      <span className="min-w-0">
        <span className="block text-2xl font-semibold leading-tight tracking-tight">{value}</span>
        <span className="block text-sm text-muted">{label}</span>
        {note && <span className="mt-0.5 block text-xs text-muted">{note}</span>}
      </span>
    </Link>
  )
}
