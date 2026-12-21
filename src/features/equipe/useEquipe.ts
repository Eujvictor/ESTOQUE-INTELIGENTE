import { useEffect, useState } from 'react'
import { listarEquipe } from './api'
import type { Membro } from './api'

/** Lista de pessoas da empresa (para escolher responsável e mostrar nomes). */
export function useEquipe(empresaId: string): { membros: Membro[]; nomeDe: (id: string | null) => string } {
  const [membros, setMembros] = useState<Membro[]>([])
  useEffect(() => {
    let atual = true
    listarEquipe(empresaId).then((e) => { if (atual) setMembros(e.membros) }).catch(() => undefined)
    return () => { atual = false }
  }, [empresaId])
  const nomeDe = (id: string | null) => (id ? membros.find((m) => m.usuario_id === id)?.nome ?? 'Ex-integrante' : 'Sem responsável')
  return { membros, nomeDe }
}
