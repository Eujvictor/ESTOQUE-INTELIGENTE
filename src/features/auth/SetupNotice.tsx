import { Settings } from 'lucide-react'
import { EmptyState } from '../../components/ui/EmptyState'
import { problemaDeConfiguracao } from '../../lib/supabase'

/** Mostrada quando a conexão com o banco não está configurada (ou está com valores inválidos). */
export function SetupNotice() {
  return (
    <div className="mx-auto flex min-h-dvh max-w-xl items-center px-4">
      <EmptyState
        icon={Settings}
        title="Conexão com o banco não configurada"
        description={`${problemaDeConfiguracao ?? ''} No computador: preencha o arquivo .env.local e reinicie com npm run dev. Na hospedagem: confira as variáveis de build VITE_SUPABASE_URL e VITE_SUPABASE_ANON_KEY e refaça o build.`.trim()}
      />
    </div>
  )
}
