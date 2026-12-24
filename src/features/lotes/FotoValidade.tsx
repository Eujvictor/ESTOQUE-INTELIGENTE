import { Camera } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { Button } from '../../components/ui/Button'
import { Input } from '../../components/ui/Field'
import { Modal } from '../../components/ui/Modal'
import { cn } from '../../lib/cn'
import { extrairDatas } from '../../lib/dataValidade'
import type { DataCandidata } from '../../lib/dataValidade'
import { formatarData } from '../../lib/datas'
import { lerValidadeComIA } from '../../lib/iaValidade'
import { lerTextoDaFoto } from '../../lib/ocrValidade'
import { CameraMoldura } from './CameraMoldura'

interface Props {
  /** Chamada só depois que a pessoa CONFIRMA a data ("AAAA-MM-DD"). */
  onData: (iso: string) => void
}

/** Botão "Foto da data": tira a foto, o sistema sugere a validade e a pessoa confirma ou corrige. */
export function FotoValidade({ onData }: Props) {
  const entrada = useRef<HTMLInputElement>(null)
  const [foto, setFoto] = useState<{ blob: Blob; recortada: boolean } | null>(null)
  const [camera, setCamera] = useState(false)

  return (
    <>
      <input
        ref={entrada}
        type="file"
        accept="image/*"
        capture="environment"
        className="sr-only"
        tabIndex={-1}
        aria-label="Foto da data de validade"
        onChange={(e) => {
          const arquivo = e.target.files?.[0]
          if (arquivo) setFoto({ blob: arquivo, recortada: false })
          e.target.value = ''
        }}
      />
      <Button variant="secondary" className="self-start" onClick={() => setCamera(true)} icon={<Camera size={18} aria-hidden />}>
        Foto da data
      </Button>
      {camera && (
        <CameraMoldura
          onClose={() => setCamera(false)}
          onCapturada={(blob) => { setCamera(false); setFoto({ blob, recortada: true }) }}
          onFotoComum={() => { setCamera(false); entrada.current?.click() }}
        />
      )}
      {foto && (
        <LeituraModal
          foto={foto.blob}
          recortada={foto.recortada}
          onClose={() => setFoto(null)}
          onRefazer={() => { setFoto(null); setCamera(true) }}
          onData={(iso) => { setFoto(null); onData(iso) }}
        />
      )}
    </>
  )
}

