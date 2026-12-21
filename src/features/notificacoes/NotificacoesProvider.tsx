import { useCallback, useEffect, useMemo, useState } from 'react'
import type { ReactNode } from 'react'
import { useAuth } from '../auth/authContext'
import { contarNaoLidas, gerarNotificacoes } from './api'
import { NotificacoesContext } from './notificacoesContext'

const CINCO_MINUTOS = 5 * 60 * 1000

/**
 * Mantém o contador do sino. Ao abrir o sistema (e a cada 5 minutos, enquanto aberto)
 * pede ao servidor para gerar os avisos que faltam; o servidor nunca cria o mesmo aviso duas vezes.
 */
export function NotificacoesProvider({ children }: { children: ReactNode }) {
  const { vinculo } = useAuth()
  const empresaId = vinculo?.empresa.id
  const [naoLidas, setNaoLidas] = useState(0)

  const atualizar = useCallback(async () => {
    if (!empresaId) return
    try {
      await gerarNotificacoes(empresaId)
      setNaoLidas(await contarNaoLidas())
    } catch {
      // O sino é secundário: se falhar, o resto do sistema continua funcionando.
    }
  }, [empresaId])

  useEffect(() => {
    void atualizar()
    const t = window.setInterval(() => void atualizar(), CINCO_MINUTOS)
    return () => window.clearInterval(t)
  }, [atualizar])

  const valor = useMemo(() => ({ naoLidas, atualizar }), [naoLidas, atualizar])
  return <NotificacoesContext.Provider value={valor}>{children}</NotificacoesContext.Provider>
}
