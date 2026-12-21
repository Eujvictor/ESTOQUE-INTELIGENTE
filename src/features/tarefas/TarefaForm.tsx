import { useState } from 'react'
import type { FormEvent } from 'react'
import { Button } from '../../components/ui/Button'
import { Input, Select, Textarea } from '../../components/ui/Field'
import { Modal } from '../../components/ui/Modal'
import { useToast } from '../../components/ui/Toast'
import { FormError } from '../auth/AuthShell'
import type { Membro } from '../equipe/api'
import type { Prioridade } from '../reposicao/api'
import { PRIORIDADES } from '../reposicao/prioridade'
import { isoParaLocal, localParaISO, salvarTarefa } from './api'
import type { Tarefa } from './api'

interface Props {
  empresaId: string
  tarefa: Tarefa | null
  membros: Membro[]
  onClose: () => void
  onSaved: () => void
}

export function TarefaForm({ empresaId, tarefa, membros, onClose, onSaved }: Props) {
  const toast = useToast()
  const [titulo, setTitulo] = useState(tarefa?.titulo ?? '')
  const [descricao, setDescricao] = useState(tarefa?.descricao ?? '')
  const [responsavel, setResponsavel] = useState(tarefa?.responsavel_id ?? '')
  const [prioridade, setPrioridade] = useState<Prioridade>(tarefa?.prioridade ?? 'media')
  const [prazo, setPrazo] = useState(isoParaLocal(tarefa?.prazo ?? null))
  const [erro, setErro] = useState<string | null>(null)
  const [salvando, setSalvando] = useState(false)

  async function enviar(e: FormEvent) {
    e.preventDefault()
    setErro(null)
    if (titulo.trim().length < 1) return setErro('Informe o título da tarefa.')
    setSalvando(true)
    try {
      await salvarTarefa(empresaId, {
        titulo: titulo.trim(),
        descricao: descricao.trim() || null,
        responsavelId: responsavel || null,
        prioridade,
        prazo: localParaISO(prazo),
      }, tarefa?.id)
      toast.success(tarefa ? 'Tarefa atualizada.' : 'Tarefa criada.')
      onSaved()
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Não foi possível salvar.')
    } finally {
      setSalvando(false)
    }
  }

  return (
    <Modal
      title={tarefa ? 'Editar tarefa' : 'Nova tarefa'}
      onClose={onClose}
      footer={<>
        <Button variant="secondary" onClick={onClose} disabled={salvando}>Cancelar</Button>
        <Button type="submit" form="form-tarefa" disabled={salvando}>{salvando ? 'Salvando...' : 'Salvar'}</Button>
      </>}
    >
      <form id="form-tarefa" onSubmit={enviar} className="flex flex-col gap-4" noValidate>
        <Input label="Título *" value={titulo} onChange={(e) => setTitulo(e.target.value)} maxLength={160} autoFocus />
        <Textarea label="Descrição" value={descricao} onChange={(e) => setDescricao(e.target.value)} maxLength={2000} />
        <div className="grid gap-4 sm:grid-cols-2">
          <Select label="Responsável" value={responsavel} onChange={(e) => setResponsavel(e.target.value)}>
            <option value="">Sem responsável</option>
            {membros.filter((m) => m.ativo || m.usuario_id === responsavel).map((m) => (
              <option key={m.usuario_id} value={m.usuario_id}>{m.nome}{m.ativo ? '' : ' (desativado)'}</option>
            ))}
          </Select>
          <Select label="Prioridade" value={prioridade} onChange={(e) => setPrioridade(e.target.value as Prioridade)}>
            {(['baixa', 'media', 'alta', 'urgente'] as const).map((p) => <option key={p} value={p}>{PRIORIDADES[p].texto}</option>)}
          </Select>
        </div>
        <Input label="Prazo" type="datetime-local" value={prazo} onChange={(e) => setPrazo(e.target.value)} hint="Opcional. Depois do prazo, a tarefa aparece como atrasada." />
        <FormError message={erro} />
      </form>
    </Modal>
  )
}