function LeituraModal({ foto, recortada, onClose, onRefazer, onData }: { foto: Blob; recortada: boolean; onClose: () => void; onRefazer: () => void; onData: (iso: string) => void }) {
  const [url, setUrl] = useState<string | null>(null)
  const [lendo, setLendo] = useState(true)
  const [progresso, setProgresso] = useState(0)
  const [erro, setErro] = useState<string | null>(null)
  const [candidatas, setCandidatas] = useState<DataCandidata[]>([])
  const [data, setData] = useState('')
  const [previa, setPrevia] = useState<string | null>(null)
  const [usouIA, setUsouIA] = useState(false)
  const [avisoIA, setAvisoIA] = useState<string | null>(null)
  const [fase, setFase] = useState<'ia' | 'aparelho'>('ia')

  useEffect(() => {
    const u = URL.createObjectURL(foto)
    setUrl(u)
    return () => URL.revokeObjectURL(u)
  }, [foto])

  useEffect(() => {
    let atual = true
    const mostrar = (texto: string, imagemRealcada: string | null) => {
      const achadas = extrairDatas(texto)
      setCandidatas(achadas)
      if (achadas[0]) setData(achadas[0].iso)
      setPrevia(imagemRealcada)
      return achadas.length > 0
    }
    const noAparelho = () =>
      lerTextoDaFoto(foto, (p) => { if (atual) setProgresso(p) }, { recortada })
        .then(({ texto, previa: img }) => { if (atual) mostrar(texto, img) })
        .catch(() => { if (atual) setErro('Não foi possível ler a foto. Digite a data abaixo.') })
    // 1º a IA (rápida e mais precisa); se não responder ou não achar, a leitura no próprio aparelho.
    lerValidadeComIA(foto)
      .then(async (r) => {
        if (!atual) return
        if (r.texto && mostrar(r.texto, null)) { setUsouIA(true); return }
        setAvisoIA('A IA não encontrou a data. Tentando também a leitura no aparelho...')
        setFase('aparelho')
        await noAparelho()
      })
      .catch(async (e: Error) => {
        if (!atual) return
        setAvisoIA(`${e.message} Tentando a leitura no aparelho...`)
        setFase('aparelho')
        await noAparelho()
      })
      .finally(() => { if (atual) setLendo(false) })
    return () => { atual = false }
  }, [foto, recortada])

  return (
    <Modal
      title="Validade pela foto"
      onClose={onClose}
      footer={<>
        <Button variant="secondary" onClick={onClose}>Cancelar</Button>
        {recortada && <Button variant="secondary" onClick={onRefazer} disabled={lendo}>Tirar outra</Button>}
        <Button onClick={() => onData(data)} disabled={lendo || !data}>Usar esta data</Button>
      </>}
    >
      <div className="flex flex-col gap-4">
        {url && <img src={url} alt="Foto da embalagem" className="max-h-56 w-full rounded-lg bg-black object-contain" />}
        {lendo && (fase === 'ia'
          ? <p role="status" className="text-sm text-muted">Lendo a data com IA...</p>
          : <p role="status" className="text-sm text-muted">Lendo a data no aparelho... {progresso > 0 ? `${progresso}%` : 'preparando'} (a primeira vez demora um pouco mais)</p>)}
        {avisoIA && <p className="text-xs text-muted">{avisoIA}</p>}
        {!lendo && usouIA && <p className="text-xs text-muted">Data lida por IA: a foto foi enviada ao servidor só para esta leitura; o sistema não a guarda. Confira antes de usar.</p>}
        {erro && <p role="alert" className="rounded-lg bg-danger-soft px-3 py-2 text-sm text-danger-text">{erro}</p>}
        {!lendo && !erro && candidatas.length === 0 && (
          <p role="status" className="rounded-lg bg-warning-soft px-3 py-2 text-sm text-warning-text">
            Não encontrei uma data na foto. Em garrafa transparente: chegue bem perto, deixe algo escuro atrás da garrafa e incline até o relevo aparecer, sem reflexo de luz em cima. Toque em “Tirar outra” ou digite a data abaixo.
          </p>
        )}
        {candidatas.length > 0 && (
          <div>
            <p className="mb-2 text-sm font-medium">Datas encontradas — toque na correta:</p>
            <div className="flex flex-wrap gap-2" role="group" aria-label="Datas encontradas">
              {candidatas.map((c) => (
                <button
                  key={c.iso}
                  type="button"
                  aria-pressed={data === c.iso}
                  onClick={() => setData(c.iso)}
                  className={cn('min-h-11 rounded-lg border px-3 text-left text-sm', data === c.iso ? 'border-petroleo bg-petroleo text-white' : 'border-border bg-surface')}
                >
                  <span className="block font-semibold">{formatarData(c.iso)}</span>
                  <span className="block text-xs opacity-80">lido: “{c.texto}”{c.soMesAno ? ' · só mês e ano: confira o dia' : ''}</span>
                </button>
              ))}
            </div>
          </div>
        )}
        {!lendo && previa && (
          <div>
            <p className="mb-2 text-sm font-medium">Imagem realçada da região lida — confira a data aqui:</p>
            <img src={previa} alt="Região da data, com o relevo realçado" className="w-full rounded-lg bg-black object-contain" />
            <p className="mt-1 text-xs text-muted">Se a leitura automática errar, olhe a data nesta imagem e digite abaixo.</p>
          </div>
        )}
        <Input label="Data de validade (confira antes de usar)" type="date" value={data} onChange={(e) => setData(e.target.value)} />
      </div>
    </Modal>
  )
}
