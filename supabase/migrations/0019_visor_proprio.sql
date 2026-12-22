-- =============================================================================
-- 0019 — Visor próprio (independente do estoque)
-- O Visor é só uma representação do que a empresa vende: tem as suas próprias seções,
-- itens (nome + código de barras) e validades. NÃO usa produtos, lotes nem quantidades
-- do estoque, e nada que acontece aqui altera o estoque.
-- Substitui a função visor_produtos da 0017 (que lia o estoque).
-- Pode ser executada mais de uma vez sem erro.
-- =============================================================================

drop function if exists public.visor_produtos(uuid);

create table if not exists public.visor_secoes (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null references public.empresas (id) on delete cascade,
  nome text not null check (char_length(nome) between 1 and 80),
  criado_em timestamptz not null default now(),
  unique (id, empresa_id)
);
create unique index if not exists visor_secoes_nome_uq on public.visor_secoes (empresa_id, lower(nome));

create table if not exists public.visor_itens (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null references public.empresas (id) on delete cascade,
  secao_id uuid not null,
  nome text not null check (char_length(nome) between 1 and 160),
  codigo_barras text check (codigo_barras is null or codigo_barras ~ '^[0-9A-Za-z-]{4,32}$'),
  criado_em timestamptz not null default now(),
  unique (id, empresa_id),
  foreign key (secao_id, empresa_id) references public.visor_secoes (id, empresa_id)
);
create unique index if not exists visor_itens_codigo_uq on public.visor_itens (empresa_id, codigo_barras) where codigo_barras is not null;
create index if not exists visor_itens_secao_idx on public.visor_itens (secao_id);

create table if not exists public.visor_validades (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null references public.empresas (id) on delete cascade,
  item_id uuid not null,
  data_validade date not null,
  criado_por uuid references auth.users (id) on delete set null,
  criado_em timestamptz not null default now(),
  foreign key (item_id, empresa_id) references public.visor_itens (id, empresa_id) on delete cascade,
  unique (item_id, data_validade)
);

alter table public.visor_secoes enable row level security;
alter table public.visor_itens enable row level security;
alter table public.visor_validades enable row level security;
revoke all on table public.visor_secoes, public.visor_itens, public.visor_validades from public, anon, authenticated;

-- ---- Leitura: tudo de uma vez, já agrupado por seção ----------------------------
create or replace function public.visor_listar(p_empresa uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_hoje date := (now() at time zone 'America/Sao_Paulo')::date;
begin
  if p_empresa is null or p_empresa not in (select public.empresas_do_usuario()) then
    raise exception 'Acesso negado.' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'hoje', v_hoje,
    'secoes', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', s.id, 'nome', s.nome,
        'itens', coalesce((
          select jsonb_agg(jsonb_build_object(
            'id', i.id, 'nome', i.nome, 'codigo_barras', i.codigo_barras,
            'validades', coalesce((
              select jsonb_agg(jsonb_build_object('id', v.id, 'data_validade', v.data_validade,
                                                  'dias_para_vencer', v.data_validade - v_hoje) order by v.data_validade)
                from public.visor_validades v where v.item_id = i.id and v.empresa_id = i.empresa_id), '[]'::jsonb)
          ) order by i.nome)
          from public.visor_itens i where i.secao_id = s.id and i.empresa_id = s.empresa_id), '[]'::jsonb)
      ) order by lower(s.nome))
      from public.visor_secoes s where s.empresa_id = p_empresa), '[]'::jsonb));
end $$;

