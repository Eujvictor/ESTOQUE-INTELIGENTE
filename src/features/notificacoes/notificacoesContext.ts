import { createContext, useContext } from 'react'

export interface NotificacoesState {
  naoLidas: number
  /** Gera avisos novos (se houver) e atualiza o contador. */
  atualizar: () => Promise<void>
}

export const NotificacoesContext = createContext<NotificacoesState>({ naoLidas: 0, atualizar: async () => undefined })

export function useNotificacoes(): NotificacoesState {
  return useContext(NotificacoesContext)
}
