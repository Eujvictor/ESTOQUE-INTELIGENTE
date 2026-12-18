import { PackagePlus, Pencil, Plus, Search, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { PageHeader } from '../../components/layout/PageHeader'
import { Badge } from '../../components/ui/Badge'
import { Button } from '../../components/ui/Button'
import { Card } from '../../components/ui/Card'
import { ConfirmDialog } from '../../components/ui/ConfirmDialog'
import { DataTable } from '../../components/ui/DataTable'
import type { Column } from '../../components/ui/DataTable'
import { EmptyState } from '../../components/ui/EmptyState'
import { Input, Select } from '../../components/ui/Field'
import { useToast } from '../../components/ui/Toast'

/**
 * Vitrine dos componentes, só para desenvolvimento (rota /componentes, ausente no build final).
 * Os exemplos abaixo são amostras visuais — não representam dados do sistema.
 */
interface Sample {
  id: string
  nome: string
  situacao: 'ok' | 'warning' | 'critical' | 'pending'
}

const labels = { ok: 'Normal', warning: 'Vence em breve', critical: 'Vencido', pending: 'Pendente' }

const columns: Column<Sample>[] = [
  { key: 'nome', header: 'Exemplo', primary: true, render: (r) => r.nome },
  { key: 'sit', header: 'Situação', render: (r) => <Badge tone={r.situacao}>{labels[r.situacao]}</Badge> },
]

const samples: Sample[] = (['ok', 'warning', 'critical', 'pending'] as const).map((s) => ({
  id: s,
  nome: `Linha de exemplo (${s})`,
  situacao: s,
}))

export function ComponentsPage() {
  const toast = useToast()
  const [confirm, setConfirm] = useState(false)

  return (
    <>
      <PageHeader title="Componentes" description="Vitrine de desenvolvimento do padrão Verde Tecnológico." />
      <div className="flex flex-col gap-6">
        <Card>
          <h2 className="mb-3 font-semibold">Botões</h2>
          <div className="flex flex-wrap gap-2">
            <Button icon={<Plus size={18} aria-hidden />}>Adicionar</Button>
            <Button variant="secondary" icon={<Pencil size={18} aria-hidden />}>Editar</Button>
            <Button variant="danger" icon={<Trash2 size={18} aria-hidden />} onClick={() => setConfirm(true)}>
              Excluir (abre confirmação)
            </Button>
            <Button variant="ghost" icon={<PackagePlus size={18} aria-hidden />}>Discreto</Button>
            <Button disabled>Desativado</Button>
          </div>
        </Card>

        <Card>
          <h2 className="mb-3 font-semibold">Alertas (cores com significado fixo)</h2>
          <div className="flex flex-wrap gap-2">
            <Badge tone="ok">Normal</Badge>
            <Badge tone="warning">Vence em 7 dias</Badge>
            <Badge tone="critical">Vencido</Badge>
            <Badge tone="pending">Pendente</Badge>
          </div>
        </Card>

        <Card>
          <h2 className="mb-3 font-semibold">Formulário</h2>
          <div className="grid gap-4 sm:grid-cols-2">
            <Input label="Nome do produto" placeholder="Digite o nome" />
            <Select label="Unidade" defaultValue="">
              <option value="" disabled>Selecione</option>
              <option>Unidade</option>
              <option>Quilo</option>
            </Select>
            <Input label="Com erro" defaultValue="abc" error="Campo inválido." />
            <Input label="Com dica" hint="Texto de ajuda do campo." />
          </div>
        </Card>

        <Card>
          <h2 className="mb-3 font-semibold">Mensagens</h2>
          <div className="flex flex-wrap gap-2">
            <Button variant="secondary" onClick={() => toast.success('Operação concluída com sucesso.')}>Sucesso</Button>
            <Button variant="secondary" onClick={() => toast.error('Não foi possível concluir a operação.')}>Erro</Button>
          </div>
        </Card>

        <div>
          <h2 className="mb-3 font-semibold">Tabela (cartões no celular)</h2>
          <DataTable columns={columns} rows={samples} rowKey={(r) => r.id} empty={null} />
        </div>

        <EmptyState
          icon={Search}
          title="Nenhum resultado"
          description="Exemplo de estado vazio."
        />
      </div>

      <ConfirmDialog
        open={confirm}
        tone="danger"
        title="Confirmar exclusão?"
        message="Esta é apenas uma demonstração. Nada será excluído."
        confirmLabel="Excluir"
        onCancel={() => setConfirm(false)}
        onConfirm={() => {
          setConfirm(false)
          toast.success('Confirmação testada.')
        }}
      />
    </>
  )
}
