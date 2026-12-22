import { lazy, Suspense } from 'react'
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import { AppLayout } from '../components/layout/AppLayout'
import { allModules } from '../components/layout/navigation'
import { ToastProvider } from '../components/ui/Toast'
import { isSupabaseConfigured } from '../lib/supabase'
import { AuthProvider } from '../features/auth/AuthProvider'
import { CreateCompanyPage } from '../features/auth/CreateCompanyPage'
import { PublicOnly, RequireCompany, RequireNoCompany } from '../features/auth/Guards'
import { LoginPage } from '../features/auth/LoginPage'
import { ForgotPasswordPage, ResetPasswordPage } from '../features/auth/RecoveryPages'
import { SetupNotice } from '../features/auth/SetupNotice'
import { SignupPage } from '../features/auth/SignupPage'
import { NotificacoesProvider } from '../features/notificacoes/NotificacoesProvider'

// Cada tela é baixada só quando aberta (o sistema inicia bem mais rápido).
const AjudaPage = lazy(() => import('../features/ajuda/AjudaPage').then((m) => ({ default: m.AjudaPage })))
const DashboardPage = lazy(() => import('../features/dashboard/DashboardPage').then((m) => ({ default: m.DashboardPage })))
const CategoriasPage = lazy(() => import('../features/categorias/CategoriasPage').then((m) => ({ default: m.CategoriasPage })))
const EntradaNovaPage = lazy(() => import('../features/entradas/EntradaNovaPage').then((m) => ({ default: m.EntradaNovaPage })))
const EntradasPage = lazy(() => import('../features/entradas/EntradasPage').then((m) => ({ default: m.EntradasPage })))
const FornecedoresPage = lazy(() => import('../features/fornecedores/FornecedoresPage').then((m) => ({ default: m.FornecedoresPage })))
const MovimentacoesPage = lazy(() => import('../features/movimentacoes/MovimentacoesPage').then((m) => ({ default: m.MovimentacoesPage })))
const LocalizacoesPage = lazy(() => import('../features/localizacoes/LocalizacoesPage').then((m) => ({ default: m.LocalizacoesPage })))
const ReposicaoPage = lazy(() => import('../features/reposicao/ReposicaoPage').then((m) => ({ default: m.ReposicaoPage })))
const EquipePage = lazy(() => import('../features/equipe/EquipePage').then((m) => ({ default: m.EquipePage })))
const NotificacoesPage = lazy(() => import('../features/notificacoes/NotificacoesPage').then((m) => ({ default: m.NotificacoesPage })))
const PerdasPage = lazy(() => import('../features/perdas/PerdasPage').then((m) => ({ default: m.PerdasPage })))
const TarefasPage = lazy(() => import('../features/tarefas/TarefasPage').then((m) => ({ default: m.TarefasPage })))
const RelatoriosPage = lazy(() => import('../features/relatorios/RelatoriosPage').then((m) => ({ default: m.RelatoriosPage })))
const LotesPage = lazy(() => import('../features/lotes/LotesPage').then((m) => ({ default: m.LotesPage })))
const ValidadesPage = lazy(() => import('../features/lotes/ValidadesPage').then((m) => ({ default: m.ValidadesPage })))
const VisorPage = lazy(() => import('../features/visor/VisorPage').then((m) => ({ default: m.VisorPage })))
const ProdutosPage = lazy(() => import('../features/produtos/ProdutosPage').then((m) => ({ default: m.ProdutosPage })))
const SettingsPage = lazy(() => import('../features/configuracoes/SettingsPage').then((m) => ({ default: m.SettingsPage })))
const ComponentsPage = lazy(() => import('../features/modules/ComponentsPage').then((m) => ({ default: m.ComponentsPage })))
const ModulePlaceholder = lazy(() => import('../features/modules/ModulePlaceholder').then((m) => ({ default: m.ModulePlaceholder })))

// Módulos que já têm página real (os demais mostram o aviso "em desenvolvimento").
const implemented = new Set(['/', '/configuracoes', '/produtos', '/categorias', '/lotes', '/validades', '/visor', '/fornecedores', '/entradas', '/movimentacoes', '/localizacoes', '/reposicao', '/perdas', '/tarefas', '/usuarios', '/notificacoes', '/relatorios', '/ajuda'])

export default function App() {
  if (!isSupabaseConfigured) return <SetupNotice />

  return (
    <ToastProvider>
      <AuthProvider>
        <BrowserRouter>
          <Suspense fallback={<p className="py-20 text-center text-sm text-muted" role="status">Carregando...</p>}>
          <Routes>
            <Route element={<PublicOnly />}>
              <Route path="/entrar" element={<LoginPage />} />
              <Route path="/cadastrar" element={<SignupPage />} />
              <Route path="/recuperar-senha" element={<ForgotPasswordPage />} />
            </Route>

            {/* Abre pelo link do e-mail; exige a sessão de recuperação criada pelo Supabase. */}
            <Route path="/redefinir-senha" element={<ResetPasswordPage />} />

            <Route element={<RequireNoCompany />}>
              <Route path="/empresa/nova" element={<CreateCompanyPage />} />
            </Route>

            <Route element={<RequireCompany />}>
              <Route element={<NotificacoesProvider><AppLayout /></NotificacoesProvider>}>
                {allModules
                  .filter((m) => !implemented.has(m.path))
                  .map((m) => (
                    <Route key={m.path} path={m.path} element={<ModulePlaceholder module={m} />} />
                  ))}
                <Route path="/" element={<DashboardPage />} />
                <Route path="/produtos" element={<ProdutosPage />} />
                <Route path="/categorias" element={<CategoriasPage />} />
                <Route path="/lotes" element={<LotesPage />} />
                <Route path="/validades" element={<ValidadesPage />} />
                <Route path="/visor" element={<VisorPage />} />
                <Route path="/fornecedores" element={<FornecedoresPage />} />
                <Route path="/entradas" element={<EntradasPage />} />
                <Route path="/entradas/nova" element={<EntradaNovaPage />} />
                <Route path="/movimentacoes" element={<MovimentacoesPage />} />
                <Route path="/localizacoes" element={<LocalizacoesPage />} />
                <Route path="/reposicao" element={<ReposicaoPage />} />
                <Route path="/ajuda" element={<AjudaPage />} />
                <Route path="/relatorios" element={<RelatoriosPage />} />
                <Route path="/perdas" element={<PerdasPage />} />
                <Route path="/tarefas" element={<TarefasPage />} />
                <Route path="/usuarios" element={<EquipePage />} />
                <Route path="/notificacoes" element={<NotificacoesPage />} />
                <Route path="/configuracoes" element={<SettingsPage />} />
                {import.meta.env.DEV && <Route path="/componentes" element={<ComponentsPage />} />}
                <Route path="*" element={<Navigate to="/" replace />} />
              </Route>
            </Route>
          </Routes>
          </Suspense>
        </BrowserRouter>
      </AuthProvider>
    </ToastProvider>
  )
}
