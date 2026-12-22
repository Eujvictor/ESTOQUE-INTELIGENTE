-- =============================================================================
-- 0016 — Endurecimento de segurança (Fase 11)
-- A auditoria (supabase/tests/seguranca.sql) mostrou duas funções de apoio de
-- gatilhos que visitantes sem login poderiam executar. Elas só funcionam como
-- gatilho e não expõem dados, mas ninguém de fora deve ter acesso a elas.
-- Pode ser executada mais de uma vez sem erro.
-- =============================================================================

revoke all on function public.set_atualizado_em() from public, anon, authenticated;
revoke all on function public.lote_localizacao_padrao() from public, anon, authenticated;

-- Funções criadas daqui em diante já nascem fechadas para visitantes sem login.
-- (Quem deve usar uma função recebe "grant execute" explícito na migração dela.)
alter default privileges in schema public revoke execute on functions from public, anon;
