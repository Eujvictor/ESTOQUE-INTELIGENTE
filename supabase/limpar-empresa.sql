-- =============================================================================
-- APAGAR TODOS OS DADOS DA SUA EMPRESA (definitivo, não tem como desfazer)
-- Apaga a(s) empresa(s) em que o e-mail abaixo é DONO, com tudo dentro: produtos, categorias,
-- fornecedores, lotes, entradas, saídas, movimentações, perdas, tarefas, notificações,
-- localizações, convites, equipe, o Visor e o histórico de auditoria dessa empresa.
-- MANTÉM: o seu login (e-mail e senha) e a sua conta. Outras empresas não são tocadas.
-- No próximo acesso o sistema pede para criar a empresa de novo.
-- Antes de rodar, troque SEU-EMAIL pelo e-mail do seu login.
-- Roda tudo ou nada: se algo falhar, nada é apagado.
-- =============================================================================
do $$
declare
  v_email text := 'SEU-EMAIL';
  v_user uuid;
  v_emp uuid[];
  v_nomes text;
  v_n bigint;
begin
  select id into v_user from auth.users where lower(email) = lower(v_email);
  if v_user is null then
    raise exception 'Nenhum login com o e-mail %. Confira se digitou igual ao do login.', v_email;
  end if;

  select array_agg(m.empresa_id), string_agg(e.nome, ', ')
    into v_emp, v_nomes
    from public.membros_empresa m
    join public.empresas e on e.id = m.empresa_id
   where m.usuario_id = v_user and m.papel = 'dono';
  if v_emp is null then
    raise exception 'Este e-mail não é dono de nenhuma empresa. Nada foi apagado.';
  end if;

  raise notice 'Empresa(s) que serão apagadas: %', v_nomes;
  select count(*) into v_n from public.produtos where empresa_id = any (v_emp);
  raise notice '  produtos: %', v_n;
  select count(*) into v_n from public.lotes where empresa_id = any (v_emp);
  raise notice '  lotes: %', v_n;
  select count(*) into v_n from public.movimentacoes where empresa_id = any (v_emp);
  raise notice '  movimentações: %', v_n;
  select count(*) into v_n from public.visor_itens where empresa_id = any (v_emp);
  raise notice '  itens do Visor: %', v_n;

  delete from public.empresas where id = any (v_emp);
  -- Apagar a empresa também gera registros de "exclusão" no histórico; eles saem junto.
  delete from public.historico_auditoria where empresa_id = any (v_emp);

  raise notice 'PRONTO: empresa(s) apagada(s). Seu login foi mantido.';
end $$;
