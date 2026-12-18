const numero = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 3 })
const moeda = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' })
const dataHora = new Intl.DateTimeFormat('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })

export const formatNumber = (v: number): string => numero.format(v)
export const formatMoney = (v: number): string => moeda.format(v)
export const formatDateTime = (iso: string): string => dataHora.format(new Date(iso))
