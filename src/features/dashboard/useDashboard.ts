import { useCallback, useEffect, useState } from 'react'
import { supabase } from '../../lib/supabase'
import type { DashboardResumo } from './types'

export function useDashboard(empresaId: string) {
  const [data, setData] = useState<DashboardResumo | null>(null)
  const [erro, setErro] = useState<string | null>(null)
  const [carregando, setCarregando] = useState(true)

  const buscar = useCallback(async () => {
    if (!supabase) return
    const { data: resultado, error } = await supabase.rpc('dashboard_resumo', { p_empresa: empresaId })
    if (error || !resultado) {
      setErro('Não foi possível carregar os indicadores.')
      setData(null)
    } else {
      setData(resultado as DashboardResumo)
      setErro(null)
    }
    setCarregando(false)
  }, [empresaId])

  useEffect(() => {
    void buscar()
  }, [buscar])

  const recarregar = useCallback(() => {
    setCarregando(true)
    void buscar()
  }, [buscar])

  return { data, erro, carregando, recarregar }
}
