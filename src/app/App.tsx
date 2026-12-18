import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import { AppLayout } from '../components/layout/AppLayout'
import { allModules } from '../components/layout/navigation'
import { ToastProvider } from '../components/ui/Toast'
import { ComponentsPage } from '../features/modules/ComponentsPage'
import { ModulePlaceholder } from '../features/modules/ModulePlaceholder'

export default function App() {
  return (
    <ToastProvider>
      <BrowserRouter>
        <Routes>
          <Route element={<AppLayout />}>
            {allModules.map((m) => (
              <Route key={m.path} path={m.path} element={<ModulePlaceholder module={m} />} />
            ))}
            {import.meta.env.DEV && <Route path="/componentes" element={<ComponentsPage />} />}
            <Route path="*" element={<Navigate to="/" replace />} />
          </Route>
        </Routes>
      </BrowserRouter>
    </ToastProvider>
  )
}
