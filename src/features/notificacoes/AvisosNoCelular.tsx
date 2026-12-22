import { BellRing, Send, Smartphone } from 'lucide-react'
import { useCallback, useEffect, useState } from 'react'
import { Button } from '../../components/ui/Button'
import { Card } from '../../components/ui/Card'
import { useToast } from '../../components/ui/Toast'
import { ativarPush, desativarPush, ehIphone, enviarAvisoDeTeste, estadoDoPush, jaInstalado } from '../../lib/push'
import type { EstadoPush } from '../../lib/push'

const TEXTO: Record<EstadoPush, string> = {
  sem_chave: 'Os avisos no celular ainda não foram configurados neste sistema.',
  sem_suporte: 'Este navegador não consegue receber avisos.',
  bloqueado: 'As notificações estão bloqueadas para este site. Libere nas configurações do navegador (cadeado ao lado do endereço → Permissões → Notificações) e volte aqui.',
  desativado: 'Receba no celular o aviso de produtos perto de vencer, estoque baixo e tarefas atrasadas, com o som de notificação do aparelho.',
  ativo: 'Ativado neste aparelho. Os avisos chegam todo dia de manhã, mesmo com o sistema fechado.',
}

export function AvisosNoCelular() {
  const toast = useToast()
  const [estado, setEstado] = useState<EstadoPush | null>(null)
  const [ocupado, setOcupado] = useState(false)

  const atualizar = useCallback(() => { void estadoDoPush().then(setEstado) }, [])
  useEffect(atualizar, [atualizar])

  async function ativar() {
    setOcupado(true)
    const erro = await ativarPush()
    setOcupado(false)
    if (erro) toast.error(erro)
    else toast.success('Avisos ativados neste aparelho.')
    atualizar()
  }

  async function desativar() {
    setOcupado(true)
    await desativarPush()
    setOcupado(false)
    toast.success('Avisos desativados neste aparelho.')
    atualizar()
  }

  async function testar() {
    setOcupado(true)
    const erro = await enviarAvisoDeTeste()
    setOcupado(false)
    if (erro) toast.error(erro)
    else toast.success('Aviso de teste enviado. Ele deve chegar em alguns segundos.')
  }

  if (estado === null) return null
  const precisaInstalarNoIphone = estado === 'sem_suporte' && ehIphone() && !jaInstalado()

  return (
    <Card className="mb-4">
      <div className="flex items-start gap-3">
        <BellRing size={22} className="mt-0.5 shrink-0 text-primary" aria-hidden />
        <div className="min-w-0 flex-1">
          <h2 className="text-base font-semibold">Avisos no celular</h2>
          <p className="mt-1 text-sm text-muted">{precisaInstalarNoIphone ? 'No iPhone, primeiro instale o sistema na tela inicial: toque em Compartilhar e depois em "Adicionar à Tela de Início". Abra pelo ícone e volte aqui.' : TEXTO[estado]}</p>
          {estado === 'desativado' && (
            <div className="mt-3 flex flex-col gap-2">
              <Button className="self-start" onClick={() => void ativar()} disabled={ocupado} icon={<BellRing size={18} aria-hidden />}>
                {ocupado ? 'Ativando...' : 'Ativar avisos neste aparelho'}
              </Button>
              {!jaInstalado() && !ehIphone() && (
                <p className="flex items-start gap-2 text-xs text-muted">
                  <Smartphone size={14} className="mt-0.5 shrink-0" aria-hidden />
                  Dica: no Chrome, menu (⋮) → “Adicionar à tela inicial” para abrir como aplicativo. Os avisos chegam melhor assim.
                </p>
              )}
            </div>
          )}
          {estado === 'ativo' && (
            <div className="mt-3 flex flex-wrap gap-2">
              <Button variant="secondary" onClick={() => void testar()} disabled={ocupado} icon={<Send size={18} aria-hidden />}>Enviar aviso de teste</Button>
              <Button variant="secondary" onClick={() => void desativar()} disabled={ocupado}>Desativar neste aparelho</Button>
            </div>
          )}
        </div>
      </div>
    </Card>
  )
}
