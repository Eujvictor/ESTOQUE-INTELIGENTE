// Copia os arquivos do leitor de texto (OCR) para public/ocr, para o site servir tudo do próprio endereço.
// (O site não pode baixar nada de terceiros: a regra de segurança CSP bloqueia.) Roda sozinho antes de dev/build.
import { cpSync, mkdirSync } from 'node:fs'

const destino = 'public/ocr'
mkdirSync(destino, { recursive: true })
const arquivos = [
  ['node_modules/tesseract.js/dist/worker.min.js', 'worker.min.js'],
  ['node_modules/tesseract.js-core/tesseract-core-lstm.wasm.js', 'tesseract-core-lstm.wasm.js'],
  ['node_modules/tesseract.js-core/tesseract-core-simd-lstm.wasm.js', 'tesseract-core-simd-lstm.wasm.js'],
  ['node_modules/tesseract.js-core/tesseract-core-relaxedsimd-lstm.wasm.js', 'tesseract-core-relaxedsimd-lstm.wasm.js'],
  ['node_modules/@tesseract.js-data/eng/4.0.0_best_int/eng.traineddata.gz', 'eng.traineddata.gz'],
]
for (const [de, para] of arquivos) cpSync(de, `${destino}/${para}`)
console.log(`OCR: ${arquivos.length} arquivos copiados para ${destino}`)
