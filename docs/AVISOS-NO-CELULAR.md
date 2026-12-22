# Avisos no celular (notificações push) — configuração

O que acontece: todo dia às 08:00 (Brasília) o Supabase cria os avisos (lote vencido, a vencer, estoque baixo, tarefa atrasada) e envia ao celular de quem ativou, com o som de notificação do aparelho. Donos e gerentes recebem validade e estoque; o responsável recebe as tarefas.

## Peças
1. **Banco** — migração `0018_avisos_push.sql` (guarda os aparelhos e controla o que já foi enviado).
2. **Chave pública dos avisos** — variável `VITE_VAPID_PUBLIC_KEY` (no `.env.local` e na Cloudflare). É pública, como a chave anon.
3. **Edge Function `enviar-push`** — código em `supabase/functions/enviar-push/index.ts`, roda no Supabase.
4. **Segredos da função** (Supabase → Edge Functions → Secrets): `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT`, `CRON_SECRET`. **A chave privada nunca vai para o código, para o GitHub nem para a Cloudflare.**
5. **Agendamento** — `supabase/agendar-avisos.sql` (preencher os 3 trechos em maiúsculas).

## Como as chaves são geradas
Um par de chaves VAPID (`web-push generate-vapid-keys`). Se a chave privada vazar, gere outro par, troque nos dois lugares e peça para todos ativarem os avisos de novo.

## Limites do navegador (não são do sistema)
- O som é o som de notificação padrão do aparelho; o site não escolhe o toque.
- Android/Chrome: funciona com o sistema fechado; instalar na tela inicial deixa mais confiável.
- iPhone: só funciona com o sistema instalado na tela inicial (iOS 16.4 ou mais novo).
- Economia de bateria agressiva pode atrasar avisos. Se não chegar, tire o Chrome da lista de apps restritos.
