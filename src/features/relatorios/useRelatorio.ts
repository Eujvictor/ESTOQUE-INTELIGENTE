import { useEffect, useState } from 'react'

export interface EstadoRelatorio<T> {
  dados: T | null
  erro: string | null
  carregando: boolean
  recarregar: () => void
}

/** Carrega um relatório sempre que os filtros (chave) mudam. */
export function useRelatorio<T>(buscar: () => Promise<T>, chave: string): EstadoRelatorio<T> {
  const [estado, setEstado] = useState<{ chave: string; dados: T | null; erro: string | null }>({ chave: '', dados: null, erro: null })
  const [tentativa, setTentativa] = useState(0)
  const id = `${chave}#${tentativa}`

  useEffect(() => {
    let atual = true
    buscar()
      .then((d) => { if (atual) setEstado({ chave: id, dados: d, erro: null }) })
      .catch((e: Error) => { if (atual) setEstado({ chave: id, dados: null, erro: e.message }) })
    return () => { atual = false }
    // "buscar" muda a cada renderização; só os filtros (chave) devem disparar nova consulta.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id])

  return {
    dados: estado.chave === id ? estado.dados : null,
    erro: estado.chave === id ? estado.erro : null,
    carregando: estado.chave !== id,
    recarregar: () => setTentativa((t) => t + 1),
  }
}
