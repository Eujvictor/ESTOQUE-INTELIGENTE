-- =============================================================================
-- 0005 — Auditoria automática das operações importantes
-- Grava quem (auth.uid), o quê, quando e os valores antes/depois.
-- =============================================================================

create function public.registrar_auditoria() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_row jsonb;
  v_empresa uuid;
begin
  v_row := case when tg_op = 'DELETE' then to_jsonb(old) else to_jsonb(new) end;
  v_empresa := coalesce(
    (v_row ->> 'empresa_id')::uuid,
    case when tg_table_name = 'empresas' then (v_row ->> 'id')::uuid end
  );

  insert into public.historico_auditoria
    (empresa_id, usuario_id, tabela, registro_id, acao, dados_antes, dados_depois)
  values (
    v_empresa,
    (select auth.uid()),
    tg_table_name,
    (v_row ->> 'id')::uuid,
    tg_op,
    case when tg_op <> 'INSERT' then to_jsonb(old) end,
    case when tg_op <> 'DELETE' then to_jsonb(new) end
  );
  return null;
end $$;

revoke all on function public.registrar_auditoria() from public, anon, authenticated;

do $$
declare t text;
begin
  foreach t in array array[
    'empresas', 'membros_empresa', 'configuracoes', 'produtos', 'categorias',
    'localizacoes', 'fornecedores', 'lotes', 'entradas', 'perdas', 'tarefas'
  ] loop
    execute format(
      'create trigger %I after insert or update or delete on public.%I
         for each row execute function public.registrar_auditoria()',
      t || '_auditoria', t);
  end loop;
end $$;
