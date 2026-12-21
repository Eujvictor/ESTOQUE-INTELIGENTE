-- =============================================================================
-- Teste de perdas, tarefas, equipe e notificações (Fase 9) — desfaz tudo no final
-- Resultado esperado: Success. Qualquer divergência: "FALHOU: ...".
-- =============================================================================
begin;

do $$
declare
  uD uuid := gen_random_uuid(); uG uuid := gen_random_uuid(); uF uuid := gen_random_uuid();
  uF2 uuid := gen_random_uuid(); uC uuid := gen_random_uuid(); uB uuid := gen_random_uuid(); uN uuid := gen_random_uuid();
  eA uuid; eB uuid; pLeite uuid; pBaixo uuid;
  hoje date := (now() at time zone 'America/Sao_Paulo')::date;
  lOk uuid; lVenc uuid; lProx uuid;
  r jsonb; x jsonb; t uuid; t2 uuid; n int; q numeric; ok boolean; conv uuid;
begin
  insert into auth.users (id, email) values
    (uD, 'dono@t.local'), (uG, 'gerente@t.local'), (uF, 'func@t.local'),
    (uF2, 'func2@t.local'), (uB, 'b@t.local'), (uC, 'c@t.local');
  perform set_config('request.jwt.claims', json_build_object('sub', uD, 'role', 'authenticated')::text, true);
  set local role authenticated; eA := public.criar_empresa('Mercado A'); reset role;
  perform set_config('request.jwt.claims', json_build_object('sub', uB, 'role', 'authenticated')::text, true);
  set local role authenticated; eB := public.criar_empresa('Padaria B'); reset role;
  insert into public.membros_empresa (empresa_id, usuario_id, papel) values
    (eA, uG, 'gerente'), (eA, uF, 'funcionario'), (eA, uF2, 'funcionario');

  insert into public.produtos (empresa_id, nome, estoque_minimo) values (eA, 'Leite', 10) returning id into pLeite;
  insert into public.produtos (empresa_id, nome, estoque_minimo) values (eA, 'Sem mínimo', 0) returning id into pBaixo;
  insert into public.lotes (empresa_id, produto_id, numero_lote, quantidade_recebida, quantidade_disponivel, data_validade, data_recebimento)
    values (eA, pLeite, 'OK', 50, 50, hoje + 200, hoje) returning id into lOk;
  insert into public.lotes (empresa_id, produto_id, numero_lote, quantidade_recebida, quantidade_disponivel, data_validade, data_recebimento)
    values (eA, pLeite, 'VENC', 10, 10, hoje - 3, hoje - 30) returning id into lVenc;
  insert into public.lotes (empresa_id, produto_id, numero_lote, quantidade_recebida, quantidade_disponivel, data_validade, data_recebimento)
    values (eA, pLeite, 'PROX', 4, 4, hoje + 5, hoje - 10) returning id into lProx;
  insert into public.entradas (empresa_id, status, criado_por) values (eA, 'confirmada', uD);
  insert into public.itens_entrada (empresa_id, entrada_id, produto_id, lote_id, numero_lote, quantidade, preco_compra)
    select eA, e.id, pLeite, lVenc, 'VENC', 10, 3.50 from public.entradas e where e.empresa_id = eA limit 1;

  -- ===== perdas =====
  perform set_config('request.jwt.claims', json_build_object('sub', uF, 'role', 'authenticated')::text, true);
  set local role authenticated;
  r := public.registrar_perda(eA, lVenc, 4, 'vencido', null, null, null, 'p1');
  x := public.registrar_perda(eA, lVenc, 4, 'vencido', null, null, null, 'p1');
  reset role;
  if not (x ->> 'repetido')::boolean then raise exception 'FALHOU: perda repetida não detectada'; end if;
  if (r ->> 'valor_estimado')::numeric <> 14.00 then raise exception 'FALHOU: valor automático %', r; end if;
  select quantidade_disponivel into q from public.lotes where id = lVenc;
  if q <> 6 then raise exception 'FALHOU: saldo do lote % (esperado 6)', q; end if;
  select count(*) into n from public.perdas where empresa_id = eA;
  if n <> 1 then raise exception 'FALHOU: perda duplicada (%)', n; end if;
  select count(*) into n from public.movimentacoes where empresa_id = eA and tipo = 'perda' and quantidade = 4 and usuario_id = uF;
  if n <> 1 then raise exception 'FALHOU: movimentação da perda'; end if;
  set local role authenticated;
  r := public.registrar_perda(eA, lVenc, 6, 'danificado', 9.99, 'caiu', null, 'p2');
  reset role;
  select count(*) into n from public.lotes where id = lVenc and status = 'esgotado';
  if n <> 1 then raise exception 'FALHOU: lote zerado deveria ficar esgotado'; end if;
  set local role authenticated;
  ok := false; begin perform public.registrar_perda(eA, lVenc, 1, 'vencido'); exception when others then ok := true; end;
  if not ok then raise exception 'FALHOU: perdeu mais que o saldo'; end if;
  ok := false; begin perform public.registrar_perda(eA, lOk, 0, 'vencido'); exception when others then ok := true; end;
  if not ok then raise exception 'FALHOU: aceitou quantidade zero'; end if;
  ok := false; begin perform public.registrar_perda(eA, lOk, 1, 'outros'); exception when others then ok := true; end;
  if not ok then raise exception 'FALHOU: "outros" sem descrição'; end if;
  ok := false; begin perform public.registrar_perda(eA, lOk, 1, 'furto', -5); exception when others then ok := true; end;
  if not ok then raise exception 'FALHOU: valor negativo'; end if;
  ok := false; begin perform public.registrar_perda(eA, lOk, 1, 'furto', null, null, eB || '/perdas/x.webp'); exception when others then ok := true; end;
  if not ok then raise exception 'FALHOU: foto de outra empresa'; end if;
  perform public.registrar_perda(eA, lOk, 2, 'furto', null, 'sumiu', eA || '/perdas/x.webp');
  ok := false; begin insert into public.perdas (empresa_id, produto_id, lote_id, quantidade, motivo) values (eA, pLeite, lOk, 1, 'furto'); exception when insufficient_privilege then ok := true; end;
  if not ok then raise exception 'FALHOU: cliente inseriu perda direto'; end if;
  r := public.listar_perdas(eA);
  if (r ->> 'total')::int <> 3 or (r ->> 'valor_total')::numeric <> 23.99 then raise exception 'FALHOU: listagem %', r; end if;
  if (public.listar_perdas(eA, 'furto') ->> 'total')::int <> 1 then raise exception 'FALHOU: filtro por motivo'; end if;
  if (public.listar_perdas(eA, null, hoje + 1, null) ->> 'total')::int <> 0 then raise exception 'FALHOU: filtro por data'; end if;
  reset role;
  raise notice 'OK  perdas: baixa de estoque, valor, idempotência, validações';

  -- ===== tarefas =====
  perform set_config('request.jwt.claims', json_build_object('sub', uF, 'role', 'authenticated')::text, true);
  set local role authenticated;
  ok := false; begin perform public.salvar_tarefa(eA, null, 'x', null, uF, 'media', null); exception when insufficient_privilege then ok := true; end;
  if not ok then raise exception 'FALHOU: funcionário criou tarefa'; end if;
  ok := false; begin insert into public.tarefas (empresa_id, titulo) values (eA, 'direto'); exception when insufficient_privilege then ok := true; end;
  if not ok then raise exception 'FALHOU: cliente inseriu tarefa direto'; end if;
  reset role;

  perform set_config('request.jwt.claims', json_build_object('sub', uG, 'role', 'authenticated')::text, true);
  set local role authenticated;
  t := public.salvar_tarefa(eA, null, 'Arrumar câmara fria', 'Organizar', uF, 'alta', now() + interval '1 day');
  t2 := public.salvar_tarefa(eA, null, 'Atrasada', null, uF, 'urgente', now() - interval '1 day');
  ok := false; begin perform public.salvar_tarefa(eA, null, 'x', null, uB, 'media', null); exception when others then ok := true; end;
  if not ok then raise exception 'FALHOU: responsável de outra empresa'; end if;
  ok := false; begin perform public.salvar_tarefa(eA, null, '   ', null, null, 'media', null); exception when others then ok := true; end;
  if not ok then raise exception 'FALHOU: título vazio'; end if;
  perform public.salvar_tarefa(eA, t, 'Arrumar câmara fria 2', 'Organizar', uF, 'alta', null);
  reset role;
  select count(*) into n from public.notificacoes where usuario_id = uF and tipo = 'tarefa' and titulo like 'Nova tarefa:%';
  if n <> 2 then raise exception 'FALHOU: aviso de tarefa atribuída (%)', n; end if;
  select count(*) into n from public.tarefas_historico where tarefa_id = t and acao in ('criada', 'editada');
  if n <> 2 then raise exception 'FALHOU: histórico da tarefa (%)', n; end if;

  perform set_config('request.jwt.claims', json_build_object('sub', uF2, 'role', 'authenticated')::text, true);
  set local role authenticated;
  ok := false; begin perform public.mudar_status_tarefa(eA, t, 'concluida'); exception when insufficient_privilege then ok := true; end;
  if not ok then raise exception 'FALHOU: outro funcionário mexeu na tarefa'; end if;
  reset role;

  perform set_config('request.jwt.claims', json_build_object('sub', uF, 'role', 'authenticated')::text, true);
  set local role authenticated;
  perform public.mudar_status_tarefa(eA, t, 'em_andamento');
  perform public.mudar_status_tarefa(eA, t, 'concluida');
  ok := false; begin perform public.mudar_status_tarefa(eA, t, 'concluida'); exception when others then ok := true; end;
  if not ok then raise exception 'FALHOU: repetiu o mesmo status'; end if;
  ok := false; begin perform public.mudar_status_tarefa(eA, t, 'pendente'); exception when insufficient_privilege then ok := true; end;
  if not ok then raise exception 'FALHOU: funcionário reabriu tarefa'; end if;
  ok := false; begin perform public.mudar_status_tarefa(eA, t2, 'cancelada'); exception when insufficient_privilege then ok := true; end;
  if not ok then raise exception 'FALHOU: funcionário cancelou tarefa'; end if;
  reset role;
  select count(*) into n from public.tarefas where id = t and status = 'concluida' and concluido_por = uF and concluido_em is not null;
  if n <> 1 then raise exception 'FALHOU: quem concluiu'; end if;
  select count(*) into n from public.notificacoes where usuario_id = uG and titulo like 'Tarefa concluída:%';
  if n <> 1 then raise exception 'FALHOU: aviso de conclusão'; end if;

  perform set_config('request.jwt.claims', json_build_object('sub', uG, 'role', 'authenticated')::text, true);
  set local role authenticated;
  ok := false; begin perform public.salvar_tarefa(eA, t, 'x', null, uF, 'media', null); exception when others then ok := true; end;
  if not ok then raise exception 'FALHOU: editou tarefa concluída'; end if;
  perform public.mudar_status_tarefa(eA, t, 'pendente');
  perform public.mudar_status_tarefa(eA, t2, 'cancelada');
  reset role;
  select count(*) into n from public.tarefas where id = t and status = 'pendente' and concluido_por is null and concluido_em is null;
  if n <> 1 then raise exception 'FALHOU: reabertura não limpou a conclusão'; end if;
  raise notice 'OK  tarefas: permissões por papel, histórico, avisos';

  -- ===== equipe =====
  perform set_config('request.jwt.claims', json_build_object('sub', uG, 'role', 'authenticated')::text, true);
  set local role authenticated;
  ok := false; begin perform public.convidar_membro(eA, 'novo@t.local', 'gerente'); exception when insufficient_privilege then ok := true; end;
  if not ok then raise exception 'FALHOU: gerente convidou gerente'; end if;
  ok := false; begin perform public.convidar_membro(eA, 'invalido', 'funcionario'); exception when others then ok := true; end;
  if not ok then raise exception 'FALHOU: e-mail inválido aceito'; end if;
  ok := false; begin perform public.convidar_membro(eA, 'func@t.local', 'funcionario'); exception when others then ok := true; end;
  if not ok then raise exception 'FALHOU: convidou quem já é da equipe'; end if;
  r := public.convidar_membro(eA, '  Novo@T.local ', 'funcionario');
  if (r ->> 'adicionado')::boolean then raise exception 'FALHOU: ainda não tem conta'; end if;
  x := public.listar_equipe(eA);
  if jsonb_array_length(x -> 'convites') <> 1 or jsonb_array_length(x -> 'membros') <> 4 then raise exception 'FALHOU: listar_equipe %', x; end if;
  ok := false; begin perform public.alterar_membro(eA, uF, 'gerente', true); exception when insufficient_privilege then ok := true; end;
  if not ok then raise exception 'FALHOU: gerente alterou papel'; end if;
  reset role;
  -- a pessoa convidada se cadastra e entra na equipe automaticamente
  insert into auth.users (id, email) values (uN, 'novo@t.local');
  select count(*) into n from public.membros_empresa where empresa_id = eA and usuario_id = uN and papel = 'funcionario' and ativo;
  if n <> 1 then raise exception 'FALHOU: convite não foi aplicado no cadastro'; end if;
  select count(*) into n from public.convites where empresa_id = eA;
  if n <> 0 then raise exception 'FALHOU: convite deveria ter sido consumido'; end if;

  perform set_config('request.jwt.claims', json_build_object('sub', uD, 'role', 'authenticated')::text, true);
  set local role authenticated;
  r := public.convidar_membro(eA, 'c@t.local', 'funcionario');  -- já tem conta
  if not (r ->> 'adicionado')::boolean then raise exception 'FALHOU: pessoa com conta deveria entrar direto'; end if;
  perform public.alterar_membro(eA, uF2, 'gerente', true);
  perform public.alterar_membro(eA, uF2, 'funcionario', false);
  ok := false; begin perform public.alterar_membro(eA, uD, 'gerente', true); exception when others then ok := true; end;
  if not ok then raise exception 'FALHOU: dono alterou a si mesmo'; end if;
  ok := false; begin perform public.alterar_membro(eA, uC, 'dono', true); exception when others then ok := true; end;
  if not ok then raise exception 'FALHOU: promoveu a dono'; end if;
  ok := false; begin perform public.alterar_membro(eB, uB, 'gerente', true); exception when insufficient_privilege then ok := true; end;
  if not ok then raise exception 'FALHOU: dono de A mexeu em B'; end if;
  reset role;
  perform set_config('request.jwt.claims', json_build_object('sub', uF2, 'role', 'authenticated')::text, true);
  set local role authenticated;
  select count(*) into n from public.tarefas;
  if n <> 0 then raise exception 'FALHOU: membro desativado ainda enxerga dados'; end if;
  reset role;
  raise notice 'OK  equipe: convites, papéis, desativação';

  -- ===== notificações =====
  perform set_config('request.jwt.claims', json_build_object('sub', uF, 'role', 'authenticated')::text, true);
  set local role authenticated;
  n := public.gerar_notificacoes(eA);
  if n = 0 then raise exception 'FALHOU: nada foi gerado'; end if;
  if public.gerar_notificacoes(eA) <> 0 then raise exception 'FALHOU: gerou notificações repetidas'; end if;
  reset role;
  select count(*) into n from public.notificacoes where usuario_id = uD and titulo = 'Lote vencido: Leite' ;
  -- lote VENC foi esgotado pelas perdas, então não deve avisar
  if n <> 0 then raise exception 'FALHOU: avisou lote sem saldo'; end if;
  select count(*) into n from public.notificacoes where usuario_id = uD and titulo like 'Vence em 5 dia(s): Leite' and referencia_id = lProx;
  if n <> 1 then raise exception 'FALHOU: aviso de lote a vencer (%)', n; end if;
  select count(*) into n from public.notificacoes where usuario_id = uG and tipo = 'estoque' and titulo = 'Estoque baixo: Leite';
  if n <> 0 then raise exception 'FALHOU: estoque do Leite está acima do mínimo'; end if;
  select count(*) into n from public.notificacoes where usuario_id = uF and tipo = 'estoque';
  if n <> 0 then raise exception 'FALHOU: funcionário recebeu aviso de gestão'; end if;
  -- baixa o estoque para o mínimo: deve avisar uma vez
  update public.lotes set quantidade_disponivel = 3 where id = lOk;
  perform set_config('request.jwt.claims', json_build_object('sub', uF, 'role', 'authenticated')::text, true);
  set local role authenticated;
  perform public.gerar_notificacoes(eA);
  if public.gerar_notificacoes(eA) <> 0 then raise exception 'FALHOU: repetiu aviso de estoque'; end if;
  reset role;
  select count(*) into n from public.notificacoes where usuario_id = uD and tipo = 'estoque' and titulo = 'Estoque baixo: Leite';
  if n <> 1 then raise exception 'FALHOU: aviso de estoque baixo (%)', n; end if;
  select count(*) into n from public.notificacoes where usuario_id = uF and titulo like 'Tarefa atrasada:%';
  if n <> 0 then raise exception 'FALHOU: tarefa cancelada não deveria avisar'; end if;
  -- cliente pode marcar como lida, mas não apagar nem criar
  perform set_config('request.jwt.claims', json_build_object('sub', uF, 'role', 'authenticated')::text, true);
  set local role authenticated;
  update public.notificacoes set lida_em = now() where lida_em is null;
  get diagnostics n = row_count;
  if n = 0 then raise exception 'FALHOU: não marcou como lida'; end if;
  ok := false; begin delete from public.notificacoes; exception when insufficient_privilege then ok := true; end;
  if not ok then raise exception 'FALHOU: cliente apagou notificações'; end if;
  ok := false; begin perform public.notificar_interno(eA, uF, 'x', 'x', null, null, null, null); exception when insufficient_privilege then ok := true; end;
  if not ok then raise exception 'FALHOU: cliente chamou função interna'; end if;
  reset role;
  raise notice 'OK  notificações: geração sem repetir, destinatários, leitura';

  -- ===== isolamento =====
  perform set_config('request.jwt.claims', json_build_object('sub', uB, 'role', 'authenticated')::text, true);
  set local role authenticated;
  select count(*) into n from public.perdas where empresa_id = eA; if n <> 0 then raise exception 'FALHOU: B vê perdas de A'; end if;
  select count(*) into n from public.tarefas where empresa_id = eA; if n <> 0 then raise exception 'FALHOU: B vê tarefas de A'; end if;
  select count(*) into n from public.convites; if n <> 0 then raise exception 'FALHOU: B vê convites'; end if;
  ok := false; begin perform public.listar_perdas(eA); exception when insufficient_privilege then ok := true; end;
  if not ok then raise exception 'FALHOU: B listou perdas de A'; end if;
  ok := false; begin perform public.registrar_perda(eA, lOk, 1, 'furto'); exception when insufficient_privilege then ok := true; end;
  if not ok then raise exception 'FALHOU: B registrou perda em A'; end if;
  ok := false; begin perform public.listar_equipe(eA); exception when insufficient_privilege then ok := true; end;
  if not ok then raise exception 'FALHOU: B listou equipe de A'; end if;
  ok := false; begin perform public.gerar_notificacoes(eA); exception when insufficient_privilege then ok := true; end;
  if not ok then raise exception 'FALHOU: B gerou notificações de A'; end if;
  ok := false; begin perform public.mudar_status_tarefa(eA, t, 'concluida'); exception when insufficient_privilege then ok := true; end;
  if not ok then raise exception 'FALHOU: B mudou tarefa de A'; end if;
  reset role;
  raise notice 'OK  isolamento';
  raise notice 'TODOS OS TESTES DE PERDAS, TAREFAS E EQUIPE PASSARAM';
end $$;

rollback;
