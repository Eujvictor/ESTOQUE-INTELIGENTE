/**
 * Reduz a foto antes do envio (máx. 1024 px no maior lado, WebP/JPEG).
 * Fotos de celular têm vários MB; assim economizamos espaço e carregamos mais rápido.
 */
const LADO_MAX = 1024
const TAMANHO_MAX_ORIGINAL = 15 * 1024 * 1024

export async function prepararImagem(arquivo: File): Promise<Blob> {
  if (!arquivo.type.startsWith('image/')) throw new Error('Escolha um arquivo de imagem (JPG, PNG ou WebP).')
  if (arquivo.size > TAMANHO_MAX_ORIGINAL) throw new Error('A imagem é muito grande. Use uma de até 15 MB.')

  let bitmap: ImageBitmap
  try {
    bitmap = await createImageBitmap(arquivo)
  } catch {
    throw new Error('Não foi possível ler esta imagem. Tente outro arquivo.')
  }
  const escala = Math.min(1, LADO_MAX / Math.max(bitmap.width, bitmap.height))
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(bitmap.width * escala)
  canvas.height = Math.round(bitmap.height * escala)
  canvas.getContext('2d')?.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
  bitmap.close()

  const blob = await new Promise<Blob | null>((ok) => canvas.toBlob(ok, 'image/webp', 0.8))
  if (!blob) throw new Error('Não foi possível processar a imagem.')
  return blob
}
