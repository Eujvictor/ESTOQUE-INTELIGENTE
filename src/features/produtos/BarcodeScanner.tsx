import { useEffect, useRef, useState } from 'react'
import { Button } from '../../components/ui/Button'
import { Modal } from '../../components/ui/Modal'

interface BarcodeScannerProps {
  onDetected: (codigo: string) => void
  onClose: () => void
}

/** Bipe curto de leitor de supermercado (gerado pelo navegador, sem arquivo de áudio) + vibração. */
function bipar(ctx: AudioContext | null) {
  try { navigator.vibrate?.(80) } catch { /* sem vibração */ }
  if (!ctx) return
  void ctx.resume().then(() => {
    const osc = ctx.createOscillator()
    const ganho = ctx.createGain()
    osc.type = 'square'
    osc.frequency.value = 2400
    ganho.gain.setValueAtTime(0.25, ctx.currentTime)
    ganho.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.18)
    osc.connect(ganho).connect(ctx.destination)
    osc.start()
    osc.stop(ctx.currentTime + 0.18)
  }).catch(() => undefined)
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

interface NativeDetectorCtor {
  new (opts: { formats: string[] }): { detect(v: HTMLVideoElement): Promise<Array<{ rawValue: string }>> }
}

/** Lê códigos de barras (EAN, UPC, Code 128/39, ITF) pela câmera. A biblioteca só é baixada ao abrir. */
export function BarcodeScanner({ onDetected, onClose }: BarcodeScannerProps) {
  const video = useRef<HTMLVideoElement>(null)
  const [erro, setErro] = useState<string | null>(null)
  const [iniciando, setIniciando] = useState(true)

  useEffect(() => {
    let cancelado = false
    let parar: (() => void) | null = null
    // Criado agora (logo após o toque do usuário) para o navegador permitir o som na hora da leitura.
    let audio: AudioContext | null = null
    try { audio = new AudioContext(); void audio.resume() } catch { audio = null }

    // Leitor nativo: imagem em HD, foco contínuo e leitura a cada ~150 ms.
    async function usarNativo(Detector: NativeDetectorCtor): Promise<boolean> {
      let stream: MediaStream | null = null
      try {
        const detector = new Detector({ formats: ['ean_13', 'ean_8', 'upc_a', 'upc_e', 'code_128', 'code_39', 'itf'] })
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 } },
          audio: false,
        })
        const faixa = stream.getVideoTracks()[0]
        try {
          await faixa.applyConstraints({ advanced: [{ focusMode: 'continuous' } as MediaTrackConstraintSet] })
        } catch { /* nem todo aparelho aceita; segue sem */ }
        const viva = stream
        if (cancelado || !video.current) { viva.getTracks().forEach((t) => t.stop()); return true }
        video.current.srcObject = viva
        await video.current.play()
        parar = () => viva.getTracks().forEach((t) => t.stop())
        setIniciando(false)
        const timer = window.setInterval(() => {
          const v = video.current
          if (cancelado || !v || v.readyState < 2) return
          detector.detect(v).then((achados) => {
            if (achados.length > 0 && !cancelado) {
              cancelado = true
              window.clearInterval(timer)
              viva.getTracks().forEach((t) => t.stop())
              bipar(audio)
              onDetected(achados[0].rawValue)
            }
          }).catch(() => undefined)
        }, 150)
        const pararAntes = parar
        parar = () => { window.clearInterval(timer); pararAntes?.() }
        return true
      } catch (e) {
        stream?.getTracks().forEach((t) => t.stop())
        // Permissão negada é problema real: mostra. Outro erro: tenta o leitor reserva.
        if (e instanceof DOMException && e.name === 'NotAllowedError') throw e
        return false
      }
    }

    async function iniciar() {
      try {
        if (!navigator.mediaDevices?.getUserMedia) throw new Error('sem-camera')
        // 1ª opção: leitor nativo do Chrome/Android (bem mais preciso que o leitor em JavaScript).
        const Nativo = (window as unknown as { BarcodeDetector?: NativeDetectorCtor }).BarcodeDetector
        if (Nativo && (await usarNativo(Nativo))) return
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
          { video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 } }, audio: false },
          video.current,
          (resultado, _erro, ctl) => {
            if (resultado && !cancelado) {
              cancelado = true
              ctl.stop()
              bipar(audio)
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
      // Fecha depois que o bipe terminou de tocar.
      window.setTimeout(() => void audio?.close().catch(() => undefined), 600)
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
