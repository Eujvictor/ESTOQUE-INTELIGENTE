-- =============================================================================
-- Teste de lotes e validades (Fase 6) — cria dados de teste e desfaz tudo (rollback)
-- Resultado esperado: Success. Qualquer divergência: "FALHOU: ...".
-- =============================================================================
begin;

do $$
declare
  uA uuid := gen_random_uuid();  -- dono de A
  uF uuid := gen_random_uuid();  -- funcionário de A
  uB uuid := gen_random_uuid();  -- dono de B
  eA uuid; eB uuid;
  pLeite uuid; pArroz uuid; pSemVal uuid; pInativo uuid; pB uuid;
  hoje date := (now() at time zone 'America/Sao_Paulo')::date;
  r jsonb; r2 jsonb; l1 uuid; l2 uuid; l3 uuid;
  ok boolean; n int;
begin
  insert into auth.users (id, email) values
    (uA, 'a-' || uA || '@t.local'), (uF, 'f-' || uF || '@t.local'), (uB, 'b-' || uB || '@t.local');

  perform set_config('request.jwt.claims', json_build_object('sub', uA, 'role', 'authenticated')::text, true);
  set local role authenticated; eA := public.criar_empresa('Mercado A'); reset role;
  perform set_config('request.jwt.claims', json_build_object('sub', uB, 'role', 'authenticated')::text, true);
  set local role authenticated; eB := public.criar_empresa('Padaria B'); reset role;
  insert into public.membros_empresa (empresa_id, usuario_id, papel) values (eA, uF, 'funcionario');

  insert into public.produtos (empresa_id, nome, marca, codigo_barras) values (eA, 'Leite Integral', 'Marca X', '7891000000011') returning id into pLeite;
  insert into public.produtos (empresa_id, nome) values (eA, 'Arroz') returning id into pArroz;
  insert into public.produtos (empresa_id, nome, controla_validade) values (eA, 'Parafuso', false) returning id into pSemVal;
  insert into public.produtos (empresa_id, nome, ativo) values (eA, 'Descontinuado', false) returning id into pInativo;
  insert into public.produtos (empresa_id, nome) values (eB, 'Produto de B') returning id into pB;

  -- ===== funcionário registra lotes (qualquer membro pode) =====
  perform set_config('request.jwt.claims', json_build_object('sub', uF, 'role', 'authenticated')::text, true);
  set local role authenticated;

  -- três lotes do mesmo produto, cadastrados fora de ordem de validade
  r := public.registrar_lote(eA, pLeite, 'L-MARCO', 30, hoje + 40, null, hoje - 5, 'k1');
  l2 := (r ->> 'lote_id')::uuid;
  r := public.registrar_lote(eA, pLeite, 'L-JANEIRO', 20, hoje + 3, hoje - 60, hoje - 2, 'k2');
  l1 := (r ->> 'lote_id')::uuid;
  r := public.registrar_lote(eA, pLeite, 'L-VENCIDO', 5, hoje - 2, null, hoje - 90, 'k3');
  l3 := (r ->> 'lote_id')::uuid;
  perform public.registrar_lote(eA, pArroz, 'A-1', 10, hoje + 200, null, null, 'k4');
  perform public.registrar_lote(eA, pSemVal, 'P-1', 100, null, null, null, 'k5');
  reset role;

  select count(*) into n from public.movimentacoes where empresa_id = eA and tipo = 'entrada';
  if n <> 5 then raise exception 'FALHOU: esperava 5 movimentações de entrada, achei %', n; end if;
  select quantidade_disponivel into n from public.lotes where id = l1;
  if n <> 20 then raise exception 'FALHOU: saldo inicial do lote'; end if;
  select count(*) into n from public.movimentacoes where lote_id = l1 and usuario_id = uF;
  if n <> 1 then raise exception 'FALHOU: movimentação sem o usuário responsável'; end if;
  raise notice 'OK  lotes e movimentações de entrada criados juntos, com responsável';

  -- ===== idempotência: repetir a mesma chave não duplica =====
  perform set_config('request.jwt.claims', json_build_object('sub', uF, 'role', 'authenticated')::text, true);
  set local role authenticated;
  r2 := public.registrar_lote(eA, pLeite, 'L-JANEIRO', 20, hoje + 3, hoje - 60, hoje - 2, 'k2');
  reset role;
  if (r2 ->> 'repetido')::boolean is not true or (r2 ->> 'lote_id')::uuid <> l1 then
    raise exception 'FALHOU: reenvio com a mesma chave criou outro lote (%)', r2; end if;
  select count(*) into n from public.lotes where empresa_id = eA and produto_id = pLeite;
  if n <> 3 then raise exception 'FALHOU: lote duplicado (%)', n; end if;
  raise notice 'OK  reenvio com a mesma chave não duplica';

  -- ===== validações =====
  perform set_config('request.jwt.claims', json_build_object('sub', uA, 'role', 'authenticated')::text, true);
  set local role authenticated;
  ok := false; begin perform public.registrar_lote(eA, pLeite, 'X', 0, hoje + 5); exception when others then ok := true; end;
  if not ok then raise exception 'FALHOU: aceitou quantidade zero'; end if;
  ok := false; begin perform public.registrar_lote(eA, pLeite, 'X', -3, hoje + 5); exception when others then ok := true; end;
  if not ok then raise exception 'FALHOU: aceitou quantidade negativa'; end if;
  ok := false; begin perform public.registrar_lote(eA, pLeite, 'X', 1, null); exception when others then ok := true; end;
  if not ok then raise exception 'FALHOU: produto com validade aceitou lote sem validade'; end if;
  ok := false; begin perform public.registrar_lote(eA, pLeite, 'X', 1, hoje + 5, hoje + 10); exception when others then ok := true; end;
  if not ok then raise exception 'FALHOU: aceitou fabricação no futuro / após validade'; end if;
  ok := false; begin perform public.registrar_lote(eA, pLeite, '   ', 1, hoje + 5); exception when others then ok := true; end;
  if not ok then raise exception 'FALHOU: aceitou número de lote em branco'; end if;
  ok := false; begin perform public.registrar_lote(eA, pInativo, 'X', 1, hoje + 5); exception when others then ok := true; end;
  if not ok then raise exception 'FALHOU: aceitou produto inativo'; end if;
  -- produto sem controle de validade aceita lote sem data
  perform public.registrar_lote(eA, pSemVal, 'P-2', 5, null);
  raise notice 'OK  validações de quantidade, validade, fabricação, lote e produto inativo';
  reset role;

  -- ===== isolamento =====
  perform set_config('request.jwt.claims', json_build_object('sub', uB, 'role', 'authenticated')::text, true);
  set local role authenticated;
  ok := false; begin perform public.registrar_lote(eA, pLeite, 'HACK', 1, hoje + 5); exception when insufficient_privilege then ok := true; end;
  if not ok then raise exception 'FALHOU: B registrou lote na empresa A'; end if;
  ok := false; begin perform public.registrar_lote(eB, pLeite, 'HACK', 1, hoje + 5); exception when foreign_key_violation then ok := true; end;
  if not ok then raise exception 'FALHOU: B usou produto de A na empresa B'; end if;
  ok := false; begin perform public.listar_lotes(eA); exception when insufficient_privilege then ok := true; end;
  if not ok then raise exception 'FALHOU: B listou lotes de A'; end if;
  ok := false; begin perform public.historico_lote(eA, l1); exception when insufficient_privilege then ok := true; end;
  if not ok then raise exception 'FALHOU: B leu histórico de lote de A'; end if;
  ok := false; begin insert into public.lotes (empresa_id, produto_id, numero_lote, quantidade_recebida, quantidade_disponivel) values (eB, pB, 'DIRETO', 1, 1);
  exception when insufficient_privilege then ok := true; end;
  if not ok then raise exception 'FALHOU: cliente inseriu lote direto na tabela'; end if;
  ok := false; begin update public.lotes set quantidade_disponivel = 999 where empresa_id = eB;
  exception when insufficient_privilege then ok := true; end;
  if not ok then raise exception 'FALHOU: cliente alterou saldo direto na tabela'; end if;
  reset role;
  raise notice 'OK  isolamento entre empresas e escrita direta bloqueada';

  -- ===== listagem e FEFO =====
  perform set_config('request.jwt.claims', json_build_object('sub', uF, 'role', 'authenticated')::text, true);
  set local role authenticated;

  r := public.listar_lotes(eA, p_produto => pLeite);
  if (r ->> 'total')::int <> 3 then raise exception 'FALHOU: total de lotes do leite = %', r ->> 'total'; end if;
  -- ordem FEFO: vencido (hoje-2), janeiro (hoje+3), março (hoje+40)
  if r #>> '{itens,0,numero_lote}' <> 'L-VENCIDO' or r #>> '{itens,1,numero_lote}' <> 'L-JANEIRO' or r #>> '{itens,2,numero_lote}' <> 'L-MARCO'
    then raise exception 'FALHOU: ordem FEFO %', r -> 'itens'; end if;
  if (r #>> '{itens,0,fefo_posicao}')::int <> 1 or (r #>> '{itens,2,fefo_posicao}')::int <> 3 then raise exception 'FALHOU: posições FEFO'; end if;
  if (r #>> '{itens,0,dias_para_vencer}')::int <> -2 or (r #>> '{itens,1,dias_para_vencer}')::int <> 3 then raise exception 'FALHOU: dias para vencer'; end if;

  r := public.listar_lotes(eA, p_situacao => 'vencidos');
  if (r ->> 'total')::int <> 1 or r #>> '{itens,0,numero_lote}' <> 'L-VENCIDO' then raise exception 'FALHOU: filtro vencidos %', r; end if;
  r := public.listar_lotes(eA, p_situacao => 'a_vencer', p_dias => 7);
  if (r ->> 'total')::int <> 1 or r #>> '{itens,0,numero_lote}' <> 'L-JANEIRO' then raise exception 'FALHOU: filtro a vencer 7d %', r; end if;
  r := public.listar_lotes(eA, p_situacao => 'a_vencer', p_dias => 60);
  if (r ->> 'total')::int <> 2 then raise exception 'FALHOU: filtro a vencer 60d (esperava 2) %', r ->> 'total'; end if;
  r := public.listar_lotes(eA, p_situacao => 'sem_validade');
  if (r ->> 'total')::int <> 2 then raise exception 'FALHOU: sem validade (esperava 2 lotes de parafuso)'; end if;
  r := public.listar_lotes(eA);
  if (r ->> 'total')::int <> 6 then raise exception 'FALHOU: total geral = %', r ->> 'total'; end if;
  -- sem validade vai para o fim da fila
  if r #>> '{itens,0,numero_lote}' <> 'L-VENCIDO' then raise exception 'FALHOU: ordem geral'; end if;

  -- buscas (nome, código de barras, marca, número do lote) e escape de curingas
  if (public.listar_lotes(eA, p_busca => 'leite') ->> 'total')::int <> 3 then raise exception 'FALHOU: busca por nome'; end if;
  if (public.listar_lotes(eA, p_busca => '7891000000011') ->> 'total')::int <> 3 then raise exception 'FALHOU: busca por código'; end if;
  if (public.listar_lotes(eA, p_busca => 'marca x') ->> 'total')::int <> 3 then raise exception 'FALHOU: busca por marca'; end if;
  if (public.listar_lotes(eA, p_busca => 'l-marco') ->> 'total')::int <> 1 then raise exception 'FALHOU: busca por lote'; end if;
  if (public.listar_lotes(eA, p_busca => '%') ->> 'total')::int <> 0 then raise exception 'FALHOU: curinga tratado como padrão'; end if;

  -- paginação
  r := public.listar_lotes(eA, p_limite => 3, p_offset => 0);
  r2 := public.listar_lotes(eA, p_limite => 3, p_offset => 3);
  if jsonb_array_length(r -> 'itens') <> 3 or jsonb_array_length(r2 -> 'itens') <> 3 or (r ->> 'total')::int <> 6
    or r #>> '{itens,2,id}' = r2 #>> '{itens,0,id}' then raise exception 'FALHOU: paginação'; end if;

  ok := false; begin perform public.listar_lotes(eA, p_situacao => 'xyz'); exception when others then ok := true; end;
  if not ok then raise exception 'FALHOU: aceitou situação inválida'; end if;
  reset role;

  -- lote esgotado só aparece em "esgotados"
  update public.lotes set quantidade_disponivel = 0, status = 'esgotado' where id = l2;
  perform set_config('request.jwt.claims', json_build_object('sub', uF, 'role', 'authenticated')::text, true);
  set local role authenticated;
  if (public.listar_lotes(eA, p_produto => pLeite) ->> 'total')::int <> 2 then raise exception 'FALHOU: lote esgotado ainda listado'; end if;
  r := public.listar_lotes(eA, p_situacao => 'esgotados');
  if (r ->> 'total')::int <> 1 or r #>> '{itens,0,numero_lote}' <> 'L-MARCO' then raise exception 'FALHOU: filtro esgotados'; end if;
  -- FEFO recalculado entre os lotes COM saldo: vencido=1, janeiro=2
  r := public.listar_lotes(eA, p_produto => pLeite);
  if (r #>> '{itens,1,fefo_posicao}')::int <> 2 then raise exception 'FALHOU: FEFO após esgotar lote'; end if;
  raise notice 'OK  listagem, FEFO, filtros, busca, paginação e esgotados';

  -- ===== histórico =====
  r := public.historico_lote(eA, l1);
  if jsonb_array_length(r) <> 1 or r #>> '{0,tipo}' <> 'entrada' or (r #>> '{0,quantidade}')::numeric <> 20 then raise exception 'FALHOU: histórico %', r; end if;
  if r #>> '{0,usuario}' is null then raise exception 'FALHOU: histórico sem nome do responsável'; end if;
  reset role;
  raise notice 'OK  histórico do lote';

  -- ===== visitante =====
  set local role anon;
  ok := false; begin perform public.registrar_lote(eA, pLeite, 'X', 1, hoje + 5); exception when insufficient_privilege then ok := true; end;
  if not ok then raise exception 'FALHOU: visitante registrou lote'; end if;
  reset role;

  -- auditoria do lote criado
  select count(*) into n from public.historico_auditoria where tabela = 'lotes' and registro_id = l1 and acao = 'INSERT' and usuario_id = uF;
  if n <> 1 then raise exception 'FALHOU: auditoria do lote (%)', n; end if;
  raise notice 'OK  visitante bloqueado e auditoria registrada';
  raise notice 'TODOS OS TESTES DE LOTES PASSARAM';
end $$;

rollback;
