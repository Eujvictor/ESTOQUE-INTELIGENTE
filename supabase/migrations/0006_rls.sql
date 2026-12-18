-- =============================================================================
-- 0006 — Row Level Security (RLS) e permissões
-- Regra geral: um usuário só enxerga/altera dados das empresas em que é membro.
-- Papéis: dono > gerente > funcionario.
-- Tabelas sensíveis (estoque, membros, auditoria) NÃO aceitam escrita direta do
-- cliente: só por funções RPC do servidor (SECURITY DEFINER) nas próximas fases.
-- =============================================================================

-- Nada para visitantes não autenticados.
revoke all on all tables in schema public from anon;
revoke all on all sequences in schema public from anon;
alter default privileges in schema public revoke all on tables from anon;
alter default privileges in schema public revoke all on sequences from anon;

alter table public.empresas enable row level security;
alter table public.perfis enable row level security;
alter table public.membros_empresa enable row level security;
alter table public.unidades_medida enable row level security;
alter table public.categorias enable row level security;
alter table public.localizacoes enable row level security;
alter table public.fornecedores enable row level security;
alter table public.produtos enable row level security;
alter table public.lotes enable row level security;
alter table public.entradas enable row level security;
alter table public.itens_entrada enable row level security;
alter table public.movimentacoes enable row level security;
alter table public.perdas enable row level security;
alter table public.configuracoes enable row level security;
alter table public.tarefas enable row level security;
alter table public.tarefas_historico enable row level security;
alter table public.notificacoes enable row level security;
alter table public.historico_auditoria enable row level security;

-- ---- empresas ---------------------------------------------------------------
create policy empresas_select on public.empresas for select to authenticated
  using (id in (select public.empresas_do_usuario()));
create policy empresas_update on public.empresas for update to authenticated
  using (public.tem_papel(id, array['dono']::public.papel_membro[]))
  with check (public.tem_papel(id, array['dono']::public.papel_membro[]));
-- Criar/excluir empresa: somente via função criar_empresa().
revoke insert, delete, update on public.empresas from authenticated;
grant update (nome, documento) on public.empresas to authenticated;

-- ---- perfis -----------------------------------------------------------------
create policy perfis_select on public.perfis for select to authenticated
  using (
    id = (select auth.uid())
    or id in (
      select m.usuario_id from public.membros_empresa m
      where m.empresa_id in (select public.empresas_do_usuario())
    )
  );
create policy perfis_update on public.perfis for update to authenticated
  using (id = (select auth.uid())) with check (id = (select auth.uid()));
revoke insert, delete, update on public.perfis from authenticated;
grant update (nome) on public.perfis to authenticated;

-- ---- membros_empresa (somente leitura pelo cliente) --------------------------
create policy membros_select on public.membros_empresa for select to authenticated
  using (empresa_id in (select public.empresas_do_usuario()));
revoke insert, update, delete on public.membros_empresa from authenticated;

-- ---- cadastros: leitura para todos os membros; escrita para gerente+ ---------
do $$
declare t text;
begin
  foreach t in array array['unidades_medida', 'categorias', 'localizacoes', 'fornecedores'] loop
    execute format($f$
      create policy %1$I_select on public.%1$I for select to authenticated
        using (empresa_id in (select public.empresas_do_usuario()));
      create policy %1$I_insert on public.%1$I for insert to authenticated
        with check (public.tem_papel(empresa_id, array['dono','gerente']::public.papel_membro[]));
      create policy %1$I_update on public.%1$I for update to authenticated
        using (public.tem_papel(empresa_id, array['dono','gerente']::public.papel_membro[]))
        with check (public.tem_papel(empresa_id, array['dono','gerente']::public.papel_membro[]));
      create policy %1$I_delete on public.%1$I for delete to authenticated
        using (public.tem_papel(empresa_id, array['dono','gerente']::public.papel_membro[]));
    $f$, t);
  end loop;
end $$;

-- ---- produtos: qualquer membro cadastra; gerente+ edita e exclui -------------
create policy produtos_select on public.produtos for select to authenticated
  using (empresa_id in (select public.empresas_do_usuario()));
create policy produtos_insert on public.produtos for insert to authenticated
  with check (empresa_id in (select public.empresas_do_usuario()));
create policy produtos_update on public.produtos for update to authenticated
  using (public.tem_papel(empresa_id, array['dono','gerente']::public.papel_membro[]))
  with check (public.tem_papel(empresa_id, array['dono','gerente']::public.papel_membro[]));
create policy produtos_delete on public.produtos for delete to authenticated
  using (public.tem_papel(empresa_id, array['dono','gerente']::public.papel_membro[]));

-- ---- estoque: SOMENTE LEITURA pelo cliente -----------------------------------
do $$
declare t text;
begin
  foreach t in array array['lotes', 'entradas', 'itens_entrada', 'movimentacoes', 'perdas'] loop
    execute format($f$
      create policy %1$I_select on public.%1$I for select to authenticated
        using (empresa_id in (select public.empresas_do_usuario()));
      revoke insert, update, delete on public.%1$I from authenticated;
    $f$, t);
  end loop;
end $$;

-- ---- configuracoes ------------------------------------------------------------
create policy configuracoes_select on public.configuracoes for select to authenticated
  using (empresa_id in (select public.empresas_do_usuario()));
create policy configuracoes_update on public.configuracoes for update to authenticated
  using (public.tem_papel(empresa_id, array['dono','gerente']::public.papel_membro[]))
  with check (public.tem_papel(empresa_id, array['dono','gerente']::public.papel_membro[]));
revoke insert, delete, update on public.configuracoes from authenticated;
grant update (alerta_validade_dias) on public.configuracoes to authenticated;

-- ---- tarefas (escrita de funcionário virá por RPC na Fase 9) -------------------
create policy tarefas_select on public.tarefas for select to authenticated
  using (empresa_id in (select public.empresas_do_usuario()));
create policy tarefas_insert on public.tarefas for insert to authenticated
  with check (public.tem_papel(empresa_id, array['dono','gerente']::public.papel_membro[]));
create policy tarefas_update on public.tarefas for update to authenticated
  using (public.tem_papel(empresa_id, array['dono','gerente']::public.papel_membro[]))
  with check (public.tem_papel(empresa_id, array['dono','gerente']::public.papel_membro[]));
create policy tarefas_delete on public.tarefas for delete to authenticated
  using (public.tem_papel(empresa_id, array['dono','gerente']::public.papel_membro[]));

create policy tarefas_hist_select on public.tarefas_historico for select to authenticated
  using (empresa_id in (select public.empresas_do_usuario()));
revoke insert, update, delete on public.tarefas_historico from authenticated;

-- ---- notificacoes: cada usuário vê e marca as suas ------------------------------
create policy notificacoes_select on public.notificacoes for select to authenticated
  using (usuario_id = (select auth.uid()) and empresa_id in (select public.empresas_do_usuario()));
create policy notificacoes_update on public.notificacoes for update to authenticated
  using (usuario_id = (select auth.uid()))
  with check (usuario_id = (select auth.uid()));
revoke insert, delete, update on public.notificacoes from authenticated;
grant update (lida_em) on public.notificacoes to authenticated;

-- ---- auditoria: leitura por gerente+, nunca escrita ------------------------------
create policy auditoria_select on public.historico_auditoria for select to authenticated
  using (public.tem_papel(empresa_id, array['dono','gerente']::public.papel_membro[]));
revoke insert, update, delete on public.historico_auditoria from authenticated;
