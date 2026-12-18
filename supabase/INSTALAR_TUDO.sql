-- ===== ARQUIVO: 0001_base.sql =====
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


-- ===== ARQUIVO: 0002_cadastros.sql =====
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


-- ===== ARQUIVO: 0003_estoque.sql =====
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


-- ===== ARQUIVO: 0004_operacao.sql =====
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


-- ===== ARQUIVO: 0005_auditoria.sql =====
-- =============================================================================
-- 0005 — Auditoria automática das operações importantes
-- Grava quem (auth.uid), o quê, quando e os valores antes/depois.
-- =============================================================================

create function public.registrar_auditoria() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_row jsonb;
  v_empresa uuid;
begin
  v_row := case when tg_op = 'DELETE' then to_jsonb(old) else to_jsonb(new) end;
  v_empresa := coalesce(
    (v_row ->> 'empresa_id')::uuid,
    case when tg_table_name = 'empresas' then (v_row ->> 'id')::uuid end
  );

  insert into public.historico_auditoria
    (empresa_id, usuario_id, tabela, registro_id, acao, dados_antes, dados_depois)
  values (
    v_empresa,
    (select auth.uid()),
    tg_table_name,
    (v_row ->> 'id')::uuid,
    tg_op,
    case when tg_op <> 'INSERT' then to_jsonb(old) end,
    case when tg_op <> 'DELETE' then to_jsonb(new) end
  );
  return null;
end $$;

revoke all on function public.registrar_auditoria() from public, anon, authenticated;

do $$
declare t text;
begin
  foreach t in array array[
    'empresas', 'membros_empresa', 'configuracoes', 'produtos', 'categorias',
    'localizacoes', 'fornecedores', 'lotes', 'entradas', 'perdas', 'tarefas'
  ] loop
    execute format(
      'create trigger %I after insert or update or delete on public.%I
         for each row execute function public.registrar_auditoria()',
      t || '_auditoria', t);
  end loop;
end $$;


-- ===== ARQUIVO: 0006_rls.sql =====
-- =============================================================================
-- 0006 — Row Level Security (RLS) e permissões
-- Regra geral: um usuário só enxerga/altera dados das empresas em que é membro.
-- Papéis: dono > gerente > funcionario.
-- Tabelas sensíveis (estoque, membros, auditoria) NÃO aceitam escrita direta do
-- cliente: só por funções RPC do servidor (SECURITY DEFINER) nas próximas fases.
-- =============================================================================

-- Nada para visitantes não autenticados.
revoke all on all tables in schema public from anon;
revoke all on all sequences in schema public from anon;
alter default privileges in schema public revoke all on tables from anon;
alter default privileges in schema public revoke all on sequences from anon;

alter table public.empresas enable row level security;
alter table public.perfis enable row level security;
alter table public.membros_empresa enable row level security;
alter table public.unidades_medida enable row level security;
alter table public.categorias enable row level security;
alter table public.localizacoes enable row level security;
alter table public.fornecedores enable row level security;
alter table public.produtos enable row level security;
alter table public.lotes enable row level security;
alter table public.entradas enable row level security;
alter table public.itens_entrada enable row level security;
alter table public.movimentacoes enable row level security;
alter table public.perdas enable row level security;
alter table public.configuracoes enable row level security;
alter table public.tarefas enable row level security;
alter table public.tarefas_historico enable row level security;
alter table public.notificacoes enable row level security;
alter table public.historico_auditoria enable row level security;

-- ---- empresas ---------------------------------------------------------------
create policy empresas_select on public.empresas for select to authenticated
  using (id in (select public.empresas_do_usuario()));
create policy empresas_update on public.empresas for update to authenticated
  using (public.tem_papel(id, array['dono']::public.papel_membro[]))
  with check (public.tem_papel(id, array['dono']::public.papel_membro[]));
-- Criar/excluir empresa: somente via função criar_empresa().
revoke insert, delete, update on public.empresas from authenticated;
grant update (nome, documento) on public.empresas to authenticated;

