-- =============================================================================
-- Teste dos avisos no celular (push) — desfaz tudo no final. Esperado: Success.
-- =============================================================================
begin;
do $$
declare
  uD uuid := gen_random_uuid(); uG uuid := gen_random_uuid(); uB uuid := gen_random_uuid();
  eA uuid; eB uuid; pCoca uuid;
  hoje date := (now() at time zone 'America/Sao_Paulo')::date;
  r jsonb; x jsonb; n int; ok boolean;
  ep1 text := 'https://push.exemplo.test/aparelho-1';
  k text := 'BPaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa';
begin
  insert into auth.users (id, email) values (uD, 'd@t.local'), (uG, 'g@t.local'), (uB, 'b@t.local');
  perform set_config('request.jwt.claims', json_build_object('sub', uD, 'role', 'authenticated')::text, true);
  set local role authenticated; eA := public.criar_empresa('Bar A'); reset role;
  perform set_config('request.jwt.claims', json_build_object('sub', uB, 'role', 'authenticated')::text, true);
  set local role authenticated; eB := public.criar_empresa('Bar B'); reset role;
  insert into public.membros_empresa (empresa_id, usuario_id, papel) values (eA, uG, 'gerente');
  insert into public.produtos (empresa_id, nome, estoque_minimo) values (eA, 'Coca', 0) returning id into pCoca;
  insert into public.lotes (empresa_id, produto_id, numero_lote, quantidade_recebida, quantidade_disponivel, data_validade, data_recebimento)
    values (eA, pCoca, 'A', 10, 10, hoje + 3, hoje), (eA, pCoca, 'V', 4, 4, hoje - 2, hoje - 30);

  -- O dono ativa os avisos em um aparelho; o gerente não ativa.
  perform set_config('request.jwt.claims', json_build_object('sub', uD, 'role', 'authenticated')::text, true);
  set local role authenticated;
  perform public.registrar_push(ep1, k, 'authsecret12345', 'Samsung');
  perform public.registrar_push(ep1, k, 'authsecret12345', 'Samsung');  -- repetir não duplica
  select count(*) into n from jsonb_array_elements(public.minhas_assinaturas_push()); 
  if n <> 1 then raise exception 'FALHOU: aparelho duplicado (%).', n; end if;
  begin perform public.registrar_push('http://inseguro.test/x', k, 'authsecret12345'); ok := false; exception when others then ok := true; end;
  if not ok then raise exception 'FALHOU: aceitou endpoint http'; end if;
  reset role;

  -- Outra empresa não enxerga nem remove aparelhos alheios.
  perform set_config('request.jwt.claims', json_build_object('sub', uB, 'role', 'authenticated')::text, true);
  set local role authenticated;
  perform public.remover_push(ep1);
  if jsonb_array_length(public.minhas_assinaturas_push()) <> 0 then raise exception 'FALHOU: B vê aparelho do dono'; end if;
  reset role;
  select count(*) into n from public.push_assinaturas;
  if n <> 1 then raise exception 'FALHOU: B conseguiu apagar o aparelho do dono'; end if;

  -- Geração automática para todas as empresas (como o servidor faz).
  n := public.gerar_notificacoes_todas();
  if n < 2 then raise exception 'FALHOU: deveria criar avisos (vencido + a vencer), criou %', n; end if;
  if public.gerar_notificacoes_todas() <> 0 then raise exception 'FALHOU: segunda geração deveria ser idempotente'; end if;

  r := public.avisos_pendentes();
  if jsonb_array_length(r) <> 1 then raise exception 'FALHOU: só o dono tem aparelho, veio %', r; end if;
  x := r -> 0;
  if (x ->> 'usuario_id')::uuid <> uD or jsonb_array_length(x -> 'assinaturas') <> 1 or jsonb_array_length(x -> 'avisos') < 2 then
    raise exception 'FALHOU: pendências do dono %', x;
  end if;
  -- O gerente (sem aparelho) teve os avisos marcados como tratados.
  select count(*) into n from public.notificacoes where usuario_id = uG and push_enviado_em is null;
  if n <> 0 then raise exception 'FALHOU: avisos de quem não tem aparelho ficaram pendentes'; end if;

  perform public.marcar_avisos_enviados(array(select (a ->> 'id')::uuid from jsonb_array_elements(x -> 'avisos') a));
  if jsonb_array_length(public.avisos_pendentes()) <> 0 then raise exception 'FALHOU: avisos enviados continuam pendentes'; end if;

  -- Aviso antigo não é enviado.
  update public.notificacoes set push_enviado_em = null, criado_em = now() - interval '3 days' where usuario_id = uD;
  if jsonb_array_length(public.avisos_pendentes()) <> 0 then raise exception 'FALHOU: aviso antigo foi para envio'; end if;

  -- Aparelho recusado pelo serviço sai da lista.
  perform public.remover_assinatura_push(ep1);
  select count(*) into n from public.push_assinaturas;
  if n <> 0 then raise exception 'FALHOU: aparelho recusado não saiu'; end if;

  -- Quem está logado não pode chamar as funções do servidor.
  perform set_config('request.jwt.claims', json_build_object('sub', uD, 'role', 'authenticated')::text, true);
  set local role authenticated;
  begin perform public.avisos_pendentes(); ok := false; exception when others then ok := true; end;
  if not ok then raise exception 'FALHOU: cliente chamou avisos_pendentes'; end if;
  begin perform public.gerar_notificacoes_todas(); ok := false; exception when others then ok := true; end;
  if not ok then raise exception 'FALHOU: cliente chamou gerar_notificacoes_todas'; end if;
  begin perform public._gerar_notificacoes_empresa(eB); ok := false; exception when others then ok := true; end;
  if not ok then raise exception 'FALHOU: cliente chamou a função interna'; end if;
  begin perform 1 from public.push_assinaturas; ok := false; exception when others then ok := true; end;
  if not ok then raise exception 'FALHOU: cliente lê a tabela de aparelhos direto'; end if;
  -- A função pública continua funcionando e continua negando outra empresa.
  perform public.gerar_notificacoes(eA);
  begin perform public.gerar_notificacoes(eB); ok := false; exception when others then ok := true; end;
  if not ok then raise exception 'FALHOU: gerar_notificacoes entrou em outra empresa'; end if;
  reset role;
  set local role anon;
  begin perform public.registrar_push(ep1, k, 'authsecret12345'); ok := false; exception when others then ok := true; end;
  if not ok then raise exception 'FALHOU: visitante registrou aparelho'; end if;
  reset role;
end $$;
rollback;
select 'Success' as resultado;
