import { useState } from 'react'
import type { FormEvent } from 'react'
import { PageHeader } from '../../components/layout/PageHeader'
import { Badge } from '../../components/ui/Badge'
import { Button } from '../../components/ui/Button'
import { Card } from '../../components/ui/Card'
import { Input } from '../../components/ui/Field'
import { useToast } from '../../components/ui/Toast'
import { supabase } from '../../lib/supabase'
import { papelLabel } from '../../types/auth'
import { FormError } from '../auth/AuthShell'
import { useAuth } from '../auth/authContext'
import { AlertasValidadeCard } from './AlertasValidadeCard'

export function SettingsPage() {
  const { vinculo, nome, user, recarregar } = useAuth()
  const toast = useToast()
  const empresa = vinculo?.empresa
  const podeEditar = vinculo?.papel === 'dono'
  const [nomeEmpresa, setNomeEmpresa] = useState(empresa?.nome ?? '')
  const [documento, setDocumento] = useState(empresa?.documento ?? '')
  const [erro, setErro] = useState<string | null>(null)
  const [salvando, setSalvando] = useState(false)

  async function salvar(e: FormEvent) {
    e.preventDefault()
    setErro(null)
    if (!supabase || !empresa) return
    if (nomeEmpresa.trim().length < 2) return setErro('Informe o nome da empresa.')
    setSalvando(true)
    const { data, error } = await supabase
      .from('empresas')
      .update({ nome: nomeEmpresa.trim(), documento: documento.trim() || null })
      .eq('id', empresa.id)
      .select('id')
    setSalvando(false)
    if (error || !data || data.length === 0) {
      return setErro('Não foi possível salvar. Verifique se você tem permissão de dono.')
    }
    await recarregar()
    toast.success('Dados da empresa atualizados.')
  }

  return (
    <>
      <PageHeader title="Configurações" description="Dados da empresa e da sua conta." />
      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <h2 className="font-semibold">Empresa</h2>
          <form onSubmit={salvar} className="mt-4 flex flex-col gap-4" noValidate>
            <Input label="Nome da empresa" value={nomeEmpresa} onChange={(e) => setNomeEmpresa(e.target.value)} disabled={!podeEditar} />
            <Input label="CNPJ" value={documento} onChange={(e) => setDocumento(e.target.value)} maxLength={30} disabled={!podeEditar} />
            <FormError message={erro} />
            {podeEditar ? (
              <Button type="submit" disabled={salvando} className="self-start">{salvando ? 'Salvando...' : 'Salvar alterações'}</Button>
            ) : (
              <p className="text-sm text-muted">Somente o dono da empresa pode alterar estes dados.</p>
            )}
          </form>
        </Card>
        <Card>
          <h2 className="font-semibold">Minha conta</h2>
          <dl className="mt-4 grid grid-cols-[auto_1fr] gap-x-6 gap-y-3 text-sm">
            <dt className="text-muted">Nome</dt>
            <dd>{nome ?? '—'}</dd>
            <dt className="text-muted">E-mail</dt>
            <dd className="break-all">{user?.email}</dd>
            <dt className="text-muted">Papel</dt>
            <dd>{vinculo && <Badge tone="ok">{papelLabel[vinculo.papel]}</Badge>}</dd>
          </dl>
        </Card>
        <div className="lg:col-span-2">
          <AlertasValidadeCard />
        </div>
      </div>
    </>
  )
}