-- ---- Seções (dono e gerente) -----------------------------------------------------
create or replace function public.visor_salvar_secao(p_empresa uuid, p_secao uuid, p_nome text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_nome text := btrim(coalesce(p_nome, ''));
  v_id uuid;
begin
  if (select auth.uid()) is null then raise exception 'Usuário não autenticado.' using errcode = '28000'; end if;
  if p_empresa is null or not public.tem_papel(p_empresa, array['dono', 'gerente']::public.papel_membro[]) then
    raise exception 'Somente dono ou gerente pode criar e editar seções.' using errcode = '42501';
  end if;
  if char_length(v_nome) not between 1 and 80 then
    raise exception 'O nome da seção deve ter de 1 a 80 caracteres.' using errcode = '22023';
  end if;
  begin
    if p_secao is null then
      insert into public.visor_secoes (empresa_id, nome) values (p_empresa, v_nome) returning id into v_id;
    else
      update public.visor_secoes set nome = v_nome where id = p_secao and empresa_id = p_empresa returning id into v_id;
      if v_id is null then raise exception 'Seção não encontrada.' using errcode = '22023'; end if;
    end if;
  exception when unique_violation then
    raise exception 'Já existe uma seção com este nome.' using errcode = '22023';
  end;
  return v_id;
end $$;

create or replace function public.visor_remover_secao(p_empresa uuid, p_secao uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if (select auth.uid()) is null then raise exception 'Usuário não autenticado.' using errcode = '28000'; end if;
  if p_empresa is null or not public.tem_papel(p_empresa, array['dono', 'gerente']::public.papel_membro[]) then
    raise exception 'Somente dono ou gerente pode remover seções.' using errcode = '42501';
  end if;
  if exists (select 1 from public.visor_itens where secao_id = p_secao and empresa_id = p_empresa) then
    raise exception 'Esta seção ainda tem itens. Mova ou remova os itens primeiro.' using errcode = '22023';
  end if;
  delete from public.visor_secoes where id = p_secao and empresa_id = p_empresa;
end $$;

-- ---- Itens (dono e gerente criam/editam/removem) ---------------------------------
create or replace function public.visor_salvar_item(p_empresa uuid, p_item uuid, p_secao uuid, p_nome text, p_codigo text)
returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_nome text := btrim(coalesce(p_nome, ''));
  v_codigo text := nullif(btrim(coalesce(p_codigo, '')), '');
  v_id uuid;
begin
  if (select auth.uid()) is null then raise exception 'Usuário não autenticado.' using errcode = '28000'; end if;
  if p_empresa is null or not public.tem_papel(p_empresa, array['dono', 'gerente']::public.papel_membro[]) then
    raise exception 'Somente dono ou gerente pode criar e editar itens do Visor.' using errcode = '42501';
  end if;
  if char_length(v_nome) not between 1 and 160 then
    raise exception 'O nome deve ter de 1 a 160 caracteres.' using errcode = '22023';
  end if;
  if v_codigo is not null and v_codigo !~ '^[0-9A-Za-z-]{4,32}$' then
    raise exception 'Código de barras inválido (use 4 a 32 letras, números ou hífen).' using errcode = '22023';
  end if;
  if not exists (select 1 from public.visor_secoes where id = p_secao and empresa_id = p_empresa) then
    raise exception 'Escolha uma seção.' using errcode = '22023';
  end if;
  begin
    if p_item is null then
      insert into public.visor_itens (empresa_id, secao_id, nome, codigo_barras)
      values (p_empresa, p_secao, v_nome, v_codigo) returning id into v_id;
    else
      update public.visor_itens set secao_id = p_secao, nome = v_nome, codigo_barras = v_codigo
       where id = p_item and empresa_id = p_empresa returning id into v_id;
      if v_id is null then raise exception 'Item não encontrado.' using errcode = '22023'; end if;
    end if;
  exception when unique_violation then
    raise exception 'Já existe um item do Visor com este código de barras.' using errcode = '22023';
  end;
  return v_id;
end $$;

create or replace function public.visor_remover_item(p_empresa uuid, p_item uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if (select auth.uid()) is null then raise exception 'Usuário não autenticado.' using errcode = '28000'; end if;
  if p_empresa is null or not public.tem_papel(p_empresa, array['dono', 'gerente']::public.papel_membro[]) then
    raise exception 'Somente dono ou gerente pode remover itens do Visor.' using errcode = '42501';
  end if;
  delete from public.visor_itens where id = p_item and empresa_id = p_empresa;
end $$;

-- ---- Validades (qualquer pessoa da empresa) --------------------------------------
create or replace function public.visor_adicionar_validade(p_empresa uuid, p_item uuid, p_data date) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_hoje date := (now() at time zone 'America/Sao_Paulo')::date;
  v_id uuid;
begin
  if (select auth.uid()) is null then raise exception 'Usuário não autenticado.' using errcode = '28000'; end if;
  if p_empresa is null or p_empresa not in (select public.empresas_do_usuario()) then
    raise exception 'Acesso negado.' using errcode = '42501';
  end if;
  if p_data is null or p_data < v_hoje - 365 or p_data > v_hoje + 3650 then
    raise exception 'Data de validade inválida.' using errcode = '22023';
  end if;
  if not exists (select 1 from public.visor_itens where id = p_item and empresa_id = p_empresa) then
    raise exception 'Item não encontrado.' using errcode = '22023';
  end if;
  insert into public.visor_validades (empresa_id, item_id, data_validade, criado_por)
  values (p_empresa, p_item, p_data, (select auth.uid()))
  on conflict (item_id, data_validade) do nothing
  returning id into v_id;
  if v_id is null then
    select id into v_id from public.visor_validades where item_id = p_item and data_validade = p_data;
  end if;
  return v_id;
end $$;

create or replace function public.visor_remover_validade(p_empresa uuid, p_validade uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if (select auth.uid()) is null then raise exception 'Usuário não autenticado.' using errcode = '28000'; end if;
  if p_empresa is null or p_empresa not in (select public.empresas_do_usuario()) then
    raise exception 'Acesso negado.' using errcode = '42501';
  end if;
  delete from public.visor_validades where id = p_validade and empresa_id = p_empresa;
end $$;

revoke all on function public.visor_listar(uuid) from public, anon;
revoke all on function public.visor_salvar_secao(uuid, uuid, text) from public, anon;
revoke all on function public.visor_remover_secao(uuid, uuid) from public, anon;
revoke all on function public.visor_salvar_item(uuid, uuid, uuid, text, text) from public, anon;
revoke all on function public.visor_remover_item(uuid, uuid) from public, anon;
revoke all on function public.visor_adicionar_validade(uuid, uuid, date) from public, anon;
revoke all on function public.visor_remover_validade(uuid, uuid) from public, anon;
grant execute on function public.visor_listar(uuid) to authenticated;
grant execute on function public.visor_salvar_secao(uuid, uuid, text) to authenticated;
grant execute on function public.visor_remover_secao(uuid, uuid) to authenticated;
grant execute on function public.visor_salvar_item(uuid, uuid, uuid, text, text) to authenticated;
grant execute on function public.visor_remover_item(uuid, uuid) to authenticated;
grant execute on function public.visor_adicionar_validade(uuid, uuid, date) to authenticated;
grant execute on function public.visor_remover_validade(uuid, uuid) to authenticated;

-- ---- Avisos: a geração passa a incluir as validades do Visor ----------------------
create or replace function public._gerar_notificacoes_empresa(p_empresa uuid) returns integer
language plpgsql security definer set search_path = '' as $$
declare
  v_hoje date := (now() at time zone 'America/Sao_Paulo')::date;
  v_dias integer[];
  v_max integer;
  v_semana text := to_char((now() at time zone 'America/Sao_Paulo')::date, 'IYYY-IW');
  v_n integer := 0;
  v_c integer;
begin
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

  -- Validades do VISOR (lista independente do estoque): vencidas e a vencer no prazo de alerta
  insert into public.notificacoes (empresa_id, usuario_id, tipo, titulo, mensagem, referencia_tipo, referencia_id, chave_dedup)
  select p_empresa, m.usuario_id, 'visor',
         left(case when x.dias < 0 then 'Visor, vencido: ' when x.dias = 0 then 'Visor, vence hoje: '
                   else format('Visor, vence em %s dia(s): ', x.dias) end || x.nome, 160),
         format('Validade %s (seção %s).', to_char(x.data_validade, 'DD/MM/YYYY'), x.secao),
         'visor_item', x.item_id,
         case when x.dias < 0 then 'visorv:' || x.id else 'visor:' || x.id || ':' || x.faixa end
    from (
      select vv.id, vv.item_id, vv.data_validade, (vv.data_validade - v_hoje) as dias, i.nome, s.nome as secao,
             (select min(d) from unnest(v_dias) d where d >= vv.data_validade - v_hoje) as faixa
        from public.visor_validades vv
        join public.visor_itens i on i.id = vv.item_id and i.empresa_id = vv.empresa_id
        join public.visor_secoes s on s.id = i.secao_id and s.empresa_id = i.empresa_id
       where vv.empresa_id = p_empresa and vv.data_validade - v_hoje <= v_max
    ) x
    join public.membros_empresa m on m.empresa_id = p_empresa and m.ativo and m.papel in ('dono', 'gerente')
  on conflict (usuario_id, chave_dedup) where chave_dedup is not null do nothing;
  get diagnostics v_c = row_count; v_n := v_n + v_c;

  return v_n;
end $$;

revoke all on function public._gerar_notificacoes_empresa(uuid) from public, anon, authenticated;
