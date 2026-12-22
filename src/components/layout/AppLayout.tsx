import { Bell, CalendarClock, ClipboardList, LayoutDashboard, LogOut, Menu, Package, Warehouse, X } from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { NavLink, Outlet } from 'react-router-dom'
import { cn } from '../../lib/cn'
import { useAuth } from '../../features/auth/authContext'
import { useNotificacoes } from '../../features/notificacoes/notificacoesContext'
import { Brand, Sidebar } from './Sidebar'

const bottomItems: Array<{ label: string; path: string; icon: LucideIcon }> = [
  { label: 'Início', path: '/', icon: LayoutDashboard },
  { label: 'Produtos', path: '/produtos', icon: Package },
  { label: 'Validades', path: '/validades', icon: CalendarClock },
  { label: 'Tarefas', path: '/tarefas', icon: ClipboardList },
]

export function AppLayout() {
  const { vinculo, nome, signOut } = useAuth()
  const { naoLidas } = useNotificacoes()
  const [drawer, setDrawer] = useState(false)
  const dialogRef = useRef<HTMLDialogElement>(null)

  useEffect(() => {
    const d = dialogRef.current
    if (!d) return
    if (drawer && !d.open) d.showModal()
    if (!drawer && d.open) d.close()
  }, [drawer])

  return (
    <div className="min-h-dvh">
      {/* Sidebar: só ícones em tablet (md), completa em computador (lg) */}
      <aside className="print:hidden! fixed inset-y-0 left-0 z-30 hidden w-[4.5rem] flex-col bg-sidebar pt-5 md:flex lg:w-64">
        <div className="mb-3 px-5 lg:px-6">
          <Brand full={false} />
        </div>
        <Sidebar />
      </aside>

      <div className="md:pl-[4.5rem] lg:pl-64 print:pl-0!">
        <header className="print:hidden! sticky top-0 z-20 flex h-14 items-center justify-between border-b border-border bg-surface/95 px-4 backdrop-blur md:px-8">
          <div className="flex min-w-0 items-center gap-2.5 md:hidden">
            <span className="flex size-8 items-center justify-center rounded-lg bg-primary text-on-primary">
              <Warehouse size={18} aria-hidden />
            </span>
            <div className="min-w-0 leading-tight">
              <p className="truncate text-base font-bold text-petroleo">{vinculo?.empresa.nome ?? 'Estoque Inteligente'}</p>
              <p className="text-[11px] text-muted">Estoque Inteligente</p>
            </div>
          </div>
          <p className="hidden truncate rounded-lg bg-primary-soft px-3 py-1 text-base font-bold text-petroleo md:block">{vinculo?.empresa.nome}</p>
          <div className="flex items-center gap-1">
            <span className="mr-2 hidden max-w-48 truncate text-sm text-muted sm:block">{nome}</span>
            <NavLink
              to="/notificacoes"
              aria-label={naoLidas > 0 ? `Notificações (${naoLidas} não lidas)` : 'Notificações'}
              className="flex size-11 items-center justify-center rounded-lg text-muted hover:bg-bg hover:text-text"
            >
              <span className="relative">
                <Bell size={20} strokeWidth={1.75} aria-hidden />
                {naoLidas > 0 && (
                  <span className="absolute -right-2 -top-2 flex min-w-4 items-center justify-center rounded-full bg-danger px-1 text-[10px] font-bold leading-4 text-white">
                    {naoLidas > 99 ? '99+' : naoLidas}
                  </span>
                )}
              </span>
            </NavLink>
            <button
              type="button"
              onClick={() => void signOut()}
              aria-label="Sair do sistema"
              title="Sair"
              className="flex size-11 items-center justify-center rounded-lg text-muted hover:bg-bg hover:text-text"
            >
              <LogOut size={20} strokeWidth={1.75} aria-hidden />
            </button>
          </div>
        </header>

        <main className="mx-auto max-w-6xl px-4 py-6 pb-28 md:px-8 md:pb-10 print:max-w-none print:p-0!">
          <Outlet />
        </main>
      </div>

      {/* Menu inferior (celular) */}
      <nav
        aria-label="Atalhos"
        className="print:hidden! fixed inset-x-0 bottom-0 z-30 grid grid-cols-5 border-t border-border bg-surface pb-[env(safe-area-inset-bottom)] md:hidden"
      >
        {bottomItems.map(({ label, path, icon: Icon }) => (
          <NavLink
            key={path}
            to={path}
            end={path === '/'}
            className={({ isActive }) =>
              cn('flex min-h-14 flex-col items-center justify-center gap-0.5 text-[11px] font-medium', isActive ? 'text-petroleo' : 'text-muted')
            }
          >
            {({ isActive }) => (
              <>
                <span className={cn('flex h-7 w-12 items-center justify-center rounded-full', isActive && 'bg-primary-soft')}>
                  <Icon size={20} strokeWidth={1.75} aria-hidden />
                </span>
                {label}
              </>
            )}
          </NavLink>
        ))}
        <button
          type="button"
          onClick={() => setDrawer(true)}
          className="flex min-h-14 flex-col items-center justify-center gap-0.5 text-[11px] font-medium text-muted"
        >
          <span className="flex h-7 w-12 items-center justify-center">
            <Menu size={20} strokeWidth={1.75} aria-hidden />
          </span>
          Menu
        </button>
      </nav>

      {/* Gaveta com o menu completo (celular) */}
      <dialog
        ref={dialogRef}
        onClose={() => setDrawer(false)}
        onClick={(e) => e.target === dialogRef.current && setDrawer(false)}
        className="m-0 h-dvh max-h-none w-72 max-w-[85vw] bg-sidebar p-0 text-white"
      >
        <div className="flex items-center justify-between px-5 pb-3 pt-5">
          <Brand />
          <button
            type="button"
            onClick={() => setDrawer(false)}
            aria-label="Fechar menu"
            className="flex size-11 items-center justify-center rounded-lg text-sidebar-text hover:bg-sidebar-active"
          >
            <X size={20} aria-hidden />
          </button>
        </div>
        <div className="h-[calc(100dvh-5rem)]">
          <Sidebar full onNavigate={() => setDrawer(false)} />
        </div>
      </dialog>
    </div>
  )
}
