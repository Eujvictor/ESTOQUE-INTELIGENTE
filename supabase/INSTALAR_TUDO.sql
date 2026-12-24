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
-- =============================================================================
-- 0010 — Indicadores do Dashboard
-- Uma única chamada calcula tudo com a data de hoje (fuso de Brasília).
-- SECURITY INVOKER: roda com as permissões de quem chama, então o RLS continua
-- valendo; além disso, exigimos que o usuário seja membro da empresa pedida.
--
-- Regras (aprovadas):
--  * vencido ........ lote com saldo > 0 e validade anterior a hoje
--  * a vencer ....... lote com saldo > 0 e validade entre hoje e hoje + N dias
--                     (N = prazos configurados da empresa, ex.: 7, 15, 30, 60)
--  * estoque baixo .. produto ativo, saldo total > 0 e <= estoque mínimo
--  * sem estoque .... produto ativo com saldo total = 0
--  * perdas ......... últimos 30 dias
--  * tarefa atrasada. pendente/em andamento com prazo já vencido
-- =============================================================================

create function public.dashboard_resumo(p_empresa uuid) returns jsonb
language plpgsql stable set search_path = '' as $$
declare
  v_hoje date := (now() at time zone 'America/Sao_Paulo')::date;
  v_dias integer[];
  v_resultado jsonb;
begin
  if p_empresa is null or p_empresa not in (select public.empresas_do_usuario()) then
    raise exception 'Acesso negado.' using errcode = '42501';
  end if;

  select coalesce(
           (select array(select distinct d from unnest(c.alerta_validade_dias) d order by d)
              from public.configuracoes c where c.empresa_id = p_empresa),
           '{7,15,30,60}')
    into v_dias;

  with saldo as (
    select p.id, p.estoque_minimo,
           coalesce((select sum(l.quantidade_disponivel) from public.lotes l
                      where l.produto_id = p.id and l.empresa_id = p.empresa_id), 0) as total
      from public.produtos p
     where p.empresa_id = p_empresa and p.ativo
  )
  select jsonb_build_object(
    'hoje', v_hoje,
    'total_produtos', (select count(*) from saldo),
    'em_estoque',     (select count(*) from saldo where total > 0),
    'sem_estoque',    (select count(*) from saldo where total = 0),
    'estoque_baixo',  (select count(*) from saldo where total > 0 and total <= estoque_minimo),
    'vencidos', (select count(*) from public.lotes l
                  where l.empresa_id = p_empresa and l.quantidade_disponivel > 0
                    and l.data_validade < v_hoje),
    'a_vencer', (select coalesce(jsonb_agg(jsonb_build_object(
                    'dias', d,
                    'lotes', (select count(*) from public.lotes l
                               where l.empresa_id = p_empresa and l.quantidade_disponivel > 0
                                 and l.data_validade >= v_hoje and l.data_validade <= v_hoje + d)
                  ) order by d), '[]'::jsonb) from unnest(v_dias) d),
    'perdas_30d', (select jsonb_build_object(
                      'registros', count(*),
                      'valor', coalesce(sum(valor_estimado), 0))
                    from public.perdas
                   where empresa_id = p_empresa and ocorreu_em >= now() - interval '30 days'),
    'tarefas_pendentes', (select count(*) from public.tarefas
                           where empresa_id = p_empresa and status in ('pendente', 'em_andamento')),
    'tarefas_atrasadas', (select count(*) from public.tarefas
                           where empresa_id = p_empresa and status in ('pendente', 'em_andamento')
                             and prazo < now()),
    'movimentacoes_recentes', (select coalesce(jsonb_agg(m order by m.criado_em desc), '[]'::jsonb)
                                from (select mv.id, mv.tipo, mv.quantidade, mv.criado_em,
                                             pr.nome as produto, pf.nome as usuario
                                        from public.movimentacoes mv
                                        join public.produtos pr
                                          on pr.id = mv.produto_id and pr.empresa_id = mv.empresa_id
                                        left join public.perfis pf on pf.id = mv.usuario_id
                                       where mv.empresa_id = p_empresa
                                       order by mv.criado_em desc
                                       limit 8) m)
  ) into v_resultado;

  return v_resultado;
end $$;

