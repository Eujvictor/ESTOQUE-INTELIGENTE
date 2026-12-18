-- =============================================================================
-- 0007 — Funções de servidor: perfil automático e criação de empresa
-- =============================================================================

-- Cria o perfil assim que um usuário se cadastra no Supabase Auth.
create function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.perfis (id, nome)
  values (
    new.id,
    left(coalesce(
      nullif(btrim(new.raw_user_meta_data ->> 'nome'), ''),
      nullif(split_part(coalesce(new.email, ''), '@', 1), ''),
      'Usuário'
    ), 120)
  );
  return new;
end $$;

create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

revoke all on function public.handle_new_user() from public, anon, authenticated;

-- Cria a empresa do usuário logado: empresa + papel "dono" + configurações +
-- unidades de medida padrão, tudo numa única transação.
create function public.criar_empresa(p_nome text, p_documento text default null)
returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := (select auth.uid());
  v_empresa uuid;
begin
  if v_user is null then
    raise exception 'Usuário não autenticado.' using errcode = '28000';
  end if;
  if p_nome is null or char_length(btrim(p_nome)) not between 2 and 120 then
    raise exception 'O nome da empresa deve ter entre 2 e 120 caracteres.' using errcode = '22023';
  end if;
  if (select count(*) from public.membros_empresa
      where usuario_id = v_user and papel = 'dono') >= 5 then
    raise exception 'Limite de empresas por usuário atingido.' using errcode = '54000';
  end if;

  insert into public.empresas (nome, documento)
  values (btrim(p_nome), nullif(btrim(coalesce(p_documento, '')), ''))
  returning id into v_empresa;

  insert into public.membros_empresa (empresa_id, usuario_id, papel)
  values (v_empresa, v_user, 'dono');

  insert into public.configuracoes (empresa_id) values (v_empresa);

  insert into public.unidades_medida (empresa_id, sigla, nome) values
    (v_empresa, 'UN', 'Unidade'),
    (v_empresa, 'KG', 'Quilograma'),
    (v_empresa, 'G', 'Grama'),
    (v_empresa, 'L', 'Litro'),
    (v_empresa, 'ML', 'Mililitro'),
    (v_empresa, 'CX', 'Caixa'),
    (v_empresa, 'PCT', 'Pacote'),
    (v_empresa, 'FD', 'Fardo');

  return v_empresa;
end $$;

revoke all on function public.criar_empresa(text, text) from public, anon;
grant execute on function public.criar_empresa(text, text) to authenticated;
