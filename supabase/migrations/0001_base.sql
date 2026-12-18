-- =============================================================================
-- 0001 — Base multiempresa: tipos, empresas, perfis, membros e funções de apoio
-- Convenção: tabelas de negócio têm sempre "empresa_id". O isolamento entre
-- empresas é garantido por RLS (ver 0006_rls.sql), nunca só pelo frontend.
-- =============================================================================

create type public.papel_membro as enum ('dono', 'gerente', 'funcionario');
create type public.tipo_localizacao as enum (
  'deposito', 'prateleira', 'corredor', 'geladeira', 'camara_fria',
  'freezer', 'area_exposicao', 'estoque_secundario', 'outro'
);
create type public.status_lote as enum ('ativo', 'esgotado', 'vencido', 'descartado');
create type public.tipo_movimentacao as enum ('entrada', 'saida', 'perda', 'transferencia', 'ajuste');
create type public.status_entrada as enum ('rascunho', 'confirmada', 'cancelada');
create type public.motivo_perda as enum (
  'vencido', 'danificado', 'embalagem_violada', 'armazenamento',
  'temperatura', 'furto', 'outros'
);
create type public.status_tarefa as enum ('pendente', 'em_andamento', 'concluida', 'cancelada');
create type public.prioridade as enum ('baixa', 'media', 'alta', 'urgente');

-- Atualiza "atualizado_em" automaticamente.
create function public.set_atualizado_em() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.atualizado_em := now();
  return new;
end $$;

create table public.empresas (
  id uuid primary key default gen_random_uuid(),
  nome text not null check (char_length(btrim(nome)) between 2 and 120),
  documento text check (documento is null or char_length(documento) <= 30),
  ativa boolean not null default true,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);
create trigger empresas_atualizado before update on public.empresas
  for each row execute function public.set_atualizado_em();

-- Um perfil por usuário do Supabase Auth (dados que NÃO ficam em auth.users).
create table public.perfis (
  id uuid primary key references auth.users (id) on delete cascade,
  nome text not null check (char_length(btrim(nome)) between 1 and 120),
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);
create trigger perfis_atualizado before update on public.perfis
  for each row execute function public.set_atualizado_em();

-- Quem pertence a qual empresa, e com qual papel.
create table public.membros_empresa (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null references public.empresas (id) on delete cascade,
  usuario_id uuid not null references auth.users (id) on delete cascade,
  papel public.papel_membro not null default 'funcionario',
  ativo boolean not null default true,
  criado_em timestamptz not null default now(),
  unique (empresa_id, usuario_id)
);
create index membros_usuario_idx on public.membros_empresa (usuario_id) where ativo;

-- -----------------------------------------------------------------------------
-- Funções usadas pelas políticas RLS.
-- SECURITY DEFINER para consultar membros_empresa sem recursão de políticas;
-- search_path vazio para evitar sequestro de nomes.
-- -----------------------------------------------------------------------------
create function public.empresas_do_usuario() returns setof uuid
language sql stable security definer set search_path = '' as $$
  select m.empresa_id
  from public.membros_empresa m
  where m.usuario_id = (select auth.uid()) and m.ativo;
$$;

create function public.tem_papel(p_empresa uuid, p_papeis public.papel_membro[]) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.membros_empresa m
    where m.empresa_id = p_empresa
      and m.usuario_id = (select auth.uid())
      and m.ativo
      and m.papel = any (p_papeis)
  );
$$;

revoke all on function public.empresas_do_usuario() from public, anon;
revoke all on function public.tem_papel(uuid, public.papel_membro[]) from public, anon;
grant execute on function public.empresas_do_usuario() to authenticated;
grant execute on function public.tem_papel(uuid, public.papel_membro[]) to authenticated;
