-- =============================================================================
-- 0018 — Avisos no celular (notificações push)
-- * guarda os aparelhos de cada pessoa que ativou os avisos (push_assinaturas);
-- * divide gerar_notificacoes: a parte que cria os avisos vira uma função interna
--   que também pode rodar sozinha, todos os dias, para todas as empresas;
-- * funções que SÓ o servidor (Edge Function) usa para enviar e marcar como enviado.
-- Pode ser executada mais de uma vez sem erro.
-- =============================================================================

alter table public.notificacoes add column if not exists push_enviado_em timestamptz;
create index if not exists notificacoes_push_pendente_idx on public.notificacoes (criado_em) where push_enviado_em is null;

create table if not exists public.push_assinaturas (
  id uuid primary key default gen_random_uuid(),
  usuario_id uuid not null references auth.users (id) on delete cascade,
  endpoint text not null unique check (endpoint like 'https://%' and char_length(endpoint) <= 2000),
  p256dh text not null check (char_length(p256dh) between 20 and 200),
  auth text not null check (char_length(auth) between 8 and 100),
  aparelho text check (aparelho is null or char_length(aparelho) <= 200),
  criado_em timestamptz not null default now()
);
create index if not exists push_assinaturas_usuario_idx on public.push_assinaturas (usuario_id);
alter table public.push_assinaturas enable row level security;
-- Sem políticas e sem permissão direta: tudo passa pelas funções abaixo.
revoke all on table public.push_assinaturas from public, anon, authenticated;

-- ---- Criação dos avisos (parte interna, sem checagem de login) -----------------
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

  return v_n;
end $$;

revoke all on function public._gerar_notificacoes_empresa(uuid) from public, anon, authenticated;

-- A função que o app chama continua igual para quem usa: confere login e empresa.
create or replace function public.gerar_notificacoes(p_empresa uuid) returns integer
language plpgsql security definer set search_path = '' as $$
begin
  if (select auth.uid()) is null then
    raise exception 'Usuário não autenticado.' using errcode = '28000';
  end if;
  if p_empresa is null or p_empresa not in (select public.empresas_do_usuario()) then
    raise exception 'Acesso negado.' using errcode = '42501';
  end if;
  return public._gerar_notificacoes_empresa(p_empresa);
end $$;
revoke all on function public.gerar_notificacoes(uuid) from public, anon;
grant execute on function public.gerar_notificacoes(uuid) to authenticated;

-- Todas as empresas (usada só pelo envio automático diário).
create or replace function public.gerar_notificacoes_todas() returns integer
language plpgsql security definer set search_path = '' as $$
declare
  e record;
  v_n integer := 0;
begin
  for e in select id from public.empresas loop
    v_n := v_n + public._gerar_notificacoes_empresa(e.id);
  end loop;
  return v_n;
end $$;
revoke all on function public.gerar_notificacoes_todas() from public, anon, authenticated;

-- ---- Aparelhos da própria pessoa ------------------------------------------------
create or replace function public.registrar_push(p_endpoint text, p_p256dh text, p_auth text, p_aparelho text default null)
returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := (select auth.uid());
begin
  if v_user is null then
    raise exception 'Usuário não autenticado.' using errcode = '28000';
  end if;
  if p_endpoint is null or p_endpoint not like 'https://%' or char_length(p_endpoint) > 2000
     or coalesce(char_length(p_p256dh), 0) not between 20 and 200 or coalesce(char_length(p_auth), 0) not between 8 and 100 then
    raise exception 'Dados do aparelho inválidos.' using errcode = '22023';
  end if;
  insert into public.push_assinaturas (usuario_id, endpoint, p256dh, auth, aparelho)
  values (v_user, p_endpoint, p_p256dh, p_auth, left(p_aparelho, 200))
  on conflict (endpoint) do update
    set usuario_id = excluded.usuario_id, p256dh = excluded.p256dh, auth = excluded.auth, aparelho = excluded.aparelho;
  -- No máximo 10 aparelhos por pessoa: os mais antigos saem.
  delete from public.push_assinaturas
   where usuario_id = v_user
     and id not in (select id from public.push_assinaturas where usuario_id = v_user order by criado_em desc limit 10);
