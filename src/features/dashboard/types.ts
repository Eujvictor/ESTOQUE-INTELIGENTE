/** Resposta da função SQL public.dashboard_resumo (ver supabase/migrations/0010). */
export interface DashboardResumo {
  hoje: string
  total_produtos: number
  em_estoque: number
  sem_estoque: number
  estoque_baixo: number
  vencidos: number
  a_vencer: Array<{ dias: number; lotes: number }>
  perdas_30d: { registros: number; valor: number }
  tarefas_pendentes: number
  tarefas_atrasadas: number
  movimentacoes_recentes: Array<{
    id: string
    tipo: 'entrada' | 'saida' | 'perda' | 'transferencia' | 'ajuste'
    quantidade: number
    criado_em: string
    produto: string
    usuario: string | null
  }>
}
