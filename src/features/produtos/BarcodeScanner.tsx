import { useEffect, useRef, useState } from 'react'
import { Button } from '../../components/ui/Button'
import { Modal } from '../../components/ui/Modal'

interface BarcodeScannerProps {
  onDetected: (codigo: string) => void
  onClose: () => void
}

function explicarErro(e: unknown): string {
  const nome = e instanceof DOMException ? e.name : ''
  if (!navigator.mediaDevices?.getUserMedia)
    return 'A câmera só funciona em conexão segura (https) ou em localhost. Digite o código manualmente.'
  if (nome === 'NotAllowedError') return 'O acesso à câmera foi negado. Libere a permissão nas configurações do navegador e tente de novo.'
  if (nome === 'NotFoundError' || nome === 'OverconstrainedError') return 'Nenhuma câmera foi encontrada neste aparelho.'
  if (nome === 'NotReadableError') return 'A câmera está sendo usada por outro programa. Feche-o e tente de novo.'
  return 'Não foi possível iniciar a câmera. Digite o código manualmente.'
}

/** Lê códigos de barras (EAN, UPC, Code 128/39, ITF) pela câmera. A biblioteca só é baixada ao abrir. */
export function BarcodeScanner({ onDetected, onClose }: BarcodeScannerProps) {
  const video = useRef<HTMLVideoElement>(null)
  const [erro, setErro] = useState<string | null>(null)
  const [iniciando, setIniciando] = useState(true)

  useEffect(() => {
    let cancelado = false
    let parar: (() => void) | null = null

    async function iniciar() {
      try {
        if (!navigator.mediaDevices?.getUserMedia) throw new Error('sem-camera')
        const [{ BrowserMultiFormatReader }, { BarcodeFormat, DecodeHintType }] = await Promise.all([
          import('@zxing/browser'),
          import('@zxing/library'),
        ])
        const dicas = new Map()
        dicas.set(DecodeHintType.POSSIBLE_FORMATS, [
          BarcodeFormat.EAN_13, BarcodeFormat.EAN_8, BarcodeFormat.UPC_A, BarcodeFormat.UPC_E,
          BarcodeFormat.CODE_128, BarcodeFormat.CODE_39, BarcodeFormat.ITF,
        ])
        dicas.set(DecodeHintType.TRY_HARDER, true)
        const leitor = new BrowserMultiFormatReader(dicas, { delayBetweenScanAttempts: 120 })
        if (cancelado || !video.current) return
        const controles = await leitor.decodeFromConstraints(
          { video: { facingMode: { ideal: 'environment' } }, audio: false },
          video.current,
          (resultado, _erro, ctl) => {
            if (resultado && !cancelado) {
              cancelado = true
              ctl.stop()
              onDetected(resultado.getText())
            }
          },
        )
        parar = () => controles.stop()
        if (cancelado) controles.stop()
        else setIniciando(false)
      } catch (e) {
        if (!cancelado) {
          setErro(explicarErro(e))
          setIniciando(false)
        }
      }
    }
    void iniciar()
    return () => {
      cancelado = true
      parar?.()
    }
    // onDetected é estável o bastante para este uso: só queremos iniciar a câmera uma vez.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  return (
    <Modal title="Ler código de barras" onClose={onClose} footer={<Button variant="secondary" onClick={onClose}>Cancelar</Button>}>
      {erro ? (
        <p role="alert" className="rounded-lg bg-danger-soft px-3 py-2 text-sm text-danger-text">{erro}</p>
      ) : (
        <>
          <div className="relative overflow-hidden rounded-lg bg-black">
            <video ref={video} className="aspect-[4/3] w-full object-cover" muted playsInline />
            <div className="pointer-events-none absolute inset-x-6 top-1/2 h-0.5 -translate-y-1/2 bg-primary/80" aria-hidden />
          </div>
          <p className="mt-3 text-sm text-muted" role="status">
            {iniciando ? 'Abrindo a câmera...' : 'Aponte a câmera para o código de barras e mantenha firme.'}
          </p>
        </>
      )}
    </Modal>
  )
}
