-- =============================================================================
-- Teste do Visor — desfaz tudo no final. Esperado: Success.
-- =============================================================================
begin;
do $$
declare
  uD uuid := gen_random_uuid(); uF uuid := gen_random_uuid(); uB uuid := gen_random_uuid();
  eA uuid; eB uuid; cat uuid; pCoca uuid; pSem uuid; pInativo uuid;
  hoje date := (now() at time zone 'America/Sao_Paulo')::date;
  r jsonb; x jsonb; ok boolean;
begin
  insert into auth.users (id, email) values (uD, 'd@t.local'), (uF, 'f@t.local'), (uB, 'b@t.local');
  perform set_config('request.jwt.claims', json_build_object('sub', uD, 'role', 'authenticated')::text, true);
  set local role authenticated; eA := public.criar_empresa('Bar A'); reset role;
  perform set_config('request.jwt.claims', json_build_object('sub', uB, 'role', 'authenticated')::text, true);
  set local role authenticated; eB := public.criar_empresa('Bar B'); reset role;
  insert into public.membros_empresa (empresa_id, usuario_id, papel) values (eA, uF, 'funcionario');

  insert into public.categorias (empresa_id, nome) values (eA, 'Refrigerantes 2 LT') returning id into cat;
  insert into public.produtos (empresa_id, nome, estoque_minimo, categoria_id) values (eA, 'Coca', 0, cat) returning id into pCoca;
  insert into public.produtos (empresa_id, nome, estoque_minimo) values (eA, 'Pepsi', 0) returning id into pSem;
  insert into public.produtos (empresa_id, nome, estoque_minimo, ativo) values (eA, 'Antigo', 0, false) returning id into pInativo;
  insert into public.lotes (empresa_id, produto_id, numero_lote, quantidade_recebida, quantidade_disponivel, data_validade, data_recebimento)
    values (eA, pCoca, 'A', 10, 10, hoje + 30, hoje), (eA, pCoca, 'B', 10, 10, hoje + 90, hoje), (eA, pCoca, 'C', 5, 0, hoje + 5, hoje);

  -- funcionário também vê
  perform set_config('request.jwt.claims', json_build_object('sub', uF, 'role', 'authenticated')::text, true);
  set local role authenticated;
  r := public.visor_produtos(eA);
  reset role;
  if jsonb_array_length(r -> 'itens') <> 2 then raise exception 'FALHOU: deveria listar 2 produtos ativos, veio %', jsonb_array_length(r -> 'itens'); end if;
  select j into x from jsonb_array_elements(r -> 'itens') j where j ->> 'nome' = 'Coca';
  if x ->> 'categoria' <> 'Refrigerantes 2 LT' then raise exception 'FALHOU: seção %', x; end if;
  if (x ->> 'saldo')::numeric <> 20 or (x ->> 'lotes')::int <> 2 then raise exception 'FALHOU: saldo/lotes %', x; end if;
  if (x ->> 'proxima_validade')::date <> hoje + 30 then raise exception 'FALHOU: lote esgotado não pode contar na validade %', x; end if;
  if (x ->> 'dias_para_vencer')::int <> 30 or jsonb_array_length(x -> 'validades') <> 2 then raise exception 'FALHOU: dias/validades %', x; end if;
  select j into x from jsonb_array_elements(r -> 'itens') j where j ->> 'nome' = 'Pepsi';
  if x ->> 'categoria' <> 'Sem seção' or x -> 'proxima_validade' <> 'null'::jsonb or (x ->> 'saldo')::numeric <> 0 then raise exception 'FALHOU: produto sem lote %', x; end if;
  if r::text like '%preco%' or r::text like '%valor%' then raise exception 'FALHOU: o visor não pode trazer valores'; end if;

  -- outra empresa não acessa
  perform set_config('request.jwt.claims', json_build_object('sub', uB, 'role', 'authenticated')::text, true);
  set local role authenticated;
  begin perform public.visor_produtos(eA); ok := false; exception when others then ok := true; end;
  reset role;
  if not ok then raise exception 'FALHOU: outra empresa conseguiu ver o visor'; end if;
  -- visitante sem login não executa
  set local role anon;
  begin perform public.visor_produtos(eA); ok := false; exception when others then ok := true; end;
  reset role;
  if not ok then raise exception 'FALHOU: visitante executou o visor'; end if;
end $$;
rollback;
select 'Success' as resultado;
