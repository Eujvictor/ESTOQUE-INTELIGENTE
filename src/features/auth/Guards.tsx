import { Loader } from 'lucide-react'
import { Navigate, Outlet } from 'react-router-dom'
import { useAuth } from './authContext'

export function FullPageLoading() {
  return (
    <div className="flex min-h-dvh items-center justify-center text-muted" role="status">
      <Loader className="mr-2 animate-spin" size={20} aria-hidden /> Carregando...
    </div>
  )
}

/** Áreas do sistema: exige login E uma empresa vinculada. */
export function RequireCompany() {
  const { loading, session, vinculo } = useAuth()
  if (loading) return <FullPageLoading />
  if (!session) return <Navigate to="/entrar" replace />
  if (!vinculo) return <Navigate to="/empresa/nova" replace />
  return <Outlet />
}

/** Cadastro da empresa: exige login e ainda NÃO ter empresa. */
export function RequireNoCompany() {
  const { loading, session, vinculo } = useAuth()
  if (loading) return <FullPageLoading />
  if (!session) return <Navigate to="/entrar" replace />
  if (vinculo) return <Navigate to="/" replace />
  return <Outlet />
}

/** Telas públicas (entrar/cadastrar): quem já está logado vai para o sistema. */
export function PublicOnly() {
  const { loading, session } = useAuth()
  if (loading) return <FullPageLoading />
  if (session) return <Navigate to="/" replace />
  return <Outlet />
}
