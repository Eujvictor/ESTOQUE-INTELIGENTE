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
/** `lado`: tamanho do maior lado da imagem preparada; `escala`: fator exato sobre a foto original. */
async function prepararParaLeitura(arquivo: Blob, alvo: { lado?: number; escala?: number }): Promise<{ canvas: HTMLCanvasElement; local: Float32Array; sigma: number; escala: number }> {
  const bmp = await createImageBitmap(arquivo)
  const maior = Math.max(bmp.width, bmp.height)
  const escala = Math.min(alvo.escala ?? (alvo.lado ?? 1600) / maior, 2600 / maior)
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
  return { canvas, local, sigma, escala }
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

interface Palavra { text: string; bbox: { x0: number; y0: number; x1: number; y1: number } }

/** Recorta um retângulo (em pixels da foto original) e devolve como imagem. */
async function recortar(arquivo: Blob, x0: number, y0: number, x1: number, y1: number): Promise<Blob> {
  const bmp = await createImageBitmap(arquivo)
  const ax = Math.max(0, Math.floor(x0))
  const ay = Math.max(0, Math.floor(y0))
  const aw = Math.min(bmp.width, Math.ceil(x1)) - ax
  const ah = Math.min(bmp.height, Math.ceil(y1)) - ay
  const c = document.createElement('canvas')
  c.width = Math.max(1, aw)
  c.height = Math.max(1, ah)
  c.getContext('2d')!.drawImage(bmp, ax, ay, aw, ah, 0, 0, aw, ah)
  bmp.close()
  return new Promise((ok, falha) => c.toBlob((b) => (b ? ok(b) : falha(new Error('recorte'))), 'image/png'))
}

/**
 * Devolve o texto lido na foto. Funciona em duas etapas, porque a data gravada numa garrafa é
 * pequena e o fundo (reflexos, outras coisas) atrapalha:
 *  1) lê a foto toda e procura onde há "VAL"/números de data;
 *  2) recorta só esse trecho, aumenta e lê de novo com mais cuidado
 *     (só com os caracteres de uma data: letras de VAL, números e / . - :).
 * A foto NÃO sai do celular.
 */
export interface LeituraFoto {
  texto: string
  /** Imagem realçada da região onde parece estar a data (para a pessoa conferir a olho). */
  previa: string | null
}

export async function lerTextoDaFoto(arquivo: Blob, aoProgredir?: (percentual: number) => void, opcoes: { recortada?: boolean } = {}): Promise<LeituraFoto> {
  const { createWorker } = await import('tesseract.js')
  const total = opcoes.recortada ? 11 : 15
  let feitas = 0
  const worker = await createWorker('eng', 1, {
    workerPath: '/ocr/worker.min.js',
    corePath: '/ocr',
    langPath: '/ocr',
    gzip: true,
    workerBlobURL: false,
    logger: (m: { status: string; progress: number }) => {
      if (m.status === 'recognizing text') aoProgredir?.(Math.min(99, Math.round(((feitas + m.progress) / total) * 100)))
    },
  })
  const SO_DATA = 'VALIDENCTOXPSB0123456789/.:- '
  const ler = async (canvas: HTMLCanvasElement, psm: string, soData: boolean) => {
    await worker.setParameters({
      tessedit_pageseg_mode: psm as never,
      user_defined_dpi: '300',
      tessedit_char_whitelist: soData ? SO_DATA : '',
    })
    const r = await worker.recognize(canvas, {}, { blocks: true })
    const palavras: Palavra[] = []
    for (const bl of r.data.blocks ?? []) for (const pa of bl.paragraphs) for (const li of pa.lines) palavras.push(...li.words)
    feitas++
    return { text: r.data.text, words: palavras }
  }
  try {
    const textos: string[] = []
    let previa: string | null = null
    if (opcoes.recortada) {
      // Foto já enquadrada na moldura da câmera: só tem a data. Lê em tamanhos diferentes e junta as leituras.
      for (const lado of [720, 960]) {
        const p = await prepararParaLeitura(arquivo, { lado })
        for (const variante of ['realce', 'realce-invertido', 'tinta-escura'] as const) {
          const im = desenhar(p.canvas, p.local, p.sigma, variante)
          if (!previa && lado === 720 && variante === 'realce') previa = im.toDataURL('image/jpeg', 0.85)
          textos.push((await ler(im, '7', true)).text)
          if (variante !== 'realce-invertido') textos.push((await ler(im, '6', true)).text)
        }
        if (lado === 720) textos.push((await ler(desenhar(p.canvas, p.local, p.sigma, 'realce'), '6', false)).text)
      }
      aoProgredir?.(100)
      return { texto: textos.join('\n'), previa }
    }
    // Etapa 1: foto toda, em três tamanhos (a letra gravada só é lida bem num tamanho certo,
    // que muda conforme a distância da foto), procurando onde está a data.
    const ancoras: Array<{ nota: number; alt: number; x0: number; y0: number; x1: number; y1: number }> = []
    for (const lado of [1100, 1700, 2400]) {
      const geral = await prepararParaLeitura(arquivo, { lado })
      for (const variante of ['realce', 'realce-invertido'] as const) {
        const d = await ler(desenhar(geral.canvas, geral.local, geral.sigma, variante), '11', true)
        textos.push(d.text)
        for (const p of d.words ?? []) {
          const digitos = (p.text.match(/\d/g) ?? []).length
          const nota = digitos >= 4 ? digitos : /^[VYMNW]?[A4]L$/i.test(p.text) ? 3 : 0
          if (nota <= 0) continue
          const k = 1 / geral.escala
          ancoras.push({ nota, alt: Math.max((p.bbox.y1 - p.bbox.y0) * k, 8), x0: p.bbox.x0 * k, y0: p.bbox.y0 * k, x1: p.bbox.x1 * k, y1: p.bbox.y1 * k })
        }
      }
      if (ancoras.some((a) => a.nota >= 6)) break // já achou uma data completa: não precisa testar outros tamanhos
    }
    // Etapa 2: de perto, em volta dos melhores pontos achados, com zoom que deixa a letra do tamanho ideal.
    ancoras.sort((a, b) => b.nota - a.nota)
    const escolhidas: typeof ancoras = []
    for (const a of ancoras) {
      const cy = (a.y0 + a.y1) / 2
      if (escolhidas.every((e) => Math.abs((e.y0 + e.y1) / 2 - cy) > 4 * a.alt)) escolhidas.push(a)
      if (escolhidas.length === 2) break
    }
    for (const a of escolhidas) {
      const blob = await recortar(arquivo, a.x0 - 9 * a.alt, a.y0 - 2.5 * a.alt, a.x1 + 9 * a.alt, a.y1 + 2.5 * a.alt)
      // Não dá para saber ao certo o tamanho da letra (a caixa achada pode incluir sujeira): testa dois zooms.
      for (const alvoAltura of [50, 85]) {
        const zoom = await prepararParaLeitura(blob, { escala: Math.min(4, Math.max(0.4, alvoAltura / a.alt)) })
        for (const variante of ['realce', 'realce-invertido'] as const) {
          const im = desenhar(zoom.canvas, zoom.local, zoom.sigma, variante)
          if (!previa && alvoAltura === 85 && variante === 'realce') previa = im.toDataURL('image/jpeg', 0.85)
          const d = await ler(im, '6', true)
          textos.push(d.text)
        }
      }
    }
    // Leitura livre da foto toda (para meses escritos, como "10 JUN 26").
    const inteira = await prepararParaLeitura(arquivo, { lado: 1700 })
    const livre = await ler(desenhar(inteira.canvas, inteira.local, inteira.sigma, 'realce'), '11', false)
    textos.push(livre.text)
    aoProgredir?.(100)
    return { texto: textos.join('\n'), previa }
  } finally {
    await worker.terminate()
  }
}
