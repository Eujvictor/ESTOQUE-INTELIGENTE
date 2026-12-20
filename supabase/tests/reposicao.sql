-- =============================================================================
-- Teste de locais, transferências e reposição (Fase 8) — desfaz tudo no final
-- Resultado esperado: Success. Qualquer divergência: "FALHOU: ...".
-- =============================================================================
begin;

do $$
declare
  uA uuid := gen_random_uuid(); uF uuid := gen_random_uuid(); uB uuid := gen_random_uuid();
  eA uuid; eB uuid; dep uuid; cam uuid; inat uuid; locB uuid;
  pLeite uuid; pSem uuid; pBaixo uuid; pExc uuid; pParado uuid; pRapido uuid;
  hoje date := (now() at time zone 'America/Sao_Paulo')::date;
  r jsonb; x jsonb; l1 uuid; lDest uuid; lista uuid; lista2 uuid;
  n int; q numeric; ok boolean;
begin
  insert into auth.users (id, email) values
    (uA, 'a-' || uA || '@t.local'), (uF, 'f-' || uF || '@t.local'), (uB, 'b-' || uB || '@t.local');
  perform set_config('request.jwt.claims', json_build_object('sub', uA, 'role', 'authenticated')::text, true);
  set local role authenticated; eA := public.criar_empresa('Mercado A'); reset role;
  perform set_config('request.jwt.claims', json_build_object('sub', uB, 'role', 'authenticated')::text, true);
  set local role authenticated; eB := public.criar_empresa('Padaria B'); reset role;
  insert into public.membros_empresa (empresa_id, usuario_id, papel) values (eA, uF, 'funcionario');

  insert into public.localizacoes (empresa_id, nome, tipo) values (eA, 'Depósito', 'deposito') returning id into dep;
  insert into public.localizacoes (empresa_id, nome, tipo) values (eA, 'Câmara fria', 'camara_fria') returning id into cam;
  insert into public.localizacoes (empresa_id, nome, ativa) values (eA, 'Antigo', false) returning id into inat;
  insert into public.localizacoes (empresa_id, nome) values (eB, 'Loja B') returning id into locB;

  insert into public.produtos (empresa_id, nome, localizacao_id) values (eA, 'Leite', dep) returning id into pLeite;
  insert into public.produtos (empresa_id, nome, estoque_minimo) values (eA, 'Sem estoque', 10) returning id into pSem;
  insert into public.produtos (empresa_id, nome, estoque_minimo) values (eA, 'Baixo', 20) returning id into pBaixo;
  insert into public.produtos (empresa_id, nome, estoque_maximo) values (eA, 'Excesso', 10) returning id into pExc;
  insert into public.produtos (empresa_id, nome) values (eA, 'Parado') returning id into pParado;
  insert into public.produtos (empresa_id, nome) values (eA, 'Rapido') returning id into pRapido;

  -- ===== local padrão =====
  perform set_config('request.jwt.claims', json_build_object('sub', uF, 'role', 'authenticated')::text, true);
  set local role authenticated;
  perform public.registrar_lote(eA, pLeite, 'L1', 30, hoje + 10, null, null, 'r1');
  reset role;
  select id into l1 from public.lotes where empresa_id = eA and numero_lote = 'L1';
  select count(*) into n from public.lotes where id = l1 and localizacao_id = dep;
  if n <> 1 then raise exception 'FALHOU: lote não foi para o local padrão do produto'; end if;
  raise notice 'OK  lote novo vai para o local padrão';

  -- ===== transferência parcial =====
  perform set_config('request.jwt.claims', json_build_object('sub', uF, 'role', 'authenticated')::text, true);
  set local role authenticated;
  r := public.transferir_estoque(eA, l1, cam, 12, 't1');
  x := public.transferir_estoque(eA, l1, cam, 12, 't1');
  reset role;
  lDest := (r ->> 'lote_destino_id')::uuid;
  if not (x ->> 'repetido')::boolean then raise exception 'FALHOU: transferência repetida não detectada'; end if;
  select quantidade_disponivel into q from public.lotes where id = l1;
  if q <> 18 then raise exception 'FALHOU: origem com % (esperado 18)', q; end if;
  select count(*) into n from public.lotes where id = lDest and localizacao_id = cam and quantidade_disponivel = 12 and data_validade = hoje + 10 and numero_lote = 'L1';
  if n <> 1 then raise exception 'FALHOU: lote de destino incorreto'; end if;
  select sum(quantidade_recebida) into q from public.lotes where empresa_id = eA and produto_id = pLeite;
  if q <> 30 then raise exception 'FALHOU: total recebido contado em dobro (%)', q; end if;
  -- segunda parcial soma no mesmo lote do destino
  perform set_config('request.jwt.claims', json_build_object('sub', uF, 'role', 'authenticated')::text, true);
  set local role authenticated;
  perform public.transferir_estoque(eA, l1, cam, 8, 't2');
  if jsonb_array_length(public.historico_lote(eA, lDest)) <> 2 then raise exception 'FALHOU: destino sem histórico das transferências'; end if;
  if jsonb_array_length(public.historico_lote(eA, l1)) <> 3 then raise exception 'FALHOU: histórico da origem'; end if;
  reset role;
  select count(*) into n from public.lotes where empresa_id = eA and produto_id = pLeite;
  if n <> 2 then raise exception 'FALHOU: criou lote repetido no destino (%)', n; end if;
  select quantidade_disponivel into q from public.lotes where id = lDest;
  if q <> 20 then raise exception 'FALHOU: destino com % (esperado 20)', q; end if;
  select count(*) into n from public.movimentacoes where empresa_id = eA and tipo = 'transferencia' and usuario_id = uF
     and localizacao_origem_id = dep and localizacao_destino_id = cam and observacao = 'De Depósito para Câmara fria';
  if n <> 2 then raise exception 'FALHOU: registro das transferências (%)', n; end if;
  raise notice 'OK  transferência parcial: saldos, soma no destino, histórico, sem contar em dobro';

  -- ===== transferência total e erros =====
  perform set_config('request.jwt.claims', json_build_object('sub', uF, 'role', 'authenticated')::text, true);
  set local role authenticated;
  perform public.transferir_estoque(eA, l1, cam, 10, 't3');
  ok := false; begin perform public.transferir_estoque(eA, l1, cam, 1); exception when others then ok := true; end;
  if not ok then raise exception 'FALHOU: transferiu para o mesmo local'; end if;
  ok := false; begin perform public.transferir_estoque(eA, l1, dep, 11); exception when others then ok := true; end;
  if not ok then raise exception 'FALHOU: transferiu mais que o saldo'; end if;
  ok := false; begin perform public.transferir_estoque(eA, l1, dep, 0); exception when others then ok := true; end;
  if not ok then raise exception 'FALHOU: transferiu zero'; end if;
  ok := false; begin perform public.transferir_estoque(eA, l1, inat, 1); exception when others then ok := true; end;
  if not ok then raise exception 'FALHOU: aceitou local inativo'; end if;
  ok := false; begin perform public.transferir_estoque(eA, l1, locB, 1); exception when others then ok := true; end;
  if not ok then raise exception 'FALHOU: aceitou local de outra empresa'; end if;
  r := public.estoque_do_local(eA, cam);
  if jsonb_array_length(r) <> 2 then raise exception 'FALHOU: estoque do local (%)', r; end if;
  if jsonb_array_length(public.estoque_do_local(eA, dep)) <> 0 then raise exception 'FALHOU: depósito deveria estar vazio'; end if;
  reset role;
  select count(*) into n from public.lotes where id = l1 and localizacao_id = cam and quantidade_disponivel = 10;
  if n <> 1 then raise exception 'FALHOU: transferência total não moveu o lote'; end if;
  raise notice 'OK  transferência total, validações e estoque por local';

  -- ===== reposição =====
  insert into public.lotes (empresa_id, produto_id, numero_lote, quantidade_recebida, quantidade_disponivel, data_validade, data_recebimento) values
    (eA, pBaixo, 'B', 8, 8, hoje + 100, hoje),
    (eA, pBaixo, 'B-VENC', 50, 50, hoje - 1, hoje - 10),  -- vencido não conta no saldo útil
    (eA, pExc, 'E', 25, 25, hoje + 100, hoje),
    (eA, pParado, 'P', 5, 5, hoje + 100, hoje - 45),
    (eA, pRapido, 'R', 100, 100, hoje + 100, hoje - 40);
  perform set_config('request.jwt.claims', json_build_object('sub', uF, 'role', 'authenticated')::text, true);
  set local role authenticated;
  perform public.registrar_saida(eA, pRapido, 90, null, 'Venda');  -- 90 em 30 dias = 3/dia; sobram 10 => 3 dias
  r := public.sugestoes_reposicao(eA, 30);
  reset role;

  select j into x from jsonb_array_elements(r) j where j ->> 'produto_id' = pSem::text;
  if x is null or not (x ->> 'sem_estoque')::boolean or x ->> 'prioridade' <> 'urgente' or (x ->> 'sugerida')::numeric <> 20
    then raise exception 'FALHOU: sem estoque %', x; end if;
  select j into x from jsonb_array_elements(r) j where j ->> 'produto_id' = pBaixo::text;
  if x is null or not (x ->> 'abaixo_minimo')::boolean or (x ->> 'saldo')::numeric <> 8 or (x ->> 'sugerida')::numeric <> 32 or x ->> 'prioridade' <> 'alta'
    then raise exception 'FALHOU: abaixo do mínimo %', x; end if;
  select j into x from jsonb_array_elements(r) j where j ->> 'produto_id' = pExc::text;
  if x is null or not (x ->> 'excesso')::boolean or (x ->> 'precisa')::boolean then raise exception 'FALHOU: excesso %', x; end if;
  select j into x from jsonb_array_elements(r) j where j ->> 'produto_id' = pParado::text;
  if x is null or not (x ->> 'parado')::boolean or x ->> 'sugerida' is not null then raise exception 'FALHOU: parado %', x; end if;
  select j into x from jsonb_array_elements(r) j where j ->> 'produto_id' = pRapido::text;
  if x is null or not (x ->> 'acabando')::boolean or (x ->> 'dias_cobertura')::int <> 3 or (x ->> 'saidas')::numeric <> 90
     or (x ->> 'sugerida')::numeric <> 35 or x ->> 'prioridade' <> 'alta' or (x ->> 'parado')::boolean
    then raise exception 'FALHOU: alta saída %', x; end if;
  if r #>> '{0,produto_id}' <> pSem::text then raise exception 'FALHOU: urgente deveria vir primeiro'; end if;
  raise notice 'OK  regras de reposição';

  -- ===== listas =====
  perform set_config('request.jwt.claims', json_build_object('sub', uF, 'role', 'authenticated')::text, true);
  set local role authenticated;
  lista := public.criar_lista_reposicao(eA, 'Segunda', jsonb_build_array(
     jsonb_build_object('produto_id', pSem, 'quantidade_sugerida', 20, 'prioridade', 'urgente'),
     jsonb_build_object('produto_id', pBaixo, 'quantidade_sugerida', 32, 'quantidade_atual', 8, 'estoque_minimo', 20)), 'lst-1');
  lista2 := public.criar_lista_reposicao(eA, 'Segunda', jsonb_build_array(jsonb_build_object('produto_id', pSem, 'quantidade_sugerida', 1)), 'lst-1');
  if lista <> lista2 then raise exception 'FALHOU: lista duplicada'; end if;
  update public.itens_lista_reposicao set feito = true where lista_id = lista and produto_id = pSem;
  get diagnostics n = row_count; if n <> 1 then raise exception 'FALHOU: funcionário não marcou item'; end if;
  update public.listas_reposicao set status = 'concluida' where id = lista;
  get diagnostics n = row_count; if n <> 1 then raise exception 'FALHOU: não concluiu a lista'; end if;
  ok := false; begin update public.itens_lista_reposicao set quantidade_sugerida = 999 where lista_id = lista; exception when insufficient_privilege then ok := true; end;
  if not ok then raise exception 'FALHOU: cliente alterou quantidade'; end if;
  ok := false; begin insert into public.listas_reposicao (empresa_id, titulo) values (eA, 'direto'); exception when insufficient_privilege then ok := true; end;
  if not ok then raise exception 'FALHOU: cliente inseriu lista direto'; end if;
  ok := false; begin perform public.criar_lista_reposicao(eA, 'x', jsonb_build_array(jsonb_build_object('produto_id', pSem, 'quantidade_sugerida', 0))); exception when others then ok := true; end;
  if not ok then raise exception 'FALHOU: aceitou quantidade zero'; end if;
  ok := false; begin perform public.criar_lista_reposicao(eA, '  ', jsonb_build_array(jsonb_build_object('produto_id', pSem, 'quantidade_sugerida', 1))); exception when others then ok := true; end;
  if not ok then raise exception 'FALHOU: aceitou lista sem nome'; end if;
  reset role;
  select count(*) into n from public.listas_reposicao where empresa_id = eA;
  if n <> 1 then raise exception 'FALHOU: lista inválida ficou gravada (%)', n; end if;
  raise notice 'OK  listas de reposição';

  -- ===== isolamento =====
  perform set_config('request.jwt.claims', json_build_object('sub', uB, 'role', 'authenticated')::text, true);
  set local role authenticated;
  select count(*) into n from public.listas_reposicao; if n <> 0 then raise exception 'FALHOU: B vê listas de A'; end if;
  select count(*) into n from public.itens_lista_reposicao; if n <> 0 then raise exception 'FALHOU: B vê itens de A'; end if;
  ok := false; begin perform public.sugestoes_reposicao(eA); exception when insufficient_privilege then ok := true; end;
  if not ok then raise exception 'FALHOU: B leu sugestões de A'; end if;
  ok := false; begin perform public.transferir_estoque(eA, l1, dep, 1); exception when insufficient_privilege then ok := true; end;
  if not ok then raise exception 'FALHOU: B transferiu estoque de A'; end if;
  ok := false; begin perform public.estoque_do_local(eA, cam); exception when insufficient_privilege then ok := true; end;
  if not ok then raise exception 'FALHOU: B viu local de A'; end if;
  ok := false; begin perform public.criar_lista_reposicao(eB, 'x', jsonb_build_array(jsonb_build_object('produto_id', pSem, 'quantidade_sugerida', 1))); exception when others then ok := true; end;
  if not ok then raise exception 'FALHOU: B usou produto de A numa lista'; end if;
  reset role;
  raise notice 'OK  isolamento';
  raise notice 'TODOS OS TESTES DE LOCAIS E REPOSIÇÃO PASSARAM';
end $$;

rollback;
