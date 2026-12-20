-- =============================================================================
-- 0013 — Localizações, transferências e reposição
-- Pode ser executada mais de uma vez sem erro.
-- =============================================================================

-- Lote novo sem local definido vai para a localização padrão do produto.
create or replace function public.lote_localizacao_padrao() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.localizacao_id is null then
    select p.localizacao_id into new.localizacao_id
      from public.produtos p where p.id = new.produto_id and p.empresa_id = new.empresa_id;
  end if;
  return new;
end $$;
drop trigger if exists lotes_localizacao_padrao on public.lotes;
create trigger lotes_localizacao_padrao before insert on public.lotes
  for each row execute function public.lote_localizacao_padrao();

-- Numa transferência parcial o saldo passa para outro lote (o do destino).
alter table public.movimentacoes add column if not exists lote_destino_id uuid;
do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'movimentacoes_lote_destino_fk') then
    alter table public.movimentacoes
      add constraint movimentacoes_lote_destino_fk
      foreign key (lote_destino_id, empresa_id) references public.lotes (id, empresa_id);
  end if;
end $$;

-- -----------------------------------------------------------------------------
-- transferir_estoque: move todo ou parte do saldo de um lote para outro local.
-- -----------------------------------------------------------------------------
create or replace function public.transferir_estoque(
  p_empresa uuid,
  p_lote uuid,
  p_destino uuid,
  p_quantidade numeric,
  p_chave text default null
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := (select auth.uid());
  v_lote public.lotes%rowtype;
  v_destino_nome text;
  v_origem_nome text;
  v_lote_destino uuid;
begin
  if v_user is null then
    raise exception 'Usuário não autenticado.' using errcode = '28000';
  end if;
  if p_empresa is null or p_empresa not in (select public.empresas_do_usuario()) then
    raise exception 'Acesso negado.' using errcode = '42501';
  end if;
  if p_chave is not null and exists (
       select 1 from public.movimentacoes m where m.empresa_id = p_empresa and m.chave_idempotencia = p_chave) then
    return jsonb_build_object('repetido', true);
  end if;

  select * into v_lote from public.lotes where id = p_lote and empresa_id = p_empresa for update;
  if not found then
    raise exception 'Lote não encontrado.' using errcode = '23503';
  end if;
  select nome into v_destino_nome from public.localizacoes
   where id = p_destino and empresa_id = p_empresa and ativa;
  if not found then
    raise exception 'Escolha um local de destino ativo.' using errcode = '22023';
  end if;
  if v_lote.localizacao_id = p_destino then
    raise exception 'O lote já está neste local.' using errcode = '22023';
  end if;
  if p_quantidade is null or p_quantidade <= 0 then
    raise exception 'A quantidade deve ser maior que zero.' using errcode = '22023';
  end if;
  if p_quantidade > v_lote.quantidade_disponivel then
    raise exception 'Saldo insuficiente no lote. Disponível: %.', trim_scale(v_lote.quantidade_disponivel)
      using errcode = '22023';
  end if;
  select nome into v_origem_nome from public.localizacoes
   where id = v_lote.localizacao_id and empresa_id = p_empresa;

  begin
    if p_quantidade = v_lote.quantidade_disponivel then
      -- Vai tudo: o próprio lote muda de lugar.
      update public.lotes set localizacao_id = p_destino where id = v_lote.id;
      v_lote_destino := v_lote.id;
    else
      select l.id into v_lote_destino from public.lotes l
       where l.empresa_id = p_empresa and l.produto_id = v_lote.produto_id and l.id <> v_lote.id
         and l.numero_lote = v_lote.numero_lote
         and l.data_validade is not distinct from v_lote.data_validade
         and l.localizacao_id = p_destino
       limit 1 for update;
      if found then
        update public.lotes
           set quantidade_recebida = quantidade_recebida + p_quantidade,
               quantidade_disponivel = quantidade_disponivel + p_quantidade,
               status = 'ativo'
         where id = v_lote_destino;
      else
        insert into public.lotes (empresa_id, produto_id, numero_lote, quantidade_recebida, quantidade_disponivel,
                                  data_recebimento, data_fabricacao, data_validade, localizacao_id, fornecedor_id)
        values (p_empresa, v_lote.produto_id, v_lote.numero_lote, p_quantidade, p_quantidade,
                v_lote.data_recebimento, v_lote.data_fabricacao, v_lote.data_validade, p_destino, v_lote.fornecedor_id)
        returning id into v_lote_destino;
      end if;
      -- "recebida" acompanha a parte movida, para o total não ser contado em dobro.
      update public.lotes
         set quantidade_recebida = quantidade_recebida - p_quantidade,
             quantidade_disponivel = quantidade_disponivel - p_quantidade
       where id = v_lote.id;
    end if;

    insert into public.movimentacoes (empresa_id, tipo, produto_id, lote_id, lote_destino_id, quantidade,
                                      localizacao_origem_id, localizacao_destino_id, usuario_id, observacao,
                                      chave_idempotencia)
    values (p_empresa, 'transferencia', v_lote.produto_id, v_lote.id, v_lote_destino, p_quantidade,
            v_lote.localizacao_id, p_destino, v_user,
            format('De %s para %s', coalesce(v_origem_nome, 'sem local'), v_destino_nome), p_chave);
  exception when unique_violation then
    return jsonb_build_object('repetido', true);
  end;

  return jsonb_build_object('repetido', false, 'lote_destino_id', v_lote_destino);
end $$;

-- O histórico de um lote passa a mostrar também o que chegou nele por transferência.
create or replace function public.historico_lote(p_empresa uuid, p_lote uuid) returns jsonb
language plpgsql stable set search_path = '' as $$
begin
  if p_empresa is null or p_empresa not in (select public.empresas_do_usuario()) then
    raise exception 'Acesso negado.' using errcode = '42501';
  end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
             'id', m.id, 'tipo', m.tipo, 'quantidade', m.quantidade,
             'observacao', m.observacao, 'criado_em', m.criado_em,
             'usuario', pf.nome) order by m.criado_em desc, m.id)
      from public.movimentacoes m
      left join public.perfis pf on pf.id = m.usuario_id
     where m.empresa_id = p_empresa and (m.lote_id = p_lote or m.lote_destino_id = p_lote)
  ), '[]'::jsonb);