end $$;

create or replace function public.remover_push(p_endpoint text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if (select auth.uid()) is null then
    raise exception 'Usuário não autenticado.' using errcode = '28000';
  end if;
  delete from public.push_assinaturas where endpoint = p_endpoint and usuario_id = (select auth.uid());
end $$;

create or replace function public.minhas_assinaturas_push() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if (select auth.uid()) is null then
    raise exception 'Usuário não autenticado.' using errcode = '28000';
  end if;
  return coalesce((select jsonb_agg(jsonb_build_object('endpoint', endpoint, 'p256dh', p256dh, 'auth', auth))
                     from public.push_assinaturas where usuario_id = (select auth.uid())), '[]'::jsonb);
end $$;

revoke all on function public.registrar_push(text, text, text, text) from public, anon;
revoke all on function public.remover_push(text) from public, anon;
revoke all on function public.minhas_assinaturas_push() from public, anon;
grant execute on function public.registrar_push(text, text, text, text) to authenticated;
grant execute on function public.remover_push(text) to authenticated;
grant execute on function public.minhas_assinaturas_push() to authenticated;

-- ---- Uso exclusivo do envio automático (Edge Function, com chave de servidor) ---
-- Devolve os avisos ainda não enviados, agrupados por pessoa, com os aparelhos dela.
-- Avisos de quem não tem aparelho cadastrado, ou com mais de 2 dias, são só marcados
-- como tratados (assim ninguém recebe uma enxurrada de avisos velhos ao ativar).
create or replace function public.avisos_pendentes() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_resultado jsonb;
begin
  update public.notificacoes n set push_enviado_em = now()
   where n.push_enviado_em is null
     and (n.criado_em < now() - interval '2 days' or n.lida_em is not null
          or not exists (select 1 from public.push_assinaturas a where a.usuario_id = n.usuario_id));

  select coalesce(jsonb_agg(jsonb_build_object(
           'usuario_id', u.usuario_id,
           'assinaturas', (select jsonb_agg(jsonb_build_object('endpoint', a.endpoint, 'p256dh', a.p256dh, 'auth', a.auth))
                             from public.push_assinaturas a where a.usuario_id = u.usuario_id),
           'avisos', u.avisos)), '[]'::jsonb)
    into v_resultado
    from (
      select n.usuario_id,
             jsonb_agg(jsonb_build_object('id', n.id, 'tipo', n.tipo, 'titulo', n.titulo, 'mensagem', n.mensagem)
                       order by n.criado_em) as avisos
        from public.notificacoes n
       where n.push_enviado_em is null
       group by n.usuario_id
    ) u;
  return v_resultado;
end $$;

create or replace function public.marcar_avisos_enviados(p_ids uuid[]) returns void
language sql security definer set search_path = '' as $$
  update public.notificacoes set push_enviado_em = now() where id = any (p_ids) and push_enviado_em is null;
$$;

-- Aparelho que o serviço de entrega recusou (desinstalado/expirado): sai da lista.
create or replace function public.remover_assinatura_push(p_endpoint text) returns void
language sql security definer set search_path = '' as $$
  delete from public.push_assinaturas where endpoint = p_endpoint;
$$;

revoke all on function public.avisos_pendentes() from public, anon, authenticated;
revoke all on function public.marcar_avisos_enviados(uuid[]) from public, anon, authenticated;
revoke all on function public.remover_assinatura_push(text) from public, anon, authenticated;

-- Em um projeto Supabase de verdade existe o papel service_role (usado só no servidor).
do $$
begin
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    grant execute on function public.gerar_notificacoes_todas() to service_role;
    grant execute on function public.avisos_pendentes() to service_role;
    grant execute on function public.marcar_avisos_enviados(uuid[]) to service_role;
    grant execute on function public.remover_assinatura_push(text) to service_role;
  end if;
end $$;