-- ---- perfis -----------------------------------------------------------------
create policy perfis_select on public.perfis for select to authenticated
  using (
    id = (select auth.uid())
    or id in (
      select m.usuario_id from public.membros_empresa m
      where m.empresa_id in (select public.empresas_do_usuario())
    )
  );
create policy perfis_update on public.perfis for update to authenticated
  using (id = (select auth.uid())) with check (id = (select auth.uid()));
revoke insert, delete, update on public.perfis from authenticated;
grant update (nome) on public.perfis to authenticated;

-- ---- membros_empresa (somente leitura pelo cliente) --------------------------
create policy membros_select on public.membros_empresa for select to authenticated
  using (empresa_id in (select public.empresas_do_usuario()));
revoke insert, update, delete on public.membros_empresa from authenticated;

-- ---- cadastros: leitura para todos os membros; escrita para gerente+ ---------
do $$
declare t text;
begin
  foreach t in array array['unidades_medida', 'categorias', 'localizacoes', 'fornecedores'] loop
    execute format($f$
      create policy %1$I_select on public.%1$I for select to authenticated
        using (empresa_id in (select public.empresas_do_usuario()));
      create policy %1$I_insert on public.%1$I for insert to authenticated
        with check (public.tem_papel(empresa_id, array['dono','gerente']::public.papel_membro[]));
      create policy %1$I_update on public.%1$I for update to authenticated
        using (public.tem_papel(empresa_id, array['dono','gerente']::public.papel_membro[]))
        with check (public.tem_papel(empresa_id, array['dono','gerente']::public.papel_membro[]));
      create policy %1$I_delete on public.%1$I for delete to authenticated
        using (public.tem_papel(empresa_id, array['dono','gerente']::public.papel_membro[]));
    $f$, t);
  end loop;
end $$;

-- ---- produtos: qualquer membro cadastra; gerente+ edita e exclui -------------
create policy produtos_select on public.produtos for select to authenticated
  using (empresa_id in (select public.empresas_do_usuario()));
create policy produtos_insert on public.produtos for insert to authenticated
  with check (empresa_id in (select public.empresas_do_usuario()));
create policy produtos_update on public.produtos for update to authenticated
  using (public.tem_papel(empresa_id, array['dono','gerente']::public.papel_membro[]))
  with check (public.tem_papel(empresa_id, array['dono','gerente']::public.papel_membro[]));
create policy produtos_delete on public.produtos for delete to authenticated
  using (public.tem_papel(empresa_id, array['dono','gerente']::public.papel_membro[]));

-- ---- estoque: SOMENTE LEITURA pelo cliente -----------------------------------
do $$
declare t text;
begin
  foreach t in array array['lotes', 'entradas', 'itens_entrada', 'movimentacoes', 'perdas'] loop
    execute format($f$
      create policy %1$I_select on public.%1$I for select to authenticated
        using (empresa_id in (select public.empresas_do_usuario()));
      revoke insert, update, delete on public.%1$I from authenticated;
    $f$, t);
  end loop;
end $$;

-- ---- configuracoes ------------------------------------------------------------
create policy configuracoes_select on public.configuracoes for select to authenticated
  using (empresa_id in (select public.empresas_do_usuario()));
create policy configuracoes_update on public.configuracoes for update to authenticated
  using (public.tem_papel(empresa_id, array['dono','gerente']::public.papel_membro[]))
  with check (public.tem_papel(empresa_id, array['dono','gerente']::public.papel_membro[]));
revoke insert, delete, update on public.configuracoes from authenticated;
grant update (alerta_validade_dias) on public.configuracoes to authenticated;

-- ---- tarefas (escrita de funcionário virá por RPC na Fase 9) -------------------
create policy tarefas_select on public.tarefas for select to authenticated
  using (empresa_id in (select public.empresas_do_usuario()));
create policy tarefas_insert on public.tarefas for insert to authenticated
  with check (public.tem_papel(empresa_id, array['dono','gerente']::public.papel_membro[]));
create policy tarefas_update on public.tarefas for update to authenticated
  using (public.tem_papel(empresa_id, array['dono','gerente']::public.papel_membro[]))
  with check (public.tem_papel(empresa_id, array['dono','gerente']::public.papel_membro[]));
