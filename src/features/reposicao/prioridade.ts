import type { StatusTone } from '../../components/ui/Badge'
import type { Prioridade } from './api'

export const PRIORIDADES: Record<Prioridade, { texto: string; tone: StatusTone }> = {
  urgente: { texto: 'Urgente', tone: 'critical' },
  alta: { texto: 'Alta', tone: 'warning' },
  media: { texto: 'Média', tone: 'pending' },
  baixa: { texto: 'Baixa', tone: 'pending' },
}
