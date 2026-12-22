-- =============================================================================
-- Auditoria de segurança do banco (Fase 11) — só LÊ o catálogo, não altera nada
-- Resultado esperado: Success. Qualquer problema: "FALHOU: ...".
-- Roda em qualquer projeto: se uma tabela ou função nova for criada sem proteção,
-- este teste acusa.
-- =============================================================================
do $$
declare
  r record;
  n int;
  problemas text := '';
  so_servidor text[] := array[
    'lotes','entradas','itens_entrada','movimentacoes','perdas','tarefas','tarefas_historico',
    'membros_empresa','historico_auditoria','convites','empresas','perfis','configuracoes','notificacoes','push_assinaturas','visor_secoes','visor_itens','visor_validades'];
begin
  -- 1) Toda tabela do schema public tem RLS ligado.
  for r in select c.relname from pg_class c join pg_namespace s on s.oid = c.relnamespace
            where s.nspname = 'public' and c.relkind = 'r' and not c.relrowsecurity loop
    problemas := problemas || format(E'\n - tabela sem RLS: %s', r.relname);
  end loop;

  -- 2) Visitante sem login (anon) não tem acesso a nenhuma tabela nem função.
  for r in select c.relname from pg_class c join pg_namespace s on s.oid = c.relnamespace
            where s.nspname = 'public' and c.relkind in ('r', 'v', 'm')
              and has_table_privilege('anon', c.oid, 'select, insert, update, delete') loop
    problemas := problemas || format(E'\n - anon acessa a tabela: %s', r.relname);
  end loop;
  for r in select p.proname from pg_proc p join pg_namespace s on s.oid = p.pronamespace
            where s.nspname = 'public' and has_function_privilege('anon', p.oid, 'execute') loop
    problemas := problemas || format(E'\n - anon executa a função: %s', r.proname);
  end loop;

  -- 3) Tabelas sensíveis: o cliente logado NÃO escreve direto (só por funções do servidor).
  for r in select c.relname from pg_class c join pg_namespace s on s.oid = c.relnamespace
            where s.nspname = 'public' and c.relname = any (so_servidor)
              and has_table_privilege('authenticated', c.oid, 'insert, delete') loop
    problemas := problemas || format(E'\n - authenticated insere/apaga direto em: %s', r.relname);
  end loop;
  for r in select c.relname from pg_class c join pg_namespace s on s.oid = c.relnamespace
            where s.nspname = 'public' and c.relname = any (so_servidor)
              and c.relname not in ('empresas', 'perfis', 'configuracoes', 'notificacoes')
              and has_table_privilege('authenticated', c.oid, 'update') loop
    problemas := problemas || format(E'\n - authenticated altera direto (tabela inteira): %s', r.relname);
  end loop;
  -- Nas exceções, só colunas específicas podem ser alteradas.
  for r in select c.relname, a.attname from pg_class c join pg_namespace s on s.oid = c.relnamespace
            join pg_attribute a on a.attrelid = c.oid and a.attnum > 0 and not a.attisdropped
            where s.nspname = 'public'
              and has_column_privilege('authenticated', c.oid, a.attnum, 'update')
              and ((c.relname = 'empresas' and a.attname not in ('nome', 'documento'))
                or (c.relname = 'perfis' and a.attname <> 'nome')
                or (c.relname = 'configuracoes' and a.attname <> 'alerta_validade_dias')
                or (c.relname = 'notificacoes' and a.attname <> 'lida_em')) loop
    problemas := problemas || format(E'\n - coluna alterável indevida: %s.%s', r.relname, r.attname);
  end loop;

  -- 4) Funções SECURITY DEFINER sempre fixam o search_path (evita sequestro de funções).
  for r in select p.proname from pg_proc p join pg_namespace s on s.oid = p.pronamespace
            where s.nspname = 'public' and p.prosecdef
              and not coalesce(p.proconfig::text, '') like '%search_path%' loop
    problemas := problemas || format(E'\n - SECURITY DEFINER sem search_path: %s', r.proname);
  end loop;

  -- 5) Nenhuma política de acesso "aberta" (using true) para quem está logado.
  for r in select tablename, policyname from pg_policies
            where schemaname = 'public' and (qual = 'true' or with_check = 'true') loop
    problemas := problemas || format(E'\n - política aberta: %s.%s', r.tablename, r.policyname);
  end loop;

  -- 6) Toda tabela por empresa exige empresa_id preenchido.
  for r in select c.relname from pg_class c join pg_namespace s on s.oid = c.relnamespace
            join pg_attribute a on a.attrelid = c.oid and a.attname = 'empresa_id' and not a.attisdropped
            where s.nspname = 'public' and c.relkind = 'r' and not a.attnotnull
              and c.relname <> 'historico_auditoria' loop
    problemas := problemas || format(E'\n - empresa_id aceita nulo em: %s', r.relname);
  end loop;

  -- 7) Funções de apoio internas não podem ser chamadas pelo cliente.
  for r in select p.proname from pg_proc p join pg_namespace s on s.oid = p.pronamespace
            where s.nspname = 'public'
              and p.proname in ('notificar_interno', 'handle_new_user', 'registrar_auditoria', 'set_atualizado_em')
              and has_function_privilege('authenticated', p.oid, 'execute') loop
    -- set_atualizado_em é só gatilho e inofensiva; as demais não podem ser expostas.
    if r.proname <> 'set_atualizado_em' then
      problemas := problemas || format(E'\n - função interna exposta ao cliente: %s', r.proname);
    end if;
  end loop;

  select count(*) into n from pg_class c join pg_namespace s on s.oid = c.relnamespace where s.nspname = 'public' and c.relkind = 'r';
  if problemas <> '' then
    raise exception E'FALHOU:%', problemas;
  end if;
  raise notice 'OK  % tabelas protegidas, funções sem acesso para visitantes, escrita só pelo servidor', n;
  raise notice 'TODOS OS TESTES DE SEGURANÇA PASSARAM';
end $$;
