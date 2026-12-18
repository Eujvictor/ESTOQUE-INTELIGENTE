import { useState } from 'react'
import type { FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { Button } from '../../components/ui/Button'
import { Input } from '../../components/ui/Field'
import { AuthShell, FormError } from './AuthShell'
import { useAuth } from './authContext'

export function LoginPage() {
  const { signIn } = useAuth()
  const [email, setEmail] = useState('')
  const [senha, setSenha] = useState('')
  const [erro, setErro] = useState<string | null>(null)
  const [enviando, setEnviando] = useState(false)

  async function enviar(e: FormEvent) {
    e.preventDefault()
    setErro(null)
    if (!email.trim() || !senha) return setErro('Informe o e-mail e a senha.')
    setEnviando(true)
    const resultado = await signIn(email, senha)
    setEnviando(false)
    if (resultado) setErro(resultado)
    // Em caso de sucesso, a sessão muda e as rotas redirecionam sozinhas.
  }

  return (
    <AuthShell
      title="Entrar"
      subtitle="Acesse o controle do seu estoque."
      footer={<>Ainda não tem conta? <Link to="/cadastrar" className="font-semibold text-petroleo underline">Criar conta</Link></>}
    >
      <form onSubmit={enviar} className="flex flex-col gap-4" noValidate>
        <Input label="E-mail" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} />
        <Input label="Senha" type="password" autoComplete="current-password" value={senha} onChange={(e) => setSenha(e.target.value)} />
        <FormError message={erro} />
        <Button type="submit" disabled={enviando}>{enviando ? 'Entrando...' : 'Entrar'}</Button>
        <Link to="/recuperar-senha" className="text-center text-sm text-muted underline">Esqueci minha senha</Link>
      </form>
    </AuthShell>
  )
}
