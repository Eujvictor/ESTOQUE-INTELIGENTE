/** Datas do banco ("AAAA-MM-DD") são sempre tratadas como texto, para não sofrerem deslocamento de fuso. */

export function formatarData(iso: string | null | undefined): string {
  if (!iso) return '—'
  const [a, m, d] = iso.slice(0, 10).split('-')
  return `${d}/${m}/${a}`
}

/** Data de hoje no fuso de Brasília, como "AAAA-MM-DD". */
export function hojeISO(): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date())
}

const plural = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`

/** "Vence em 5 dias", "Vencido há 2 dias"... */
export function textoPrazo(dias: number | null): string {
  if (dias === null) return 'Sem validade'
  if (dias < 0) return `Vencido há ${plural(-dias, 'dia', 'dias')}`
  if (dias === 0) return 'Vence hoje'
  if (dias === 1) return 'Vence amanhã'
  return `Vence em ${dias} dias`
}