create policy tarefas_delete on public.tarefas for delete to authenticated
  using (public.tem_papel(empresa_id, array['dono','gerente']::public.papel_membro[]));

create policy tarefas_hist_select on public.tarefas_historico for select to authenticated
  using (empresa_id in (select public.empresas_do_usuario()));
revoke insert, update, delete on public.tarefas_historico from authenticated;

-- ---- notificacoes: cada usuário vê e marca as suas ------------------------------
create policy notificacoes_select on public.notificacoes for select to authenticated
  using (usuario_id = (select auth.uid()) and empresa_id in (select public.empresas_do_usuario()));
create policy notificacoes_update on public.notificacoes for update to authenticated
  using (usuario_id = (select auth.uid()))
  with check (usuario_id = (select auth.uid()));
revoke insert, delete, update on public.notificacoes from authenticated;
grant update (lida_em) on public.notificacoes to authenticated;

-- ---- auditoria: leitura por gerente+, nunca escrita ------------------------------
create policy auditoria_select on public.historico_auditoria for select to authenticated
  using (public.tem_papel(empresa_id, array['dono','gerente']::public.papel_membro[]));
revoke insert, update, delete on public.historico_auditoria from authenticated;


-- ===== ARQUIVO: 0007_funcoes.sql =====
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


-- ===== ARQUIVO: 0008_storage.sql =====
-- =============================================================================
-- 0008 — Armazenamento de imagens (produtos e fotos de perdas)
-- Bucket PRIVADO. Convenção de caminho: "<empresa_id>/<arquivo>".
-- Cada empresa só lê e grava dentro da própria pasta.
-- =============================================================================

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('imagens', 'imagens', false, 5242880, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do nothing;

create policy imagens_select on storage.objects for select to authenticated
  using (
    bucket_id = 'imagens'
    and (storage.foldername(name))[1] in (select e::text from public.empresas_do_usuario() e)
  );

create policy imagens_insert on storage.objects for insert to authenticated
  with check (
    bucket_id = 'imagens'
    and (storage.foldername(name))[1] in (select e::text from public.empresas_do_usuario() e)
  );

create policy imagens_update on storage.objects for update to authenticated
  using (
    bucket_id = 'imagens'
    and public.tem_papel(
      case when (storage.foldername(name))[1] ~ '^[0-9a-f-]{36}$'
           then (storage.foldername(name))[1]::uuid end,
      array['dono', 'gerente']::public.papel_membro[])
  );

create policy imagens_delete on storage.objects for delete to authenticated
  using (
    bucket_id = 'imagens'
    and public.tem_papel(
      case when (storage.foldername(name))[1] ~ '^[0-9a-f-]{36}$'
           then (storage.foldername(name))[1]::uuid end,
      array['dono', 'gerente']::public.papel_membro[])
  );


-- ===== ARQUIVO: 0009_permissoes.sql =====
-- =============================================================================
-- 0009 — Permissões explícitas para o papel "authenticated"
-- O Supabase não concede acesso automático às tabelas novas do schema public.
-- Concedemos o acesso base e REAPLICAMOS as restrições da 0006: quem decide
-- o que cada usuário pode ver/alterar continua sendo o RLS (linha a linha).
-- =============================================================================

grant usage on schema public to authenticated;
grant select, insert, update, delete on all tables in schema public to authenticated;

-- Tabelas que o cliente NÃO pode alterar diretamente (só por funções do servidor).
revoke insert, update, delete on
  public.empresas, public.perfis, public.membros_empresa,
  public.lotes, public.entradas, public.itens_entrada,
  public.movimentacoes, public.perdas, public.configuracoes,
  public.tarefas_historico, public.notificacoes, public.historico_auditoria
from authenticated;

-- Exceções: somente estas colunas podem ser editadas (o RLS ainda se aplica).
grant update (nome, documento) on public.empresas to authenticated;
grant update (nome) on public.perfis to authenticated;
grant update (alerta_validade_dias) on public.configuracoes to authenticated;
grant update (lida_em) on public.notificacoes to authenticated;

-- Visitantes sem login continuam sem nenhum acesso.
revoke all on all tables in schema public from anon;
