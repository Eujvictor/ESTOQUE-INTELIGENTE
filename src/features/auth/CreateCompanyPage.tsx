import { useState } from 'react'
import type { FormEvent } from 'react'
import { Button } from '../../components/ui/Button'
import { Input } from '../../components/ui/Field'
import { AuthShell, FormError } from './AuthShell'
import { useAuth } from './authContext'

export function CreateCompanyPage() {
  const { criarEmpresa, signOut, nome: nomeUsuario } = useAuth()
  const [nome, setNome] = useState('')
  const [documento, setDocumento] = useState('')
  const [erro, setErro] = useState<string | null>(null)
  const [enviando, setEnviando] = useState(false)

  async function enviar(e: FormEvent) {
    e.preventDefault()
    setErro(null)
    if (nome.trim().length < 2) return setErro('Informe o nome da empresa.')
    setEnviando(true)
    const r = await criarEmpresa(nome, documento)
    setEnviando(false)
    if (r) setErro(r)
  }

  return (
    <AuthShell
      title="Cadastre sua empresa"
      subtitle={`${nomeUsuario ? `Olá, ${nomeUsuario}. ` : ''}Você será o dono e poderá convidar a equipe depois.`}
      footer={<button type="button" onClick={() => void signOut()} className="underline">Sair</button>}
    >
      <form onSubmit={enviar} className="flex flex-col gap-4" noValidate>
        <Input label="Nome da empresa" value={nome} onChange={(e) => setNome(e.target.value)} />
        <Input label="CNPJ (opcional)" value={documento} onChange={(e) => setDocumento(e.target.value)} maxLength={30} />
        <FormError message={erro} />
        <Button type="submit" disabled={enviando}>{enviando ? 'Criando...' : 'Criar empresa'}</Button>
      </form>
    </AuthShell>
  )
}
