import { useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import { Button } from '../../components/ui/Button'
import { Card } from '../../components/ui/Card'
import { Input } from '../../components/ui/Field'
import { useToast } from '../../components/ui/Toast'
import { FormError } from '../auth/AuthShell'
import { useAuth } from '../auth/authContext'
import { ALERTA_PADRAO, salvarAlertaDias } from '../lotes/api'
import { useAlertaDias } from '../lotes/useAlertaDias'
import { lerPrazos } from './prazos'

export function AlertasValidadeCard() {
  const { vinculo } = useAuth()
  const toast = useToast()
  const [versao, setVersao] = useState(0)
  const atuais = useAlertaDias(versao)
  const podeEditar = vinculo?.papel === 'dono' || vinculo?.papel === 'gerente'
  const [texto, setTexto] = useState(ALERTA_PADRAO.join(', '))
  const [erro, setErro] = useState<string | null>(null)
  const [salvando, setSalvando] = useState(false)

  useEffect(() => { setTexto(atuais.join(', ')) }, [atuais])

  async function salvar(e: FormEvent) {
    e.preventDefault()
    setErro(null)
    const r = lerPrazos(texto)
    if ('erro' in r) return setErro(r.erro)
    if (!vinculo) return
    setSalvando(true)
    try {
      await salvarAlertaDias(vinculo.empresa.id, r.dias)
      setVersao((v) => v + 1)
      toast.success('Prazos de alerta atualizados.')
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Não foi possível salvar.')
    } finally {
      setSalvando(false)
    }
  }

  return (
    <Card>
      <h2 className="font-semibold">Alertas de validade</h2>
      <p className="mt-1 text-sm text-muted">
        Lotes que vencem dentro destes prazos (em dias) ficam em destaque amarelo e entram nos filtros da tela Validades e no Dashboard.
      </p>
      <form onSubmit={salvar} className="mt-4 flex flex-col gap-4" noValidate>
        <Input label="Prazos, em dias" value={texto} onChange={(e) => setTexto(e.target.value)} disabled={!podeEditar} hint="Exemplo: 7, 15, 30, 60" />
        <FormError message={erro} />
        {podeEditar ? (
          <Button type="submit" disabled={salvando} className="self-start">{salvando ? 'Salvando...' : 'Salvar prazos'}</Button>
        ) : (
          <p className="text-sm text-muted">Somente dono e gerente podem alterar os prazos.</p>
        )}
      </form>
    </Card>
  )
}
