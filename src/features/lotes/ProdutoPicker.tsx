import { Camera, ChevronRight, Search, X } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Button } from '../../components/ui/Button'
import { Input } from '../../components/ui/Field'
import { listarProdutos } from '../produtos/api'
import type { Produto } from '../produtos/api'
import { BarcodeScanner } from '../produtos/BarcodeScanner'

interface Props {
  value: Produto | null
  onChange: (p: Produto | null) => void
  autoFocus?: boolean
}

/** Escolha de produto por busca (nome, marca, código), leitor de código de barras ou câmera. */
export function ProdutoPicker({ value, onChange, autoFocus }: Props) {
  const [busca, setBusca] = useState('')
  const [resultados, setResultados] = useState<Produto[]>([])
  const [buscando, setBuscando] = useState(false)
  const [erro, setErro] = useState<string | null>(null)
  const [camera, setCamera] = useState(false)

  useEffect(() => {
    const termo = busca.trim()
    if (termo.length < 2) return
    let atual = true
    const t = window.setTimeout(() => {
      setBuscando(true)
      listarProdutos({ busca: termo, categoriaId: '', status: 'ativos', pagina: 0 })
        .then(({ produtos }) => {
          if (!atual) return
          setErro(null)
          // Leitor de código de barras: se o texto bate exatamente com um código, escolhe direto.
          const exato = produtos.filter((p) => p.codigo_barras === termo)
          if (exato.length === 1) { onChange(exato[0]); setBusca('') }
          else setResultados(produtos.slice(0, 8))
        })
        .catch((e: Error) => { if (atual) setErro(e.message) })
        .finally(() => { if (atual) setBuscando(false) })
    }, 300)
    return () => { atual = false; window.clearTimeout(t) }
    // onChange vem do pai e muda a cada render; só queremos reagir ao texto digitado.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [busca])

  if (value) {
    return (
      <div className="flex items-center justify-between gap-3 rounded-lg border border-border bg-bg px-3 py-2">
        <span className="min-w-0 text-sm">
          <span className="block truncate font-medium">{value.nome}</span>
          <span className="block truncate text-xs text-muted">{[value.marca, value.codigo_barras].filter(Boolean).join(' · ') || 'Sem marca ou código'}</span>
        </span>
        <Button variant="ghost" className="min-h-10 px-2" aria-label="Trocar produto" onClick={() => { onChange(null); setResultados([]) }}>
          <X size={18} aria-hidden />
        </Button>
      </div>
    )
  }

  const lista = busca.trim().length >= 2 ? resultados : []

  return (
    <div className="flex flex-col gap-2">
      <div className="relative">
        <Input
          label="Produto *"
          placeholder="Busque pelo nome ou leia o código de barras"
          value={busca}
          onChange={(e) => setBusca(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter') e.preventDefault() }}
          autoFocus={autoFocus}
          className="pl-10"
        />
        <Search size={18} className="pointer-events-none absolute bottom-3 left-3 text-muted" aria-hidden />
      </div>
      <Button variant="secondary" className="self-start" onClick={() => setCamera(true)} icon={<Camera size={18} aria-hidden />}>Ler com a câmera</Button>
      {erro && <p role="alert" className="text-sm text-danger-text">{erro}</p>}
      {buscando && <p className="text-sm text-muted" role="status">Buscando...</p>}
      {lista.length > 0 && (
        <p className="text-sm font-medium text-petroleo" role="status">Toque no produto para escolher:</p>
      )}
      {lista.length > 0 && (
        <ul className="divide-y divide-border rounded-lg border-2 border-primary/40 bg-white" role="listbox" aria-label="Produtos encontrados">
          {lista.map((p) => (
            <li key={p.id}>
              <button type="button" role="option" aria-selected={false} onClick={() => { onChange(p); setBusca('') }}
                className="flex min-h-12 w-full items-center justify-between gap-2 px-3 py-2 text-left text-sm hover:bg-bg active:bg-bg">
                <span className="flex min-w-0 flex-col">
                  <span className="font-medium">{p.nome}</span>
                  <span className="text-xs text-muted">{[p.marca, p.codigo_barras].filter(Boolean).join(' · ') || 'Sem marca ou código'}</span>
                </span>
                <ChevronRight size={18} className="shrink-0 text-primary" aria-hidden />
              </button>
            </li>
          ))}
        </ul>
      )}
      {!buscando && busca.trim().length >= 2 && lista.length === 0 && !erro && (
        <p className="text-sm text-muted">Nenhum produto ativo encontrado. Cadastre o produto antes de registrar o lote.</p>
      )}
      {camera && <BarcodeScanner onDetected={(c) => { setCamera(false); setBusca(c) }} onClose={() => setCamera(false)} />}
    </div>
  )
}
