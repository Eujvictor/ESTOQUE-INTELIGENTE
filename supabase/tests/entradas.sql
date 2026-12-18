-- =============================================================================
-- Teste de entradas, saídas (FEFO) e histórico (Fase 7) — desfaz tudo no final
-- Resultado esperado: Success. Qualquer divergência: "FALHOU: ...".
-- =============================================================================
begin;

do $$
declare
  uA uuid := gen_random_uuid(); uF uuid := gen_random_uuid(); uB uuid := gen_random_uuid();
  eA uuid; eB uuid; fA uuid; fB uuid;
  pLeite uuid; pArroz uuid; pInativo uuid; pSemVal uuid; pB uuid;
  hoje date := (now() at time zone 'America/Sao_Paulo')::date;
  r jsonb; r2 jsonb; ent uuid; l1 uuid; l2 uuid; lVenc uuid; lSem uuid;
  n int; q numeric; ok boolean; msg text;
begin
  insert into auth.users (id, email) values
    (uA, 'a-' || uA || '@t.local'), (uF, 'f-' || uF || '@t.local'), (uB, 'b-' || uB || '@t.local');
  perform set_config('request.jwt.claims', json_build_object('sub', uA, 'role', 'authenticated')::text, true);
  set local role authenticated; eA := public.criar_empresa('Mercado A'); reset role;
  perform set_config('request.jwt.claims', json_build_object('sub', uB, 'role', 'authenticated')::text, true);
  set local role authenticated; eB := public.criar_empresa('Padaria B'); reset role;
  insert into public.membros_empresa (empresa_id, usuario_id, papel) values (eA, uF, 'funcionario');

  insert into public.produtos (empresa_id, nome) values (eA, 'Leite') returning id into pLeite;
  insert into public.produtos (empresa_id, nome) values (eA, 'Arroz') returning id into pArroz;
  insert into public.produtos (empresa_id, nome, ativo) values (eA, 'Velho', false) returning id into pInativo;
  insert into public.produtos (empresa_id, nome, controla_validade) values (eA, 'Parafuso', false) returning id into pSemVal;
  insert into public.produtos (empresa_id, nome) values (eB, 'Produto B') returning id into pB;
  insert into public.fornecedores (empresa_id, nome) values (eA, 'Distribuidora A') returning id into fA;
  insert into public.fornecedores (empresa_id, nome) values (eB, 'Fornecedor B') returning id into fB;

  -- ===== funcionário confirma um recebimento com 3 itens =====
  perform set_config('request.jwt.claims', json_build_object('sub', uF, 'role', 'authenticated')::text, true);
  set local role authenticated;
  r := public.registrar_entrada(eA, fA, hoje - 1, 'NF 123', jsonb_build_array(
        jsonb_build_object('produto_id', pLeite, 'numero_lote', 'L1', 'quantidade', 20, 'data_validade', hoje + 3, 'preco_compra', 4.50),
        jsonb_build_object('produto_id', pLeite, 'numero_lote', 'L2', 'quantidade', 30, 'data_validade', hoje + 10, 'preco_compra', 4.75),
        jsonb_build_object('produto_id', pSemVal, 'numero_lote', 'P1', 'quantidade', 100)), 'ent-1');
  reset role;
  ent := (r ->> 'entrada_id')::uuid;
  if (r ->> 'repetido')::boolean or (r ->> 'itens')::int <> 3 then raise exception 'FALHOU: resposta da entrada %', r; end if;
  select count(*) into n from public.lotes where empresa_id = eA;
  if n <> 3 then raise exception 'FALHOU: esperava 3 lotes, achei %', n; end if;
  select count(*) into n from public.movimentacoes where entrada_id = ent and tipo = 'entrada' and usuario_id = uF;
  if n <> 3 then raise exception 'FALHOU: movimentações da entrada (%)', n; end if;
  select count(*) into n from public.itens_entrada where entrada_id = ent and lote_id is not null;
  if n <> 3 then raise exception 'FALHOU: itens da entrada sem lote'; end if;
  select status::text into msg from public.entradas where id = ent;
  if msg <> 'confirmada' then raise exception 'FALHOU: status da entrada'; end if;
  select id into l1 from public.lotes where numero_lote = 'L1' and empresa_id = eA;
  select id into l2 from public.lotes where numero_lote = 'L2' and empresa_id = eA;
  raise notice 'OK  recebimento cria entrada, itens, lotes e movimentações juntos';

  -- ===== idempotência =====
  perform set_config('request.jwt.claims', json_build_object('sub', uF, 'role', 'authenticated')::text, true);
  set local role authenticated;
  r2 := public.registrar_entrada(eA, fA, hoje - 1, 'NF 123', jsonb_build_array(
        jsonb_build_object('produto_id', pLeite, 'numero_lote', 'L1', 'quantidade', 20, 'data_validade', hoje + 3)), 'ent-1');
  reset role;
  if not (r2 ->> 'repetido')::boolean or (r2 ->> 'entrada_id')::uuid <> ent then raise exception 'FALHOU: reenvio não detectado %', r2; end if;
  select quantidade_disponivel into q from public.lotes where id = l1;
  if q <> 20 then raise exception 'FALHOU: reenvio alterou o saldo (%)', q; end if;
  select count(*) into n from public.entradas where empresa_id = eA;
  if n <> 1 then raise exception 'FALHOU: entrada duplicada'; end if;
  raise notice 'OK  reenvio com a mesma chave não duplica nem soma';

  -- ===== mesmo lote recebido de novo soma no lote; validade diferente cria outro =====
  perform set_config('request.jwt.claims', json_build_object('sub', uA, 'role', 'authenticated')::text, true);
  set local role authenticated;
  perform public.registrar_entrada(eA, null, null, null, jsonb_build_array(
        jsonb_build_object('produto_id', pLeite, 'numero_lote', ' L1 ', 'quantidade', 5, 'data_validade', hoje + 3),
        jsonb_build_object('produto_id', pLeite, 'numero_lote', 'L1', 'quantidade', 7, 'data_validade', hoje + 20)), 'ent-2');
  reset role;
  select quantidade_disponivel, quantidade_recebida into q, n from public.lotes where id = l1;
  if q <> 25 or n <> 25 then raise exception 'FALHOU: lote não somou (disp %, rec %)', q, n; end if;
  select count(*) into n from public.lotes where empresa_id = eA and produto_id = pLeite and numero_lote = 'L1';
  if n <> 2 then raise exception 'FALHOU: validade diferente deveria criar outro lote (%)', n; end if;
  raise notice 'OK  mesmo lote soma; validade diferente cria lote novo';

  -- ===== validações (nada deve ser gravado) =====
  perform set_config('request.jwt.claims', json_build_object('sub', uA, 'role', 'authenticated')::text, true);
  set local role authenticated;
  ok := false; begin perform public.registrar_entrada(eA, null, null, null, '[]'::jsonb); exception when others then ok := true; end;
  if not ok then raise exception 'FALHOU: aceitou entrada sem itens'; end if;
  ok := false; begin perform public.registrar_entrada(eA, null, null, null, jsonb_build_array(jsonb_build_object('produto_id', pArroz, 'numero_lote', 'A', 'quantidade', 0, 'data_validade', hoje + 5))); exception when others then ok := true; end;
  if not ok then raise exception 'FALHOU: aceitou quantidade zero'; end if;
  ok := false; begin perform public.registrar_entrada(eA, null, null, null, jsonb_build_array(jsonb_build_object('produto_id', pArroz, 'numero_lote', 'A', 'quantidade', 'abc', 'data_validade', hoje + 5))); exception when others then ok := true; end;
  if not ok then raise exception 'FALHOU: aceitou quantidade em texto'; end if;
  ok := false; begin perform public.registrar_entrada(eA, null, null, null, jsonb_build_array(jsonb_build_object('produto_id', pArroz, 'numero_lote', 'A', 'quantidade', 1))); exception when others then ok := true; end;
  if not ok then raise exception 'FALHOU: aceitou item sem validade'; end if;
  ok := false; begin perform public.registrar_entrada(eA, null, null, null, jsonb_build_array(jsonb_build_object('produto_id', pInativo, 'numero_lote', 'A', 'quantidade', 1, 'data_validade', hoje + 5))); exception when others then ok := true; end;
  if not ok then raise exception 'FALHOU: aceitou produto inativo'; end if;
  ok := false; begin perform public.registrar_entrada(eA, null, null, null, jsonb_build_array(jsonb_build_object('produto_id', pArroz, 'numero_lote', '', 'quantidade', 1, 'data_validade', hoje + 5))); exception when others then ok := true; end;
  if not ok then raise exception 'FALHOU: aceitou lote em branco'; end if;
  ok := false; begin perform public.registrar_entrada(eA, null, hoje + 2, null, jsonb_build_array(jsonb_build_object('produto_id', pArroz, 'numero_lote', 'A', 'quantidade', 1, 'data_validade', hoje + 5))); exception when others then ok := true; end;
  if not ok then raise exception 'FALHOU: aceitou data futura'; end if;
  ok := false; begin perform public.registrar_entrada(eA, fB, null, null, jsonb_build_array(jsonb_build_object('produto_id', pArroz, 'numero_lote', 'A', 'quantidade', 1, 'data_validade', hoje + 5))); exception when others then ok := true; end;
  if not ok then raise exception 'FALHOU: aceitou fornecedor de outra empresa'; end if;
  ok := false; begin perform public.registrar_entrada(eA, null, null, null, jsonb_build_array(jsonb_build_object('produto_id', pB, 'numero_lote', 'A', 'quantidade', 1, 'data_validade', hoje + 5))); exception when others then ok := true; end;
  if not ok then raise exception 'FALHOU: aceitou produto de outra empresa'; end if;
  -- mensagem aponta o item com problema, e um item ruim cancela TODA a entrada
  begin
    perform public.registrar_entrada(eA, null, null, null, jsonb_build_array(
      jsonb_build_object('produto_id', pArroz, 'numero_lote', 'OK', 'quantidade', 5, 'data_validade', hoje + 50),
      jsonb_build_object('produto_id', pArroz, 'numero_lote', 'RUIM', 'quantidade', -1, 'data_validade', hoje + 50)));
  exception when others then msg := sqlerrm; end;
  if msg not like 'Item 2:%' then raise exception 'FALHOU: mensagem não aponta o item (%)', msg; end if;
  reset role;
  select count(*) into n from public.lotes where empresa_id = eA and numero_lote in ('OK', 'RUIM', 'A');
  if n <> 0 then raise exception 'FALHOU: entrada inválida deixou lotes gravados (%)', n; end if;
  select count(*) into n from public.entradas where empresa_id = eA;
  if n <> 2 then raise exception 'FALHOU: entrada inválida deixou registro (%)', n; end if;
  raise notice 'OK  validações; entrada inválida não grava nada';

  -- ===== isolamento e escrita direta =====
  perform set_config('request.jwt.claims', json_build_object('sub', uB, 'role', 'authenticated')::text, true);
  set local role authenticated;
  ok := false; begin perform public.registrar_entrada(eA, null, null, null, jsonb_build_array(jsonb_build_object('produto_id', pLeite, 'numero_lote', 'X', 'quantidade', 1, 'data_validade', hoje + 5))); exception when insufficient_privilege then ok := true; end;
  if not ok then raise exception 'FALHOU: B registrou entrada em A'; end if;
  ok := false; begin perform public.registrar_saida(eA, pLeite, 1); exception when insufficient_privilege then ok := true; end;
  if not ok then raise exception 'FALHOU: B deu saída em A'; end if;
  ok := false; begin perform public.listar_entradas(eA); exception when insufficient_privilege then ok := true; end;
  if not ok then raise exception 'FALHOU: B listou entradas de A'; end if;
  ok := false; begin perform public.listar_movimentacoes(eA); exception when insufficient_privilege then ok := true; end;
  if not ok then raise exception 'FALHOU: B listou movimentações de A'; end if;
  ok := false; begin perform public.detalhe_entrada(eA, ent); exception when insufficient_privilege then ok := true; end;
  if not ok then raise exception 'FALHOU: B viu detalhe de entrada de A'; end if;
  ok := false; begin insert into public.entradas (empresa_id) values (eB); exception when insufficient_privilege then ok := true; end;
  if not ok then raise exception 'FALHOU: cliente inseriu entrada direto'; end if;
  ok := false; begin insert into public.movimentacoes (empresa_id, tipo, produto_id, lote_id, quantidade) values (eB, 'entrada', pB, gen_random_uuid(), 1); exception when insufficient_privilege then ok := true; end;
  if not ok then raise exception 'FALHOU: cliente inseriu movimentação direto'; end if;
  reset role;
  raise notice 'OK  isolamento e escrita direta bloqueada';

  -- ===== saída automática por FEFO =====
  -- Preparação (como administrador): leite com 4 lotes
  --   L1 (+3d) 25 | L2 (+10d) 30 | L1 (+20d) 7 | vencido 4 | sem validade 6 (produto "Arroz" não; usamos parafuso p/ sem validade)
  insert into public.lotes (empresa_id, produto_id, numero_lote, quantidade_recebida, quantidade_disponivel, data_validade, data_recebimento)
    values (eA, pLeite, 'VENC', 4, 4, hoje - 2, hoje - 60) returning id into lVenc;
  select id into lSem from public.lotes where numero_lote = 'P1' and empresa_id = eA;

  perform set_config('request.jwt.claims', json_build_object('sub', uF, 'role', 'authenticated')::text, true);
  set local role authenticated;
  r := public.registrar_saida(eA, pLeite, 40, null, 'Venda', 'sai-1');
  reset role;
  -- 40 = 25 (L1 +3d, esgota) + 15 (L2 +10d). Vencido NÃO é tocado.
  select quantidade_disponivel into q from public.lotes where id = l1;
  if q <> 0 then raise exception 'FALHOU: FEFO não esgotou o lote que vence primeiro (%)', q; end if;
  select status::text into msg from public.lotes where id = l1;
  if msg <> 'esgotado' then raise exception 'FALHOU: lote zerado não ficou esgotado (%)', msg; end if;
  select quantidade_disponivel into q from public.lotes where id = l2;
  if q <> 15 then raise exception 'FALHOU: FEFO retirou % do segundo lote (esperava sobrar 15)', q; end if;
  select quantidade_disponivel into q from public.lotes where id = lVenc;
  if q <> 4 then raise exception 'FALHOU: saída mexeu em lote vencido'; end if;
  if jsonb_array_length(r -> 'lotes') <> 2 or (r #>> '{lotes,0,quantidade}')::numeric <> 25 then raise exception 'FALHOU: resposta da saída %', r; end if;
  select count(*) into n from public.movimentacoes where tipo = 'saida' and empresa_id = eA and usuario_id = uF and observacao = 'Venda';
  if n <> 2 then raise exception 'FALHOU: movimentações de saída (%)', n; end if;
  raise notice 'OK  saída automática segue FEFO, esgota lote e ignora vencido';

  -- reenvio da mesma saída
  perform set_config('request.jwt.claims', json_build_object('sub', uF, 'role', 'authenticated')::text, true);
  set local role authenticated;
  r2 := public.registrar_saida(eA, pLeite, 40, null, 'Venda', 'sai-1');
  reset role;
  if not (r2 ->> 'repetido')::boolean then raise exception 'FALHOU: saída repetida não detectada'; end if;
  select quantidade_disponivel into q from public.lotes where id = l2;
  if q <> 15 then raise exception 'FALHOU: saída repetida baixou de novo (%)', q; end if;
  raise notice 'OK  reenvio da saída não baixa duas vezes';

  -- saldo insuficiente não altera nada. Utilizável: L2 15 + lote(+20d) 7 = 22 (vencido 4 fora)
  perform set_config('request.jwt.claims', json_build_object('sub', uF, 'role', 'authenticated')::text, true);
  set local role authenticated;
  msg := null;
  begin perform public.registrar_saida(eA, pLeite, 23, null, 'Venda', 'sai-2'); exception when others then msg := sqlerrm; end;
  reset role;
  if msg is null or msg not like 'Saldo insuficiente. Disponível para saída: 22.%' or msg not like '%vencido%' then raise exception 'FALHOU: mensagem de saldo insuficiente (%)', msg; end if;
  select sum(quantidade_disponivel) into q from public.lotes where empresa_id = eA and produto_id = pLeite;
  if q <> 15 + 7 + 4 then raise exception 'FALHOU: saída recusada alterou saldo (%)', q; end if;
  select count(*) into n from public.movimentacoes where chave_idempotencia like 'sai-2%';
  if n <> 0 then raise exception 'FALHOU: saída recusada deixou movimentação'; end if;

  -- escolha manual de lote: ok, vencido não, saldo insuficiente no lote não
  perform set_config('request.jwt.claims', json_build_object('sub', uF, 'role', 'authenticated')::text, true);
  set local role authenticated;
  perform public.registrar_saida(eA, pLeite, 5, l2, 'Consumo interno');
  ok := false; begin perform public.registrar_saida(eA, pLeite, 1, lVenc); exception when others then ok := true; end;
  if not ok then raise exception 'FALHOU: permitiu saída de lote vencido'; end if;
  ok := false; begin perform public.registrar_saida(eA, pLeite, 11, l2); exception when others then ok := true; end;
  if not ok then raise exception 'FALHOU: permitiu sair mais que o saldo do lote'; end if;
  ok := false; begin perform public.registrar_saida(eA, pLeite, 0); exception when others then ok := true; end;
  if not ok then raise exception 'FALHOU: aceitou saída de quantidade zero'; end if;
  ok := false; begin perform public.registrar_saida(eA, pB, 1); exception when others then ok := true; end;
  if not ok then raise exception 'FALHOU: saída de produto de outra empresa'; end if;
  ok := false; begin perform public.registrar_saida(eA, pArroz, 1); exception when others then ok := true; end;
  if not ok then raise exception 'FALHOU: saída de produto sem lotes'; end if;
  -- produto sem validade sai normalmente (vai por último, mas aqui é o único)
  perform public.registrar_saida(eA, pSemVal, 100);
  reset role;
  select status::text into msg from public.lotes where id = lSem;
  if msg <> 'esgotado' then raise exception 'FALHOU: lote sem validade zerado não ficou esgotado'; end if;
  select quantidade_disponivel into q from public.lotes where id = l2;
  if q <> 10 then raise exception 'FALHOU: saída manual (%)', q; end if;
  raise notice 'OK  saldo insuficiente não grava nada; escolha manual de lote; vencido bloqueado';

  -- ===== consultas de histórico =====
  perform set_config('request.jwt.claims', json_build_object('sub', uA, 'role', 'authenticated')::text, true);
  set local role authenticated;
  r := public.listar_movimentacoes(eA);
  if (r ->> 'total')::int <> (select count(*) from public.movimentacoes where empresa_id = eA) then raise exception 'FALHOU: total de movimentações'; end if;
  r := public.listar_movimentacoes(eA, p_tipo => 'saida');
  if (r ->> 'total')::int <> 4 then raise exception 'FALHOU: filtro por tipo (esperava 4 saídas, achei %)', r ->> 'total'; end if;
  r := public.listar_movimentacoes(eA, p_busca => 'parafuso');
  if (r ->> 'total')::int <> 2 then raise exception 'FALHOU: busca por produto (%)', r ->> 'total'; end if;
  r := public.listar_movimentacoes(eA, p_de => hoje + 1);
  if (r ->> 'total')::int <> 0 then raise exception 'FALHOU: filtro de data futura'; end if;
  r := public.listar_movimentacoes(eA, p_de => hoje, p_ate => hoje, p_tipo => 'entrada');
  if (r ->> 'total')::int <> 5 then raise exception 'FALHOU: filtro de hoje (%)', r ->> 'total'; end if;
  r := public.listar_movimentacoes(eA, p_limite => 2, p_offset => 2);
  if jsonb_array_length(r -> 'itens') <> 2 then raise exception 'FALHOU: paginação'; end if;
  if r #>> '{itens,0,usuario}' is null or r #>> '{itens,0,produto_nome}' is null then raise exception 'FALHOU: dados do histórico'; end if;
  ok := false; begin perform public.listar_movimentacoes(eA, p_tipo => 'xyz'); exception when others then ok := true; end;
  if not ok then raise exception 'FALHOU: aceitou tipo inválido'; end if;

  r := public.listar_entradas(eA);
  if (r ->> 'total')::int <> 2 then raise exception 'FALHOU: total de entradas'; end if;
  -- a entrada mais antiga (data hoje-1) é a "NF 123": 20*4.50 + 30*4.75 = 232.50, 3 itens
  if r #>> '{itens,1,fornecedor}' <> 'Distribuidora A' or (r #>> '{itens,1,qtd_itens}')::int <> 3
     or (r #>> '{itens,1,valor_total}')::numeric <> 232.50 then raise exception 'FALHOU: resumo da entrada %', r -> 'itens'; end if;
  r2 := public.detalhe_entrada(eA, ent);
  if jsonb_array_length(r2) <> 3 then raise exception 'FALHOU: detalhe da entrada %', r2; end if;
  reset role;
  raise notice 'OK  histórico de movimentações e entradas';

  -- ===== auditoria e visitante =====
  select count(*) into n from public.historico_auditoria where tabela = 'entradas' and registro_id = ent and acao = 'INSERT' and usuario_id = uF;
  if n <> 1 then raise exception 'FALHOU: auditoria da entrada (%)', n; end if;
  set local role anon;
  ok := false; begin perform public.registrar_saida(eA, pLeite, 1); exception when insufficient_privilege then ok := true; end;
  if not ok then raise exception 'FALHOU: visitante deu saída'; end if;
  reset role;
  raise notice 'TODOS OS TESTES DE ENTRADAS E SAÍDAS PASSARAM';
end $$;

rollback;
