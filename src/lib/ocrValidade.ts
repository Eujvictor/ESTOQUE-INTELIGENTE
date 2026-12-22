/**
 * Lê o texto de uma foto da embalagem (OCR) no próprio aparelho: a foto NÃO sai do celular.
 * A biblioteca e os dados do idioma são servidos pelo próprio site (pasta /ocr) e só são
 * baixados quando alguém usa a foto da validade.
 */

/** Reduz, passa para tons de cinza e aumenta o contraste (ajuda muito em data gravada na lata). */
async function prepararParaLeitura(arquivo: Blob, inverter: boolean): Promise<HTMLCanvasElement> {
  const bmp = await createImageBitmap(arquivo)
  const escala = Math.min(1, 1800 / Math.max(bmp.width, bmp.height))
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(bmp.width * escala)
  canvas.height = Math.round(bmp.height * escala)
  const ctx = canvas.getContext('2d', { willReadFrequently: true })
  if (!ctx) throw new Error('Não foi possível preparar a imagem.')
  ctx.drawImage(bmp, 0, 0, canvas.width, canvas.height)
  bmp.close()
  const img = ctx.getImageData(0, 0, canvas.width, canvas.height)
  const d = img.data
  let min = 255
  let max = 0
  for (let i = 0; i < d.length; i += 4) {
    const g = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]
    d[i] = g
    if (g < min) min = g
    if (g > max) max = g
  }
  const faixa = Math.max(max - min, 1)
  for (let i = 0; i < d.length; i += 4) {
    let g = ((d[i] - min) * 255) / faixa
    if (inverter) g = 255 - g
    d[i] = d[i + 1] = d[i + 2] = g
    d[i + 3] = 255
  }
  ctx.putImageData(img, 0, 0)
  return canvas
}

/** Devolve o texto lido na foto (normal + invertida, pois a tinta pode ser clara ou escura). */
export async function lerTextoDaFoto(arquivo: Blob, aoProgredir?: (percentual: number) => void): Promise<string> {
  const { createWorker } = await import('tesseract.js')
  const worker = await createWorker('eng', 1, {
    workerPath: '/ocr/worker.min.js',
    corePath: '/ocr',
    langPath: '/ocr',
    gzip: true,
    workerBlobURL: false,
    logger: (m: { status: string; progress: number }) => {
      if (m.status === 'recognizing text') aoProgredir?.(Math.round(m.progress * 100))
    },
  })
  try {
    await worker.setParameters({ tessedit_pageseg_mode: '11' as never, user_defined_dpi: '300' })
    const textos: string[] = []
    for (const inverter of [false, true]) {
      const canvas = await prepararParaLeitura(arquivo, inverter)
      const r = await worker.recognize(canvas)
      textos.push(r.data.text)
    }
    return textos.join('\n')
  } finally {
    await worker.terminate()
  }
}
