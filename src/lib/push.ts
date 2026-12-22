import { supabase } from './supabase'

/** Chave PÚBLICA dos avisos (VAPID). A privada fica só nos segredos do Supabase. */
const CHAVE_PUBLICA = (import.meta.env.VITE_VAPID_PUBLIC_KEY as string | undefined)?.trim() ?? ''

export type EstadoPush =
  | 'sem_chave' // o sistema ainda não foi configurado para avisos
  | 'sem_suporte' // navegador sem suporte (ou iPhone fora do app instalado)
  | 'bloqueado' // a pessoa bloqueou nas configurações do navegador
  | 'desativado'
  | 'ativo'

function aplicacaoInstalada(): boolean {
  return window.matchMedia('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true
}

export function ehIphone(): boolean {
  return /iPhone|iPad|iPod/.test(navigator.userAgent)
}

export function jaInstalado(): boolean {
  return aplicacaoInstalada()
}

export function suportaPush(): boolean {
  return 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window
}

function chaveParaBytes(base64Url: string): Uint8Array<ArrayBuffer> {
  const preenchida = base64Url.padEnd(base64Url.length + ((4 - (base64Url.length % 4)) % 4), '=').replace(/-/g, '+').replace(/_/g, '/')
  const bin = atob(preenchida)
  const bytes = new Uint8Array(new ArrayBuffer(bin.length))
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i)
  return bytes
}

function paraBase64Url(buffer: ArrayBuffer | null): string {
  if (!buffer) return ''
  let s = ''
  for (const b of new Uint8Array(buffer)) s += String.fromCharCode(b)
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

/** Registra o service worker (necessário para receber avisos e instalar o app). */
export async function registrarServiceWorker(): Promise<ServiceWorkerRegistration | null> {
  if (!('serviceWorker' in navigator)) return null
  try {
    return await navigator.serviceWorker.register('/sw.js')
  } catch {
    return null
  }
}

export async function estadoDoPush(): Promise<EstadoPush> {
  if (!CHAVE_PUBLICA) return 'sem_chave'
  if (!suportaPush()) return 'sem_suporte'
  if (Notification.permission === 'denied') return 'bloqueado'
  const reg = await navigator.serviceWorker.getRegistration()
  const assinatura = await reg?.pushManager.getSubscription()
  return assinatura && Notification.permission === 'granted' ? 'ativo' : 'desativado'
}

function nomeDoAparelho(): string {
  const ua = navigator.userAgent
  const marca = /SM-|Samsung/i.test(ua) ? 'Samsung' : /Android/i.test(ua) ? 'Android' : /iPhone/i.test(ua) ? 'iPhone' : /Windows/i.test(ua) ? 'Windows' : 'Aparelho'
  const nav = /Edg\//.test(ua) ? 'Edge' : /Firefox/i.test(ua) ? 'Firefox' : /Chrome/i.test(ua) ? 'Chrome' : /Safari/i.test(ua) ? 'Safari' : 'Navegador'
  return `${marca} · ${nav}`
}

/** Pede permissão, cria a assinatura no aparelho e guarda no banco. Devolve uma mensagem de erro, ou null. */
export async function ativarPush(): Promise<string | null> {
  if (!supabase) return 'Sistema não configurado.'
  if (!CHAVE_PUBLICA) return 'Os avisos ainda não foram configurados neste sistema.'
  if (!suportaPush()) return 'Este navegador não suporta avisos.'
  const permissao = await Notification.requestPermission()
  if (permissao !== 'granted') return 'Permissão negada. Libere as notificações nas configurações do navegador para este site.'
  const reg = (await registrarServiceWorker()) ?? undefined
  if (!reg) return 'Não foi possível preparar os avisos neste navegador.'
  await navigator.serviceWorker.ready
  let assinatura = await reg.pushManager.getSubscription()
  if (!assinatura) {
    try {
      assinatura = await Promise.race([
        reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: chaveParaBytes(CHAVE_PUBLICA) }),
        new Promise<never>((_, rejeitar) => window.setTimeout(() => rejeitar(new Error('demorou')), 20_000)),
      ])
    } catch {
      return 'O navegador não conseguiu ativar os avisos (confira a internet e tente de novo em instantes).'
    }
  }
  const { error } = await supabase.rpc('registrar_push', {
    p_endpoint: assinatura.endpoint,
    p_p256dh: paraBase64Url(assinatura.getKey('p256dh')),
    p_auth: paraBase64Url(assinatura.getKey('auth')),
    p_aparelho: nomeDoAparelho(),
  })
  if (error) {
    await assinatura.unsubscribe().catch(() => undefined)
    return 'Não foi possível guardar este aparelho. Tente de novo.'
  }
  return null
}

export async function desativarPush(): Promise<string | null> {
  const reg = await navigator.serviceWorker.getRegistration()
  const assinatura = await reg?.pushManager.getSubscription()
  if (assinatura) {
    if (supabase) await supabase.rpc('remover_push', { p_endpoint: assinatura.endpoint })
    await assinatura.unsubscribe().catch(() => undefined)
  }
  return null
}

/** Pede ao servidor um aviso de teste para os aparelhos da própria pessoa. */
export async function enviarAvisoDeTeste(): Promise<string | null> {
  if (!supabase) return 'Sistema não configurado.'
  const { data, error } = await supabase.functions.invoke('enviar-push', { body: { teste: true } })
  if (error) {
    // A função devolve a explicação no corpo da resposta de erro.
    const resposta = (error as { context?: Response }).context
    const corpo = await resposta?.json().catch(() => null) as { erro?: string } | null
    if (corpo?.erro) return corpo.erro
    return 'O envio automático ainda não está instalado no servidor (veja o passo a passo da configuração).'
  }
  const r = data as { ok?: boolean; erro?: string } | null
  return r?.ok ? null : (r?.erro ?? 'O serviço de entrega não aceitou o aviso. Desative e ative de novo.')
}
