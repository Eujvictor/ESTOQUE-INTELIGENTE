// Edge Function "enviar-push" — roda no servidor do Supabase (nunca no navegador).
//
// Dois usos:
//  1) Automático (agendado todo dia): cria os avisos de todas as empresas e envia ao celular
//     de quem ativou. Exige o cabeçalho x-cron-secret igual ao segredo CRON_SECRET.
//  2) Teste ({"teste": true}): a pessoa logada manda um aviso de teste para os próprios aparelhos.
//
// Segredos (guardados em Edge Functions → Secrets, nunca no código):
//   VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, VAPID_SUBJECT, CRON_SECRET
// O Supabase já fornece SUPABASE_URL, SUPABASE_ANON_KEY e SUPABASE_SERVICE_ROLE_KEY a esta função.
import { createClient } from 'npm:@supabase/supabase-js@2'
import webpush from 'npm:web-push@3.6.7'

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-cron-secret',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}
const json = (corpo: unknown, status = 200) =>
  new Response(JSON.stringify(corpo), { status, headers: { ...cors, 'Content-Type': 'application/json' } })

interface Assinatura { endpoint: string; p256dh: string; auth: string }
interface Aviso { id: string; tipo: string; titulo: string; mensagem: string | null }
interface Pendencia { usuario_id: string; assinaturas: Assinatura[]; avisos: Aviso[] }
interface Mensagem { titulo: string; mensagem: string; url: string; tag: string }

const PAGINA: Record<string, string> = { validade: '/validades', estoque: '/reposicao', tarefa: '/tarefas', visor: '/visor' }

/** Poucos avisos: um por um. Muitos: um resumo só (ninguém quer 30 notificações de uma vez). */
export function montarMensagens(avisos: Aviso[]): Mensagem[] {
  if (avisos.length <= 3) {
    return avisos.map((a) => ({
      titulo: a.titulo,
      mensagem: a.mensagem ?? '',
      url: PAGINA[a.tipo] ?? '/notificacoes',
      tag: a.id,
    }))
  }
  const resumo = avisos.slice(0, 3).map((a) => a.titulo).join(' · ')
  return [{ titulo: `${avisos.length} avisos novos`, mensagem: `${resumo} e mais ${avisos.length - 3}.`, url: '/notificacoes', tag: 'resumo' }]
}

async function enviar(assinaturas: Assinatura[], msgs: Mensagem[], recusadas: string[]): Promise<number> {
  let entregues = 0
  for (const a of assinaturas) {
    for (const m of msgs) {
      try {
        await webpush.sendNotification(
          { endpoint: a.endpoint, keys: { p256dh: a.p256dh, auth: a.auth } },
          JSON.stringify(m),
          { TTL: 60 * 60 * 12, urgency: 'high' },
        )
        entregues++
      } catch (e) {
        const status = (e as { statusCode?: number }).statusCode
        if (status === 404 || status === 410) { recusadas.push(a.endpoint); break }
        console.error('falha ao enviar', status ?? String(e))
      }
    }
  }
  return entregues
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  if (req.method !== 'POST') return json({ erro: 'Método não permitido.' }, 405)

  const publica = Deno.env.get('VAPID_PUBLIC_KEY')
  const privada = Deno.env.get('VAPID_PRIVATE_KEY')
  const url = Deno.env.get('SUPABASE_URL')
  const anon = Deno.env.get('SUPABASE_ANON_KEY')
  const servico = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')
  if (!publica || !privada || !url || !anon || !servico) return json({ erro: 'Função não configurada (faltam segredos).' }, 500)
  webpush.setVapidDetails(Deno.env.get('VAPID_SUBJECT') ?? 'mailto:avisos@estoque-inteligente.example', publica, privada)

  const corpo = await req.json().catch(() => ({})) as { teste?: boolean }
  const segredo = Deno.env.get('CRON_SECRET')
  const recusadas: string[] = []

  // ---- Modo automático (agendador) ----
  if (segredo && req.headers.get('x-cron-secret') === segredo) {
    const admin = createClient(url, servico, { auth: { persistSession: false } })
    const { error: eGerar } = await admin.rpc('gerar_notificacoes_todas')
    if (eGerar) return json({ erro: `Não foi possível gerar os avisos: ${eGerar.message}` }, 500)
    const { data, error } = await admin.rpc('avisos_pendentes')
    if (error) return json({ erro: `Não foi possível ler os avisos: ${error.message}` }, 500)
    let entregues = 0
    for (const p of (data ?? []) as Pendencia[]) {
      entregues += await enviar(p.assinaturas, montarMensagens(p.avisos), recusadas)
      await admin.rpc('marcar_avisos_enviados', { p_ids: p.avisos.map((a) => a.id) })
    }
    for (const endpoint of recusadas) await admin.rpc('remover_assinatura_push', { p_endpoint: endpoint })
    return json({ ok: true, pessoas: (data ?? []).length, entregues })
  }

  // ---- Modo teste (pessoa logada) ----
  const token = req.headers.get('Authorization')
  if (corpo.teste && token) {
    const cliente = createClient(url, anon, { global: { headers: { Authorization: token } }, auth: { persistSession: false } })
    const { data: u } = await cliente.auth.getUser()
    if (!u.user) return json({ erro: 'Sessão inválida. Entre novamente.' }, 401)
    const { data, error } = await cliente.rpc('minhas_assinaturas_push')
    if (error) return json({ erro: error.message }, 500)
    const lista = (data ?? []) as Assinatura[]
    if (lista.length === 0) return json({ erro: 'Nenhum aparelho ativado. Ative os avisos neste aparelho primeiro.' }, 400)
    const entregues = await enviar(lista, [{ titulo: 'Aviso de teste', mensagem: 'Deu certo! Os avisos de validade vão chegar assim no seu celular.', url: '/notificacoes', tag: 'teste' }], recusadas)
    if (recusadas.length > 0) {
      const admin = createClient(url, servico, { auth: { persistSession: false } })
      for (const endpoint of recusadas) await admin.rpc('remover_assinatura_push', { p_endpoint: endpoint })
    }
    return json({ ok: entregues > 0, entregues, aparelhos: lista.length })
  }

  return json({ erro: 'Não autorizado.' }, 401)
})
