-- =============================================================================
-- Teste dos relatórios (Fase 10) — desfaz tudo no final
-- Resultado esperado: Success. Qualquer divergência: "FALHOU: ...".
-- =============================================================================
begin;

do $$
declare
  uD uuid := gen_random_uuid(); uF uuid := gen_random_uuid(); uB uuid := gen_random_uuid();
  eA uuid; eB uuid; cat uuid; pLeite uuid; pSuco uuid; pVazio uuid;
  hoje date := (now() at time zone 'America/Sao_Paulo')::date;
  lOk uuid; lVenc uuid; lProx uuid; lSuco uuid; ent uuid;
  r jsonb; x jsonb; n int; ok boolean;
begin
  insert into auth.users (id, email) values (uD, 'd@t.local'), (uF, 'f@t.local'), (uB, 'b@t.local');
  perform set_config('request.jwt.claims', json_build_object('sub', uD, 'role', 'authenticated')::text, true);
  set local role authenticated; eA := public.criar_empresa('Mercado A'); reset role;
  perform set_config('request.jwt.claims', json_build_object('sub', uB, 'role', 'authenticated')::text, true);
  set local role authenticated; eB := public.criar_empresa('Padaria B'); reset role;
  insert into public.membros_empresa (empresa_id, usuario_id, papel) values (eA, uF, 'funcionario');

  insert into public.categorias (empresa_id, nome) values (eA, 'Laticínios') returning id into cat;
  insert into public.produtos (empresa_id, nome, estoque_minimo, categoria_id) values (eA, 'Leite', 10, cat) returning id into pLeite;
  insert into public.produtos (empresa_id, nome, estoque_minimo) values (eA, 'Suco', 0) returning id into pSuco;
  insert into public.produtos (empresa_id, nome, estoque_minimo) values (eA, 'Vazio', 5) returning id into pVazio;
  insert into public.lotes (empresa_id, produto_id, numero_lote, quantidade_recebida, quantidade_disponivel, data_validade, data_recebimento)
    values (eA, pLeite, 'OK', 50, 50, hoje + 200, hoje) returning id into lOk;
  insert into public.lotes (empresa_id, produto_id, numero_lote, quantidade_recebida, quantidade_disponivel, data_validade, data_recebimento)
    values (eA, pLeite, 'VENC', 10, 10, hoje - 3, hoje - 30) returning id into lVenc;
  insert into public.lotes (empresa_id, produto_id, numero_lote, quantidade_recebida, quantidade_disponivel, data_validade, data_recebimento)
    values (eA, pLeite, 'PROX', 4, 4, hoje + 5, hoje - 10) returning id into lProx;
  insert into public.lotes (empresa_id, produto_id, numero_lote, quantidade_recebida, quantidade_disponivel, data_recebimento)
    values (eA, pSuco, 'S1', 20, 20, hoje) returning id into lSuco;
  insert into public.entradas (empresa_id, status, criado_por) values (eA, 'confirmada', uD) returning id into ent;
  insert into public.itens_entrada (empresa_id, entrada_id, produto_id, lote_id, numero_lote, quantidade, preco_compra) values
    (eA, ent, pLeite, lOk, 'OK', 50, 4.00), (eA, ent, pLeite, lVenc, 'VENC', 10, 3.00), (eA, ent, pLeite, lProx, 'PROX', 4, 5.00);

  -- movimentações e perdas para os relatórios
  perform set_config('request.jwt.claims', json_build_object('sub', uF, 'role', 'authenticated')::text, true);
  set local role authenticated;
  perform public.registrar_saida(eA, pLeite, 6, lOk, 'Venda', 'r-s1');
  perform public.registrar_saida(eA, pSuco, 5, null, 'Venda', 'r-s2');
  perform public.registrar_perda(eA, lVenc, 4, 'vencido', null, null, null, 'r-p1');
  perform public.registrar_perda(eA, lSuco, 2, 'danificado', 7.50, 'caiu', null, 'r-p2');
  reset role;

  -- ===== estoque =====
  perform set_config('request.jwt.claims', json_build_object('sub', uD, 'role', 'authenticated')::text, true);
  set local role authenticated;
  r := public.relatorio_estoque(eA);
  if (r ->> 'total')::int <> 3 then raise exception 'FALHOU: total de produtos %', r ->> 'total'; end if;
  select j into x from jsonb_array_elements(r -> 'itens') j where j ->> 'nome' = 'Leite';
  if (x ->> 'saldo')::numeric <> 48 or (x ->> 'vencido')::numeric <> 6 or x ->> 'categoria' <> 'Laticínios'
     or (x ->> 'proxima_validade')::date <> hoje + 5 then raise exception 'FALHOU: linha do Leite %', x; end if;
  -- valor = 44*4 + 4*5 (o lote vencido não conta) = 196
  if (x ->> 'valor')::numeric <> 196 then raise exception 'FALHOU: valor do estoque %', x ->> 'valor'; end if;
  select j into x from jsonb_array_elements(r -> 'itens') j where j ->> 'nome' = 'Vazio';
  if (x ->> 'saldo')::numeric <> 0 then raise exception 'FALHOU: produto sem lotes'; end if;
  if (public.relatorio_estoque(eA, cat) ->> 'total')::int <> 1 then raise exception 'FALHOU: filtro por categoria'; end if;
  reset role;
  raise notice 'OK  relatório de estoque';

  -- ===== validades =====
  set local role authenticated;
  r := public.relatorio_validades(eA, 30);
  if (r ->> 'total')::int <> 2 or (r ->> 'vencidos')::int <> 1 or (r ->> 'a_vencer')::int <> 1 then raise exception 'FALHOU: validades %', r; end if;
  if (r ->> 'quantidade_vencida')::numeric <> 6 or (r ->> 'valor_vencido')::numeric <> 18 or (r ->> 'valor_em_risco')::numeric <> 20
    then raise exception 'FALHOU: valores de validade %', r; end if;
  if r #>> '{itens,0,numero_lote}' <> 'VENC' then raise exception 'FALHOU: ordem por validade'; end if;
  if (public.relatorio_validades(eA, 1) ->> 'total')::int <> 1 then raise exception 'FALHOU: janela de dias'; end if;
  reset role;
  raise notice 'OK  relatório de validades';

  -- ===== perdas =====
  set local role authenticated;
  r := public.relatorio_perdas(eA);
  if (r ->> 'total')::int <> 2 or (r ->> 'valor_total')::numeric <> 19.50 or (r ->> 'quantidade_total')::numeric <> 6
    then raise exception 'FALHOU: totais de perdas %', r; end if;
  if jsonb_array_length(r -> 'por_motivo') <> 2 or r #>> '{por_motivo,0,motivo}' <> 'vencido' then raise exception 'FALHOU: por motivo %', r -> 'por_motivo'; end if;
  if jsonb_array_length(r -> 'itens') <> 2 then raise exception 'FALHOU: itens de perdas'; end if;
  if (public.relatorio_perdas(eA, hoje + 1, hoje + 2) ->> 'total')::int <> 0 then raise exception 'FALHOU: período sem perdas'; end if;
  ok := false; begin perform public.relatorio_perdas(eA, hoje, hoje - 1); exception when others then ok := true; end;
  if not ok then raise exception 'FALHOU: aceitou período invertido'; end if;
  ok := false; begin perform public.relatorio_perdas(eA, hoje - 400, hoje); exception when others then ok := true; end;
  if not ok then raise exception 'FALHOU: aceitou período maior que 1 ano'; end if;
  reset role;
  raise notice 'OK  relatório de perdas';

  -- ===== movimentações =====
  set local role authenticated;
  r := public.relatorio_movimentacoes(eA);
  -- 2 saídas + 2 perdas
  if (r ->> 'total')::int <> 4 then raise exception 'FALHOU: total de movimentações %', r ->> 'total'; end if;
  select j into x from jsonb_array_elements(r -> 'por_tipo') j where j ->> 'tipo' = 'saida';
  if (x ->> 'quantidade')::numeric <> 11 or (x ->> 'movimentos')::int <> 2 then raise exception 'FALHOU: saídas %', x; end if;
  if jsonb_array_length(r -> 'por_dia') <> 1 or (r #>> '{por_dia,0,saida}')::numeric <> 11 or (r #>> '{por_dia,0,perda}')::numeric <> 6
    then raise exception 'FALHOU: por dia %', r -> 'por_dia'; end if;
  if r #>> '{top_saidas,0,produto}' <> 'Leite' then raise exception 'FALHOU: top saídas %', r -> 'top_saidas'; end if;
  reset role;
  raise notice 'OK  relatório de movimentações';

  -- ===== permissões =====
  perform set_config('request.jwt.claims', json_build_object('sub', uF, 'role', 'authenticated')::text, true);
  set local role authenticated;
  ok := false; begin perform public.relatorio_estoque(eA); exception when insufficient_privilege then ok := true; end;
  if not ok then raise exception 'FALHOU: funcionário viu relatório de estoque'; end if;
  ok := false; begin perform public.relatorio_perdas(eA); exception when insufficient_privilege then ok := true; end;
  if not ok then raise exception 'FALHOU: funcionário viu relatório de perdas'; end if;
  ok := false; begin perform public.relatorio_validades(eA); exception when insufficient_privilege then ok := true; end;
  if not ok then raise exception 'FALHOU: funcionário viu relatório de validades'; end if;
  ok := false; begin perform public.relatorio_movimentacoes(eA); exception when insufficient_privilege then ok := true; end;
  if not ok then raise exception 'FALHOU: funcionário viu relatório de movimentações'; end if;
  reset role;

  perform set_config('request.jwt.claims', json_build_object('sub', uB, 'role', 'authenticated')::text, true);
  set local role authenticated;
  ok := false; begin perform public.relatorio_estoque(eA); exception when insufficient_privilege then ok := true; end;
  if not ok then raise exception 'FALHOU: dono de B viu estoque de A'; end if;
  ok := false; begin perform public.relatorio_movimentacoes(eA); exception when insufficient_privilege then ok := true; end;
  if not ok then raise exception 'FALHOU: dono de B viu movimentações de A'; end if;
  r := public.relatorio_estoque(eB);
  if (r ->> 'total')::int <> 0 then raise exception 'FALHOU: B enxergou produtos de A'; end if;
  reset role;
  perform set_config('request.jwt.claims', '', true);
  set local role anon;
  ok := false; begin perform public.relatorio_estoque(eA); exception when insufficient_privilege then ok := true; end;
  if not ok then raise exception 'FALHOU: visitante sem login executou relatório'; end if;
  reset role;
  raise notice 'OK  permissões e isolamento';
  raise notice 'TODOS OS TESTES DE RELATÓRIOS PASSARAM';
end $$;

rollback;