end $$;

-- Estoque guardado num local (p_local nulo = lotes sem local definido).
create or replace function public.estoque_do_local(p_empresa uuid, p_local uuid default null) returns jsonb
language plpgsql stable set search_path = '' as $$
declare
  v_hoje date := (now() at time zone 'America/Sao_Paulo')::date;
begin
  if p_empresa is null or p_empresa not in (select public.empresas_do_usuario()) then
    raise exception 'Acesso negado.' using errcode = '42501';
  end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
             'lote_id', l.id, 'produto', p.nome, 'numero_lote', l.numero_lote,
             'data_validade', l.data_validade, 'dias_para_vencer', l.data_validade - v_hoje,
             'quantidade', l.quantidade_disponivel) order by p.nome, l.data_validade nulls last)
      from public.lotes l
      join public.produtos p on p.id = l.produto_id and p.empresa_id = l.empresa_id
     where l.empresa_id = p_empresa and l.quantidade_disponivel > 0
       and l.localizacao_id is not distinct from p_local
  ), '[]'::jsonb);
end $$;

-- -----------------------------------------------------------------------------
-- sugestoes_reposicao: regras objetivas, sem IA. Período de análise = p_dias.
--   saldo ........... soma dos lotes NÃO vencidos
--   sem_estoque ..... saldo = 0
--   abaixo_minimo ... 0 < saldo <= mínimo
--   acabando ........ no ritmo das saídas do período, o saldo dura 7 dias ou menos
--   excesso ......... saldo > máximo
--   parado .......... tem saldo, nenhuma saída no período e estoque mais antigo que o período
--   sugerida ........ alvo - saldo, onde alvo = máximo, ou o maior entre 2x mínimo e 15 dias de saída
-- -----------------------------------------------------------------------------
create or replace function public.sugestoes_reposicao(p_empresa uuid, p_dias integer default 30) returns jsonb
language plpgsql stable set search_path = '' as $$
declare
  v_hoje date := (now() at time zone 'America/Sao_Paulo')::date;
  v_dias integer := least(greatest(coalesce(p_dias, 30), 7), 365);
