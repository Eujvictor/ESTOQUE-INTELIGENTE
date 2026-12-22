import {
  Building2,
  ChartNoAxesCombined,
  CalendarClock,
  CircleHelp,
  ClipboardList,
  LayoutDashboard,
  Layers,
  MapPin,
  Package,
  RefreshCw,
  Settings,
  Tags,
  Trash2,
  Truck,
  Users,
  ArrowLeftRight,
  Warehouse,
  Bell,
  MonitorPlay,
} from 'lucide-react'
import type { LucideIcon } from 'lucide-react'

export interface NavLinkItem {
  kind: 'link'
  label: string
  path: string
  icon: LucideIcon
  /** Fase do plano em que o módulo é construído. */
  phase: number
  description: string
}

export interface NavGroup {
  kind: 'group'
  label: string
  icon: LucideIcon
  children: NavLinkItem[]
}

export type NavNode = NavLinkItem | NavGroup

export interface NavSection {
  title?: string
  nodes: NavNode[]
}

const link = (
  label: string,
  path: string,
  icon: LucideIcon,
  phase: number,
  description: string,
): NavLinkItem => ({ kind: 'link', label, path, icon, phase, description })

export const navSections: NavSection[] = [
  {
    nodes: [
      link('Dashboard', '/', LayoutDashboard, 4, 'Visão geral do estabelecimento com indicadores e prioridades do dia.'),
      {
        kind: 'group',
        label: 'Estoque',
        icon: Warehouse,
        children: [
          link('Produtos', '/produtos', Package, 5, 'Cadastro de produtos por código de barras, câmera, planilha ou manualmente.'),
          link('Categorias', '/categorias', Tags, 5, 'Organização dos produtos em categorias.'),
          link('Lotes', '/lotes', Layers, 6, 'Controle de lotes, quantidades e datas de cada produto.'),
          link('Validades', '/validades', CalendarClock, 6, 'Alertas de vencimento e prioridade de saída (FEFO).'),
          link('Visor', '/visor', MonitorPlay, 12, 'Lista dos produtos por seção com a validade mais próxima, para exibir em tela.'),
          link('Localizações', '/localizacoes', MapPin, 8, 'Depósitos, prateleiras, câmaras frias e transferências.'),
        ],
      },
    ],
  },
  {
    title: 'Operação',
    nodes: [
      link('Entradas', '/entradas', Truck, 7, 'Recebimento de mercadorias com lote e validade.'),
      link('Movimentações', '/movimentacoes', ArrowLeftRight, 7, 'Histórico de entradas, saídas e transferências.'),
      link('Reposição', '/reposicao', RefreshCw, 8, 'Sugestões de reposição baseadas em regras objetivas.'),
      link('Tarefas', '/tarefas', ClipboardList, 9, 'Tarefas da equipe com responsável, prazo e histórico.'),
      link('Perdas', '/perdas', Trash2, 9, 'Registro de perdas com atualização automática do estoque.'),
      link('Relatórios', '/relatorios', ChartNoAxesCombined, 10, 'Relatórios e gráficos com exportação em PDF e Excel.'),
    ],
  },
  {
    title: 'Cadastros',
    nodes: [link('Fornecedores', '/fornecedores', Building2, 7, 'Cadastro de fornecedores para as entradas de mercadorias.')],
  },
  {
    title: 'Sistema',
    nodes: [
      link('Usuários', '/usuarios', Users, 9, 'Funcionários e permissões de acesso.'),
      link('Configurações', '/configuracoes', Settings, 3, 'Dados da empresa e períodos de alerta de validade.'),
      link('Ajuda', '/ajuda', CircleHelp, 12, 'Manual de uso e suporte.'),
    ],
  },
]

/** Notificações ficam no sino da barra superior, fora do menu lateral. */
export const notificationsItem: NavLinkItem = link(
  'Notificações',
  '/notificacoes',
  Bell,
  9,
  'Alertas de validade, estoque baixo e tarefas atrasadas.',
)

/** Todos os módulos em lista plana (usado para gerar as rotas). */
export const allModules: NavLinkItem[] = [
  ...navSections.flatMap((s) =>
    s.nodes.flatMap((n) => (n.kind === 'group' ? n.children : [n])),
  ),
  notificationsItem,
]
