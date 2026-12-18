-- =============================================================================
-- 0009 — Permissões explícitas para o papel "authenticated"
-- O Supabase não concede acesso automático às tabelas novas do schema public.
-- Concedemos o acesso base e REAPLICAMOS as restrições da 0006: quem decide
-- o que cada usuário pode ver/alterar continua sendo o RLS (linha a linha).
-- =============================================================================

grant usage on schema public to authenticated;
grant select, insert, update, delete on all tables in schema public to authenticated;

-- Tabelas que o cliente NÃO pode alterar diretamente (só por funções do servidor).
revoke insert, update, delete on
  public.empresas, public.perfis, public.membros_empresa,
  public.lotes, public.entradas, public.itens_entrada,
  public.movimentacoes, public.perdas, public.configuracoes,
  public.tarefas_historico, public.notificacoes, public.historico_auditoria
from authenticated;

-- Exceções: somente estas colunas podem ser editadas (o RLS ainda se aplica).
grant update (nome, documento) on public.empresas to authenticated;
grant update (nome) on public.perfis to authenticated;
grant update (alerta_validade_dias) on public.configuracoes to authenticated;
grant update (lida_em) on public.notificacoes to authenticated;

-- Visitantes sem login continuam sem nenhum acesso.
revoke all on all tables in schema public from anon;
