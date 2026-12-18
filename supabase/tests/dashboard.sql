-- =============================================================================
-- Teste dos indicadores do Dashboard (Fase 4)
-- Cria dados de teste, confere os números esperados e desfaz TUDO (rollback).
-- Resultado esperado: sem erro (Success). Qualquer divergência: "FALHOU: ...".
-- =============================================================================
begin;

do $$
declare
  uA uuid := gen_random_uuid();
  uB uuid := gen_random_uuid();
  eA uuid; eB uuid;
  p1 uuid; p2 uuid; p3 uuid; p4 uuid; p5 uuid;
  hoje date := (now() at time zone 'America/Sao_Paulo')::date;
  r jsonb;
  ok boolean;
begin
  insert into auth.users (id, email) values
    (uA, 'a-' || uA || '@teste.local'), (uB, 'b-' || uB || '@teste.local');

  perform set_config('request.jwt.claims', json_build_object('sub', uA, 'role', 'authenticated')::text, true);
  set local role authenticated;
  eA := public.criar_empresa('Mercado A');
  reset role;
  perform set_config('request.jwt.claims', json_build_object('sub', uB, 'role', 'authenticated')::text, true);
  set local role authenticated;
  eB := public.criar_empresa('Padaria B');
  reset role;

  -- Dados da empresa A (escritos como administrador do banco; o cliente não pode).
  insert into public.produtos (empresa_id, nome, estoque_minimo) values (eA, 'P1 baixo', 10) returning id into p1;
  insert into public.produtos (empresa_id, nome, estoque_minimo) values (eA, 'P2 ok', 5) returning id into p2;
  insert into public.produtos (empresa_id, nome, estoque_minimo) values (eA, 'P3 sem mínimo', 0) returning id into p3;
  insert into public.produtos (empresa_id, nome, estoque_minimo) values (eA, 'P4 sem lotes', 5) returning id into p4;
  insert into public.produtos (empresa_id, nome, ativo) values (eA, 'P5 inativo', false) returning id into p5;

  insert into public.lotes (empresa_id, produto_id, numero_lote, quantidade_recebida, quantidade_disponivel, data_validade) values
    (eA, p1, 'VENC', 5, 3, hoje - 1),     -- vencido
    (eA, p1, 'L5D', 5, 4, hoje + 5),      -- vence em 5 dias
    (eA, p2, 'L20D', 60, 50, hoje + 20),  -- vence em 20 dias
    (eA, p3, 'L100D', 1, 1, hoje + 100),  -- longe do vencimento
    (eA, p2, 'ZERO', 5, 0, hoje - 30),    -- sem saldo: não conta como vencido
    (eA, p3, 'HOJE', 2, 2, hoje);         -- vence hoje: ainda não está vencido

  insert into public.perdas (empresa_id, produto_id, lote_id, quantidade, motivo, valor_estimado, ocorreu_em)
    select eA, p1, id, 1, 'danificado', 10.50, now() - interval '2 days' from public.lotes where numero_lote = 'L5D' and empresa_id = eA;
  insert into public.perdas (empresa_id, produto_id, lote_id, quantidade, motivo, valor_estimado, ocorreu_em)
    select eA, p1, id, 1, 'furto', 4.50, now() - interval '29 days' from public.lotes where numero_lote = 'L5D' and empresa_id = eA;
  insert into public.perdas (empresa_id, produto_id, lote_id, quantidade, motivo, valor_estimado, ocorreu_em)
    select eA, p1, id, 1, 'furto', 99, now() - interval '40 days' from public.lotes where numero_lote = 'L5D' and empresa_id = eA;

  insert into public.tarefas (empresa_id, titulo, status, prazo) values
    (eA, 'Atrasada', 'pendente', now() - interval '1 day'),
    (eA, 'No prazo', 'em_andamento', now() + interval '2 days'),
    (eA, 'Feita', 'concluida', now() - interval '5 days'),
    (eA, 'Atrasada mas cancelada', 'cancelada', now() - interval '5 days');

  for i in 1..10 loop
    insert into public.movimentacoes (empresa_id, tipo, produto_id, lote_id, quantidade, usuario_id, criado_em)
      select eA, 'entrada', p2, id, i, uA, now() - (i || ' hours')::interval
        from public.lotes where numero_lote = 'L20D' and empresa_id = eA;
  end loop;

  -- Dados da empresa B (não podem aparecer em A).
  insert into public.produtos (empresa_id, nome) values (eB, 'Produto de B');

  -- ===== A consulta o dashboard =====
  perform set_config('request.jwt.claims', json_build_object('sub', uA, 'role', 'authenticated')::text, true);
  set local role authenticated;
  r := public.dashboard_resumo(eA);
  reset role;

  if (r ->> 'total_produtos')::int <> 4 then raise exception 'FALHOU: total_produtos=% (esperado 4)', r ->> 'total_produtos'; end if;
  if (r ->> 'em_estoque')::int <> 3 then raise exception 'FALHOU: em_estoque=% (esperado 3)', r ->> 'em_estoque'; end if;
  if (r ->> 'sem_estoque')::int <> 1 then raise exception 'FALHOU: sem_estoque=% (esperado 1)', r ->> 'sem_estoque'; end if;
  if (r ->> 'estoque_baixo')::int <> 1 then raise exception 'FALHOU: estoque_baixo=% (esperado 1)', r ->> 'estoque_baixo'; end if;
  if (r ->> 'vencidos')::int <> 1 then raise exception 'FALHOU: vencidos=% (esperado 1)', r ->> 'vencidos'; end if;
  -- faixas padrão 7/15/30/60: lotes a vencer = hoje(1) + 5d(1) | +20d | +100d(fora)
  if r -> 'a_vencer' <> '[{"dias":7,"lotes":2},{"dias":15,"lotes":2},{"dias":30,"lotes":3},{"dias":60,"lotes":3}]'::jsonb
    then raise exception 'FALHOU: a_vencer=%', r -> 'a_vencer'; end if;
  if (r #>> '{perdas_30d,registros}')::int <> 2 then raise exception 'FALHOU: perdas registros=%', r -> 'perdas_30d'; end if;
  if (r #>> '{perdas_30d,valor}')::numeric <> 15.00 then raise exception 'FALHOU: perdas valor=%', r -> 'perdas_30d'; end if;
  if (r ->> 'tarefas_pendentes')::int <> 2 then raise exception 'FALHOU: tarefas_pendentes=%', r ->> 'tarefas_pendentes'; end if;
  if (r ->> 'tarefas_atrasadas')::int <> 1 then raise exception 'FALHOU: tarefas_atrasadas=%', r ->> 'tarefas_atrasadas'; end if;
  if jsonb_array_length(r -> 'movimentacoes_recentes') <> 8 then raise exception 'FALHOU: movimentações não limitadas a 8'; end if;
  if (r #>> '{movimentacoes_recentes,0,quantidade}')::numeric <> 1 then raise exception 'FALHOU: ordem das movimentações'; end if;
  raise notice 'OK  indicadores de A corretos';

  -- Prazos personalizados da empresa
  update public.configuracoes set alerta_validade_dias = '{10,25}' where empresa_id = eA;
  perform set_config('request.jwt.claims', json_build_object('sub', uA, 'role', 'authenticated')::text, true);
  set local role authenticated;
  r := public.dashboard_resumo(eA);
  reset role;
  if r -> 'a_vencer' <> '[{"dias":10,"lotes":2},{"dias":25,"lotes":3}]'::jsonb
    then raise exception 'FALHOU: prazos personalizados %', r -> 'a_vencer'; end if;
  raise notice 'OK  prazos personalizados respeitados';

  -- ===== B não pode consultar a empresa A =====
  perform set_config('request.jwt.claims', json_build_object('sub', uB, 'role', 'authenticated')::text, true);
  set local role authenticated;
  ok := false;
  begin
    perform public.dashboard_resumo(eA);
  exception when insufficient_privilege then ok := true; end;
  if not ok then raise exception 'FALHOU: B consultou o dashboard de A'; end if;
  r := public.dashboard_resumo(eB);
  if (r ->> 'total_produtos')::int <> 1 or (r ->> 'vencidos')::int <> 0 then raise exception 'FALHOU: dashboard de B contaminado %', r; end if;
  reset role;
  raise notice 'OK  B só enxerga os próprios números';

  -- ===== visitante sem login =====
  set local role anon;
  ok := false;
  begin
    perform public.dashboard_resumo(eA);
  exception when insufficient_privilege then ok := true; end;
  if not ok then raise exception 'FALHOU: visitante executou dashboard_resumo'; end if;
  reset role;
  raise notice 'OK  visitante sem login bloqueado';
  raise notice 'TODOS OS TESTES DO DASHBOARD PASSARAM';
end $$;

rollback;
