/** Converte "7, 15; 30 60" em [7, 15, 30, 60]; devolve texto de erro se algo estiver inválido. */
export function lerPrazos(texto: string): { dias: number[] } | { erro: string } {
  const partes = texto.split(/[\s,;]+/).filter(Boolean)
  if (partes.length === 0) return { erro: 'Informe pelo menos um prazo.' }
  const dias = partes.map((p) => (/^\d+$/.test(p) ? Number(p) : Number.NaN))
  if (dias.some((d) => Number.isNaN(d) || d < 1 || d > 3650)) return { erro: 'Use apenas números inteiros de 1 a 3650, separados por vírgula.' }
  const unicos = [...new Set(dias)].sort((a, b) => a - b)
  if (unicos.length > 8) return { erro: 'Use no máximo 8 prazos.' }
  return { dias: unicos }
}
