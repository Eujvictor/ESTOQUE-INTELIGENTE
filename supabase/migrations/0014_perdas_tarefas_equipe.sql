-- =============================================================================
-- 0014 — Perdas, tarefas, equipe (convites) e notificações
-- Pode ser executada mais de uma vez sem erro.
-- Regra de ouro: o cliente (navegador) só LÊ estas tabelas. Toda alteração passa
-- por funções que conferem login, empresa e papel antes de gravar.
-- =============================================================================

-- ---- Aviso interno (não é chamável pelo cliente) ----------------------------
create or replace function public.notificar_interno(
  p_empresa uuid, p_usuario uuid, p_tipo text, p_titulo text, p_mensagem text,
  p_ref_tipo text, p_ref_id uuid, p_chave text
) returns void
language sql security definer set search_path = '' as $$
  insert into public.notificacoes (empresa_id, usuario_id, tipo, titulo, mensagem, referencia_tipo, referencia_id, chave_dedup)
  select p_empresa, p_usuario, p_tipo, left(p_titulo, 160), left(p_mensagem, 500), p_ref_tipo, p_ref_id, p_chave
   where exists (select 1 from public.membros_empresa m
                  where m.empresa_id = p_empresa and m.usuario_id = p_usuario and m.ativo)
  on conflict (usuario_id, chave_dedup) where chave_dedup is not null do nothing;
$$;
revoke all on function public.notificar_interno(uuid, uuid, text, text, text, text, uuid, text) from public, anon, authenticated;

