// Edge Function "ler-validade-ia" — roda no servidor do Supabase (nunca no navegador).
//
// Recebe a foto da data de validade (JPEG em base64) de uma pessoa logada, pede a um modelo de
// visão (Claude Haiku 5.5) que leia SÓ a data de validade e devolve o resultado. A pessoa sempre
// confirma a data na tela; esta função nunca grava nada.
//
// Segredo (guardado em Edge Functions → Secrets, nunca no código): ANTHROPIC_API_KEY
// O Supabase já fornece SUPABASE_URL e SUPABASE_ANON_KEY a esta função.
// Limite: 100 leituras por empresa por dia (função reservar_leitura_ia, migração 0020).
import Anthropic from 'npm:@anthropic-ai/sdk@1.25.0'
import { createClient } from 'npm:@supabase/supabase-js@2'

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}
const json = (corpo: unknown, status = 200) =>
  new Response(JSON.stringify(corpo), { status, headers: { ...cors, 'Content-Type': 'application/json' } })

const MODELO = 'claude-haiku-5-5'
const TAMANHO_MAXIMO = 1_500_000 // caracteres do base64 (~1,1 MB de imagem)

const INSTRUCAO = `Você lê datas de validade impressas, em relevo ou pontilhadas em embalagens (garrafas PET transparentes, latas, caixas, sacos).
Na imagem há um ou mais textos curtos. Encontre SOMENTE a data de VALIDADE: normalmente vem depois de "VAL", "VAL.", "VALIDADE", "VENC", "VTO", "BB", "EXP" ou "CONSUMIR ANTES DE".
Ignore: data de fabricação ("FAB", "P" seguido de data, "F"), números de lote ("L", "LOTE"), horas (13:56), códigos e preços.
Formatos comuns: 24/12/2026, 24 12 2026, 241226, 230227 (dia, mês, ano de 2 dígitos), 12/26, JUN 26.
Se não houver data de validade legível, diga que não encontrou. Nunca invente: se um dígito estiver ilegível, devolva encontrou=false.`

const ESQUEMA = {
  type: 'object',
  properties: {
    encontrou: { type: 'boolean', description: 'true só se uma data de validade foi lida com segurança' },
    dia: { type: ['integer', 'null'], description: 'dia 1-31; null se a embalagem traz só mês e ano' },
    mes: { type: ['integer', 'null'], description: 'mês 1-12' },
    ano: { type: ['integer', 'null'], description: 'ano com 4 dígitos, ex.: 2027' },
    texto_lido: { type: 'string', description: 'a linha de texto exatamente como aparece, ex.: "VAL.01 04 2027 13:56"' },
  },
  required: ['encontrou', 'dia', 'mes', 'ano', 'texto_lido'],
  additionalProperties: false,
}

interface Leitura { encontrou: boolean; dia: number | null; mes: number | null; ano: number | null; texto_lido: string }

const dentro = (n: unknown, min: number, max: number): n is number => typeof n === 'number' && Number.isInteger(n) && n >= min && n <= max

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  if (req.method !== 'POST') return json({ erro: 'Método não permitido.' }, 405)

  const chave = Deno.env.get('ANTHROPIC_API_KEY')
  const url = Deno.env.get('SUPABASE_URL')
  const anon = Deno.env.get('SUPABASE_ANON_KEY')
  if (!chave || !url || !anon) return json({ erro: 'A leitura por IA ainda não está configurada no servidor.' }, 503)

  const token = req.headers.get('Authorization')
  if (!token) return json({ erro: 'Não autorizado.' }, 401)
  const cliente = createClient(url, anon, { global: { headers: { Authorization: token } }, auth: { persistSession: false } })
  const { data: u } = await cliente.auth.getUser()
  if (!u.user) return json({ erro: 'Sessão inválida. Entre novamente.' }, 401)

  const corpo = await req.json().catch(() => null) as { imagem?: unknown } | null
  const imagem = corpo?.imagem
  if (typeof imagem !== 'string' || imagem.length < 100 || imagem.length > TAMANHO_MAXIMO || !/^[A-Za-z0-9+/=]+$/.test(imagem)) {
    return json({ erro: 'Foto inválida ou grande demais.' }, 400)
  }

  const { data: liberada, error: eLimite } = await cliente.rpc('reservar_leitura_ia')
  if (eLimite) return json({ erro: 'Não foi possível verificar o limite de leituras.' }, 500)
  if (!liberada) return json({ erro: 'O limite de leituras por IA de hoje acabou. Use a leitura no aparelho ou digite a data.' }, 429)

  try {
    const anthropic = new Anthropic({ apiKey: chave })
    const resposta = await anthropic.messages.create({
      model: MODELO,
      max_tokens: 400,
      thinking: { type: 'disabled' },
      output_config: { effort: 'low', format: { type: 'json_schema', schema: ESQUEMA } },
      system: INSTRUCAO,
      messages: [{
        role: 'user',
        content: [
          { type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: imagem } },
          { type: 'text', text: 'Qual é a data de validade? Responda no formato pedido.' },
        ],
      }],
    })
    if (resposta.stop_reason === 'refusal') return json({ encontrou: false, texto: null, lido: '' })
    const bloco = resposta.content.find((b: { type: string }) => b.type === 'text') as { text?: string } | undefined
    const leitura = JSON.parse(bloco?.text ?? '{}') as Partial<Leitura>

    const lido = String(leitura.texto_lido ?? '').slice(0, 80)
    const { dia, mes, ano } = leitura
    if (!leitura.encontrou || !dentro(mes, 1, 12) || !dentro(ano, 2000, 2100)) return json({ encontrou: false, texto: null, lido })
    // Texto no formato que o leitor do site já entende e valida (faixa de anos, dia do mês etc.).
    const texto = dentro(dia, 1, 31)
      ? `VAL ${String(dia).padStart(2, '0')}/${String(mes).padStart(2, '0')}/${ano}`
      : `VAL ${String(mes).padStart(2, '0')}/${ano}`
    return json({ encontrou: true, texto, lido })
  } catch (e) {
    console.error('falha na leitura por IA', (e as { status?: number }).status ?? String(e))
    return json({ erro: 'A leitura por IA não respondeu agora. Use a leitura no aparelho ou digite a data.' }, 502)
  }
})