begin
  if p_empresa is null or p_empresa not in (select public.empresas_do_usuario()) then
    raise exception 'Acesso negado.' using errcode = '42501';
  end if;

  return coalesce((
    with estoque as (
      select l.produto_id,
             coalesce(sum(l.quantidade_disponivel) filter (where l.data_validade is null or l.data_validade >= v_hoje), 0) as saldo,
             min(l.data_recebimento) as mais_antigo
        from public.lotes l
       where l.empresa_id = p_empresa and l.quantidade_disponivel > 0
       group by l.produto_id
    ),
    saidas as (
      select m.produto_id, sum(m.quantidade) as total
        from public.movimentacoes m
       where m.empresa_id = p_empresa and m.tipo = 'saida'
         and m.criado_em >= now() - make_interval(days => v_dias)
       group by m.produto_id
    ),
    base as (
      select p.id as produto_id, p.nome, p.marca, p.codigo_barras, p.localizacao_id,
             lo.nome as localizacao, p.estoque_minimo as minimo, p.estoque_maximo as maximo,
             coalesce(e.saldo, 0) as saldo, coalesce(s.total, 0) as saidas,
             coalesce(s.total, 0) / v_dias as media, e.mais_antigo
        from public.produtos p
        left join estoque e on e.produto_id = p.id
        left join saidas s on s.produto_id = p.id
        left join public.localizacoes lo on lo.id = p.localizacao_id and lo.empresa_id = p.empresa_id
       where p.empresa_id = p_empresa and p.ativo
    ),
    marcado as (
      select b.*,
             b.saldo = 0 as sem_estoque,
             b.saldo > 0 and b.minimo > 0 and b.saldo <= b.minimo as abaixo_minimo,
             b.saldo > 0 and b.media > 0 and b.saldo / nullif(b.media, 0) <= 7 as acabando,
             b.maximo is not null and b.saldo > b.maximo as excesso,
             b.saldo > 0 and b.saidas = 0 and b.mais_antigo <= v_hoje - v_dias as parado,
             case when b.media > 0 and b.saldo > 0 then floor(b.saldo / b.media) end as dias_cobertura
        from base b
    ),
    decidido as (
      select m.*,
             (m.sem_estoque and (m.minimo > 0 or m.saidas > 0)) or m.abaixo_minimo or m.acabando as precisa,
             coalesce(m.maximo, greatest(m.minimo * 2, ceil(m.media * 15))) as alvo
        from marcado m
    )
    select jsonb_agg(to_jsonb(x) order by x.ordem, x.nome, x.produto_id)
      from (
        select d.produto_id, d.nome, d.marca, d.codigo_barras, d.localizacao_id, d.localizacao,
               d.minimo, d.maximo, d.saldo, d.saidas, d.dias_cobertura,
               d.sem_estoque, d.abaixo_minimo, d.acabando, d.excesso, d.parado, d.precisa,
               case when d.precisa then nullif(greatest(d.alvo - d.saldo, 0), 0) end as sugerida,
               case
                 when not d.precisa then null
                 when d.sem_estoque then 'urgente'
                 when (d.acabando and d.dias_cobertura <= 3) or (d.abaixo_minimo and d.saldo <= d.minimo / 2) then 'alta'
                 else 'media'
               end as prioridade,
               case
                 when not d.precisa then 4
                 when d.sem_estoque then 1
                 when (d.acabando and d.dias_cobertura <= 3) or (d.abaixo_minimo and d.saldo <= d.minimo / 2) then 2
                 else 3
               end as ordem
          from decidido d
         where d.sem_estoque or d.abaixo_minimo or d.acabando or d.excesso or d.parado or d.saidas > 0
      ) x
  ), '[]'::jsonb);
end $$;

-- ---- Listas de reposição -----------------------------------------------------
create table if not exists public.listas_reposicao (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null references public.empresas (id) on delete cascade,
  titulo text not null check (char_length(btrim(titulo)) between 1 and 120),
  status text not null default 'aberta' check (status in ('aberta', 'concluida', 'cancelada')),
  chave_idempotencia text,
  criado_por uuid references auth.users (id) on delete set null,
  criado_em timestamptz not null default now(),
  unique (id, empresa_id),
  unique (empresa_id, chave_idempotencia)
);

create table if not exists public.itens_lista_reposicao (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null references public.empresas (id) on delete cascade,
  lista_id uuid not null,
  produto_id uuid not null,
  quantidade_sugerida numeric(14,3) not null check (quantidade_sugerida > 0),
  quantidade_atual numeric(14,3) not null default 0,
  estoque_minimo numeric(14,3) not null default 0,
  prioridade public.prioridade not null default 'media',
  feito boolean not null default false,
  foreign key (lista_id, empresa_id) references public.listas_reposicao (id, empresa_id) on delete cascade,
  foreign key (produto_id, empresa_id) references public.produtos (id, empresa_id),
  unique (lista_id, produto_id)
);
create index if not exists itens_lista_idx on public.itens_lista_reposicao (lista_id);

alter table public.listas_reposicao enable row level security;
alter table public.itens_lista_reposicao enable row level security;

