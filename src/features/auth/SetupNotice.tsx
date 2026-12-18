import { Settings } from 'lucide-react'
import { EmptyState } from '../../components/ui/EmptyState'

/** Mostrada quando o arquivo .env.local ainda não foi preenchido. */
export function SetupNotice() {
  return (
    <div className="mx-auto flex min-h-dvh max-w-xl items-center px-4">
      <EmptyState
        icon={Settings}
        title="Conexão com o banco não configurada"
        description="Crie o arquivo .env.local na pasta do projeto (use o .env.example como modelo), preencha VITE_SUPABASE_URL e VITE_SUPABASE_ANON_KEY e reinicie o servidor com npm run dev."
      />
    </div>
  )
}
