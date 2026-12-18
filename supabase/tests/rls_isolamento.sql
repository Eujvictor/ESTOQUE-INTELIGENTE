-- =============================================================================
-- Teste de isolamento multiempresa (RLS) — Fase 3
-- Como usar: cole no "SQL Editor" do Supabase e execute. Tudo é desfeito no
-- final (rollback): nenhum dado de teste permanece.
-- Resultado esperado: mensagens "OK ..." e, no fim, "TODOS OS TESTES PASSARAM".
-- Qualquer falha interrompe com "FALHOU: ...".
-- =============================================================================
begin;

do $$
declare
  uA uuid := gen_random_uuid();   -- dono da empresa A
  uB uuid := gen_random_uuid();   -- dono da empresa B
  uC uuid := gen_random_uuid();   -- funcionário da empresa A
  eA uuid; eB uuid; catA uuid; prodA uuid; notifA uuid;
  n int;
  ok boolean;
begin
  -- Usuários de teste (o gatilho cria os perfis automaticamente).
  insert into auth.users (id, email) values
    (uA, 'a-' || uA || '@teste.local'),
    (uB, 'b-' || uB || '@teste.local'),
    (uC, 'c-' || uC || '@teste.local');

  -- ===== A cria a empresa A =====
  perform set_config('request.jwt.claims', json_build_object('sub', uA, 'role', 'authenticated')::text, true);
  set local role authenticated;
  eA := public.criar_empresa('Mercado A');
  insert into public.categorias (empresa_id, nome) values (eA, 'Bebidas') returning id into catA;
  insert into public.produtos (empresa_id, nome, categoria_id, codigo_barras)
    values (eA, 'Refrigerante 2L', catA, '7891000100103') returning id into prodA;
  select count(*) into n from public.unidades_medida where empresa_id = eA;
  if n <> 8 then raise exception 'FALHOU: unidades padrão não criadas (%)', n; end if;
  raise notice 'OK  A cria empresa, categoria e produto';
  reset role;

  insert into public.notificacoes (empresa_id, usuario_id, tipo, titulo)
    values (eA, uA, 'teste', 'Aviso') returning id into notifA;

  -- ===== B cria a empresa B =====
  perform set_config('request.jwt.claims', json_build_object('sub', uB, 'role', 'authenticated')::text, true);
  set local role authenticated;
  eB := public.criar_empresa('Padaria B');

  -- Leitura isolada
  select count(*) into n from public.produtos;
  if n <> 0 then raise exception 'FALHOU: B enxerga % produto(s) de A', n; end if;
  select count(*) into n from public.empresas;
  if n <> 1 then raise exception 'FALHOU: B enxerga % empresas', n; end if;
  select count(*) into n from public.categorias;
  if n <> 0 then raise exception 'FALHOU: B enxerga categorias de A'; end if;
  select count(*) into n from public.membros_empresa;
  if n <> 1 then raise exception 'FALHOU: B enxerga membros de A'; end if;
  select count(*) into n from public.historico_auditoria where empresa_id = eA;
  if n <> 0 then raise exception 'FALHOU: B enxerga auditoria de A'; end if;
  select count(*) into n from public.perfis where id = uA;
  if n <> 0 then raise exception 'FALHOU: B enxerga o perfil do dono de A'; end if;
  raise notice 'OK  B não enxerga nenhum dado de A';

  -- Escrita cruzada bloqueada
  update public.produtos set nome = 'HACK' where id = prodA;
  get diagnostics n = row_count;
  if n <> 0 then raise exception 'FALHOU: B alterou produto de A'; end if;
  delete from public.produtos where id = prodA;
  get diagnostics n = row_count;
  if n <> 0 then raise exception 'FALHOU: B excluiu produto de A'; end if;

  ok := false;
  begin
    insert into public.produtos (empresa_id, nome) values (eA, 'Intruso');
  exception when others then ok := true; end;
  if not ok then raise exception 'FALHOU: B inseriu produto na empresa A'; end if;

  ok := false;  -- chave estrangeira composta: categoria de A em produto de B
  begin
    insert into public.produtos (empresa_id, nome, categoria_id) values (eB, 'Misto', catA);
  exception when foreign_key_violation then ok := true; end;
  if not ok then raise exception 'FALHOU: produto de B aceitou categoria de A'; end if;

  ok := false;  -- escalonamento de privilégio: virar membro de A
  begin
    insert into public.membros_empresa (empresa_id, usuario_id, papel) values (eA, uB, 'dono');
  exception when others then ok := true; end;
  if not ok then raise exception 'FALHOU: B se adicionou como dono de A'; end if;

  ok := false;  -- virar dono da própria empresa por UPDATE não é permitido
  begin
    update public.membros_empresa set papel = 'dono' where usuario_id = uB;
  exception when others then ok := true; end;
  if not ok then raise exception 'FALHOU: cliente alterou membros_empresa'; end if;

  update public.empresas set nome = 'Hack' where id = eA;
  get diagnostics n = row_count;
  if n <> 0 then raise exception 'FALHOU: B renomeou a empresa A'; end if;
  raise notice 'OK  B não consegue alterar nem inserir dados de A';
  reset role;

  -- ===== C: funcionário de A =====
  insert into public.membros_empresa (empresa_id, usuario_id, papel) values (eA, uC, 'funcionario');
  perform set_config('request.jwt.claims', json_build_object('sub', uC, 'role', 'authenticated')::text, true);
  set local role authenticated;

  select count(*) into n from public.produtos where empresa_id = eA;
  if n <> 1 then raise exception 'FALHOU: funcionário não vê produtos da empresa'; end if;
  insert into public.produtos (empresa_id, nome) values (eA, 'Cadastrado por funcionário');

  update public.produtos set nome = 'x' where id = prodA;
  get diagnostics n = row_count;
  if n <> 0 then raise exception 'FALHOU: funcionário editou produto'; end if;

  ok := false;
  begin
    insert into public.categorias (empresa_id, nome) values (eA, 'Nova');
  exception when others then ok := true; end;
  if not ok then raise exception 'FALHOU: funcionário criou categoria'; end if;

  ok := false;  -- estoque é só leitura para o cliente
  begin
    insert into public.lotes (empresa_id, produto_id, numero_lote, quantidade_recebida, quantidade_disponivel)
      values (eA, prodA, 'L1', 10, 10);
  exception when insufficient_privilege then ok := true; end;
  if not ok then raise exception 'FALHOU: cliente inseriu lote diretamente'; end if;

  select count(*) into n from public.historico_auditoria;
  if n <> 0 then raise exception 'FALHOU: funcionário lê auditoria'; end if;

  update public.empresas set nome = 'Hack' where id = eA;
  get diagnostics n = row_count;
  if n <> 0 then raise exception 'FALHOU: funcionário renomeou a empresa'; end if;
  raise notice 'OK  funcionário: lê, cadastra produto, não edita, não mexe no estoque';
  reset role;

  -- ===== A (dono) =====
  perform set_config('request.jwt.claims', json_build_object('sub', uA, 'role', 'authenticated')::text, true);
  set local role authenticated;
  update public.produtos set nome = 'Refrigerante 2L (editado)' where id = prodA;
  get diagnostics n = row_count;
  if n <> 1 then raise exception 'FALHOU: dono não consegue editar produto'; end if;
  select count(*) into n from public.historico_auditoria where empresa_id = eA and tabela = 'produtos';
  if n < 3 then raise exception 'FALHOU: auditoria de produtos incompleta (%)', n; end if;
  ok := false;  -- duplicidade de código de barras na mesma empresa
  begin
    insert into public.produtos (empresa_id, nome, codigo_barras) values (eA, 'Duplicado', '7891000100103');
  exception when unique_violation then ok := true; end;
  if not ok then raise exception 'FALHOU: código de barras duplicado aceito'; end if;
  ok := false;  -- notificação: só pode marcar como lida
  begin
    update public.notificacoes set titulo = 'alterado' where id = notifA;
  exception when insufficient_privilege then ok := true; end;
  if not ok then raise exception 'FALHOU: cliente alterou texto da notificação'; end if;
  update public.notificacoes set lida_em = now() where id = notifA;
  get diagnostics n = row_count;
  if n <> 1 then raise exception 'FALHOU: não marcou notificação como lida'; end if;
  raise notice 'OK  dono: edita, auditoria registrada, duplicidade bloqueada, notificação marcada';
  reset role;

  -- ===== visitante sem login =====
  set local role anon;
  ok := false;
  begin
    perform 1 from public.produtos limit 1;
  exception when insufficient_privilege then ok := true; end;
  if not ok then raise exception 'FALHOU: visitante anônimo acessou produtos'; end if;
  raise notice 'OK  visitante sem login não acessa nada';
  reset role;

  raise notice 'TODOS OS TESTES PASSARAM';
end $$;

rollback;
