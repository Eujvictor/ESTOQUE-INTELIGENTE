-- =============================================================================
-- 0020 — Leitura da validade por IA: limite diário por empresa
-- A leitura em si roda na Edge Function "ler-validade-ia" (a chave da IA fica só lá).
-- Esta migração guarda quantas leituras cada empresa fez por dia e recusa as que passarem
-- do limite (proteção contra gasto inesperado). Pode ser executada mais de uma vez sem erro.
-- =============================================================================

create table if not exists public.uso_ia (
  empresa_id uuid not null references public.empresas (id) on delete cascade,
  dia date not null,
  quantidade integer not null default 0 check (quantidade >= 0),
  primary key (empresa_id, dia)
);
alter table public.uso_ia enable row level security;
revoke all on table public.uso_ia from public, anon, authenticated;

-- Reserva uma leitura para a empresa de quem está logado. Devolve false quando o limite do dia acabou.
create or replace function public.reservar_leitura_ia() returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  v_empresa uuid;
  v_dia date := (now() at time zone 'America/Sao_Paulo')::date;
  v_limite constant integer := 100;
  v_qtd integer;
begin
  if (select auth.uid()) is null then
    raise exception 'Acesso negado.' using errcode = '42501';
  end if;
  select e into v_empresa from public.empresas_do_usuario() e limit 1;
  if v_empresa is null then
    raise exception 'Acesso negado.' using errcode = '42501';
  end if;

  insert into public.uso_ia as u (empresa_id, dia, quantidade) values (v_empresa, v_dia, 1)
  on conflict (empresa_id, dia) do update set quantidade = u.quantidade + 1
    where u.quantidade < v_limite
  returning quantidade into v_qtd;

  return v_qtd is not null;
end $$;

revoke all on function public.reservar_leitura_ia() from public, anon;
grant execute on function public.reservar_leitura_ia() to authenticated;
