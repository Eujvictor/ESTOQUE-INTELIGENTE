-- =============================================================================
-- Agenda o envio automático dos avisos (todo dia às 08:00 no horário de Brasília).
-- Troque os 3 trechos em MAIÚSCULAS antes de rodar (não envie este arquivo preenchido a ninguém):
--   SEU-PROJETO     → o código do seu projeto Supabase (a parte antes de .supabase.co)
--   CHAVE-ANON      → a chave pública (publishable/anon) do projeto
--   SEGREDO-DO-CRON → o mesmo texto que você guardou em CRON_SECRET nos segredos da função
-- Pode ser executado de novo: ele troca o agendamento anterior.
-- =============================================================================
create extension if not exists pg_cron;
create extension if not exists pg_net;

select cron.unschedule(jobid) from cron.job where jobname = 'avisos-estoque';

select cron.schedule(
  'avisos-estoque',
  '0 11 * * *',  -- 11:00 UTC = 08:00 em Brasília
  $$
  select net.http_post(
    url := 'https://SEU-PROJETO.supabase.co/functions/v1/enviar-push',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer CHAVE-ANON',
      'x-cron-secret', 'SEGREDO-DO-CRON'
    ),
    body := '{}'::jsonb
  );
  $$
);
