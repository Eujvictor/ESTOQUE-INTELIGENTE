import { ChevronDown, Warehouse } from 'lucide-react'
import { useState } from 'react'
import { NavLink, useLocation } from 'react-router-dom'
import { cn } from '../../lib/cn'
import { navSections } from './navigation'
import type { NavGroup, NavLinkItem } from './navigation'

interface SidebarProps {
  /**
   * false (padrão): comportamento responsivo — só ícones entre 768 e 1023 px,
   * completa a partir de 1024 px. true: sempre completa (gaveta do celular).
   */
  full?: boolean
  onNavigate?: () => void
}

export function Brand({ full = true }: { full?: boolean }) {
  return (
    <div className="flex items-center gap-3">
      <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-primary text-on-primary">
        <Warehouse size={20} aria-hidden />
      </span>
      <span className={cn('text-[15px] font-semibold leading-tight text-white', !full && 'hidden lg:block')}>
        Estoque
        <br />
        Inteligente
      </span>
    </div>
  )
}

function Item({ item, full, nested, onNavigate }: { item: NavLinkItem; full: boolean; nested?: boolean; onNavigate?: () => void }) {
  const Icon = item.icon
  return (
    <NavLink
      to={item.path}
      end={item.path === '/'}
      onClick={onNavigate}
      title={item.label}
      className={({ isActive }) =>
        cn(
          'flex min-h-11 items-center gap-3 rounded-lg px-3 text-sm font-medium transition-colors',
          nested && (full ? 'ml-4' : 'lg:ml-4'),
          isActive
            ? 'bg-sidebar-active text-white'
            : 'text-sidebar-text hover:bg-sidebar-active/60 hover:text-white',
          !full && 'justify-center lg:justify-start',
        )
      }
    >
      {({ isActive }) => (
        <>
          <Icon size={20} strokeWidth={1.75} className={cn('shrink-0', isActive && 'text-primary-soft')} aria-hidden />
          <span className={cn(!full && 'hidden lg:inline')}>{item.label}</span>
        </>
      )}
    </NavLink>
  )
}

function Group({ group, full, onNavigate }: { group: NavGroup; full: boolean; onNavigate?: () => void }) {
  const { pathname } = useLocation()
  const hasActive = group.children.some((c) => pathname.startsWith(c.path))
  const [open, setOpen] = useState(true)
  const expanded = open || hasActive
  const Icon = group.icon

  return (
    <div>
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={expanded}
        className={cn(
          'min-h-11 w-full items-center gap-3 rounded-lg px-3 text-sm font-medium text-sidebar-text hover:bg-sidebar-active/60 hover:text-white',
          full ? 'flex' : 'hidden lg:flex',
        )}
      >
        <Icon size={20} strokeWidth={1.75} className="shrink-0" aria-hidden />
        <span className="flex-1 text-left">{group.label}</span>
        <ChevronDown size={16} className={cn('transition-transform', expanded && 'rotate-180')} aria-hidden />
      </button>
      {/* Na versão só-ícones os filhos ficam sempre visíveis, pois não há cabeçalho de grupo. */}
      <div className={cn('mt-1 flex flex-col gap-1', expanded ? 'flex' : full ? 'hidden' : 'hidden md:flex lg:hidden')}>
        {group.children.map((c) => (
          <Item key={c.path} item={c} full={full} nested onNavigate={onNavigate} />
        ))}
      </div>
    </div>
  )
}

export function Sidebar({ full = false, onNavigate }: SidebarProps) {
  return (
    <nav aria-label="Menu principal" className="flex h-full flex-col gap-1 overflow-y-auto px-3 pb-6">
      {navSections.map((section, i) => (
        <div key={section.title ?? i} className="flex flex-col gap-1">
          {section.title ? (
            <>
              <p className={cn('px-3 pb-1 pt-5 text-[11px] font-semibold uppercase tracking-wider text-sidebar-text/60', !full && 'hidden lg:block')}>
                {section.title}
              </p>
              {!full && <hr className="my-3 border-white/10 lg:hidden" />}
            </>
          ) : null}
          {section.nodes.map((node) =>
            node.kind === 'group' ? (
              <Group key={node.label} group={node} full={full} onNavigate={onNavigate} />
            ) : (
              <Item key={node.path} item={node} full={full} onNavigate={onNavigate} />
            ),
          )}
        </div>
      ))}
    </nav>
  )
}
