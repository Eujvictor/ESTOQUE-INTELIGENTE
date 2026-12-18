-- =============================================================================
-- 0003 — Estoque: lotes, entradas, movimentações e perdas
-- IMPORTANTE: estas tabelas só são ALTERADAS por funções do servidor (RPC)
-- criadas nas Fases 6 a 9. Pelo cliente, apenas leitura (ver 0006_rls.sql).
-- A quantidade de um lote muda somente junto com uma linha em "movimentacoes".
-- =============================================================================

create table public.lotes (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null references public.empresas (id) on delete cascade,
  produto_id uuid not null,
  numero_lote text not null check (char_length(btrim(numero_lote)) between 1 and 60),
  quantidade_recebida numeric(14,3) not null check (quantidade_recebida > 0),
  quantidade_disponivel numeric(14,3) not null
    check (quantidade_disponivel >= 0 and quantidade_disponivel <= quantidade_recebida),
  data_recebimento date not null default current_date,
  data_fabricacao date,
  data_validade date,
  localizacao_id uuid,
  fornecedor_id uuid,
  status public.status_lote not null default 'ativo',
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now(),
  unique (id, empresa_id),
  check (data_fabricacao is null or data_validade is null or data_validade >= data_fabricacao),
  foreign key (produto_id, empresa_id) references public.produtos (id, empresa_id),
  foreign key (localizacao_id, empresa_id) references public.localizacoes (id, empresa_id),
  foreign key (fornecedor_id, empresa_id) references public.fornecedores (id, empresa_id)
);
create trigger lotes_atualizado before update on public.lotes
  for each row execute function public.set_atualizado_em();
-- Índices para FEFO (primeiro a vencer, primeiro a sair) e alertas de validade.
create index lotes_fefo_idx on public.lotes (empresa_id, produto_id, data_validade)
  where quantidade_disponivel > 0;
create index lotes_validade_idx on public.lotes (empresa_id, data_validade)
  where quantidade_disponivel > 0 and data_validade is not null;
create index lotes_local_idx on public.lotes (localizacao_id);

create table public.entradas (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null references public.empresas (id) on delete cascade,
  fornecedor_id uuid,
  data_entrada date not null default current_date,
  status public.status_entrada not null default 'rascunho',
  observacoes text check (observacoes is null or char_length(observacoes) <= 1000),
  -- Impede registrar o mesmo recebimento duas vezes (duplo clique, reenvio).
  chave_idempotencia text,
  criado_por uuid references auth.users (id) on delete set null,
  confirmada_por uuid references auth.users (id) on delete set null,
  confirmada_em timestamptz,
  criado_em timestamptz not null default now(),
  unique (id, empresa_id),
  foreign key (fornecedor_id, empresa_id) references public.fornecedores (id, empresa_id)
);
create unique index entradas_idem_uq on public.entradas (empresa_id, chave_idempotencia)
  where chave_idempotencia is not null;
create index entradas_data_idx on public.entradas (empresa_id, data_entrada desc);

create table public.itens_entrada (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null references public.empresas (id) on delete cascade,
  entrada_id uuid not null,
  produto_id uuid not null,
  lote_id uuid,                              -- preenchido ao confirmar
  numero_lote text not null check (char_length(btrim(numero_lote)) between 1 and 60),
  quantidade numeric(14,3) not null check (quantidade > 0),
  data_fabricacao date,
  data_validade date,
  preco_compra numeric(14,2) check (preco_compra is null or preco_compra >= 0),
  localizacao_id uuid,
  foreign key (entrada_id, empresa_id) references public.entradas (id, empresa_id) on delete cascade,
  foreign key (produto_id, empresa_id) references public.produtos (id, empresa_id),
  foreign key (lote_id, empresa_id) references public.lotes (id, empresa_id),
  foreign key (localizacao_id, empresa_id) references public.localizacoes (id, empresa_id)
);
create index itens_entrada_entrada_idx on public.itens_entrada (entrada_id);

create table public.movimentacoes (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null references public.empresas (id) on delete cascade,
  tipo public.tipo_movimentacao not null,
  produto_id uuid not null,
  lote_id uuid not null,
  quantidade numeric(14,3) not null check (quantidade > 0),
  localizacao_origem_id uuid,
  localizacao_destino_id uuid,
  usuario_id uuid references auth.users (id) on delete set null,
  observacao text check (observacao is null or char_length(observacao) <= 500),
  chave_idempotencia text,
  criado_em timestamptz not null default now(),
  unique (id, empresa_id),
  foreign key (produto_id, empresa_id) references public.produtos (id, empresa_id),
  foreign key (lote_id, empresa_id) references public.lotes (id, empresa_id),
  foreign key (localizacao_origem_id, empresa_id) references public.localizacoes (id, empresa_id),
  foreign key (localizacao_destino_id, empresa_id) references public.localizacoes (id, empresa_id)
);
create unique index movimentacoes_idem_uq on public.movimentacoes (empresa_id, chave_idempotencia)
  where chave_idempotencia is not null;
create index movimentacoes_data_idx on public.movimentacoes (empresa_id, criado_em desc);
create index movimentacoes_produto_idx on public.movimentacoes (produto_id, criado_em desc);

create table public.perdas (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null references public.empresas (id) on delete cascade,
  produto_id uuid not null,
  lote_id uuid not null,
  quantidade numeric(14,3) not null check (quantidade > 0),
  motivo public.motivo_perda not null,
  valor_estimado numeric(14,2) check (valor_estimado is null or valor_estimado >= 0),
  observacoes text check (observacoes is null or char_length(observacoes) <= 1000),
  foto_path text,
  usuario_id uuid references auth.users (id) on delete set null,
  movimentacao_id uuid,
  chave_idempotencia text,
  ocorreu_em timestamptz not null default now(),
  criado_em timestamptz not null default now(),
  foreign key (produto_id, empresa_id) references public.produtos (id, empresa_id),
  foreign key (lote_id, empresa_id) references public.lotes (id, empresa_id),
  foreign key (movimentacao_id, empresa_id) references public.movimentacoes (id, empresa_id)
);
create unique index perdas_idem_uq on public.perdas (empresa_id, chave_idempotencia)
  where chave_idempotencia is not null;
create index perdas_data_idx on public.perdas (empresa_id, ocorreu_em desc);
