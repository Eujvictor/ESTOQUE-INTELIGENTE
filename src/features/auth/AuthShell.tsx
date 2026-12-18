import { Warehouse } from 'lucide-react'
import type { ReactNode } from 'react'
import { Card } from '../../components/ui/Card'

/** Moldura das telas públicas (entrar, cadastrar, recuperar senha...). */
export function AuthShell({ title, subtitle, children, footer }: {
  title: string
  subtitle?: string
  children: ReactNode
  footer?: ReactNode
}) {
  return (
    <div className="flex min-h-dvh flex-col items-center justify-center px-4 py-10">
      <div className="mb-6 flex items-center gap-3">
        <span className="flex size-11 items-center justify-center rounded-xl bg-petroleo text-primary">
          <Warehouse size={24} aria-hidden />
        </span>
        <span className="text-lg font-semibold leading-tight text-petroleo">
          Estoque
          <br />
          Inteligente
        </span>
      </div>
      <Card className="w-full max-w-md p-6">
        <h1 className="text-xl font-semibold tracking-tight">{title}</h1>
        {subtitle && <p className="mt-1 text-sm text-muted">{subtitle}</p>}
        <div className="mt-5">{children}</div>
      </Card>
      {footer && <div className="mt-5 text-sm text-muted">{footer}</div>}
    </div>
  )
}

export function FormError({ message }: { message: string | null }) {
  if (!message) return null
  return (
    <p role="alert" className="rounded-lg bg-danger-soft px-3 py-2 text-sm text-danger-text">
      {message}
    </p>
  )
}
