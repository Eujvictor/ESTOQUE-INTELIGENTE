import { Hammer } from 'lucide-react'
import { PageHeader } from '../../components/layout/PageHeader'
import type { NavLinkItem } from '../../components/layout/navigation'
import { EmptyState } from '../../components/ui/EmptyState'

/**
 * Página provisória de um módulo ainda não construído.
 * Não exibe números nem dados fictícios — apenas informa em qual fase será feito.
 */
export function ModulePlaceholder({ module }: { module: NavLinkItem }) {
  return (
    <>
      <PageHeader title={module.label} description={module.description} />
      <EmptyState
        icon={Hammer}
        title="Módulo em desenvolvimento"
        description={`Esta área será construída na Fase ${module.phase} do projeto. Nenhum dado é exibido ainda.`}
      />
    </>
  )
}