-- Cliente: lê; só pode mudar a situação da lista e marcar item como feito.
revoke all on public.listas_reposicao, public.itens_lista_reposicao from anon, authenticated;
grant select on public.listas_reposicao, public.itens_lista_reposicao to authenticated;
grant update (status) on public.listas_reposicao to authenticated;
grant update (feito) on public.itens_lista_reposicao to authenticated;

drop policy if exists listas_select on public.listas_reposicao;
create policy listas_select on public.listas_reposicao for select to authenticated
  using (empresa_id in (select public.empresas_do_usuario()));
drop policy if exists listas_update on public.listas_reposicao;
create policy listas_update on public.listas_reposicao for update to authenticated
  using (empresa_id in (select public.empresas_do_usuario()))
  with check (empresa_id in (select public.empresas_do_usuario()));
drop policy if exists itens_lista_select on public.itens_lista_reposicao;
create policy itens_lista_select on public.itens_lista_reposicao for select to authenticated
  using (empresa_id in (select public.empresas_do_usuario()));
drop policy if exists itens_lista_update on public.itens_lista_reposicao;
create policy itens_lista_update on public.itens_lista_reposicao for update to authenticated
  using (empresa_id in (select public.empresas_do_usuario()))
  with check (empresa_id in (select public.empresas_do_usuario()));

drop trigger if exists listas_reposicao_auditoria on public.listas_reposicao;
create trigger listas_reposicao_auditoria after insert or update or delete on public.listas_reposicao
  for each row execute function public.registrar_auditoria();

-- p_itens: [{produto_id, quantidade_sugerida, quantidade_atual, estoque_minimo, prioridade}, ...]
create or replace function public.criar_lista_reposicao(
  p_empresa uuid, p_titulo text, p_itens jsonb, p_chave text default null
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := (select auth.uid());
  v_lista uuid;
begin
  if v_user is null then
    raise exception 'Usuário não autenticado.' using errcode = '28000';
  end if;
  if p_empresa is null or p_empresa not in (select public.empresas_do_usuario()) then
    raise exception 'Acesso negado.' using errcode = '42501';
  end if;
  if p_chave is not null then
    select id into v_lista from public.listas_reposicao where empresa_id = p_empresa and chave_idempotencia = p_chave;
    if found then return v_lista; end if;
  end if;
  if p_titulo is null or char_length(btrim(p_titulo)) not between 1 and 120 then
    raise exception 'Dê um nome à lista (até 120 caracteres).' using errcode = '22023';
  end if;
  if p_itens is null or jsonb_typeof(p_itens) <> 'array' or jsonb_array_length(p_itens) not between 1 and 500 then
    raise exception 'Selecione de 1 a 500 produtos para a lista.' using errcode = '22023';
  end if;

  insert into public.listas_reposicao (empresa_id, titulo, chave_idempotencia, criado_por)
  values (p_empresa, btrim(p_titulo), p_chave, v_user)
  returning id into v_lista;

  begin
    insert into public.itens_lista_reposicao (empresa_id, lista_id, produto_id, quantidade_sugerida,
                                              quantidade_atual, estoque_minimo, prioridade)
    select p_empresa, v_lista, (i ->> 'produto_id')::uuid, (i ->> 'quantidade_sugerida')::numeric,
           coalesce((i ->> 'quantidade_atual')::numeric, 0), coalesce((i ->> 'estoque_minimo')::numeric, 0),
           coalesce(nullif(i ->> 'prioridade', ''), 'media')::public.prioridade
      from jsonb_array_elements(p_itens) i;
  exception
    when check_violation or invalid_text_representation or not_null_violation then
      raise exception 'Revise as quantidades: todas devem ser maiores que zero.' using errcode = '22023';
    when unique_violation then
      raise exception 'Há um produto repetido na lista.' using errcode = '22023';
  end;

  return v_lista;
end $$;

revoke all on function public.transferir_estoque(uuid, uuid, uuid, numeric, text) from public, anon;
revoke all on function public.estoque_do_local(uuid, uuid) from public, anon;
revoke all on function public.sugestoes_reposicao(uuid, integer) from public, anon;
revoke all on function public.criar_lista_reposicao(uuid, text, jsonb, text) from public, anon;
grant execute on function public.transferir_estoque(uuid, uuid, uuid, numeric, text) to authenticated;
grant execute on function public.estoque_do_local(uuid, uuid) to authenticated;
grant execute on function public.sugestoes_reposicao(uuid, integer) to authenticated;
grant execute on function public.criar_lista_reposicao(uuid, text, jsonb, text) to authenticated;
