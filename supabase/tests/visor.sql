-- =============================================================================
-- Teste do Visor próprio (independente do estoque) — desfaz tudo no final.
-- Esperado: Success.
-- =============================================================================
begin;
do $$
declare
  uD uuid := gen_random_uuid(); uF uuid := gen_random_uuid(); uB uuid := gen_random_uuid();
  eA uuid; eB uuid; sec uuid; sec2 uuid; item uuid; item2 uuid; val uuid; val2 uuid;
  hoje date := (now() at time zone 'America/Sao_Paulo')::date;
  r jsonb; x jsonb; n int; n0 int; ok boolean;
begin
  insert into auth.users (id, email) values (uD, 'd@t.local'), (uF, 'f@t.local'), (uB, 'b@t.local');
  perform set_config('request.jwt.claims', json_build_object('sub', uD, 'role', 'authenticated')::text, true);
  set local role authenticated; eA := public.criar_empresa('Bar A'); reset role;
  perform set_config('request.jwt.claims', json_build_object('sub', uB, 'role', 'authenticated')::text, true);
  set local role authenticated; eB := public.criar_empresa('Bar B'); reset role;
  insert into public.membros_empresa (empresa_id, usuario_id, papel) values (eA, uF, 'funcionario');
  -- Estoque existente (não pode aparecer no Visor nem ser alterado por ele)
  insert into public.produtos (empresa_id, nome, estoque_minimo) values (eA, 'Produto do estoque', 0);
  select count(*) into n0 from public.produtos;

  -- Dono cria seção e item
  perform set_config('request.jwt.claims', json_build_object('sub', uD, 'role', 'authenticated')::text, true);
  set local role authenticated;
  r := public.visor_listar(eA);
  if jsonb_array_length(r -> 'secoes') <> 0 then raise exception 'FALHOU: o visor deve começar vazio (não usa o estoque), veio %', r; end if;
  sec := public.visor_salvar_secao(eA, null, 'Cervejas 350');
  sec2 := public.visor_salvar_secao(eA, null, 'Sucos 1 LT');
  begin perform public.visor_salvar_secao(eA, null, 'cervejas 350'); ok := false; exception when others then ok := true; end;
  if not ok then raise exception 'FALHOU: seção duplicada (sem diferenciar maiúsculas) foi aceita'; end if;
  item := public.visor_salvar_item(eA, null, sec, 'Bavaria', '7891149104')  ;
  item2 := public.visor_salvar_item(eA, null, sec, 'Amstel', null);
  begin perform public.visor_salvar_item(eA, null, sec, 'Outra', '7891149104'); ok := false; exception when others then ok := true; end;
  if not ok then raise exception 'FALHOU: código de barras repetido aceito'; end if;
  begin perform public.visor_salvar_item(eA, null, sec, 'Ruim', 'ab'); ok := false; exception when others then ok := true; end;
  if not ok then raise exception 'FALHOU: código inválido aceito'; end if;
  begin perform public.visor_salvar_secao(eA, null, '   '); ok := false; exception when others then ok := true; end;
  if not ok then raise exception 'FALHOU: seção sem nome aceita'; end if;
  reset role;

  -- Funcionário: lança e remove validades, mas não cria seção/item
  perform set_config('request.jwt.claims', json_build_object('sub', uF, 'role', 'authenticated')::text, true);
  set local role authenticated;
  val := public.visor_adicionar_validade(eA, item, hoje + 20);
  if public.visor_adicionar_validade(eA, item, hoje + 20) <> val then raise exception 'FALHOU: mesma data deveria ser idempotente'; end if;
  val2 := public.visor_adicionar_validade(eA, item, hoje + 90);
  perform public.visor_adicionar_validade(eA, item2, hoje - 2);
  begin perform public.visor_adicionar_validade(eA, item, hoje - 4000); ok := false; exception when others then ok := true; end;
  if not ok then raise exception 'FALHOU: data absurda aceita'; end if;
  begin perform public.visor_salvar_secao(eA, null, 'Nova'); ok := false; exception when others then ok := true; end;
  if not ok then raise exception 'FALHOU: funcionário criou seção'; end if;
  begin perform public.visor_salvar_item(eA, null, sec, 'Novo', null); ok := false; exception when others then ok := true; end;
  if not ok then raise exception 'FALHOU: funcionário criou item'; end if;
  begin perform public.visor_remover_item(eA, item2); ok := false; exception when others then ok := true; end;
  if not ok then raise exception 'FALHOU: funcionário removeu item'; end if;
  r := public.visor_listar(eA);
  select j into x from jsonb_array_elements(r -> 'secoes') s, jsonb_array_elements(s -> 'itens') j where j ->> 'nome' = 'Bavaria';
  if jsonb_array_length(x -> 'validades') <> 2 or (x -> 'validades' -> 0 ->> 'dias_para_vencer')::int <> 20 then raise exception 'FALHOU: validades do item %', x; end if;
  perform public.visor_remover_validade(eA, val2);
  reset role;

  -- Nada do estoque foi criado/alterado
  select count(*) into n from public.produtos;
  if n <> n0 or exists (select 1 from public.lotes) then raise exception 'FALHOU: o visor mexeu no estoque'; end if;

  -- Outra empresa não vê nem mexe
  perform set_config('request.jwt.claims', json_build_object('sub', uB, 'role', 'authenticated')::text, true);
  set local role authenticated;
  if jsonb_array_length(public.visor_listar(eB) -> 'secoes') <> 0 then raise exception 'FALHOU: B vê dados de A'; end if;
  begin perform public.visor_listar(eA); ok := false; exception when others then ok := true; end;
  if not ok then raise exception 'FALHOU: B listou o visor de A'; end if;
  begin perform public.visor_adicionar_validade(eA, item, hoje + 5); ok := false; exception when others then ok := true; end;
  if not ok then raise exception 'FALHOU: B lançou validade em A'; end if;
  begin perform public.visor_salvar_item(eB, null, sec, 'Invasor', null); ok := false; exception when others then ok := true; end;
  if not ok then raise exception 'FALHOU: B usou seção de A'; end if;
  begin perform 1 from public.visor_itens; ok := false; exception when others then ok := true; end;
  if not ok then raise exception 'FALHOU: leitura direta da tabela'; end if;
  reset role;

  -- Seção com itens não pode ser removida; sem itens pode
  perform set_config('request.jwt.claims', json_build_object('sub', uD, 'role', 'authenticated')::text, true);
  set local role authenticated;
  begin perform public.visor_remover_secao(eA, sec); ok := false; exception when others then ok := true; end;
  if not ok then raise exception 'FALHOU: removeu seção com itens'; end if;
  perform public.visor_remover_secao(eA, sec2);
  perform public.visor_salvar_item(eA, item2, sec, 'Amstel Lager', '7891149999');   -- editar
  reset role;

  -- Avisos: o vencido (-2) e o a vencer (+20) do Visor geram avisos para o dono
  n := public.gerar_notificacoes_todas();
  select count(*) into n from public.notificacoes where tipo = 'visor' and usuario_id = uD;
  if n <> 2 then raise exception 'FALHOU: esperava 2 avisos do visor para o dono, veio %', n; end if;
  select count(*) into n from public.notificacoes where tipo = 'visor' and usuario_id = uF;
  if n <> 0 then raise exception 'FALHOU: funcionário recebeu aviso de validade'; end if;
  if public.gerar_notificacoes_todas() <> 0 then raise exception 'FALHOU: avisos do visor não são idempotentes'; end if;

  -- Remover o item leva as validades junto
  perform set_config('request.jwt.claims', json_build_object('sub', uD, 'role', 'authenticated')::text, true);
  set local role authenticated;
  perform public.visor_remover_item(eA, item);
  reset role;
  if exists (select 1 from public.visor_validades where item_id = item) then raise exception 'FALHOU: validades órfãs'; end if;

  set local role anon;
  begin perform public.visor_listar(eA); ok := false; exception when others then ok := true; end;
  reset role;
  if not ok then raise exception 'FALHOU: visitante executou o visor'; end if;
end $$;
rollback;
select 'Success' as resultado;
