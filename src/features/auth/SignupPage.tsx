import { MailCheck } from 'lucide-react'
import { useState } from 'react'
import type { FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { Button } from '../../components/ui/Button'
import { Input } from '../../components/ui/Field'
import { AuthShell, FormError } from './AuthShell'
import { useAuth } from './authContext'

export function SignupPage() {
  const { signUp } = useAuth()
  const [nome, setNome] = useState('')
  const [email, setEmail] = useState('')
  const [senha, setSenha] = useState('')
  const [erro, setErro] = useState<string | null>(null)
  const [enviando, setEnviando] = useState(false)
  const [confirmar, setConfirmar] = useState(false)

  async function enviar(e: FormEvent) {
    e.preventDefault()
    setErro(null)
    if (nome.trim().length < 2) return setErro('Informe seu nome.')
    if (!/^\S+@\S+\.\S+$/.test(email.trim())) return setErro('Informe um e-mail válido.')
    if (senha.length < 8) return setErro('A senha precisa ter pelo menos 8 caracteres.')
    setEnviando(true)
    const r = await signUp(nome, email, senha)
    setEnviando(false)
    if (r.erro) return setErro(r.erro)
    if (r.precisaConfirmar) setConfirmar(true)
    // Sem confirmação de e-mail, a sessão é criada e as rotas seguem sozinhas.
  }

  if (confirmar) {
    return (
      <AuthShell title="Verifique seu e-mail" footer={<Link to="/entrar" className="font-semibold text-petroleo underline">Voltar para entrar</Link>}>
        <div className="flex items-start gap-3 text-sm">
          <MailCheck className="mt-0.5 shrink-0 text-primary" size={22} aria-hidden />
          <p>
            Se o endereço <strong>{email.trim()}</strong> puder ser cadastrado, enviamos um link de
            confirmação. Abra o e-mail, confirme e depois entre no sistema.
          </p>
        </div>
      </AuthShell>
    )
  }

  return (
    <AuthShell
      title="Criar conta"
      subtitle="Depois você cadastra a sua empresa."
      footer={<>Já tem conta? <Link to="/entrar" className="font-semibold text-petroleo underline">Entrar</Link></>}
    >
      <form onSubmit={enviar} className="flex flex-col gap-4" noValidate>
        <Input label="Seu nome" autoComplete="name" value={nome} onChange={(e) => setNome(e.target.value)} />
        <Input label="E-mail" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} />
        <Input label="Senha" type="password" autoComplete="new-password" hint="Mínimo de 8 caracteres." value={senha} onChange={(e) => setSenha(e.target.value)} />
        <FormError message={erro} />
        <Button type="submit" disabled={enviando}>{enviando ? 'Criando...' : 'Criar conta'}</Button>
      </form>
    </AuthShell>
  )
}
