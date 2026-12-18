import { Plus, Search } from 'lucide-react'
import { useEffect, useState } from 'react'
import { PageHeader } from '../../components/layout/PageHeader'
import { Button } from '../../components/ui/Button'
import { Input, Select } from '../../components/ui/Field'
import { useAuth } from '../auth/authContext'
import type { Situacao } from './api'
import { LoteForm } from './LoteForm'
import { LotesLista } from './LotesLista'
import { useAlertaDias } from './useAlertaDias'

export function LotesPage() {
  const { vinculo } = useAuth()
  const empresaId = vinculo?.empresa.id ?? ''
  const alertaDias = useAlertaDias()
  const [busca, setBusca] = useState('')
  const [buscaAplicada, setBuscaAplicada] = useState('')
  const [situacao, setSituacao] = useState<Situacao>('todos')
  const [formAberto, setFormAberto] = useState(false)
  const [versao, setVersao] = useState(0)

  useEffect(() => {
    const t = window.setTimeout(() => setBuscaAplicada(busca), 350)
    return () => window.clearTimeout(t)
  }, [busca])

  return (
    <>
      <PageHeader
        title="Lotes"
        description="Cada recebimento de um produto, com sua quantidade e validade."
        actions={<Button icon={<Plus size={18} aria-hidden />} onClick={() => setFormAberto(true)}>Novo lote</Button>}
      />
      <div className="mb-4 grid gap-3 sm:grid-cols-[1fr_12rem]">
        <div className="relative">
          <Input label="Buscar" placeholder="Produto, marca, código de barras ou lote" value={busca} onChange={(e) => setBusca(e.target.value)} className="pl-10" />
          <Search size={18} className="pointer-events-none absolute bottom-3 left-3 text-muted" aria-hidden />
        </div>
        <Select label="Mostrar" value={situacao} onChange={(e) => setSituacao(e.target.value as Situacao)}>
          <option value="todos">Com saldo</option>
          <option value="esgotados">Esgotados</option>
        </Select>
      </div>
      <LotesLista
        empresaId={empresaId}
        filtro={{ situacao, busca: buscaAplicada }}
        alertaDias={alertaDias}
        versao={versao}
        vazio={situacao === 'esgotados'
          ? { titulo: 'Nenhum lote esgotado', descricao: 'Lotes sem saldo aparecem aqui.' }
          : { titulo: 'Nenhum lote registrado', descricao: 'Registre o primeiro lote para começar a controlar validades.' }}
      />
      {formAberto && <LoteForm empresaId={empresaId} onClose={() => setFormAberto(false)} onSaved={() => { setFormAberto(false); setVersao((v) => v + 1) }} />}
    </>
  )
}
