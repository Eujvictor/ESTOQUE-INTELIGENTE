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
import { DashboardPage } from '../features/dashboard/DashboardPage'
import { CategoriasPage } from '../features/categorias/CategoriasPage'
import { EntradaNovaPage } from '../features/entradas/EntradaNovaPage'
import { EntradasPage } from '../features/entradas/EntradasPage'
import { FornecedoresPage } from '../features/fornecedores/FornecedoresPage'
import { EquipePage } from '../features/equipe/EquipePage'
import { NotificacoesPage } from '../features/notificacoes/NotificacoesPage'
import { NotificacoesProvider } from '../features/notificacoes/NotificacoesProvider'
import { RelatoriosPage } from '../features/relatorios/RelatoriosPage'
import { PerdasPage } from '../features/perdas/PerdasPage'
import { TarefasPage } from '../features/tarefas/TarefasPage'
import { LocalizacoesPage } from '../features/localizacoes/LocalizacoesPage'
import { ReposicaoPage } from '../features/reposicao/ReposicaoPage'
import { MovimentacoesPage } from '../features/movimentacoes/MovimentacoesPage'
import { LotesPage } from '../features/lotes/LotesPage'
import { ValidadesPage } from '../features/lotes/ValidadesPage'
import { ProdutosPage } from '../features/produtos/ProdutosPage'
import { SettingsPage } from '../features/configuracoes/SettingsPage'
import { ComponentsPage } from '../features/modules/ComponentsPage'
import { ModulePlaceholder } from '../features/modules/ModulePlaceholder'

// Módulos que já têm página real (os demais mostram o aviso "em desenvolvimento").
const implemented = new Set(['/', '/configuracoes', '/produtos', '/categorias', '/lotes', '/validades', '/fornecedores', '/entradas', '/movimentacoes', '/localizacoes', '/reposicao', '/perdas', '/tarefas', '/usuarios', '/notificacoes', '/relatorios'])

export default function App() {
  if (!isSupabaseConfigured) return <SetupNotice />

  return (
    <ToastProvider>
      <AuthProvider>
        <BrowserRouter>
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
                <Route path="/fornecedores" element={<FornecedoresPage />} />
                <Route path="/entradas" element={<EntradasPage />} />
                <Route path="/entradas/nova" element={<EntradaNovaPage />} />
                <Route path="/movimentacoes" element={<MovimentacoesPage />} />
                <Route path="/localizacoes" element={<LocalizacoesPage />} />
                <Route path="/reposicao" element={<ReposicaoPage />} />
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
        </BrowserRouter>
      </AuthProvider>
    </ToastProvider>
  )
}
