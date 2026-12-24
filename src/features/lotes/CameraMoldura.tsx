import { Camera } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { Button } from '../../components/ui/Button'
import { Modal } from '../../components/ui/Modal'

/** Proporção (largura / altura) da moldura: cabe só a linha "VAL ...". */
const PROPORCAO = 5
/** Quanto da largura da imagem a moldura ocupa. */
const LARGURA = 0.9

interface Props {
  /** Recebe só o pedaço da imagem que estava dentro da moldura. */
  onCapturada: (recorte: Blob) => void
  onClose: () => void
  /** Plano B: abrir a câmera comum do celular (foto inteira). */
  onFotoComum: () => void
}

function explicarErro(e: unknown): string {
  const nome = e instanceof DOMException ? e.name : ''
  if (!navigator.mediaDevices?.getUserMedia) return 'A câmera só funciona em conexão segura (https).'
  if (nome === 'NotAllowedError') return 'O acesso à câmera foi negado. Libere a permissão nas configurações do navegador.'
  if (nome === 'NotFoundError' || nome === 'OverconstrainedError') return 'Nenhuma câmera foi encontrada neste aparelho.'
  if (nome === 'NotReadableError') return 'A câmera está sendo usada por outro programa. Feche-o e tente de novo.'
  return 'Não foi possível iniciar a câmera.'
}

/**
 * Câmera com moldura para a data de validade: a pessoa encaixa só a linha "VAL ..." no retângulo
 * e o sistema recorta aquele pedaço. Ler só a faixa da data (sempre no mesmo enquadramento)
 * funciona muito melhor do que ler a garrafa inteira.
 */
export function CameraMoldura({ onCapturada, onClose, onFotoComum }: Props) {
  const video = useRef<HTMLVideoElement>(null)
  const faixa = useRef<MediaStreamTrack | null>(null)
  const [erro, setErro] = useState<string | null>(null)
  const [pronta, setPronta] = useState(false)
  const [proporcaoVideo, setProporcaoVideo] = useState(3 / 4)
  const [zoom, setZoom] = useState<{ min: number; max: number; passo: number; atual: number } | null>(null)

  useEffect(() => {
    let cancelado = false
    let stream: MediaStream | null = null
    async function iniciar() {
      try {
        if (!navigator.mediaDevices?.getUserMedia) throw new Error('sem-camera')
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1080 } },
          audio: false,
        })
        const t = stream.getVideoTracks()[0]
        faixa.current = t
        try { await t.applyConstraints({ advanced: [{ focusMode: 'continuous' } as MediaTrackConstraintSet] }) } catch { /* sem foco contínuo */ }
        const cap = (t.getCapabilities?.() ?? {}) as { zoom?: { min: number; max: number; step?: number } }
        if (cap.zoom && cap.zoom.max > cap.zoom.min) {
          setZoom({ min: cap.zoom.min, max: cap.zoom.max, passo: cap.zoom.step ?? 0.1, atual: cap.zoom.min })
        }
        if (cancelado || !video.current) { stream.getTracks().forEach((x) => x.stop()); return }
        video.current.srcObject = stream
        await video.current.play()
        const v = video.current
        if (v.videoWidth && v.videoHeight) setProporcaoVideo(v.videoWidth / v.videoHeight)
        setPronta(true)
      } catch (e) {
        if (!cancelado) setErro(explicarErro(e))
      }
    }
    void iniciar()
    return () => {
      cancelado = true
      stream?.getTracks().forEach((x) => x.stop())
    }
  }, [])

  function mudarZoom(valor: number) {
    setZoom((z) => (z ? { ...z, atual: valor } : z))
    void faixa.current?.applyConstraints({ advanced: [{ zoom: valor } as MediaTrackConstraintSet] }).catch(() => undefined)
  }

  function capturar() {
    const v = video.current
    if (!v || !v.videoWidth) return
    const vw = v.videoWidth
    const vh = v.videoHeight
    const fw = Math.min(vw * LARGURA, vh * PROPORCAO)
    const fh = fw / PROPORCAO
    const c = document.createElement('canvas')
    c.width = Math.round(fw)
    c.height = Math.round(fh)
    c.getContext('2d')?.drawImage(v, (vw - fw) / 2, (vh - fh) / 2, fw, fh, 0, 0, c.width, c.height)
    c.toBlob((b) => {
      if (b) onCapturada(b)
      else setErro('Não foi possível capturar a imagem. Tente de novo.')
    }, 'image/jpeg', 0.95)
  }

  return (
    <Modal
      title="Foto da validade"
      onClose={onClose}
      footer={<>
        <Button variant="secondary" onClick={onClose}>Cancelar</Button>
        {!erro && <Button onClick={capturar} disabled={!pronta} icon={<Camera size={18} aria-hidden />}>Capturar</Button>}
      </>}
    >
      {erro ? (
        <div className="flex flex-col gap-3">
          <p role="alert" className="rounded-lg bg-danger-soft px-3 py-2 text-sm text-danger-text">{erro}</p>
          <Button variant="secondary" className="self-start" onClick={onFotoComum} icon={<Camera size={18} aria-hidden />}>
            Tirar foto com a câmera comum
          </Button>
        </div>
      ) : (
        <div className="flex flex-col gap-3">
          <div
            className="relative mx-auto overflow-hidden rounded-lg bg-black"
            style={{ aspectRatio: String(proporcaoVideo), width: `min(100%, ${65 * proporcaoVideo}dvh)` }}
          >
            <video ref={video} className="size-full object-cover" muted playsInline />
            <div
              aria-hidden
              className="pointer-events-none absolute left-[5%] top-1/2 w-[90%] -translate-y-1/2 rounded-lg border-2 border-white"
              style={{ aspectRatio: String(PROPORCAO), boxShadow: '0 0 0 9999px rgba(0,0,0,0.55)' }}
            />
          </div>
          {zoom && (
            <label className="flex items-center gap-3 text-sm">
              <span className="shrink-0 font-medium">Zoom</span>
              <input
                type="range"
                className="h-8 w-full accent-primary"
                min={zoom.min}
                max={zoom.max}
                step={zoom.passo}
                value={zoom.atual}
                onChange={(e) => mudarZoom(Number(e.target.value))}
              />
            </label>
          )}
          <p className="text-sm text-muted" role="status">
            {pronta
              ? 'Encaixe a linha da validade (VAL...) dentro do retângulo, bem de perto, com algo escuro atrás da garrafa. Quando o relevo estiver nítido, toque em Capturar.'
              : 'Abrindo a câmera...'}
          </p>
        </div>
      )}
    </Modal>
  )
}
