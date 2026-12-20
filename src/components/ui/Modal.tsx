import { X } from 'lucide-react'
import { useEffect, useRef } from 'react'
import type { ReactNode } from 'react'

interface ModalProps {
  title: string
  onClose: () => void
  children: ReactNode
  footer?: ReactNode
}

/**
 * Janela de formulário. Renderize-a só quando estiver aberta: `{aberto && <Modal .../>}`.
 * Fecha com Esc ou no X (clicar fora NÃO fecha, para não perder o que foi digitado).
 */
export function Modal({ title, onClose, children, footer }: ModalProps) {
  const ref = useRef<HTMLDialogElement>(null)

  useEffect(() => {
    const d = ref.current
    if (d && !d.open) d.showModal()
  }, [])

  return (
    <dialog
      ref={ref}
      onCancel={(e) => {
        e.preventDefault()
        e.stopPropagation() // com uma janela sobre outra, Esc fecha só a de cima
        onClose()
      }}
      className="m-auto flex max-h-[92dvh] w-[min(94vw,40rem)] flex-col rounded-card border border-border bg-surface p-0 text-text shadow-pop"
    >
      <div className="flex items-center justify-between border-b border-border px-5 py-3">
        <h2 className="text-base font-semibold">{title}</h2>
        <button
          type="button"
          onClick={onClose}
          aria-label="Fechar"
          className="flex size-10 items-center justify-center rounded-lg text-muted hover:bg-bg hover:text-text"
        >
          <X size={20} aria-hidden />
        </button>
      </div>
      <div className="overflow-y-auto px-5 py-4">{children}</div>
      {footer && <div className="flex justify-end gap-2 border-t border-border px-5 py-3">{footer}</div>}
    </dialog>
  )
}
