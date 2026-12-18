-- =============================================================================
-- 0004 — Operação: tarefas, notificações, configurações e auditoria
-- (listas de reposição e tabelas de assinatura entram nas fases 8 e 12)
-- =============================================================================

create table public.configuracoes (
  empresa_id uuid primary key references public.empresas (id) on delete cascade,
  -- Períodos (em dias) dos alertas de validade. Padrão: 7, 15, 30 e 60.
  alerta_validade_dias integer[] not null default '{7,15,30,60}'
    check (cardinality(alerta_validade_dias) between 1 and 8
           and array_position(alerta_validade_dias, null) is null
           and 0 < all (alerta_validade_dias)
           and 3650 >= all (alerta_validade_dias)),
  atualizado_em timestamptz not null default now()
);
create trigger configuracoes_atualizado before update on public.configuracoes
  for each row execute function public.set_atualizado_em();

create table public.tarefas (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null references public.empresas (id) on delete cascade,
  titulo text not null check (char_length(btrim(titulo)) between 1 and 160),
  descricao text check (descricao is null or char_length(descricao) <= 2000),
  responsavel_id uuid references auth.users (id) on delete set null,
  prioridade public.prioridade not null default 'media',
  status public.status_tarefa not null default 'pendente',
  prazo timestamptz,
  criado_por uuid references auth.users (id) on delete set null,
  atualizado_por uuid references auth.users (id) on delete set null,
  concluido_por uuid references auth.users (id) on delete set null,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now(),
  concluido_em timestamptz,
  unique (id, empresa_id)
);
create trigger tarefas_atualizado before update on public.tarefas
  for each row execute function public.set_atualizado_em();
create index tarefas_status_idx on public.tarefas (empresa_id, status, prazo);
create index tarefas_responsavel_idx on public.tarefas (responsavel_id) where status in ('pendente', 'em_andamento');

create table public.tarefas_historico (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null references public.empresas (id) on delete cascade,
  tarefa_id uuid not null,
  usuario_id uuid references auth.users (id) on delete set null,
  acao text not null check (char_length(acao) <= 60),
  detalhes jsonb,
  criado_em timestamptz not null default now(),
  foreign key (tarefa_id, empresa_id) references public.tarefas (id, empresa_id) on delete cascade
);
create index tarefas_historico_idx on public.tarefas_historico (tarefa_id, criado_em);

-- Uma notificação por usuário. "chave_dedup" evita alertas repetidos
-- (ex.: 'vencimento:<lote_id>:7d' só é criada uma vez por usuário).
create table public.notificacoes (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null references public.empresas (id) on delete cascade,
  usuario_id uuid not null references auth.users (id) on delete cascade,
  tipo text not null check (char_length(tipo) <= 40),
  titulo text not null check (char_length(titulo) <= 160),
  mensagem text check (mensagem is null or char_length(mensagem) <= 500),
  referencia_tipo text,
  referencia_id uuid,
  chave_dedup text,
  lida_em timestamptz,
  criado_em timestamptz not null default now()
);
create unique index notificacoes_dedup_uq on public.notificacoes (usuario_id, chave_dedup)
  where chave_dedup is not null;
create index notificacoes_usuario_idx on public.notificacoes (usuario_id, criado_em desc);

create table public.historico_auditoria (
  id bigint generated always as identity primary key,
  -- Sem chave estrangeira de propósito: o histórico precisa sobreviver a exclusões.
  empresa_id uuid,
  usuario_id uuid,
  tabela text not null,
  registro_id uuid,
  acao text not null check (acao in ('INSERT', 'UPDATE', 'DELETE')),
  dados_antes jsonb,
  dados_depois jsonb,
  criado_em timestamptz not null default now()
);
create index auditoria_empresa_idx on public.historico_auditoria (empresa_id, criado_em desc);
create index auditoria_registro_idx on public.historico_auditoria (tabela, registro_id);
