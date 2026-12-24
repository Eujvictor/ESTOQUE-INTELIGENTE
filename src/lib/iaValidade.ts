import { supabase } from './supabase'

export interface LeituraIA {
  /** Texto no formato que o leitor de datas entende (ex.: "VAL 01/04/2027"), ou null se a IA não achou. */
  texto: string | null
  /** A linha como a IA enxergou na embalagem (para a pessoa conferir). */
  lido: string
}

const LADO_MAXIMO = 1600

/** Reduz a foto (JPEG) para caber no envio e gastar pouco: a data continua legível. */
async function prepararEnvio(blob: Blob): Promise<string> {
  const bmp = await createImageBitmap(blob)
  const escala = Math.min(1, LADO_MAXIMO / Math.max(bmp.width, bmp.height))
  const canvas = document.createElement('canvas')
  canvas.width = Math.max(1, Math.round(bmp.width * escala))
  canvas.height = Math.max(1, Math.round(bmp.height * escala))
  canvas.getContext('2d')!.drawImage(bmp, 0, 0, canvas.width, canvas.height)
  bmp.close()
  const url = canvas.toDataURL('image/jpeg', 0.9)
  return url.slice(url.indexOf(',') + 1)
}

/** Pede à IA (no servidor) para ler a data de validade da foto. Lança Error com a explicação se não der. */
export async function lerValidadeComIA(foto: Blob): Promise<LeituraIA> {
  if (!supabase) throw new Error('Sistema não configurado.')
  const imagem = await prepararEnvio(foto)
  const { data, error } = await supabase.functions.invoke('ler-validade-ia', { body: { imagem } })
  if (error) {
    const resposta = (error as { context?: Response }).context
    const corpo = await resposta?.json().catch(() => null) as { erro?: string } | null
    throw new Error(corpo?.erro ?? 'A leitura por IA não está disponível agora.')
  }
  const r = data as { encontrou?: boolean; texto?: string | null; lido?: string } | null
  return { texto: r?.encontrou && r.texto ? r.texto : null, lido: r?.lido ?? '' }
}
