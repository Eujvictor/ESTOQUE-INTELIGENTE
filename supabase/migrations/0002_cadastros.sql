-- =============================================================================
-- 0002 — Cadastros: unidades, categorias, localizações, fornecedores, produtos
-- "unique (id, empresa_id)" permite chaves estrangeiras compostas, que impedem
-- ligar, por engano ou má-fé, um registro de uma empresa a dados de outra.
-- =============================================================================

create table public.unidades_medida (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null references public.empresas (id) on delete cascade,
  sigla text not null check (char_length(btrim(sigla)) between 1 and 10),
  nome text not null check (char_length(btrim(nome)) between 1 and 60),
  unique (id, empresa_id),
  unique (empresa_id, sigla)
);

create table public.categorias (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null references public.empresas (id) on delete cascade,
  nome text not null check (char_length(btrim(nome)) between 1 and 80),
  ativa boolean not null default true,
  criado_em timestamptz not null default now(),
  unique (id, empresa_id)
);
create unique index categorias_nome_uq on public.categorias (empresa_id, lower(nome));

create table public.localizacoes (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null references public.empresas (id) on delete cascade,
  nome text not null check (char_length(btrim(nome)) between 1 and 80),
  tipo public.tipo_localizacao not null default 'deposito',
  descricao text check (descricao is null or char_length(descricao) <= 300),
  ativa boolean not null default true,
  criado_em timestamptz not null default now(),
  unique (id, empresa_id)
);
create unique index localizacoes_nome_uq on public.localizacoes (empresa_id, lower(nome));

create table public.fornecedores (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null references public.empresas (id) on delete cascade,
  nome text not null check (char_length(btrim(nome)) between 1 and 120),
  documento text check (documento is null or char_length(documento) <= 30),
  telefone text check (telefone is null or char_length(telefone) <= 30),
  email text check (email is null or char_length(email) <= 160),
  ativo boolean not null default true,
  criado_em timestamptz not null default now(),
  unique (id, empresa_id)
);
create index fornecedores_empresa_idx on public.fornecedores (empresa_id);

create table public.produtos (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null references public.empresas (id) on delete cascade,
  nome text not null check (char_length(btrim(nome)) between 1 and 160),
  marca text check (marca is null or char_length(marca) <= 80),
  codigo_barras text check (codigo_barras is null or codigo_barras ~ '^[0-9A-Za-z\-]{4,32}$'),
  categoria_id uuid,
  unidade_id uuid,
  localizacao_id uuid,
  descricao text check (descricao is null or char_length(descricao) <= 1000),
  imagem_path text,                        -- caminho no Supabase Storage
  estoque_minimo numeric(14,3) not null default 0 check (estoque_minimo >= 0),
  estoque_maximo numeric(14,3) check (estoque_maximo is null or estoque_maximo >= estoque_minimo),
  controla_validade boolean not null default true,
  ativo boolean not null default true,
  criado_por uuid references auth.users (id) on delete set null,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now(),
  unique (id, empresa_id),
  foreign key (categoria_id, empresa_id) references public.categorias (id, empresa_id),
  foreign key (unidade_id, empresa_id) references public.unidades_medida (id, empresa_id),
  foreign key (localizacao_id, empresa_id) references public.localizacoes (id, empresa_id)
);
create trigger produtos_atualizado before update on public.produtos
  for each row execute function public.set_atualizado_em();
-- Mesmo código de barras não pode repetir dentro da mesma empresa.
create unique index produtos_barras_uq on public.produtos (empresa_id, codigo_barras)
  where codigo_barras is not null;
create index produtos_nome_idx on public.produtos (empresa_id, lower(nome));
create index produtos_categoria_idx on public.produtos (categoria_id);
