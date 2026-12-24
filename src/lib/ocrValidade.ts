/**
 * Lê o texto de uma foto da embalagem (OCR) no próprio aparelho: a foto NÃO sai do celular.
 * A biblioteca e os dados do idioma são servidos pelo próprio site (pasta /ocr) e só são
 * baixados quando alguém usa a foto da validade.
 */

type Variante = 'realce' | 'realce-invertido' | 'tinta-escura' | 'tinta-clara'

/** Média de cada ponto com os vizinhos (caixa de raio r), usando soma acumulada: rápido mesmo em foto grande. */
function suavizar(g: Float32Array, w: number, h: number, r: number): Float32Array {
  const W = w + 1
  const soma = new Float64Array(W * (h + 1))
  for (let y = 0; y < h; y++) {
    let linha = 0
    for (let x = 0; x < w; x++) {
      linha += g[y * w + x]
      soma[(y + 1) * W + x + 1] = soma[y * W + x + 1] + linha
    }
  }
  const out = new Float32Array(w * h)
  for (let y = 0; y < h; y++) {
    const y0 = Math.max(0, y - r)
    const y1 = Math.min(h, y + r + 1)
    for (let x = 0; x < w; x++) {
      const x0 = Math.max(0, x - r)
      const x1 = Math.min(w, x + r + 1)
      const total = soma[y1 * W + x1] - soma[y0 * W + x1] - soma[y1 * W + x0] + soma[y0 * W + x0]
      out[y * w + x] = total / ((x1 - x0) * (y1 - y0))
    }
  }
  return out
}

/**
 * Prepara a foto para leitura. Em garrafa transparente a data quase não tem contraste com o fundo,
 * então em vez de esticar o contraste da foto toda, olhamos cada ponto contra a vizinhança dele
 * (isso apaga o brilho/reflexo suave e deixa só o que é "traço": a tinta ou o relevo).
 */
async function prepararParaLeitura(arquivo: Blob): Promise<{ canvas: HTMLCanvasElement; local: Float32Array; sigma: number }> {
  const bmp = await createImageBitmap(arquivo)
  const escala = Math.min(2, 2000 / Math.max(bmp.width, bmp.height))
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(bmp.width * escala)
  canvas.height = Math.round(bmp.height * escala)
  const ctx = canvas.getContext('2d', { willReadFrequently: true })
  if (!ctx) throw new Error('Não foi possível preparar a imagem.')
  ctx.drawImage(bmp, 0, 0, canvas.width, canvas.height)
  bmp.close()
  const { width: w, height: h } = canvas
  const d = ctx.getImageData(0, 0, w, h).data
  const g = new Float32Array(w * h)
  for (let i = 0, p = 0; i < d.length; i += 4, p++) g[p] = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]
  const fundo = suavizar(g, w, h, Math.max(8, Math.round(Math.max(w, h) / 40)))
  const local = new Float32Array(w * h)
  let soma = 0
  let soma2 = 0
  for (let p = 0; p < local.length; p++) {
    const v = g[p] - fundo[p]
    local[p] = v
    soma += v
    soma2 += v * v
  }
  const media = soma / local.length
  const sigma = Math.sqrt(Math.max(soma2 / local.length - media * media, 1))
  return { canvas, local, sigma }
}

function desenhar(canvas: HTMLCanvasElement, local: Float32Array, sigma: number, v: Variante): HTMLCanvasElement {
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!
  const img = ctx.createImageData(canvas.width, canvas.height)
  const o = img.data
  const ganho = 128 / (2.5 * sigma)
  for (let p = 0, i = 0; p < local.length; p++, i += 4) {
    const x = local[p]
    let g: number
    if (v === 'realce') g = 128 + x * ganho
    else if (v === 'realce-invertido') g = 128 - x * ganho
    else if (v === 'tinta-escura') g = x < -0.7 * sigma ? 0 : 255
    else g = x > 0.7 * sigma ? 0 : 255 // tinta clara/relevo: vira preto sobre branco
    g = g < 0 ? 0 : g > 255 ? 255 : g
    o[i] = o[i + 1] = o[i + 2] = g
    o[i + 3] = 255
  }
  const saida = document.createElement('canvas')
  saida.width = canvas.width
  saida.height = canvas.height
  saida.getContext('2d')!.putImageData(img, 0, 0)
  return saida
}

/**
 * Devolve o texto lido na foto. Faz duas leituras: uma só com os caracteres de uma data
 * ("VAL 24/12/2026": letras da palavra, números e / . - :), que erra muito menos, e outra livre
 * (para meses escritos, como "10 JUN 26"). A foto NÃO sai do celular.
 */
export async function lerTextoDaFoto(arquivo: Blob, aoProgredir?: (percentual: number) => void): Promise<string> {
  const { createWorker } = await import('tesseract.js')
  const tarefas: Array<[Variante, boolean]> = [
    ['realce', true], ['realce-invertido', true], ['tinta-escura', true], ['tinta-clara', true], ['realce', false],
  ]
  let feitas = 0
  const worker = await createWorker('eng', 1, {
    workerPath: '/ocr/worker.min.js',
    corePath: '/ocr',
    langPath: '/ocr',
    gzip: true,
    workerBlobURL: false,
    logger: (m: { status: string; progress: number }) => {
      if (m.status === 'recognizing text') aoProgredir?.(Math.round(((feitas + m.progress) / tarefas.length) * 100))
    },
  })
  try {
    const { canvas, local, sigma } = await prepararParaLeitura(arquivo)
    const textos: string[] = []
    for (const [variante, soData] of tarefas) {
      await worker.setParameters({
        tessedit_pageseg_mode: '11' as never,
        user_defined_dpi: '300',
        tessedit_char_whitelist: soData ? 'VALIDENCTOXPSB0123456789/.:- ' : '',
      })
      const r = await worker.recognize(desenhar(canvas, local, sigma, variante))
      textos.push(r.data.text)
      feitas++
    }
    return textos.join('\n')
  } finally {
    await worker.terminate()
  }
}