-- =============================================================================
-- PERDAS
-- =============================================================================
create or replace function public.registrar_perda(
  p_empresa uuid,
  p_lote uuid,
  p_quantidade numeric,
  p_motivo public.motivo_perda,
  p_valor numeric default null,
  p_observacoes text default null,
  p_foto_path text default null,
  p_chave text default null
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := (select auth.uid());
  v_lote public.lotes%rowtype;
  v_obs text := nullif(btrim(coalesce(p_observacoes, '')), '');
  v_preco numeric;
  v_valor numeric(14,2);
  v_mov uuid;
  v_perda uuid;
  v_rotulo text;
begin
  if v_user is null then
    raise exception 'Usuário não autenticado.' using errcode = '28000';
  end if;
  if p_empresa is null or p_empresa not in (select public.empresas_do_usuario()) then
    raise exception 'Acesso negado.' using errcode = '42501';
  end if;
  if p_chave is not null then
    select id into v_perda from public.perdas where empresa_id = p_empresa and chave_idempotencia = p_chave;
    if found then return jsonb_build_object('repetido', true, 'perda_id', v_perda); end if;
  end if;

  if p_quantidade is null or p_quantidade <= 0 or p_quantidade > 99999999 then
    raise exception 'A quantidade deve ser maior que zero.' using errcode = '22023';
  end if;
  if p_motivo is null then
    raise exception 'Escolha o motivo da perda.' using errcode = '22023';
  end if;
  if v_obs is not null and char_length(v_obs) > 1000 then
    raise exception 'A observação pode ter no máximo 1000 caracteres.' using errcode = '22023';
  end if;
  if p_motivo = 'outros' and v_obs is null then
    raise exception 'Descreva o que aconteceu no campo de observações.' using errcode = '22023';
  end if;
  if p_foto_path is not null and (p_foto_path not like p_empresa::text || '/%' or p_foto_path like '%..%') then
    raise exception 'Foto inválida.' using errcode = '22023';
  end if;

  select * into v_lote from public.lotes where id = p_lote and empresa_id = p_empresa for update;
  if not found then
    raise exception 'Lote não encontrado.' using errcode = '23503';
  end if;
  if p_quantidade > v_lote.quantidade_disponivel then
    raise exception 'Saldo insuficiente no lote. Disponível: %.', trim_scale(v_lote.quantidade_disponivel)
      using errcode = '22023';
  end if;

  -- Valor: o informado, ou (preço de compra do lote x quantidade) quando houver.
  if p_valor is not null then
    if p_valor < 0 or p_valor > 999999999 then
      raise exception 'O valor estimado é inválido.' using errcode = '22023';
    end if;
    v_valor := round(p_valor, 2);
  else
    select ie.preco_compra into v_preco from public.itens_entrada ie
     where ie.empresa_id = p_empresa and ie.lote_id = p_lote and ie.preco_compra is not null
     limit 1;
    if v_preco is not null and v_preco * p_quantidade < 999999999 then
      v_valor := round(v_preco * p_quantidade, 2);
    end if;
  end if;

  v_rotulo := case p_motivo
    when 'vencido' then 'Vencido' when 'danificado' then 'Danificado'
    when 'embalagem_violada' then 'Embalagem violada' when 'armazenamento' then 'Problema de armazenamento'
    when 'temperatura' then 'Temperatura inadequada' when 'furto' then 'Furto ou desaparecimento'
    else 'Outros' end;

  begin
    update public.lotes
       set quantidade_disponivel = quantidade_disponivel - p_quantidade,
           status = case when quantidade_disponivel - p_quantidade = 0 then 'esgotado' else status end
     where id = v_lote.id;

    insert into public.movimentacoes (empresa_id, tipo, produto_id, lote_id, quantidade, localizacao_origem_id, usuario_id, observacao)
    values (p_empresa, 'perda', v_lote.produto_id, v_lote.id, p_quantidade, v_lote.localizacao_id, v_user, 'Perda: ' || v_rotulo)
    returning id into v_mov;

    insert into public.perdas (empresa_id, produto_id, lote_id, quantidade, motivo, valor_estimado, observacoes,
                               foto_path, usuario_id, movimentacao_id, chave_idempotencia)
    values (p_empresa, v_lote.produto_id, v_lote.id, p_quantidade, p_motivo, v_valor, v_obs,
            p_foto_path, v_user, v_mov, p_chave)
    returning id into v_perda;
  exception when unique_violation then
    return jsonb_build_object('repetido', true);
  end;

  return jsonb_build_object('repetido', false, 'perda_id', v_perda, 'valor_estimado', v_valor);
end $$;

create or replace function public.listar_perdas(
  p_empresa uuid,
  p_motivo public.motivo_perda default null,
  p_de date default null,
  p_ate date default null,
  p_limite integer default 25,
  p_offset integer default 0
) returns jsonb
language plpgsql stable set search_path = '' as $$
begin
  if p_empresa is null or p_empresa not in (select public.empresas_do_usuario()) then
    raise exception 'Acesso negado.' using errcode = '42501';
  end if;
  return (
    with f as (
      select pd.* from public.perdas pd
       where pd.empresa_id = p_empresa
         and (p_motivo is null or pd.motivo = p_motivo)
         and (p_de is null or (pd.ocorreu_em at time zone 'America/Sao_Paulo')::date >= p_de)
         and (p_ate is null or (pd.ocorreu_em at time zone 'America/Sao_Paulo')::date <= p_ate)
    )
    select jsonb_build_object(
      'total', (select count(*) from f),
      'valor_total', coalesce((select sum(valor_estimado) from f), 0),
      'itens', coalesce((
        select jsonb_agg(to_jsonb(x) order by x.ocorreu_em desc, x.id)
          from (
            select f.id, p.nome as produto_nome, l.numero_lote, f.quantidade, f.motivo, f.valor_estimado,
                   f.observacoes, f.foto_path, pf.nome as usuario, f.ocorreu_em
              from f
              join public.produtos p on p.id = f.produto_id and p.empresa_id = f.empresa_id
              join public.lotes l on l.id = f.lote_id and l.empresa_id = f.empresa_id
              left join public.perfis pf on pf.id = f.usuario_id
             order by f.ocorreu_em desc, f.id
             limit least(greatest(coalesce(p_limite, 25), 1), 100) offset greatest(coalesce(p_offset, 0), 0)
          ) x
      ), '[]'::jsonb)
    )
  );
end $$;

-- =============================================================================
-- EQUIPE: convites e papéis
-- =============================================================================
create table if not exists public.convites (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null references public.empresas (id) on delete cascade,
  email text not null check (char_length(email) between 5 and 254 and email = lower(btrim(email))),
  papel public.papel_membro not null check (papel in ('gerente', 'funcionario')),
  criado_por uuid references auth.users (id) on delete set null,
  criado_em timestamptz not null default now()
);
create unique index if not exists convites_email_uq on public.convites (empresa_id, email);
alter table public.convites enable row level security;
revoke all on public.convites from anon, authenticated;
grant select on public.convites to authenticated;
drop policy if exists convites_select on public.convites;
create policy convites_select on public.convites for select to authenticated
  using (public.tem_papel(empresa_id, array['dono', 'gerente']::public.papel_membro[]));
drop trigger if exists convites_auditoria on public.convites;
create trigger convites_auditoria after insert or update or delete on public.convites
  for each row execute function public.registrar_auditoria();

-- Quem se cadastra com um e-mail convidado entra direto na equipe.
-- ATENÇÃO: isto só é seguro com "Confirm email" LIGADO no Supabase (Fase 12).
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_email text := lower(btrim(coalesce(new.email, '')));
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
  if v_email <> '' then
    insert into public.membros_empresa (empresa_id, usuario_id, papel)
    select c.empresa_id, new.id, c.papel from public.convites c where c.email = v_email
    on conflict (empresa_id, usuario_id) do nothing;
    delete from public.convites where email = v_email;
  end if;
  return new;
end $$;

create or replace function public.listar_equipe(p_empresa uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_gestor boolean;
begin
  if p_empresa is null or p_empresa not in (select public.empresas_do_usuario()) then
    raise exception 'Acesso negado.' using errcode = '42501';
  end if;
  v_gestor := public.tem_papel(p_empresa, array['dono', 'gerente']::public.papel_membro[]);
  return jsonb_build_object(
    'membros', coalesce((
      select jsonb_agg(jsonb_build_object(
               'usuario_id', m.usuario_id, 'nome', pf.nome,
               'email', case when v_gestor then u.email::text end,
               'papel', m.papel, 'ativo', m.ativo) order by m.ativo desc, pf.nome, m.usuario_id)
        from public.membros_empresa m
        join public.perfis pf on pf.id = m.usuario_id
        left join auth.users u on u.id = m.usuario_id
       where m.empresa_id = p_empresa and (m.ativo or v_gestor)
    ), '[]'::jsonb),
    'convites', case when v_gestor then coalesce((
      select jsonb_agg(jsonb_build_object('id', c.id, 'email', c.email, 'papel', c.papel, 'criado_em', c.criado_em)
                       order by c.criado_em desc)
        from public.convites c where c.empresa_id = p_empresa
    ), '[]'::jsonb) else '[]'::jsonb end
  );
end $$;

create or replace function public.convidar_membro(p_empresa uuid, p_email text, p_papel public.papel_membro)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := (select auth.uid());
  v_email text := lower(btrim(coalesce(p_email, '')));
  v_dono boolean;
  v_alvo uuid;
begin
  if v_user is null then
    raise exception 'Usuário não autenticado.' using errcode = '28000';
  end if;
  if p_empresa is null or not public.tem_papel(p_empresa, array['dono', 'gerente']::public.papel_membro[]) then
    raise exception 'Somente dono ou gerente pode convidar pessoas.' using errcode = '42501';
  end if;
  v_dono := public.tem_papel(p_empresa, array['dono']::public.papel_membro[]);
  if p_papel is null or p_papel not in ('gerente', 'funcionario') then
    raise exception 'Escolha o papel: gerente ou funcionário.' using errcode = '22023';
  end if;
  if p_papel = 'gerente' and not v_dono then
    raise exception 'Somente o dono pode adicionar gerentes.' using errcode = '42501';
  end if;
  if v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' or char_length(v_email) > 254 then
    raise exception 'Informe um e-mail válido.' using errcode = '22023';
  end if;

  select id into v_alvo from auth.users where lower(email) = v_email;
  if found then
    if exists (select 1 from public.membros_empresa where empresa_id = p_empresa and usuario_id = v_alvo and ativo) then
      raise exception 'Esta pessoa já faz parte da equipe.' using errcode = '22023';
    end if;
    insert into public.membros_empresa (empresa_id, usuario_id, papel) values (p_empresa, v_alvo, p_papel)
    on conflict (empresa_id, usuario_id) do update set ativo = true, papel = excluded.papel
      where public.membros_empresa.papel <> 'dono';
    return jsonb_build_object('adicionado', true);
  end if;

  insert into public.convites (empresa_id, email, papel, criado_por) values (p_empresa, v_email, p_papel, v_user)
  on conflict (empresa_id, email) do update set papel = excluded.papel;
  return jsonb_build_object('adicionado', false);
end $$;

create or replace function public.cancelar_convite(p_empresa uuid, p_convite uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if p_empresa is null or not public.tem_papel(p_empresa, array['dono', 'gerente']::public.papel_membro[]) then
    raise exception 'Somente dono ou gerente pode cancelar convites.' using errcode = '42501';
  end if;
  delete from public.convites where id = p_convite and empresa_id = p_empresa;
end $$;

-- Só o dono muda papéis ou desativa pessoas. O dono nunca é alterado por aqui.
create or replace function public.alterar_membro(
  p_empresa uuid, p_usuario uuid, p_papel public.papel_membro, p_ativo boolean
) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := (select auth.uid());
  v_alvo public.membros_empresa%rowtype;
begin
  if v_user is null then
    raise exception 'Usuário não autenticado.' using errcode = '28000';
  end if;
  if p_empresa is null or not public.tem_papel(p_empresa, array['dono']::public.papel_membro[]) then
    raise exception 'Somente o dono pode alterar a equipe.' using errcode = '42501';
  end if;
  if p_usuario = v_user then
    raise exception 'Você não pode alterar o seu próprio acesso.' using errcode = '22023';
  end if;
  if p_papel is null or p_papel not in ('gerente', 'funcionario') or p_ativo is null then
    raise exception 'Dados inválidos.' using errcode = '22023';
  end if;
  select * into v_alvo from public.membros_empresa where empresa_id = p_empresa and usuario_id = p_usuario for update;
  if not found then
    raise exception 'Pessoa não encontrada na equipe.' using errcode = '23503';
  end if;
  if v_alvo.papel = 'dono' then
    raise exception 'O dono não pode ser alterado.' using errcode = '22023';
  end if;
  update public.membros_empresa set papel = p_papel, ativo = p_ativo where id = v_alvo.id;
end $$;

-- =============================================================================
-- TAREFAS: o cliente só lê; escrita pelas funções abaixo
-- =============================================================================
revoke insert, update, delete on public.tarefas from authenticated;

create or replace function public.salvar_tarefa(
  p_empresa uuid,
  p_tarefa uuid,
  p_titulo text,
  p_descricao text,
  p_responsavel uuid,
  p_prioridade public.prioridade,
  p_prazo timestamptz
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := (select auth.uid());
  v_titulo text := btrim(coalesce(p_titulo, ''));
  v_desc text := nullif(btrim(coalesce(p_descricao, '')), '');
  v_t public.tarefas%rowtype;
  v_id uuid;
  v_campos text[] := '{}';
begin
  if v_user is null then
    raise exception 'Usuário não autenticado.' using errcode = '28000';
  end if;
  if p_empresa is null or not public.tem_papel(p_empresa, array['dono', 'gerente']::public.papel_membro[]) then
    raise exception 'Somente dono ou gerente pode criar e editar tarefas.' using errcode = '42501';
  end if;
  if char_length(v_titulo) not between 1 and 160 then
    raise exception 'O título deve ter de 1 a 160 caracteres.' using errcode = '22023';
  end if;
  if v_desc is not null and char_length(v_desc) > 2000 then
    raise exception 'A descrição pode ter no máximo 2000 caracteres.' using errcode = '22023';
  end if;
  if p_prioridade is null then
    raise exception 'Escolha a prioridade.' using errcode = '22023';
  end if;
  if p_responsavel is not null and not exists (
       select 1 from public.membros_empresa m where m.empresa_id = p_empresa and m.usuario_id = p_responsavel and m.ativo) then
    raise exception 'O responsável precisa fazer parte da equipe.' using errcode = '22023';
  end if;

  if p_tarefa is null then
    insert into public.tarefas (empresa_id, titulo, descricao, responsavel_id, prioridade, prazo, criado_por, atualizado_por)
    values (p_empresa, v_titulo, v_desc, p_responsavel, p_prioridade, p_prazo, v_user, v_user)
    returning id into v_id;
    insert into public.tarefas_historico (empresa_id, tarefa_id, usuario_id, acao, detalhes)
    values (p_empresa, v_id, v_user, 'criada', jsonb_build_object('responsavel', p_responsavel));
    if p_responsavel is not null and p_responsavel <> v_user then
      perform public.notificar_interno(p_empresa, p_responsavel, 'tarefa', 'Nova tarefa: ' || v_titulo, v_desc,
                                       'tarefa', v_id, 'tarefa-atrib:' || v_id || ':' || p_responsavel);
    end if;
    return v_id;
  end if;

  select * into v_t from public.tarefas where id = p_tarefa and empresa_id = p_empresa for update;
  if not found then
    raise exception 'Tarefa não encontrada.' using errcode = '23503';
  end if;
  if v_t.status in ('concluida', 'cancelada') then
    raise exception 'Reabra a tarefa antes de editá-la.' using errcode = '22023';
  end if;
  if v_t.titulo is distinct from v_titulo then v_campos := array_append(v_campos, 'título'::text); end if;
  if v_t.descricao is distinct from v_desc then v_campos := array_append(v_campos, 'descrição'::text); end if;
  if v_t.responsavel_id is distinct from p_responsavel then v_campos := array_append(v_campos, 'responsável'::text); end if;
  if v_t.prioridade is distinct from p_prioridade then v_campos := array_append(v_campos, 'prioridade'::text); end if;
  if v_t.prazo is distinct from p_prazo then v_campos := array_append(v_campos, 'prazo'::text); end if;

  update public.tarefas
     set titulo = v_titulo, descricao = v_desc, responsavel_id = p_responsavel,
         prioridade = p_prioridade, prazo = p_prazo, atualizado_por = v_user
   where id = v_t.id;
  if cardinality(v_campos) > 0 then
    insert into public.tarefas_historico (empresa_id, tarefa_id, usuario_id, acao, detalhes)
    values (p_empresa, v_t.id, v_user, 'editada', jsonb_build_object('campos', to_jsonb(v_campos)));
  end if;
  if p_responsavel is not null and p_responsavel is distinct from v_t.responsavel_id and p_responsavel <> v_user then
    perform public.notificar_interno(p_empresa, p_responsavel, 'tarefa', 'Nova tarefa: ' || v_titulo, v_desc,
                                     'tarefa', v_t.id, 'tarefa-atrib:' || v_t.id || ':' || p_responsavel);
  end if;
  return v_t.id;
end $$;

create or replace function public.mudar_status_tarefa(p_empresa uuid, p_tarefa uuid, p_status public.status_tarefa)
returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := (select auth.uid());
  v_t public.tarefas%rowtype;
  v_gestor boolean;
begin
  if v_user is null then
    raise exception 'Usuário não autenticado.' using errcode = '28000';
  end if;
  if p_empresa is null or p_empresa not in (select public.empresas_do_usuario()) then
    raise exception 'Acesso negado.' using errcode = '42501';
  end if;
  if p_status is null then
    raise exception 'Escolha o novo status.' using errcode = '22023';
  end if;
  v_gestor := public.tem_papel(p_empresa, array['dono', 'gerente']::public.papel_membro[]);

  select * into v_t from public.tarefas where id = p_tarefa and empresa_id = p_empresa for update;
  if not found then
    raise exception 'Tarefa não encontrada.' using errcode = '23503';
  end if;
  if v_t.status = p_status then
    raise exception 'A tarefa já está neste status.' using errcode = '22023';
  end if;
  if not v_gestor then
    if v_t.responsavel_id is distinct from v_user then
      raise exception 'Somente o responsável ou um gerente pode alterar esta tarefa.' using errcode = '42501';
    end if;
    if v_t.status in ('concluida', 'cancelada') or p_status = 'cancelada' then
      raise exception 'Peça a um gerente para cancelar ou reabrir tarefas.' using errcode = '42501';
    end if;
  end if;

  update public.tarefas
     set status = p_status, atualizado_por = v_user,
         concluido_por = case when p_status = 'concluida' then v_user end,
         concluido_em = case when p_status = 'concluida' then now() end
   where id = v_t.id;
  insert into public.tarefas_historico (empresa_id, tarefa_id, usuario_id, acao, detalhes)
  values (p_empresa, v_t.id, v_user, 'status', jsonb_build_object('de', v_t.status, 'para', p_status));

  if p_status = 'concluida' and v_t.criado_por is not null and v_t.criado_por <> v_user then
    perform public.notificar_interno(p_empresa, v_t.criado_por, 'tarefa', 'Tarefa concluída: ' || v_t.titulo, null,
                                     'tarefa', v_t.id, 'tarefa-concluida:' || v_t.id);
  end if;
end $$;

-- =============================================================================
-- NOTIFICAÇÕES: geradas a partir do estoque, sem repetir (chave_dedup)
--   vencido ..... uma vez por lote
--   a vencer .... uma vez por lote em cada faixa de alerta (7/15/30/60 dias...)
--   estoque ..... no máximo uma vez por semana por produto (e por situação)
--   tarefa atrasada .. uma vez por tarefa
-- Quem recebe: dono e gerentes (tarefas atrasadas: o responsável).
-- =============================================================================
create or replace function public.gerar_notificacoes(p_empresa uuid) returns integer
language plpgsql security definer set search_path = '' as $$
declare
  v_hoje date := (now() at time zone 'America/Sao_Paulo')::date;
  v_dias integer[];
  v_max integer;
  v_semana text := to_char((now() at time zone 'America/Sao_Paulo')::date, 'IYYY-IW');
  v_n integer := 0;
  v_c integer;
begin
  if (select auth.uid()) is null then
    raise exception 'Usuário não autenticado.' using errcode = '28000';
  end if;
  if p_empresa is null or p_empresa not in (select public.empresas_do_usuario()) then
    raise exception 'Acesso negado.' using errcode = '42501';
  end if;

  select c.alerta_validade_dias into v_dias from public.configuracoes c where c.empresa_id = p_empresa;
  v_dias := coalesce(v_dias, '{7,15,30,60}');
  select max(d) into v_max from unnest(v_dias) d;

  -- Lotes vencidos com saldo
  insert into public.notificacoes (empresa_id, usuario_id, tipo, titulo, mensagem, referencia_tipo, referencia_id, chave_dedup)
  select p_empresa, m.usuario_id, 'validade', left('Lote vencido: ' || p.nome, 160),
         format('Lote %s, %s unidade(s), venceu em %s. Retire da venda e registre como perda.',
                l.numero_lote, trim_scale(l.quantidade_disponivel), to_char(l.data_validade, 'DD/MM/YYYY')),
         'lote', l.id, 'vencido:' || l.id
    from public.lotes l
    join public.produtos p on p.id = l.produto_id and p.empresa_id = l.empresa_id
    join public.membros_empresa m on m.empresa_id = l.empresa_id and m.ativo and m.papel in ('dono', 'gerente')
   where l.empresa_id = p_empresa and l.quantidade_disponivel > 0 and l.data_validade < v_hoje
  on conflict (usuario_id, chave_dedup) where chave_dedup is not null do nothing;
  get diagnostics v_c = row_count; v_n := v_n + v_c;

  -- Lotes a vencer (dentro do maior prazo de alerta)
  insert into public.notificacoes (empresa_id, usuario_id, tipo, titulo, mensagem, referencia_tipo, referencia_id, chave_dedup)
  select p_empresa, m.usuario_id, 'validade',
         left(case when x.dias = 0 then 'Vence hoje: ' else format('Vence em %s dia(s): ', x.dias) end || p.nome, 160),
         format('Lote %s, %s unidade(s), vence em %s. Dê saída primeiro a este lote.',
                x.numero_lote, trim_scale(x.quantidade_disponivel), to_char(x.data_validade, 'DD/MM/YYYY')),
         'lote', x.id, 'venc:' || x.id || ':' || x.faixa
    from (
      select l.id, l.empresa_id, l.produto_id, l.numero_lote, l.quantidade_disponivel, l.data_validade,
             (l.data_validade - v_hoje) as dias,
             (select min(d) from unnest(v_dias) d where d >= l.data_validade - v_hoje) as faixa
        from public.lotes l
       where l.empresa_id = p_empresa and l.quantidade_disponivel > 0
         and l.data_validade >= v_hoje and l.data_validade - v_hoje <= v_max
    ) x
    join public.produtos p on p.id = x.produto_id and p.empresa_id = x.empresa_id
    join public.membros_empresa m on m.empresa_id = x.empresa_id and m.ativo and m.papel in ('dono', 'gerente')
  on conflict (usuario_id, chave_dedup) where chave_dedup is not null do nothing;
  get diagnostics v_c = row_count; v_n := v_n + v_c;

  -- Estoque zerado ou no mínimo (saldo = lotes dentro da validade)
  with saldo as (
    select p.id, p.nome, p.estoque_minimo,
           coalesce(sum(l.quantidade_disponivel) filter (where l.data_validade is null or l.data_validade >= v_hoje), 0) as s
      from public.produtos p
      left join public.lotes l on l.produto_id = p.id and l.empresa_id = p.empresa_id
     where p.empresa_id = p_empresa and p.ativo and p.estoque_minimo > 0
     group by p.id
  )
  insert into public.notificacoes (empresa_id, usuario_id, tipo, titulo, mensagem, referencia_tipo, referencia_id, chave_dedup)
  select p_empresa, m.usuario_id, 'estoque',
         left(case when sa.s = 0 then 'Sem estoque: ' else 'Estoque baixo: ' end || sa.nome, 160),
         format('Em estoque: %s. Mínimo: %s. Veja a página Reposição.', trim_scale(sa.s), trim_scale(sa.estoque_minimo)),
         'produto', sa.id, 'estoque:' || sa.id || ':' || case when sa.s = 0 then 'zero' else 'baixo' end || ':' || v_semana
    from saldo sa
    join public.membros_empresa m on m.empresa_id = p_empresa and m.ativo and m.papel in ('dono', 'gerente')
   where sa.s <= sa.estoque_minimo
  on conflict (usuario_id, chave_dedup) where chave_dedup is not null do nothing;
  get diagnostics v_c = row_count; v_n := v_n + v_c;

  -- Tarefas atrasadas: avisa o responsável (ou os gerentes, se não houver responsável)
  insert into public.notificacoes (empresa_id, usuario_id, tipo, titulo, mensagem, referencia_tipo, referencia_id, chave_dedup)
  select p_empresa, d.usuario_id, 'tarefa', left('Tarefa atrasada: ' || t.titulo, 160),
         format('O prazo era %s.', to_char(t.prazo at time zone 'America/Sao_Paulo', 'DD/MM/YYYY HH24:MI')),
         'tarefa', t.id, 'atrasada:' || t.id
    from public.tarefas t
    join lateral (
      select m.usuario_id from public.membros_empresa m
       where m.empresa_id = t.empresa_id and m.ativo
         and ((t.responsavel_id is not null and m.usuario_id = t.responsavel_id)
              or (t.responsavel_id is null and m.papel in ('dono', 'gerente')))
    ) d on true
   where t.empresa_id = p_empresa and t.status in ('pendente', 'em_andamento') and t.prazo < now()
  on conflict (usuario_id, chave_dedup) where chave_dedup is not null do nothing;
  get diagnostics v_c = row_count; v_n := v_n + v_c;

  return v_n;
end $$;

-- ---- Permissões de execução ---------------------------------------------------
revoke all on function public.registrar_perda(uuid, uuid, numeric, public.motivo_perda, numeric, text, text, text) from public, anon;
revoke all on function public.listar_perdas(uuid, public.motivo_perda, date, date, integer, integer) from public, anon;
revoke all on function public.listar_equipe(uuid) from public, anon;
revoke all on function public.convidar_membro(uuid, text, public.papel_membro) from public, anon;
revoke all on function public.cancelar_convite(uuid, uuid) from public, anon;
revoke all on function public.alterar_membro(uuid, uuid, public.papel_membro, boolean) from public, anon;
revoke all on function public.salvar_tarefa(uuid, uuid, text, text, uuid, public.prioridade, timestamptz) from public, anon;
revoke all on function public.mudar_status_tarefa(uuid, uuid, public.status_tarefa) from public, anon;
revoke all on function public.gerar_notificacoes(uuid) from public, anon;
grant execute on function public.registrar_perda(uuid, uuid, numeric, public.motivo_perda, numeric, text, text, text) to authenticated;
grant execute on function public.listar_perdas(uuid, public.motivo_perda, date, date, integer, integer) to authenticated;
grant execute on function public.listar_equipe(uuid) to authenticated;
grant execute on function public.convidar_membro(uuid, text, public.papel_membro) to authenticated;
grant execute on function public.cancelar_convite(uuid, uuid) to authenticated;
grant execute on function public.alterar_membro(uuid, uuid, public.papel_membro, boolean) to authenticated;
grant execute on function public.salvar_tarefa(uuid, uuid, text, text, uuid, public.prioridade, timestamptz) to authenticated;
grant execute on function public.mudar_status_tarefa(uuid, uuid, public.status_tarefa) to authenticated;
grant execute on function public.gerar_notificacoes(uuid) to authenticated;
