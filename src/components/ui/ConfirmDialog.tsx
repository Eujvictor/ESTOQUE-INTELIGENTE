import { CircleAlert } from 'lucide-react'
import { useEffect, useRef } from 'react'
import { Button } from './Button'

interface ConfirmDialogProps {
  open: boolean
  title: string
  message: string
  confirmLabel?: string
  /** "danger" para operações destrutivas (excluir, registrar perda...). */
  tone?: 'default' | 'danger'
  onConfirm: () => void
  onCancel: () => void
}

/** Confirmação antes de operações importantes. Usa <dialog> nativo (foco e tecla Esc já tratados). */
export function ConfirmDialog({
  open,
  title,
  message,
  confirmLabel = 'Confirmar',
  tone = 'default',
  onConfirm,
  onCancel,
}: ConfirmDialogProps) {
  const ref = useRef<HTMLDialogElement>(null)

  useEffect(() => {
    const dialog = ref.current
    if (!dialog) return
    if (open && !dialog.open) dialog.showModal()
    if (!open && dialog.open) dialog.close()
  }, [open])

  return (
    <dialog
      ref={ref}
      onCancel={(e) => {
        e.preventDefault()
        onCancel()
      }}
      className="m-auto w-[min(92vw,26rem)] rounded-card border border-border bg-surface p-0 text-text shadow-pop"
    >
      <div className="p-5">
        <div className="flex items-start gap-3">
          {tone === 'danger' && (
            <CircleAlert className="mt-0.5 shrink-0 text-danger" size={22} aria-hidden />
          )}
          <div>
            <h2 className="text-base font-semibold">{title}</h2>
            <p className="mt-1 text-sm text-muted">{message}</p>
          </div>
        </div>
        <div className="mt-5 flex justify-end gap-2">
          <Button variant="secondary" onClick={onCancel}>
            Cancelar
          </Button>
          <Button variant={tone === 'danger' ? 'danger' : 'primary'} onClick={onConfirm}>
            {confirmLabel}
          </Button>
        </div>
      </div>
    </dialog>
  )
}