revoke all on function public.dashboard_resumo(uuid) from public, anon;
grant execute on function public.dashboard_resumo(uuid) to authenticated;
-- =============================================================================
-- 0011 — Lotes e validades (FEFO)
-- O cliente NÃO altera "lotes" nem "movimentacoes" diretamente. Toda mudança de
-- saldo passa por funções do servidor, que gravam lote + movimentação juntos.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- registrar_lote: cadastra um lote com saldo inicial e registra a entrada.
-- Qualquer membro da empresa pode registrar. p_chave evita registro duplicado
-- (duplo clique / reenvio): repetir a mesma chave devolve o lote já criado.
-- -----------------------------------------------------------------------------
create or replace function public.registrar_lote(
  p_empresa uuid,
  p_produto uuid,
  p_numero_lote text,
  p_quantidade numeric,
  p_validade date default null,
  p_fabricacao date default null,
  p_recebimento date default null,
  p_chave text default null
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := (select auth.uid());
  v_hoje date := (now() at time zone 'America/Sao_Paulo')::date;
  v_produto record;
  v_lote uuid;
begin
  if v_user is null then
    raise exception 'Usuário não autenticado.' using errcode = '28000';
  end if;
  if p_empresa is null or p_empresa not in (select public.empresas_do_usuario()) then
    raise exception 'Acesso negado.' using errcode = '42501';
  end if;

  -- Reenvio da mesma operação: devolve o resultado anterior.
  if p_chave is not null then
    select m.lote_id into v_lote from public.movimentacoes m
     where m.empresa_id = p_empresa and m.chave_idempotencia = p_chave;
    if found then
      return jsonb_build_object('lote_id', v_lote, 'repetido', true);
    end if;
  end if;

  select id, ativo, controla_validade into v_produto
    from public.produtos where id = p_produto and empresa_id = p_empresa;
  if not found then
    raise exception 'Produto não encontrado.' using errcode = '23503';
  end if;
  if not v_produto.ativo then
    raise exception 'Este produto está inativo. Reative-o para registrar lotes.' using errcode = '22023';
  end if;
  if p_numero_lote is null or char_length(btrim(p_numero_lote)) not between 1 and 60 then
    raise exception 'Informe o número do lote (até 60 caracteres).' using errcode = '22023';
  end if;
  if p_quantidade is null or p_quantidade <= 0 or p_quantidade > 99999999 then
    raise exception 'A quantidade deve ser maior que zero.' using errcode = '22023';
  end if;
  if v_produto.controla_validade and p_validade is null then
    raise exception 'Informe a data de validade: este produto controla validade.' using errcode = '22023';
  end if;
  if p_fabricacao is not null and p_validade is not null and p_validade < p_fabricacao then
    raise exception 'A validade não pode ser anterior à fabricação.' using errcode = '22023';
  end if;
  if p_fabricacao is not null and p_fabricacao > v_hoje then
    raise exception 'A data de fabricação não pode estar no futuro.' using errcode = '22023';
  end if;

  begin
    insert into public.lotes (empresa_id, produto_id, numero_lote, quantidade_recebida,
                              quantidade_disponivel, data_recebimento, data_fabricacao, data_validade)
    values (p_empresa, p_produto, btrim(p_numero_lote), p_quantidade, p_quantidade,
            coalesce(p_recebimento, v_hoje), p_fabricacao, p_validade)
    returning id into v_lote;

    insert into public.movimentacoes (empresa_id, tipo, produto_id, lote_id, quantidade,
                                      usuario_id, observacao, chave_idempotencia)
    values (p_empresa, 'entrada', p_produto, v_lote, p_quantidade, v_user,
            'Cadastro de lote', p_chave);
  exception when unique_violation then
    -- Outra requisição com a mesma chave chegou primeiro.
    select m.lote_id into v_lote from public.movimentacoes m
     where m.empresa_id = p_empresa and m.chave_idempotencia = p_chave;
    if v_lote is null then raise; end if;
    return jsonb_build_object('lote_id', v_lote, 'repetido', true);
  end;

  return jsonb_build_object('lote_id', v_lote, 'repetido', false);
end $$;

-- -----------------------------------------------------------------------------
-- listar_lotes: consulta com filtros e a ordem FEFO (vence primeiro, sai primeiro).
--   p_situacao: todos (com saldo) | vencidos | a_vencer (usa p_dias) | sem_validade | esgotados
--   fefo_posicao: 1 = o lote que deve sair primeiro daquele produto.
-- -----------------------------------------------------------------------------
create or replace function public.listar_lotes(
  p_empresa uuid,
  p_produto uuid default null,
  p_situacao text default 'todos',
  p_dias integer default null,
  p_busca text default null,
  p_limite integer default 25,
  p_offset integer default 0
) returns jsonb
language plpgsql stable set search_path = '' as $$
declare
  v_hoje date := (now() at time zone 'America/Sao_Paulo')::date;
  v_busca text := nullif(btrim(coalesce(p_busca, '')), '');
  v_limite integer := least(greatest(coalesce(p_limite, 25), 1), 100);
  v_offset integer := greatest(coalesce(p_offset, 0), 0);
  v_resultado jsonb;
begin
  if p_empresa is null or p_empresa not in (select public.empresas_do_usuario()) then
    raise exception 'Acesso negado.' using errcode = '42501';
  end if;
  if p_situacao not in ('todos', 'vencidos', 'a_vencer', 'sem_validade', 'esgotados') then
    raise exception 'Situação inválida.' using errcode = '22023';
  end if;
  if p_situacao = 'a_vencer' and (p_dias is null or p_dias < 0) then
    raise exception 'Informe o prazo em dias.' using errcode = '22023';
  end if;
  if v_busca is not null then
    v_busca := '%' || replace(replace(replace(v_busca, '\', '\\'), '%', '\%'), '_', '\_') || '%';
  end if;

  with base as (
    select l.id, l.produto_id, l.numero_lote, l.quantidade_recebida, l.quantidade_disponivel,
           l.data_recebimento, l.data_fabricacao, l.data_validade, l.status, l.criado_em,
           p.nome as produto_nome, p.marca as produto_marca, p.codigo_barras as produto_codigo,
           case when l.quantidade_disponivel > 0 then
             row_number() over (
               partition by l.produto_id, (l.quantidade_disponivel > 0)
               order by l.data_validade nulls last, l.data_recebimento, l.criado_em)
           end as fefo_posicao
      from public.lotes l
      join public.produtos p on p.id = l.produto_id and p.empresa_id = l.empresa_id
     where l.empresa_id = p_empresa
       and (p_produto is null or l.produto_id = p_produto)
  ),
  filtrado as (
    select b.*, (b.data_validade - v_hoje) as dias_para_vencer
      from base b
     where (
            (p_situacao = 'todos' and b.quantidade_disponivel > 0)
         or (p_situacao = 'vencidos' and b.quantidade_disponivel > 0 and b.data_validade < v_hoje)
         or (p_situacao = 'a_vencer' and b.quantidade_disponivel > 0
             and b.data_validade >= v_hoje and b.data_validade <= v_hoje + p_dias)
         or (p_situacao = 'sem_validade' and b.quantidade_disponivel > 0 and b.data_validade is null)
         or (p_situacao = 'esgotados' and b.quantidade_disponivel = 0)
       )
       and (v_busca is null
            or b.produto_nome ilike v_busca escape '\'
            or b.produto_marca ilike v_busca escape '\'
            or b.produto_codigo ilike v_busca escape '\'
            or b.numero_lote ilike v_busca escape '\')
  )
  select jsonb_build_object(
    'hoje', v_hoje,
    'total', (select count(*) from filtrado),
    'itens', coalesce((
      select jsonb_agg(to_jsonb(x) order by x.ordem)
        from (
          select f.id, f.produto_id, f.produto_nome, f.produto_marca, f.produto_codigo,
                 f.numero_lote, f.quantidade_recebida, f.quantidade_disponivel,
                 f.data_recebimento, f.data_fabricacao, f.data_validade, f.dias_para_vencer,
                 f.status, f.fefo_posicao,
                 row_number() over (order by
                   case when p_situacao = 'esgotados' then null else f.data_validade end nulls last,
                   case when p_situacao = 'esgotados' then f.criado_em end desc,
                   f.data_recebimento, f.produto_nome, f.id) as ordem
            from filtrado f
           order by ordem
           limit v_limite offset v_offset
        ) x
    ), '[]'::jsonb)
  ) into v_resultado;

  return v_resultado;
end $$;

-- -----------------------------------------------------------------------------
-- historico_lote: todas as movimentações de um lote, da mais recente à mais antiga.
-- -----------------------------------------------------------------------------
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
     where m.empresa_id = p_empresa and m.lote_id = p_lote
  ), '[]'::jsonb);
end $$;

revoke all on function public.registrar_lote(uuid, uuid, text, numeric, date, date, date, text) from public, anon;
revoke all on function public.listar_lotes(uuid, uuid, text, integer, text, integer, integer) from public, anon;
revoke all on function public.historico_lote(uuid, uuid) from public, anon;
grant execute on function public.registrar_lote(uuid, uuid, text, numeric, date, date, date, text) to authenticated;
grant execute on function public.listar_lotes(uuid, uuid, text, integer, text, integer, integer) to authenticated;
grant execute on function public.historico_lote(uuid, uuid) to authenticated;
-- =============================================================================
-- 0012 — Entradas (recebimento), saídas (FEFO) e histórico de movimentações
-- Toda alteração de saldo é feita aqui, no servidor, numa única transação:
-- lote + movimentação (+ entrada) ou falham juntos. Nunca há saldo sem histórico.
-- =============================================================================

-- Liga cada movimentação de entrada ao recebimento que a originou.
alter table public.movimentacoes add column if not exists entrada_id uuid;
do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'movimentacoes_entrada_fk') then
    alter table public.movimentacoes
      add constraint movimentacoes_entrada_fk
      foreign key (entrada_id, empresa_id) references public.entradas (id, empresa_id);
  end if;
end $$;
create index if not exists movimentacoes_entrada_idx on public.movimentacoes (entrada_id) where entrada_id is not null;

-- -----------------------------------------------------------------------------
-- registrar_entrada: confirma um recebimento com vários itens.
--   p_itens: [{produto_id, numero_lote, quantidade, data_validade, data_fabricacao, preco_compra}, ...]
--   Se já existir lote do mesmo produto, mesmo número e mesma validade, o saldo é SOMADO
--   a ele (mesmo lote recebido de novo) em vez de criar um lote repetido.
--   p_chave: repetir a mesma chave devolve a entrada já registrada (sem duplicar).
-- -----------------------------------------------------------------------------
create or replace function public.registrar_entrada(
  p_empresa uuid,
  p_fornecedor uuid,
  p_data date,
  p_observacoes text,
  p_itens jsonb,
  p_chave text default null
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := (select auth.uid());
  v_hoje date := (now() at time zone 'America/Sao_Paulo')::date;
  v_data date := coalesce(p_data, (now() at time zone 'America/Sao_Paulo')::date);
  v_entrada uuid;
  v_item jsonb;
  v_n integer := 0;
  v_produto record;
  v_lote uuid;
  v_numero text;
  v_qtd numeric;
  v_validade date;
  v_fabricacao date;
  v_preco numeric;
begin
  if v_user is null then
    raise exception 'Usuário não autenticado.' using errcode = '28000';
  end if;
  if p_empresa is null or p_empresa not in (select public.empresas_do_usuario()) then
    raise exception 'Acesso negado.' using errcode = '42501';
  end if;

  if p_chave is not null then
    select e.id into v_entrada from public.entradas e
     where e.empresa_id = p_empresa and e.chave_idempotencia = p_chave;
    if found then
      return jsonb_build_object('entrada_id', v_entrada, 'repetido', true);
    end if;
  end if;

  if p_itens is null or jsonb_typeof(p_itens) <> 'array' or jsonb_array_length(p_itens) = 0 then
    raise exception 'Adicione pelo menos um produto ao recebimento.' using errcode = '22023';
  end if;
  if jsonb_array_length(p_itens) > 100 then
    raise exception 'Um recebimento pode ter no máximo 100 itens.' using errcode = '22023';
  end if;
  if v_data > v_hoje then
    raise exception 'A data de entrada não pode estar no futuro.' using errcode = '22023';
  end if;
  if p_observacoes is not null and char_length(p_observacoes) > 1000 then
    raise exception 'As observações podem ter no máximo 1000 caracteres.' using errcode = '22023';
  end if;
  if p_fornecedor is not null and not exists (
       select 1 from public.fornecedores f where f.id = p_fornecedor and f.empresa_id = p_empresa) then
    raise exception 'Fornecedor não encontrado.' using errcode = '23503';
  end if;

  begin
    insert into public.entradas (empresa_id, fornecedor_id, data_entrada, status, observacoes,
                                 chave_idempotencia, criado_por, confirmada_por, confirmada_em)
    values (p_empresa, p_fornecedor, v_data, 'confirmada', nullif(btrim(coalesce(p_observacoes, '')), ''),
            p_chave, v_user, v_user, now())
    returning id into v_entrada;

    for v_item in select value from jsonb_array_elements(p_itens) loop
      v_n := v_n + 1;
      begin
        v_numero := btrim(coalesce(v_item ->> 'numero_lote', ''));
        v_qtd := (v_item ->> 'quantidade')::numeric;
        v_validade := nullif(v_item ->> 'data_validade', '')::date;
        v_fabricacao := nullif(v_item ->> 'data_fabricacao', '')::date;
        v_preco := nullif(v_item ->> 'preco_compra', '')::numeric;
        select id, ativo, controla_validade into v_produto
          from public.produtos where id = (v_item ->> 'produto_id')::uuid and empresa_id = p_empresa;
      exception when invalid_text_representation or invalid_datetime_format
                     or datetime_field_overflow or numeric_value_out_of_range or null_value_not_allowed then
        raise exception 'Item %: algum valor informado é inválido.', v_n using errcode = '22023';
      end;

      if v_produto.id is null then
        raise exception 'Item %: produto não encontrado.', v_n using errcode = '22023';
      end if;
      if not v_produto.ativo then
        raise exception 'Item %: o produto está inativo.', v_n using errcode = '22023';
      end if;
      if char_length(v_numero) not between 1 and 60 then
        raise exception 'Item %: informe o número do lote (até 60 caracteres).', v_n using errcode = '22023';
      end if;
      if v_qtd is null or v_qtd <= 0 or v_qtd > 99999999 then
        raise exception 'Item %: a quantidade deve ser maior que zero.', v_n using errcode = '22023';
      end if;
      if v_preco is not null and (v_preco < 0 or v_preco > 99999999) then
        raise exception 'Item %: preço de compra inválido.', v_n using errcode = '22023';
      end if;
      if v_produto.controla_validade and v_validade is null then
        raise exception 'Item %: informe a validade (o produto controla validade).', v_n using errcode = '22023';
      end if;
      if v_fabricacao is not null and v_validade is not null and v_validade < v_fabricacao then
        raise exception 'Item %: a validade não pode ser anterior à fabricação.', v_n using errcode = '22023';
      end if;
      if v_fabricacao is not null and v_fabricacao > v_hoje then
        raise exception 'Item %: a fabricação não pode estar no futuro.', v_n using errcode = '22023';
      end if;

      -- Mesmo produto + mesmo lote + mesma validade: soma no lote existente.
      select l.id into v_lote from public.lotes l
       where l.empresa_id = p_empresa and l.produto_id = v_produto.id
         and l.numero_lote = v_numero and l.data_validade is not distinct from v_validade
       for update;
      if found then
        update public.lotes
           set quantidade_recebida = quantidade_recebida + v_qtd,
               quantidade_disponivel = quantidade_disponivel + v_qtd,
               status = 'ativo',
               data_fabricacao = coalesce(data_fabricacao, v_fabricacao)
         where id = v_lote;
      else
        insert into public.lotes (empresa_id, produto_id, numero_lote, quantidade_recebida,
                                  quantidade_disponivel, data_recebimento, data_fabricacao, data_validade)
        values (p_empresa, v_produto.id, v_numero, v_qtd, v_qtd, v_data, v_fabricacao, v_validade)
        returning id into v_lote;
      end if;

      insert into public.itens_entrada (empresa_id, entrada_id, produto_id, lote_id, numero_lote,
                                        quantidade, data_fabricacao, data_validade, preco_compra)
      values (p_empresa, v_entrada, v_produto.id, v_lote, v_numero, v_qtd, v_fabricacao, v_validade, v_preco);

      insert into public.movimentacoes (empresa_id, tipo, produto_id, lote_id, quantidade,
                                        usuario_id, observacao, entrada_id)
      values (p_empresa, 'entrada', v_produto.id, v_lote, v_qtd, v_user, 'Recebimento', v_entrada);
    end loop;
  exception when unique_violation then
    -- Outra requisição com a mesma chave chegou primeiro.
    select e.id into v_entrada from public.entradas e
     where e.empresa_id = p_empresa and e.chave_idempotencia = p_chave;
    if v_entrada is null then raise; end if;
    return jsonb_build_object('entrada_id', v_entrada, 'repetido', true);
  end;

  return jsonb_build_object('entrada_id', v_entrada, 'repetido', false, 'itens', v_n);
end $$;

-- -----------------------------------------------------------------------------
-- registrar_saida: baixa de estoque.
--   Sem p_lote: usa FEFO (lotes que vencem primeiro), pulando lotes vencidos.
--   Com p_lote: baixa nesse lote (não pode estar vencido).
--   Se faltar saldo, NADA é alterado.
-- -----------------------------------------------------------------------------
create or replace function public.registrar_saida(
  p_empresa uuid,
  p_produto uuid,
  p_quantidade numeric,
  p_lote uuid default null,
  p_motivo text default 'Saída',
  p_chave text default null
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := (select auth.uid());
  v_hoje date := (now() at time zone 'America/Sao_Paulo')::date;
  v_motivo text := left(btrim(coalesce(nullif(btrim(coalesce(p_motivo, '')), ''), 'Saída')), 500);
  v_restante numeric := p_quantidade;
  v_take numeric;
  v_lote record;
  v_i integer := 0;
  v_usados jsonb := '[]'::jsonb;
  v_disponivel numeric;
  v_vencido numeric;
begin
  if v_user is null then
    raise exception 'Usuário não autenticado.' using errcode = '28000';
  end if;
  if p_empresa is null or p_empresa not in (select public.empresas_do_usuario()) then
    raise exception 'Acesso negado.' using errcode = '42501';
  end if;

  if p_chave is not null and exists (
       select 1 from public.movimentacoes m
        where m.empresa_id = p_empresa and m.chave_idempotencia = p_chave || '#1') then
    return jsonb_build_object('repetido', true);
  end if;

  if p_quantidade is null or p_quantidade <= 0 or p_quantidade > 99999999 then
    raise exception 'A quantidade deve ser maior que zero.' using errcode = '22023';
  end if;
  if not exists (select 1 from public.produtos where id = p_produto and empresa_id = p_empresa) then
    raise exception 'Produto não encontrado.' using errcode = '23503';
  end if;

  -- Confere o saldo ANTES de mexer em qualquer lote (e explica o motivo se faltar).
  select coalesce(sum(l.quantidade_disponivel) filter (where l.data_validade is null or l.data_validade >= v_hoje), 0),
         coalesce(sum(l.quantidade_disponivel) filter (where l.data_validade < v_hoje), 0)
    into v_disponivel, v_vencido
    from public.lotes l
   where l.empresa_id = p_empresa and l.produto_id = p_produto and (p_lote is null or l.id = p_lote);
  if v_disponivel < p_quantidade then
    raise exception 'Saldo insuficiente. Disponível para saída: %.%', trim_scale(v_disponivel),
      case when v_vencido > 0 then format(' Há também %s vencido, que não pode sair: registre como perda.', trim_scale(v_vencido)) else '' end
      using errcode = '22023';
  end if;

  begin
    for v_lote in
      select l.id, l.numero_lote, l.quantidade_disponivel, l.data_validade
        from public.lotes l
       where l.empresa_id = p_empresa and l.produto_id = p_produto
         and l.quantidade_disponivel > 0
         and (p_lote is null or l.id = p_lote)
         and (l.data_validade is null or l.data_validade >= v_hoje)
       order by l.data_validade nulls last, l.data_recebimento, l.criado_em
       for update
    loop
      exit when v_restante <= 0;
      v_take := least(v_restante, v_lote.quantidade_disponivel);
      v_i := v_i + 1;

      update public.lotes
         set quantidade_disponivel = quantidade_disponivel - v_take,
             status = case when quantidade_disponivel - v_take = 0 then 'esgotado' else status end
       where id = v_lote.id;

      insert into public.movimentacoes (empresa_id, tipo, produto_id, lote_id, quantidade,
                                        usuario_id, observacao, chave_idempotencia)
      values (p_empresa, 'saida', p_produto, v_lote.id, v_take, v_user, v_motivo,
              case when p_chave is null then null else p_chave || '#' || v_i end);

      v_usados := v_usados || jsonb_build_object('lote_id', v_lote.id, 'numero_lote', v_lote.numero_lote, 'quantidade', v_take);
      v_restante := v_restante - v_take;
    end loop;
  exception when unique_violation then
    return jsonb_build_object('repetido', true);
  end;

  if v_restante > 0 then
    -- Só ocorreria se outro usuário baixasse o mesmo lote ao mesmo tempo; tudo é desfeito.
    raise exception 'O saldo mudou durante a operação. Tente novamente.' using errcode = '22023';
  end if;

  return jsonb_build_object('repetido', false, 'total', p_quantidade, 'lotes', v_usados);
end $$;

-- -----------------------------------------------------------------------------
-- Consultas de histórico
-- -----------------------------------------------------------------------------
create or replace function public.listar_movimentacoes(
  p_empresa uuid,
  p_tipo text default null,
  p_de date default null,
  p_ate date default null,
  p_busca text default null,
  p_limite integer default 25,
  p_offset integer default 0
) returns jsonb
language plpgsql stable set search_path = '' as $$
declare
  v_busca text := nullif(btrim(coalesce(p_busca, '')), '');
  v_limite integer := least(greatest(coalesce(p_limite, 25), 1), 100);
  v_offset integer := greatest(coalesce(p_offset, 0), 0);
  v_resultado jsonb;
begin
  if p_empresa is null or p_empresa not in (select public.empresas_do_usuario()) then
    raise exception 'Acesso negado.' using errcode = '42501';
  end if;
  if p_tipo is not null and p_tipo not in ('entrada', 'saida', 'perda', 'transferencia', 'ajuste') then
    raise exception 'Tipo inválido.' using errcode = '22023';
  end if;
  if v_busca is not null then
    v_busca := '%' || replace(replace(replace(v_busca, '\', '\\'), '%', '\%'), '_', '\_') || '%';
  end if;

  with f as (
    select m.id, m.tipo, m.quantidade, m.observacao, m.criado_em, m.entrada_id,
           p.nome as produto_nome, l.numero_lote, pf.nome as usuario
      from public.movimentacoes m
      join public.produtos p on p.id = m.produto_id and p.empresa_id = m.empresa_id
      join public.lotes l on l.id = m.lote_id and l.empresa_id = m.empresa_id
      left join public.perfis pf on pf.id = m.usuario_id
     where m.empresa_id = p_empresa
       and (p_tipo is null or m.tipo::text = p_tipo)
       and (p_de is null or (m.criado_em at time zone 'America/Sao_Paulo')::date >= p_de)
       and (p_ate is null or (m.criado_em at time zone 'America/Sao_Paulo')::date <= p_ate)
       and (v_busca is null or p.nome ilike v_busca escape '\' or l.numero_lote ilike v_busca escape '\'
            or coalesce(p.codigo_barras, '') ilike v_busca escape '\')
  )
  select jsonb_build_object(
    'total', (select count(*) from f),
    'itens', coalesce((select jsonb_agg(to_jsonb(x) order by x.criado_em desc, x.id)
                         from (select * from f order by criado_em desc, id limit v_limite offset v_offset) x),
                      '[]'::jsonb)
  ) into v_resultado;
  return v_resultado;
end $$;

create or replace function public.listar_entradas(p_empresa uuid, p_limite integer default 25, p_offset integer default 0)
returns jsonb
language plpgsql stable set search_path = '' as $$
declare
  v_limite integer := least(greatest(coalesce(p_limite, 25), 1), 100);
  v_offset integer := greatest(coalesce(p_offset, 0), 0);
begin
  if p_empresa is null or p_empresa not in (select public.empresas_do_usuario()) then
    raise exception 'Acesso negado.' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'total', (select count(*) from public.entradas where empresa_id = p_empresa),
    'itens', coalesce((
      select jsonb_agg(to_jsonb(x) order by x.data_entrada desc, x.criado_em desc, x.id)
        from (
          select e.id, e.data_entrada, e.criado_em, e.observacoes, f.nome as fornecedor, pf.nome as usuario,
                 (select count(*) from public.itens_entrada i where i.entrada_id = e.id) as qtd_itens,
                 (select sum(i.quantidade * i.preco_compra) from public.itens_entrada i where i.entrada_id = e.id) as valor_total
            from public.entradas e
            left join public.fornecedores f on f.id = e.fornecedor_id and f.empresa_id = e.empresa_id
            left join public.perfis pf on pf.id = e.criado_por
           where e.empresa_id = p_empresa
           order by e.data_entrada desc, e.criado_em desc, e.id
           limit v_limite offset v_offset
        ) x), '[]'::jsonb));
end $$;

create or replace function public.detalhe_entrada(p_empresa uuid, p_entrada uuid) returns jsonb
language plpgsql stable set search_path = '' as $$
begin
  if p_empresa is null or p_empresa not in (select public.empresas_do_usuario()) then
    raise exception 'Acesso negado.' using errcode = '42501';
  end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
             'id', i.id, 'produto', p.nome, 'numero_lote', i.numero_lote, 'quantidade', i.quantidade,
             'data_validade', i.data_validade, 'preco_compra', i.preco_compra) order by p.nome, i.numero_lote)
      from public.itens_entrada i
      join public.produtos p on p.id = i.produto_id and p.empresa_id = i.empresa_id
     where i.empresa_id = p_empresa and i.entrada_id = p_entrada
  ), '[]'::jsonb);
end $$;

revoke all on function public.registrar_entrada(uuid, uuid, date, text, jsonb, text) from public, anon;
revoke all on function public.registrar_saida(uuid, uuid, numeric, uuid, text, text) from public, anon;
revoke all on function public.listar_movimentacoes(uuid, text, date, date, text, integer, integer) from public, anon;
revoke all on function public.listar_entradas(uuid, integer, integer) from public, anon;
revoke all on function public.detalhe_entrada(uuid, uuid) from public, anon;
grant execute on function public.registrar_entrada(uuid, uuid, date, text, jsonb, text) to authenticated;
grant execute on function public.registrar_saida(uuid, uuid, numeric, uuid, text, text) to authenticated;
grant execute on function public.listar_movimentacoes(uuid, text, date, date, text, integer, integer) to authenticated;
grant execute on function public.listar_entradas(uuid, integer, integer) to authenticated;
grant execute on function public.detalhe_entrada(uuid, uuid) to authenticated;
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
-- =============================================================================
-- 0015 — Relatórios (somente leitura)
-- Só dono e gerente. Todas as funções conferem o papel no servidor.
-- Datas no fuso de Brasília. Cada lista traz no máximo 5000 linhas.
-- Pode ser executada mais de uma vez sem erro.
-- =============================================================================

-- Confere papel e período; devolve (de, ate) já ajustados.
create or replace function public.relatorio_periodo(p_empresa uuid, p_de date, p_ate date)
returns date[]
language plpgsql stable security definer set search_path = '' as $$
declare
  v_hoje date := (now() at time zone 'America/Sao_Paulo')::date;
  v_ate date := coalesce(p_ate, v_hoje);
  v_de date := coalesce(p_de, coalesce(p_ate, v_hoje) - 29);
begin
  if (select auth.uid()) is null then
    raise exception 'Usuário não autenticado.' using errcode = '28000';
  end if;
  if p_empresa is null or not public.tem_papel(p_empresa, array['dono', 'gerente']::public.papel_membro[]) then
    raise exception 'Somente dono ou gerente pode ver relatórios.' using errcode = '42501';
  end if;
  if v_ate < v_de then
    raise exception 'A data final deve ser igual ou depois da inicial.' using errcode = '22023';
  end if;
  if v_ate - v_de > 366 then
    raise exception 'Escolha um período de no máximo 1 ano.' using errcode = '22023';
  end if;
  return array[v_de, v_ate];
end $$;
-- Só confere permissão e devolve datas (não lê dados): pode ser chamada por quem está logado.
revoke all on function public.relatorio_periodo(uuid, date, date) from public, anon;
grant execute on function public.relatorio_periodo(uuid, date, date) to authenticated;

-- ---- Estoque atual -------------------------------------------------------------
create or replace function public.relatorio_estoque(p_empresa uuid, p_categoria uuid default null)
returns jsonb
language plpgsql stable set search_path = '' as $$
declare
  v_hoje date := (now() at time zone 'America/Sao_Paulo')::date;
begin
  perform public.relatorio_periodo(p_empresa, null, null);
  return (
    select jsonb_build_object(
      'total', count(*),
      'valor_total', coalesce(sum(x.valor), 0),
      'itens', coalesce(jsonb_agg(to_jsonb(x) order by x.nome, x.produto_id), '[]'::jsonb))
    from (
      select p.id as produto_id, p.nome, p.marca, p.codigo_barras, c.nome as categoria, u.sigla as unidade,
             lo.nome as local, p.estoque_minimo as minimo, p.estoque_maximo as maximo,
             coalesce(sum(l.quantidade_disponivel) filter (where l.data_validade is null or l.data_validade >= v_hoje), 0) as saldo,
             coalesce(sum(l.quantidade_disponivel) filter (where l.data_validade < v_hoje), 0) as vencido,
             min(l.data_validade) filter (where l.quantidade_disponivel > 0 and l.data_validade >= v_hoje) as proxima_validade,
             coalesce(sum(l.quantidade_disponivel * pc.preco_compra) filter (where l.data_validade is null or l.data_validade >= v_hoje), 0) as valor
        from public.produtos p
        left join public.categorias c on c.id = p.categoria_id and c.empresa_id = p.empresa_id
        left join public.unidades_medida u on u.id = p.unidade_id and u.empresa_id = p.empresa_id
        left join public.localizacoes lo on lo.id = p.localizacao_id and lo.empresa_id = p.empresa_id
        left join public.lotes l on l.produto_id = p.id and l.empresa_id = p.empresa_id and l.quantidade_disponivel > 0
        left join lateral (
          select ie.preco_compra from public.itens_entrada ie
           where ie.lote_id = l.id and ie.empresa_id = l.empresa_id and ie.preco_compra is not null limit 1
        ) pc on true
       where p.empresa_id = p_empresa and p.ativo and (p_categoria is null or p.categoria_id = p_categoria)
       group by p.id, c.nome, u.sigla, lo.nome
       order by p.nome, p.id
       limit 5000
    ) x
  );
end $$;

-- ---- Validades: lotes vencidos e que vencem em até p_dias -------------------------
create or replace function public.relatorio_validades(p_empresa uuid, p_dias integer default 60)
returns jsonb
language plpgsql stable set search_path = '' as $$
declare
  v_hoje date := (now() at time zone 'America/Sao_Paulo')::date;
  v_dias integer := least(greatest(coalesce(p_dias, 60), 1), 3650);
begin
  perform public.relatorio_periodo(p_empresa, null, null);
  return (
    select jsonb_build_object(
      'total', count(*),
      'vencidos', count(*) filter (where x.dias < 0),
      'a_vencer', count(*) filter (where x.dias >= 0),
      'quantidade_vencida', coalesce(sum(x.quantidade) filter (where x.dias < 0), 0),
      'valor_vencido', coalesce(sum(x.valor) filter (where x.dias < 0), 0),
      'valor_em_risco', coalesce(sum(x.valor) filter (where x.dias >= 0), 0),
      'itens', coalesce(jsonb_agg(to_jsonb(x) order by x.data_validade, x.produto_nome, x.lote_id), '[]'::jsonb))
    from (
      select l.id as lote_id, p.nome as produto_nome, l.numero_lote, l.data_validade, (l.data_validade - v_hoje) as dias,
             l.quantidade_disponivel as quantidade, lo.nome as local,
             coalesce(l.quantidade_disponivel * pc.preco_compra, 0) as valor
        from public.lotes l
        join public.produtos p on p.id = l.produto_id and p.empresa_id = l.empresa_id
        left join public.localizacoes lo on lo.id = l.localizacao_id and lo.empresa_id = l.empresa_id
        left join lateral (
          select ie.preco_compra from public.itens_entrada ie
           where ie.lote_id = l.id and ie.empresa_id = l.empresa_id and ie.preco_compra is not null limit 1
        ) pc on true
       where l.empresa_id = p_empresa and l.quantidade_disponivel > 0
         and l.data_validade is not null and l.data_validade <= v_hoje + v_dias
       order by l.data_validade, p.nome, l.id
       limit 5000
    ) x
  );
end $$;

-- ---- Perdas no período -------------------------------------------------------------
create or replace function public.relatorio_perdas(p_empresa uuid, p_de date default null, p_ate date default null)
returns jsonb
language plpgsql stable set search_path = '' as $$
declare
  v_per date[] := public.relatorio_periodo(p_empresa, p_de, p_ate);
begin
  return (
    with f as (
      select pd.*, p.nome as produto_nome, l.numero_lote, pf.nome as usuario
        from public.perdas pd
        join public.produtos p on p.id = pd.produto_id and p.empresa_id = pd.empresa_id
        join public.lotes l on l.id = pd.lote_id and l.empresa_id = pd.empresa_id
        left join public.perfis pf on pf.id = pd.usuario_id
       where pd.empresa_id = p_empresa
         and (pd.ocorreu_em at time zone 'America/Sao_Paulo')::date between v_per[1] and v_per[2]
    )
    select jsonb_build_object(
      'de', v_per[1], 'ate', v_per[2],
      'total', (select count(*) from f),
      'quantidade_total', coalesce((select sum(quantidade) from f), 0),
      'valor_total', coalesce((select sum(valor_estimado) from f), 0),
      'por_motivo', coalesce((
        select jsonb_agg(jsonb_build_object('motivo', m.motivo, 'registros', m.registros, 'quantidade', m.quantidade, 'valor', m.valor) order by m.valor desc, m.registros desc)
          from (select motivo, count(*) as registros, sum(quantidade) as quantidade, coalesce(sum(valor_estimado), 0) as valor from f group by motivo) m
      ), '[]'::jsonb),
      'por_produto', coalesce((
        select jsonb_agg(jsonb_build_object('produto', t.produto_nome, 'registros', t.registros, 'quantidade', t.quantidade, 'valor', t.valor) order by t.valor desc, t.quantidade desc)
          from (select produto_nome, count(*) as registros, sum(quantidade) as quantidade, coalesce(sum(valor_estimado), 0) as valor
                  from f group by produto_nome order by coalesce(sum(valor_estimado), 0) desc, sum(quantidade) desc limit 10) t
      ), '[]'::jsonb),
      'itens', coalesce((
        select jsonb_agg(jsonb_build_object(
                 'ocorreu_em', i.ocorreu_em, 'produto_nome', i.produto_nome, 'numero_lote', i.numero_lote,
                 'quantidade', i.quantidade, 'motivo', i.motivo, 'valor_estimado', i.valor_estimado,
                 'observacoes', i.observacoes, 'usuario', i.usuario) order by i.ocorreu_em desc, i.id)
          from (select * from f order by ocorreu_em desc, id limit 5000) i
      ), '[]'::jsonb)
    )
  );
end $$;

-- ---- Movimentações no período ----------------------------------------------------------
create or replace function public.relatorio_movimentacoes(p_empresa uuid, p_de date default null, p_ate date default null)
returns jsonb
language plpgsql stable set search_path = '' as $$
declare
  v_per date[] := public.relatorio_periodo(p_empresa, p_de, p_ate);
begin
  return (
    with f as (
      select m.*, (m.criado_em at time zone 'America/Sao_Paulo')::date as dia
        from public.movimentacoes m
       where m.empresa_id = p_empresa
         and (m.criado_em at time zone 'America/Sao_Paulo')::date between v_per[1] and v_per[2]
    )
    select jsonb_build_object(
      'de', v_per[1], 'ate', v_per[2],
      'total', (select count(*) from f),
      'por_tipo', coalesce((
        select jsonb_agg(jsonb_build_object('tipo', t.tipo, 'movimentos', t.movimentos, 'quantidade', t.quantidade) order by t.tipo)
          from (select tipo, count(*) as movimentos, sum(quantidade) as quantidade from f group by tipo) t
      ), '[]'::jsonb),
      'por_dia', coalesce((
        select jsonb_agg(jsonb_build_object('dia', d.dia, 'entrada', d.entrada, 'saida', d.saida, 'perda', d.perda) order by d.dia)
          from (select dia,
                       coalesce(sum(quantidade) filter (where tipo = 'entrada'), 0) as entrada,
                       coalesce(sum(quantidade) filter (where tipo = 'saida'), 0) as saida,
                       coalesce(sum(quantidade) filter (where tipo = 'perda'), 0) as perda
                  from f group by dia) d
      ), '[]'::jsonb),
      'top_saidas', coalesce((
        select jsonb_agg(jsonb_build_object('produto', s.nome, 'quantidade', s.quantidade) order by s.quantidade desc, s.nome)
          from (select p.nome, sum(f.quantidade) as quantidade
                  from f join public.produtos p on p.id = f.produto_id and p.empresa_id = f.empresa_id
                 where f.tipo = 'saida' group by p.nome order by sum(f.quantidade) desc, p.nome limit 10) s
      ), '[]'::jsonb),
      'itens', coalesce((
        select jsonb_agg(jsonb_build_object(
                 'criado_em', i.criado_em, 'tipo', i.tipo, 'produto_nome', i.nome, 'numero_lote', i.numero_lote,
                 'quantidade', i.quantidade, 'usuario', i.usuario, 'observacao', i.observacao) order by i.criado_em desc, i.id)
          from (
            select f.id, f.criado_em, f.tipo, p.nome, l.numero_lote, f.quantidade, pf.nome as usuario, f.observacao
              from f
              join public.produtos p on p.id = f.produto_id and p.empresa_id = f.empresa_id
              join public.lotes l on l.id = f.lote_id and l.empresa_id = f.empresa_id
              left join public.perfis pf on pf.id = f.usuario_id
             order by f.criado_em desc, f.id limit 5000
          ) i
      ), '[]'::jsonb)
    )
  );
end $$;

revoke all on function public.relatorio_estoque(uuid, uuid) from public, anon;
revoke all on function public.relatorio_validades(uuid, integer) from public, anon;
revoke all on function public.relatorio_perdas(uuid, date, date) from public, anon;
revoke all on function public.relatorio_movimentacoes(uuid, date, date) from public, anon;
grant execute on function public.relatorio_estoque(uuid, uuid) to authenticated;
grant execute on function public.relatorio_validades(uuid, integer) to authenticated;
grant execute on function public.relatorio_perdas(uuid, date, date) to authenticated;
grant execute on function public.relatorio_movimentacoes(uuid, date, date) to authenticated;
-- =============================================================================
-- 0016 — Endurecimento de segurança (Fase 11)
-- A auditoria (supabase/tests/seguranca.sql) mostrou duas funções de apoio de
-- gatilhos que visitantes sem login poderiam executar. Elas só funcionam como
-- gatilho e não expõem dados, mas ninguém de fora deve ter acesso a elas.
-- Pode ser executada mais de uma vez sem erro.
-- =============================================================================

revoke all on function public.set_atualizado_em() from public, anon, authenticated;
revoke all on function public.lote_localizacao_padrao() from public, anon, authenticated;

-- Funções criadas daqui em diante já nascem fechadas para visitantes sem login.
-- (Quem deve usar uma função recebe "grant execute" explícito na migração dela.)
alter default privileges in schema public revoke execute on functions from public, anon;

-- =============================================================================
-- 0017 — Visor (lista de produtos por seção, com a validade mais próxima)
-- Qualquer pessoa da empresa (dono, gerente, funcionário) pode ver. Não traz
-- preços nem valores: só nome, marca, foto, seção, saldo e validades.
-- Pode ser executada mais de uma vez sem erro.
-- =============================================================================

create or replace function public.visor_produtos(p_empresa uuid)
returns jsonb
language plpgsql stable set search_path = '' as $$
declare
  v_hoje date := (now() at time zone 'America/Sao_Paulo')::date;
  v_itens jsonb;
begin
  if p_empresa is null or p_empresa not in (select public.empresas_do_usuario()) then
    raise exception 'Acesso negado.' using errcode = '42501';
  end if;

  select coalesce(jsonb_agg(x order by x ->> 'categoria', x ->> 'nome'), '[]'::jsonb)
    into v_itens
    from (
      select jsonb_build_object(
               'produto_id', p.id,
               'nome', p.nome,
               'marca', p.marca,
               'codigo_barras', p.codigo_barras,
               'imagem_path', p.imagem_path,
               'categoria', coalesce(c.nome, 'Sem seção'),
               'saldo', coalesce(sum(l.quantidade_disponivel) filter (where l.quantidade_disponivel > 0), 0),
               'lotes', count(l.id) filter (where l.quantidade_disponivel > 0),
               'proxima_validade', min(l.data_validade) filter (where l.quantidade_disponivel > 0),
               'dias_para_vencer', (min(l.data_validade) filter (where l.quantidade_disponivel > 0)) - v_hoje,
               'validades', coalesce(
                 jsonb_agg(distinct l.data_validade) filter (where l.quantidade_disponivel > 0 and l.data_validade is not null),
                 '[]'::jsonb)
             ) as x
        from public.produtos p
        left join public.categorias c on c.id = p.categoria_id and c.empresa_id = p.empresa_id
        left join public.lotes l on l.produto_id = p.id and l.empresa_id = p.empresa_id
       where p.empresa_id = p_empresa
         and p.ativo
       group by p.id, c.nome
    ) t;

  return jsonb_build_object('hoje', v_hoje, 'itens', v_itens);
end;
$$;

revoke all on function public.visor_produtos(uuid) from public, anon;
grant execute on function public.visor_produtos(uuid) to authenticated;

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
