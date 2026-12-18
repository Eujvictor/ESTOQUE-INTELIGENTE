import { useEffect, useState } from 'react'
import { ALERTA_PADRAO, carregarAlertaDias } from './api'

/** Prazos de alerta de validade da empresa (ex.: 7, 15, 30, 60), em ordem crescente. */
export function useAlertaDias(versao = 0): number[] {
  const [dias, setDias] = useState<number[]>(ALERTA_PADRAO)
  useEffect(() => {
    let atual = true
    carregarAlertaDias().then((d) => { if (atual) setDias(d) }).catch(() => { /* mantém o padrão */ })
    return () => { atual = false }
  }, [versao])
  return dias
}
