import { MailCheck } from 'lucide-react'
import { useState } from 'react'
import type { FormEvent } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { Button } from '../../components/ui/Button'
import { Input } from '../../components/ui/Field'
import { useToast } from '../../components/ui/Toast'
import { AuthShell, FormError } from './AuthShell'
import { useAuth } from './authContext'

const voltar = <Link to="/entrar" className="font-semibold text-petroleo underline">Voltar para entrar</Link>

export function ForgotPasswordPage() {
  const { enviarRecuperacao } = useAuth()
  const [email, setEmail] = useState('')
  const [erro, setErro] = useState<string | null>(null)
  const [enviando, setEnviando] = useState(false)
  const [enviado, setEnviado] = useState(false)

  async function enviar(e: FormEvent) {
    e.preventDefault()
    setErro(null)
    if (!/^\S+@\S+\.\S+$/.test(email.trim())) return setErro('Informe um e-mail válido.')
    setEnviando(true)
    const r = await enviarRecuperacao(email)
    setEnviando(false)
    if (r) return setErro(r)
    setEnviado(true)
  }

  if (enviado) {
    return (
      <AuthShell title="Verifique seu e-mail" footer={voltar}>
        <div className="flex items-start gap-3 text-sm">
          <MailCheck className="mt-0.5 shrink-0 text-primary" size={22} aria-hidden />
          <p>Se o e-mail estiver cadastrado, enviamos um link para criar uma nova senha.</p>
        </div>
      </AuthShell>
    )
  }

  return (
    <AuthShell title="Recuperar senha" subtitle="Enviaremos um link para o seu e-mail." footer={voltar}>
      <form onSubmit={enviar} className="flex flex-col gap-4" noValidate>
        <Input label="E-mail" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} />
        <FormError message={erro} />
        <Button type="submit" disabled={enviando}>{enviando ? 'Enviando...' : 'Enviar link'}</Button>
      </form>
    </AuthShell>
  )
}

/** Abre pelo link do e-mail: o Supabase já cria a sessão de recuperação. */
export function ResetPasswordPage() {
  const { session, loading, definirNovaSenha } = useAuth()
  const navigate = useNavigate()
  const toast = useToast()
  const [senha, setSenha] = useState('')
  const [confirma, setConfirma] = useState('')
  const [erro, setErro] = useState<string | null>(null)
  const [enviando, setEnviando] = useState(false)

  async function enviar(e: FormEvent) {
    e.preventDefault()
    setErro(null)
    if (senha.length < 8) return setErro('A senha precisa ter pelo menos 8 caracteres.')
    if (senha !== confirma) return setErro('As senhas não coincidem.')
    setEnviando(true)
    const r = await definirNovaSenha(senha)
    setEnviando(false)
    if (r) return setErro(r)
    toast.success('Senha alterada com sucesso.')
    navigate('/', { replace: true })
  }

  if (!loading && !session) {
    return (
      <AuthShell title="Link inválido ou expirado" footer={voltar}>
        <p className="text-sm">
          Solicite um novo link em <Link to="/recuperar-senha" className="font-semibold underline">Recuperar senha</Link>.
        </p>
      </AuthShell>
    )
  }

  return (
    <AuthShell title="Nova senha" subtitle="Escolha uma senha com pelo menos 8 caracteres.">
      <form onSubmit={enviar} className="flex flex-col gap-4" noValidate>
        <Input label="Nova senha" type="password" autoComplete="new-password" value={senha} onChange={(e) => setSenha(e.target.value)} />
        <Input label="Repita a nova senha" type="password" autoComplete="new-password" value={confirma} onChange={(e) => setConfirma(e.target.value)} />
        <FormError message={erro} />
        <Button type="submit" disabled={enviando || loading}>{enviando ? 'Salvando...' : 'Salvar senha'}</Button>
      </form>
    </AuthShell>
  )
}
